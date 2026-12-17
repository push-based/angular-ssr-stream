import type { ApplicationConfig } from '@angular/core';
import { ɵisHostAllowed } from '@angular/platform-server';
import {
  FRAGMENT_BUILD,
  FRAGMENT_BUILD_HEADER,
  FRAGMENT_ONLY_HEADER,
  FRAGMENT_PREFIX,
  FRAGMENT_STREAM_TYPE,
  type FragmentChunk,
  type FragmentPayload,
  type FragmentRequest,
} from '../shared/protocol';
import { loadRouteResources, renderFragment } from './render-fragment';

/**
 * One URL has several answers: a fragment, whole or in parts, and values only,
 * told apart by request headers. Nothing should store any of them; a cache
 * that does is told to keep them apart.
 */
const VARY = `accept, ${FRAGMENT_ONLY_HEADER}, ${FRAGMENT_BUILD_HEADER}`;

export interface PlatformRouterHandlerOptions {
  /** The application's server config: the one the page is rendered with. */
  config: ApplicationConfig;
  /**
   * Hostnames the application may be served from, as for the page handler. A
   * request for any other host is refused.
   */
  allowedHosts: readonly string[];
  /**
   * How long one render may take, in milliseconds, before the request is
   * answered with an error and the browser renders the route itself. A
   * fragment that is being sent in parts ends there instead, and the browser
   * fetches what is missing. Default: 10 000.
   */
  timeoutMs?: number;
  /**
   * How much a browser may send with a request, in bytes: the values of
   * resources with `transferResources(…, { toServer: true })`. A request with
   * more is refused, and the browser asks again without them. Default: 65 536.
   */
  maxRequestBytes?: number;
  /**
   * Whether a fragment is sent in parts, in an application with
   * `provideStreamHydration()`: the routed component first, as soon as the
   * route's structure exists, then each `@defer` block when its data is in.
   * With `false` every fragment is sent whole, when its last request has been
   * answered. A request that does not accept `application/x-ndjson` is
   * answered that way in any case. Default: `true`.
   */
  stream?: boolean;
}

/**
 * Answers fragment requests, for any runtime that speaks web `Request` and
 * `Response`: `/_fragment/detail/7?tab=cast` is the routed component of
 * `/detail/7?tab=cast`, as JSON. In an application that streams its pages the
 * answer is streamed too, a line of JSON for each part, to a request that
 * accepts `application/x-ndjson`: `fetchFragment` does, and a browser tab or a
 * loader that reads one JSON value gets the fragment whole. See `renderFragment`.
 *
 * A request with the header `x-fragment-only: resources` is answered with the
 * values of the route resources that load on the server only, and no markup:
 * what a browser asks when it needs them and no fragment is coming.
 *
 * Returns null for a request that is not for a fragment, so it can sit in
 * front of the page handler:
 *
 * ```ts
 * fetch: (request, env) => fragments(request) ?? page.fetch(request, env)
 * ```
 */
export function createPlatformRouterHandler(
  options: PlatformRouterHandlerOptions,
): (request: Request) => Promise<Response> | null {
  const allowedHosts = new Set<string>(options.allowedHosts);

  return (request) => {
    const url = new URL(request.url);
    if (url.pathname !== FRAGMENT_PREFIX && !url.pathname.startsWith(`${FRAGMENT_PREFIX}/`)) {
      return null;
    }

    return respond(request, url, options, allowedHosts);
  };
}

async function respond(
  request: Request,
  url: URL,
  options: PlatformRouterHandlerOptions,
  allowedHosts: ReadonlySet<string>,
): Promise<Response> {
  if (!ɵisHostAllowed(url.hostname, allowedHosts)) {
    return new Response('Forbidden.', { status: 403 });
  }
  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response('Method not allowed.', { status: 405, headers: { allow: 'GET, POST' } });
  }
  const page = new URL(url);
  page.pathname = url.pathname.slice(FRAGMENT_PREFIX.length) || '/';

  if (request.headers.get(FRAGMENT_ONLY_HEADER) === 'resources') {
    return respondWithValues(page, options);
  }

  const build = request.headers.get(FRAGMENT_BUILD_HEADER);
  if (FRAGMENT_BUILD !== null && build !== null && build !== FRAGMENT_BUILD) {
    // A tab from before the last deployment: it renders the route itself, with
    // the components it has. Not an error, so not a status a browser logs.
    return new Response(null, { status: 204 });
  }

  let sent: FragmentRequest | null = null;
  if (request.method === 'POST') {
    const body = await readText(request, options.maxRequestBytes ?? 65_536);
    if (body === null) {
      return new Response('Too much.', { status: 413 });
    }
    try {
      // A `POST` without a body sends nothing, as a `GET` does.
      sent = body === '' ? null : (JSON.parse(body) as FragmentRequest | null);
    } catch {
      return new Response('Not JSON.', { status: 400 });
    }
  }

  try {
    const fragment = await renderFragment({
      config: options.config,
      url: page.href,
      timeoutMs: options.timeoutMs,
      // Whatever else it is, `ResourceTransfer` takes nothing from it.
      ...(Array.isArray(sent?.resources) ? { resources: sent.resources } : {}),
      stream: options.stream !== false && acceptsFragmentParts(request),
    });
    if (fragment === null) {
      // The browser renders the route itself, as it would without fragments.
      return new Response('No fragment.', { status: 404 });
    }

    return fragmentResponse(fragment);
  } catch (error) {
    console.error('[platform-router] render failed, the browser renders the route itself', error);
    return new Response('Fragment failed.', { status: 500 });
  }
}

