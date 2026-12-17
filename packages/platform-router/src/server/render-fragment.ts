import { DOCUMENT } from '@angular/common';
import {
  type ApplicationConfig,
  type ApplicationRef,
  Injector,
  type StaticProvider,
  TransferState,
  createComponent,
  mergeApplicationConfig,
  ɵannotateForHydration,
} from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { INITIAL_CONFIG, platformServer, ɵSERVER_CONTEXT } from '@angular/platform-server';
import { ActivatedRoute, ChildrenOutletContexts, PRIMARY_OUTLET, Router } from '@angular/router';
import { SERVER_REQUEST_TRACKER } from '@push-based/ngstream-core';
import {
  ChunkRenderer,
  MANUAL_DEFER_BLOCKS,
  RequestTracker,
  ServerDeferBlocks,
  nameTemplates,
  whenRendered,
} from '@push-based/ngstream-core/server';
import { INPUT_BINDER } from '../shared/input-binding';
import {
  FRAGMENT_BUILD,
  type FragmentChunk,
  type FragmentPayload,
  type ResourcesPayload,
  type TransferredResources,
} from '../shared/protocol';
import { RESOURCE_TRANSFER, SENT_RESOURCES } from '../shared/transfer-resources';

/**
 * All the document a fragment needs. Angular's server platform wants one to
 * create nodes in, and hydration annotation only looks at elements that are
 * attached to it; nothing of it is sent.
 */
const EMPTY_DOCUMENT = '<html><head></head><body></body></html>';

export interface RenderFragmentOptions {
  /** The application's server config: the one the page is rendered with. */
  config: ApplicationConfig;
  /** The page's URL, absolute. */
  url: string;
  /** Providers for the platform injector, for example request-scoped tokens. */
  platformProviders?: StaticProvider[];
  /**
   * The values a browser sent with its request, for the resources of routes
   * with `transferResources(…, { toServer: true })`. Those start with them and
   * do not load; no other route takes any.
   */
  resources?: readonly TransferredResources[];
  /**
   * How long the render may take, in milliseconds, before it is given up and
   * its application destroyed. For a fragment that is sent in parts that is
   * all of them: one that is still going then ends without its last part.
   * Default: 10 000.
   */
  timeoutMs?: number;
  /**
   * Whether the fragment may come in parts, in an application with
   * `provideStreamHydration()`: see `FragmentPayload.chunks`. Without it the
   * fragment is always whole, and resolves when its last request has been
   * answered. Default: `false`, so that a caller that sends what resolves as
   * one JSON value sends all of it. `createPlatformRouterHandler()` asks for
   * parts when the request accepts them; `acceptsFragmentParts()` and
   * `fragmentResponse()` do the same for a handler of your own.
   */
  stream?: boolean;
}

/** Angular's server renderer marks the stylesheets it adds for components with this attribute. */
const COMPONENT_STYLES = 'style[ng-app-id], link[rel="stylesheet"][ng-app-id]';

/**
 * Renders what the application's root outlet shows at `url`, and nothing
 * around it: no root component, no layout above the outlet, no `index.html`.
 *
 * The router runs as it does for a page, so guards, resolvers, lazy routes and
 * redirects behave the same. It has no outlet to activate, which it accepts;
 * the component it settled on is then created here, the way an outlet creates
 * it, with the route's injectors.
 *
 * With `stream`, in an application that streams its pages
 * (`provideStreamHydration()`), a fragment is streamed the same way. What resolves is the routed component as
 * it is once the route's structure exists, with the requests it is still
 * waiting for in `pending`; its `@defer` blocks that have a `hydrate` trigger
 * follow in `chunks`, each time one of those requests has been answered. The
 * application is destroyed when the last one has been read, or when reading
 * stops. Anywhere else, and when nothing is pending, the fragment is whole:
 * the render waits for every request, as Angular's own does.
 *
 * Returns null when the URL leads to no component. Rejects when the render
 * fails or does not finish in time. The second is what an application with
 * `withEnabledBlockingInitialNavigation()` does: that feature holds every
 * navigation until a root component has been bootstrapped, and here there is
 * none.
 */
