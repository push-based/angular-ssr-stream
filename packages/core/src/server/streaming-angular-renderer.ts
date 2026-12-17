import { ɵREQUESTS_CONTRIBUTE_TO_STABILITY } from '@angular/common/http';
import {
  APP_ID,
  type ApplicationConfig,
  type ApplicationRef,
  type StaticProvider,
  type Type,
  mergeApplicationConfig,
  ɵIS_INCREMENTAL_HYDRATION_ENABLED,
} from '@angular/core';
import { type BootstrapContext, bootstrapApplication } from '@angular/platform-browser';
import {
  INITIAL_CONFIG,
  PlatformState,
  platformServer,
  ɵSERVER_CONTEXT,
  ɵrenderInternal,
} from '@angular/platform-server';
import { EVENT_DISPATCH_CONTRACT_ID } from '../angular/event-contract';
import { nameTemplates } from '../angular/template-ids';
import { FOLLOWED_PENDING_TASKS } from '../shared/followed-pending-tasks';
import { SERVER_REQUEST_TRACKER } from '../shared/server-request-tracker';
import { ChunkRenderer } from './chunk-renderer';
import { ComponentStyles } from './component-styles';
import { MANUAL_DEFER_BLOCKS, ServerDeferBlocks } from './defer-blocks';
import { warnIfEventReplayIsLost } from './event-replay';
import { frameChunk, frameEventContract, frameRuntime } from './inline-runtime';
import { splitOpenBodyDocument, takeEntryScripts } from './open-body-document';
import { READY_MARKUP, type ReadyMarkupSlot } from './ready-markup';
import { RequestTracker } from './request-tracker';

/**
 * Bootstraps the application on the platform it is given: what an Angular CLI
 * app's `main.server.ts` exports by default.
 */
export type StreamingBootstrap = (context: BootstrapContext) => Promise<ApplicationRef>;

/** The application, as a root component and its server config. */
export interface StreamingRootComponent {
  /** The application's root component. */
  rootComponent: Type<unknown>;
  /**
   * The application's server config: its browser config merged with
   * `provideServerRendering()` and whatever else the server needs.
   */
  config: ApplicationConfig;
}

/**
 * The application, as a function that bootstraps it. Its config has to
 * include `provideStreamHydration()`, which brings the providers the renderer
 * needs; with `rootComponent`, the renderer adds them itself.
 */
export interface StreamingBootstrapFunction {
  bootstrap: StreamingBootstrap;
}

interface StreamingAngularRenderBase {
  /** The `index.html` template to render into. */
  document: string;
  url: string;
  /** More providers for the server platform: `REQUEST`, `LOCALE_ID`, … */
  platformProviders?: StaticProvider[];
  /**
   * The response's status and headers. Read when the shell is ready, not
   * before, so the application can still change them while it renders: the
   * object handed to it as `RESPONSE_INIT`, for instance. The renderer sets
   * `Content-Type` and `Cache-Control` itself.
   */
  responseInit?: ResponseInit;
  /**
   * Called once the application is stable, before anything is sent. A
   * `Response` returned here is sent instead of the stream, and the render
   * stops: a redirect, for instance. To send the stream, return nothing.
   */
  beforeCommit?: (
    applicationRef: ApplicationRef,
  ) => Response | undefined | Promise<Response | undefined>;
  /**
   * Rewrites the document as rendered for the shell, before it is split:
   * critical CSS inlining, for instance. Chunks are not passed through it.
   */
  transformDocument?: (document: string) => string | Promise<string>;
  /** Stops the render, before or after the shell has gone out. */
  signal?: AbortSignal;
}

export type StreamingAngularRenderOptions = StreamingAngularRenderBase &
  (StreamingRootComponent | StreamingBootstrapFunction);