/** Answers a request for values only: no markup, and no build to compare. */
async function respondWithValues(
  page: URL,
  options: PlatformRouterHandlerOptions,
): Promise<Response> {
  try {
    const values = await loadRouteResources({
      config: options.config,
      url: page.href,
      timeoutMs: options.timeoutMs,
    });
    if (values === null) {
      return new Response('No values.', { status: 404 });
    }
    return new Response(JSON.stringify(values), {
      headers: {
        'content-type': 'application/json;charset=utf-8',
        // As personal as the page they are for.
        'cache-control': 'no-store',
        vary: VARY,
      },
    });
  } catch (error) {
    console.error('[platform-router] loading the values of route resources failed', error);
    return new Response('Values failed.', { status: 500 });
  }
}

/**
 * The request's body as text, or null when it is longer than `limit` bytes.
 * Counted as it arrives: a `content-length` is only what the sender says.
 */
async function readText(request: Request, limit: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (reader === undefined) {
    return '';
  }
  const decoder = new TextDecoder();
  let text = '';
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return text + decoder.decode();
    }
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * Whether whoever sent the request can read a fragment in parts, which is what
 * to pass `renderFragment()` as `stream`. `fetchFragment` can, and says so in
 * `Accept`; a browser tab, `curl` and a loader that reads one JSON value do
 * not, and get the fragment whole.
 *
 * `Accept` is matched as text: no `*` asks for parts.
 */
export function acceptsFragmentParts(request: Request): boolean {
  return (request.headers.get('accept') ?? '').toLowerCase().includes(FRAGMENT_STREAM_TYPE);
}

/**
 * The response for what `renderFragment()` resolved with: JSON for a fragment
 * that is whole, and for one in parts a line of JSON for each part, written
 * as the render produces them. Always with `Cache-Control: no-store`, since a
 * fragment is as personal as the page it is part of, and with `Vary`, since
 * the same URL answers a request for values only.
 */
export function fragmentResponse(fragment: FragmentPayload): Response {
  const { chunks, ...first } = fragment;
  return new Response(chunks === undefined ? JSON.stringify(first) : lines(first, chunks), {
    headers: {
      'content-type':
        chunks === undefined
          ? 'application/json;charset=utf-8'
          : `${FRAGMENT_STREAM_TYPE};charset=utf-8`,
      'cache-control': 'no-store',
      vary: VARY,
    },
  });
}

/**
 * A fragment that is sent in parts, as a body: one JSON value on each line,
 * the fragment first. `JSON.stringify()` leaves no line break in a value.
 *
 * The parts are not held back for a slow reader: the render goes on at its own
 * pace, as a page's does, and what it produced waits in the stream.
 */
function lines(
  first: FragmentPayload,
  chunks: AsyncIterable<FragmentChunk>,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const parts = chunks[Symbol.asyncIterator]();
  let cancelled = false;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (value: unknown): void =>
        controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
      send(first);

      void (async () => {
        try {
          for (;;) {
            const part = await parts.next();
            if (cancelled) {
              return;
            }
            if (part.done === true) {
              break;
            }
            send(part.value);
          }
          controller.close();
        } catch (error) {
          if (cancelled) {
            return;
          }
          console.error(
            '[platform-router] render failed after its first part, the browser fetches the rest',
            error,
          );
          try {
            // The status is long gone, so the response ends here, without a
            // last part. The browser keeps what it has, and makes the requests
            // that were still out itself. Not `controller.error()`: what a
            // server or a proxy does with a body that fails differs, and a
            // response that ends early is read the same everywhere.
            controller.close();
          } catch {
            // The stream may already be in a terminal state.
          }
        }
      })();
    },
    cancel() {
      // The browser went on to another page: stop rendering this one.
      cancelled = true;
      void parts.return?.();
    },
  });
}