export async function renderFragment(
  options: RenderFragmentOptions,
): Promise<FragmentPayload | null> {
  // What `provideStreamHydration()` goes by: with a tracker on the platform it
  // takes HTTP requests and pending tasks out of `whenStable()`, and they are
  // followed here. An application without it never reports to the tracker.
  const tracker = options.stream === true ? new RequestTracker() : null;
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document: EMPTY_DOCUMENT, url: options.url } },
    { provide: ɵSERVER_CONTEXT, useValue: 'fragment' },
    ...(tracker === null ? [] : [{ provide: SERVER_REQUEST_TRACKER, useValue: tracker }]),
    ...(options.platformProviders ?? []),
  ]);

  let destroyed = false;
  const destroy = (): void => {
    if (destroyed) {
      return;
    }
    destroyed = true;
    clearTimeout(timer);
    try {
      platformRef.destroy();
    } catch (error) {
      console.error('[platform-router] the platform could not be destroyed', error);
    }
  };

  // Resolves when the render is given up: with the reason when it ran out of
  // time, with null when nobody reads its parts any more.
  let giveUp!: (reason: Error | null) => void;
  const givenUp = new Promise<Error | null>((resolve) => {
    giveUp = resolve;
  });
  const timer = setTimeout(
    () => giveUp(new Error('[platform-router] the render did not finish in time')),
    options.timeoutMs ?? 10_000,
  );
  // Whoever was reading may never read again, so this does not wait for them.
  // A task later: destroyed in the render's own microtask, providers that
  // pending work still holds would go from under it.
  void givenUp.then(() => setTimeout(destroy, 0));
  const gaveUp = givenUp.then((reason): never => {
    throw reason ?? new Error('[platform-router] the render was given up');
  });
  // Nobody is waiting for it once the first part has been returned.
  gaveUp.catch(() => undefined);

  const render = async (): Promise<FragmentPayload | null> => {
    const appRef = await createApplication(
      // `hydrate when` blocks are rendered from here, between change detection
      // passes; see `ServerDeferBlocks` for why Angular cannot be left to.
      mergeApplicationConfig(options.config, {
        providers: [
          MANUAL_DEFER_BLOCKS,
          { provide: SENT_RESOURCES, useValue: options.resources ?? null },
        ],
      }),
      { platformRef },
    );
    const injector = appRef.injector;
    const router = injector.get(Router);
    const target = new URL(options.url);
    if (!(await router.navigateByUrl(target.pathname + target.search))) {
      return null;
    }

    const context = injector.get(ChildrenOutletContexts).getContext(PRIMARY_OUTLET);
    const route = context?.route ?? null;
    const component = route?.component ?? null;
    if (context === null || route === null || component === null) {
      return null;
    }

    const ref = createComponent(component, {
      environmentInjector: context.injector,
      // What `RouterOutlet` gives the component it creates.
      elementInjector: Injector.create({
        providers: [
          { provide: ActivatedRoute, useValue: route },
          { provide: ChildrenOutletContexts, useValue: context.children },
        ],
      }),
    });
    // With `withComponentInputBinding()`, what an outlet has bound here.
    if (INPUT_BINDER !== undefined) {
      injector
        .get(INPUT_BINDER, null)
        ?.bindActivatedRouteToOutletComponent(
          { isActivated: true, activatedComponentRef: ref, activatedRoute: route },
          injector,
        );
    }
    const doc = injector.get(DOCUMENT);
    const host = ref.location.nativeElement as Element;
    doc.body.appendChild(host);
    appRef.attachView(ref.hostView);

    const deferBlocks = new ServerDeferBlocks(appRef);
    appRef.tick();
    await appRef.whenStable();
    await deferBlocks.render();

    // The page may have come from another process: see `nameTemplates`.
    nameTemplates(appRef);
    const replay = ɵannotateForHydration(appRef, doc);
    const styles = (): string[] =>
      Array.from(doc.head.querySelectorAll(COMPONENT_STYLES), (style) => style.outerHTML);

    const fragment: FragmentPayload = {
      url: router.url,
      ...(FRAGMENT_BUILD === null ? {} : { build: FRAGMENT_BUILD }),
      markup: host.outerHTML,
      state: JSON.parse(injector.get(TransferState).toJson()) as Record<string, unknown>,
      events: [...new Set([...replay.regular, ...replay.capture])],
      styles: styles(),
    };
    if (tracker === null || tracker.idle) {
      return fragment;
    }

    // Requests are still out, so this was the first part. From here on it is
    // the page stream's own loop: each time one is answered, the blocks that
    // changed are cut out of a new annotation pass.
    const chunks = new ChunkRenderer(appRef, doc);
    fragment.pending = chunks.begin(tracker.pending()).p;
    fragment.chunks = readOnce(
      renderChunks(appRef, tracker, deferBlocks, chunks, styles, new Set(fragment.styles)),
    );
    return fragment;
  };

  async function* renderChunks(
    appRef: ApplicationRef,
    requests: RequestTracker,
    deferBlocks: ServerDeferBlocks,
    chunks: ChunkRenderer,
    styles: () => string[],
    sentStyles: Set<string>,
  ): AsyncGenerator<FragmentChunk, void, void> {
    try {
      for (;;) {
        const rendered = (async () => {
          await requests.nextCompletion();
          await whenRendered(appRef);
          await deferBlocks.render();
        })();
        // When the render is given up it is still going, and whatever it
        // rejects with afterwards has nobody waiting for it.
        rendered.catch(() => undefined);
        const reason = await Promise.race([rendered.then(() => undefined), givenUp]);
        if (reason !== undefined || destroyed) {
          if (reason instanceof Error) {
            throw reason;
          }
          return;
        }

        const done = requests.idle;
        const flush = chunks.flush(requests.pending(), done);
        // Taken after the flush: rendering the blocks it carries is what adds
        // the styles of components that are new to the page.
        const newStyles = styles().filter((style) => !sentStyles.has(style));
        for (const style of newStyles) {
          sentStyles.add(style);
        }
        if (flush !== null || newStyles.length > 0) {
          yield {
            chunk: flush?.chunk ?? { b: [], s: {}, p: requests.pending() },
            markup: Object.fromEntries(flush?.markup ?? []),
            ...(newStyles.length === 0 ? {} : { styles: newStyles }),
          };
        }
        if (done) {
          return;
        }
      }
    } finally {
      // A task later, as above.
      setTimeout(destroy, 0);
    }
  }

  /**
   * `chunks`, for one reader. When it stops reading before the end the render
   * is given up there and then, and does not wait for the request it is on.
   */
  const readOnce = (chunks: AsyncGenerator<FragmentChunk, void, void>) => ({
    [Symbol.asyncIterator]: (): AsyncIterator<FragmentChunk, void, void> => ({
      next: () => chunks.next(),
      return: async () => {
        giveUp(null);
        return chunks.return();
      },
    }),
  });

  const rendering = render();
  // If the deadline wins, the render is still going when its platform is
  // destroyed, and whatever it rejects with then has nobody waiting for it.
  rendering.catch(() => undefined);
  let streaming = false;
  try {
    const fragment = await Promise.race([rendering, gaveUp]);
    streaming = fragment?.chunks !== undefined;
    return fragment;
  } finally {
    if (!streaming) {
      destroy();
    }
  }
}