/**
 * Renders the application as a streamed response the browser can start
 * hydrating before it has all of it.
 *
 *  1. Bootstrap, then wait until the structure is stable: the initial
 *     navigation has finished, lazy routes are loaded and `@defer` blocks
 *     have rendered (see `ServerDeferBlocks` for why that is done by hand).
 *     HTTP requests don't count towards this (see `SERVER_REQUEST_TRACKER`),
 *     so it doesn't wait for TMDB.
 *  2. Annotate that state for hydration and send it, with the client runtime
 *     and the application's entry scripts at the end. This shell is a
 *     complete, hydratable Angular document in its own right — rendered
 *     early, with loaders where the data will go. The browser starts loading
 *     and hydrating it now.
 *  3. Each time a request finishes and the application has rendered the
 *     result, annotate again and send every `@defer` block that changed,
 *     together with the transfer state the change came from.
 *  4. When nothing is in flight any more, say so and close.
 *
 * `@defer` blocks with a `hydrate` trigger are what make step 3 sound. Angular
 * does not touch their markup until the trigger fires, so it can be replaced
 * underneath an application that is already running. Anything that changes
 * outside such a block after the shell is simply rendered by the client, from
 * the same transfer state.
 *
 * Unlike `renderApplication`, nothing here waits for stability before the
 * first byte.
 */
