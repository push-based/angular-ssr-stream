import type { ApplicationConfig } from '@angular/core';
import { ɵisHostAllowed } from '@angular/platform-server';
import { FRAGMENT_BUILD, FRAGMENT_BUILD_HEADER, FRAGMENT_PREFIX } from '../shared/protocol';
import { renderFragment } from './render-fragment';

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
   * answered with an error and the browser renders the route itself.
   * Default: 10 000.
   */
  timeoutMs?: number;
}

/**
 * Answers fragment requests, for any runtime that speaks web `Request` and
 * `Response`: `/_fragment/detail/7?tab=cast` is the routed component of
 * `/detail/7?tab=cast`, as JSON.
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
  if (request.method !== 'GET') {
    return new Response('Method not allowed.', { status: 405, headers: { allow: 'GET' } });
  }
  const build = request.headers.get(FRAGMENT_BUILD_HEADER);
  if (FRAGMENT_BUILD !== null && build !== null && build !== FRAGMENT_BUILD) {
    // A tab from before the last deployment: it renders the route itself, with
    // the components it has. Not an error, so not a status a browser logs.
    return new Response(null, { status: 204 });
  }

  const page = new URL(url);
  page.pathname = url.pathname.slice(FRAGMENT_PREFIX.length) || '/';

  try {
    const fragment = await renderFragment({
      config: options.config,
      url: page.href,
      timeoutMs: options.timeoutMs,
    });
    if (fragment === null) {
      // The browser renders the route itself, as it would without fragments.
      return new Response('No fragment.', { status: 404 });
    }

    return new Response(JSON.stringify(fragment), {
      headers: {
        'content-type': 'application/json;charset=utf-8',
        // What a fragment holds is as personal as the page it is part of.
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    console.error('[platform-router] render failed, the browser renders the route itself', error);
    return new Response('Fragment failed.', { status: 500 });
  }
}