/** What `loadRouteResources` is told: what `renderFragment` is, without what is only for a render. */
export type LoadRouteResourcesOptions = Omit<RenderFragmentOptions, 'resources' | 'stream'>;

/**
 * Runs the router to `url` and answers with what the resources of the routes
 * with `transferResources(…, { loadOn: 'server' })` hold there. Nothing is
 * rendered: no component is created.
 *
 * Guards, resolvers and redirects run as they do for a page, and `url` in the
 * answer is where the router ended up. The navigation waits for the resources
 * that block it; the others are waited for after it, until the application is
 * stable. Nothing is streamed: the answer is whole.
 *
 * Returns null when the navigation is refused. Rejects when it fails, as when
 * a resource that blocks it does, or when it does not finish in time.
 */
export async function loadRouteResources(
  options: LoadRouteResourcesOptions,
): Promise<ResourcesPayload | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('[platform-router] the values were not loaded in time')),
      options.timeoutMs ?? 10_000,
    );
  });
  // No request tracker, so `whenStable()` waits for everything, in an
  // application that streams its pages too.
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document: EMPTY_DOCUMENT, url: options.url } },
    { provide: ɵSERVER_CONTEXT, useValue: 'fragment' },
    ...(options.platformProviders ?? []),
  ]);

  const load = async (): Promise<ResourcesPayload | null> => {
    const appRef = await createApplication(options.config, { platformRef });
    const router = appRef.injector.get(Router);
    const target = new URL(options.url);
    if (!(await router.navigateByUrl(target.pathname + target.search))) {
      return null;
    }
    // Root effects run here: it is where a resource that nothing waited for starts loading.
    appRef.tick();
    await appRef.whenStable();
    return {
      url: router.url,
      resources: appRef.injector
        .get(RESOURCE_TRANSFER)
        .collectLoadedOnServer(router.routerState.snapshot.root),
    };
  };

  const loading = load();
  // If the deadline wins, it is still going when its platform is destroyed,
  // and whatever it rejects with then has nobody waiting for it.
  loading.catch(() => undefined);
  try {
    return await Promise.race([loading, deadline]);
  } finally {
    clearTimeout(timer);
    platformRef.destroy();
  }
}