export async function renderStreamingAngular(
  options: StreamingAngularRenderOptions,
): Promise<Response> {
  const { document, url, platformProviders = [], responseInit, signal } = options;
  signal?.throwIfAborted();
  const requestTracker = new RequestTracker();
  const readyMarkup: ReadyMarkupSlot = { source: null };
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document, url } },
    { provide: ɵSERVER_CONTEXT, useValue: 'streamed-ssr' },
    // On the platform, so that an application bootstrapped by a function of
    // its own finds it too: `provideStreamHydration()` looks for it there.
    { provide: SERVER_REQUEST_TRACKER, useValue: requestTracker },
    { provide: READY_MARKUP, useValue: readyMarkup },
    ...platformProviders,
  ]);

  let destroyPromise: Promise<void> | undefined;
  let terminated = false;

  const destroyOnce = (): Promise<void> => {
    destroyPromise ??= destroyPlatform(platformRef);
    return destroyPromise;
  };

  // Set once the body exists: an abort after the shell has gone out ends the
  // stream. Whoever aborted is gone, so it is closed rather than errored, which
  // would only be logged by whatever is still writing it out.
  let endStream: (() => void) | undefined;
  const onAbort = (): void => {
    terminated = true;
    endStream?.();
    void destroyOnce();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const bootstrap: StreamingBootstrap =
      'bootstrap' in options
        ? options.bootstrap
        : (context) =>
            bootstrapApplication(
              options.rootComponent,
              mergeApplicationConfig(options.config, {
                providers: [
                  // HTTP leaves `whenStable()` to the tracker; see step 1 above.
                  { provide: ɵREQUESTS_CONTRIBUTE_TO_STABILITY, useValue: false },
                  // And so do pending tasks, which a `resource()` holds while it loads.
                  FOLLOWED_PENDING_TASKS,
                  MANUAL_DEFER_BLOCKS,
                ],
              }),
              context,
            );
    const applicationRef = await bootstrap({ platformRef });
    const deferBlocks = new ServerDeferBlocks(applicationRef);
    await applicationRef.whenStable();
    await deferBlocks.render();
    signal?.throwIfAborted();

    const early = await options.beforeCommit?.(applicationRef);
    if (early !== undefined) {
      terminated = true;
      signal?.removeEventListener('abort', onAbort);
      await destroyOnce();
      return early;
    }

    const serverDocument = platformRef.injector.get(PlatformState).getDocument() as Document;
    const entryScripts = takeEntryScripts(serverDocument);
    // Looked up before the render: Angular removes it when the shell has
    // nothing to replay.
    const contract = serverDocument.getElementById(EVENT_DISPATCH_CONTRACT_ID);
    // So that a fragment another process renders later names them the same.
    nameTemplates(applicationRef);
    let rendered = await ɵrenderInternal(platformRef, applicationRef);
    rendered = readyMarkup.source?.shell(rendered) ?? rendered;
    if (options.transformDocument !== undefined) {
      rendered = await options.transformDocument(rendered);
    }
    const { shell, tail } = splitOpenBodyDocument(rendered);
    warnIfEventReplayIsLost(serverDocument, contract !== null);
    const chunks = new ChunkRenderer(applicationRef, serverDocument, readyMarkup.source);
    const init = chunks.begin(requestTracker.pending());
    const eventContract =
      contract !== null &&
      contract.parentNode === null &&
      // Something is still to come, and it can only come into a `@defer`
      // block with a `hydrate` trigger: without incremental hydration there is
      // none, and with it event replay is on.
      !requestTracker.idle &&
      applicationRef.injector.get(ɵIS_INCREMENTAL_HYDRATION_ENABLED, false)
        ? frameEventContract(
            contract.outerHTML,
            applicationRef.injector.get(APP_ID),
            contract.getAttribute('nonce'),
          )
        : '';
    const styles = new ComponentStyles(serverDocument, shell);

    const encoder = new TextEncoder();
    let controller!: ReadableStreamDefaultController<Uint8Array>;

    const body = new ReadableStream<Uint8Array>({
      start(streamController) {
        controller = streamController;
      },
      cancel() {
        // The client went away mid-render; stop and tear the platform down.
        terminated = true;
        return destroyOnce();
      },
    });

    endStream = () => {
      try {
        controller.close();
      } catch {
        // Already closed or cancelled.
      }
    };

    const headers = new Headers(responseInit?.headers);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    // The body is assembled across several flushes; a cached copy of a
    // partial response would be worse than no cache at all.
    headers.set('Cache-Control', 'no-store');
    const response = new Response(body, {
      status: responseInit?.status ?? 200,
      statusText: responseInit?.statusText,
      headers,
    });

    // The runtime has to exist before the application does, and the
    // application's scripts go last so that everything they hydrate has
    // already been parsed.
    controller.enqueue(
      encoder.encode(`${shell}${eventContract}${frameRuntime(init)}${entryScripts}`),
    );

    const terminateAfterCommit = (error: unknown): Promise<void> => {
      if (terminated) {
        return destroyPromise ?? Promise.resolve();
      }

      terminated = true;
      console.error('[ssr] streaming render failed after commit', error);
      try {
        // Headers are long gone, so the only honest signal left is a broken
        // stream. The browser keeps what it has, and the runtime releases the
        // application to fetch the rest itself once the document ends.
        controller.error(error);
      } catch {
        // The stream may already be in a terminal state.
      }
      return destroyOnce();
    };

    void (async () => {
      try {
        for (;;) {
          await requestTracker.nextCompletion();
          await whenRendered(applicationRef);
          await deferBlocks.render();
          if (terminated) {
            return;
          }

          const done = requestTracker.idle;
          const flush = chunks.flush(requestTracker.pending(), done);
          // Taken after the flush: rendering the blocks it carries is what
          // adds the styles of components that are new to the page.
          const newStyles = styles.takeNew();
          if (flush !== null) {
            warnIfEventReplayIsLost(serverDocument, contract !== null);
            controller.enqueue(encoder.encode(frameChunk(flush.chunk, flush.markup, newStyles)));
          } else if (newStyles !== '') {
            controller.enqueue(encoder.encode(newStyles));
          }
          if (done) {
            break;
          }
        }

        controller.enqueue(encoder.encode(tail));
        controller.close();
        terminated = true;
        signal?.removeEventListener('abort', onAbort);
        await destroyOnce();
      } catch (error) {
        if (terminated) {
          return;
        }

        await terminateAfterCommit(error);
      }
    })();

    return response;
  } catch (error) {
    // Nothing has been committed yet, so the caller can still fall back to a
    // buffered render and a real status code.
    terminated = true;
    signal?.removeEventListener('abort', onAbort);
    await destroyOnce();
    throw error;
  }
}

/**
 * Stable, a task later, and stable again. A response is handed to the
 * application in the same turn its request finishes, but what the application
 * does with it — a state update, another request — may take a hop or two to
 * show, and near-simultaneous responses are better sent as one flush.
 */
export async function whenRendered(applicationRef: ApplicationRef): Promise<void> {
  await applicationRef.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await applicationRef.whenStable();
}

/**
 * Destroying synchronously inside the render's own microtask can tear down
 * providers that pending work still holds; a macrotask hop lets it settle.
 */
function destroyPlatform(platformRef: ReturnType<typeof platformServer>): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(() => {
      try {
        platformRef.destroy();
      } catch (error) {
        console.error('[ssr] platform destroy failed', error);
      }
      resolve();
    }, 0);
  });
}
