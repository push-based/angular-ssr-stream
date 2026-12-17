import { DOCUMENT } from '@angular/common';
import {
  type ApplicationConfig,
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
import {
  MANUAL_DEFER_BLOCKS,
  ServerDeferBlocks,
  nameTemplates,
} from '@push-based/ngstream-core/server';
import { INPUT_BINDER } from '../shared/input-binding';
import {
  FRAGMENT_BUILD,
  type FragmentPayload,
  type TransferredResources,
} from '../shared/protocol';
import { SENT_RESOURCES } from '../shared/transfer-resources';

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
   * its application destroyed. Default: 10 000.
   */
  timeoutMs?: number;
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
 * Returns null when the URL leads to no component. Rejects when the render
 * fails or does not finish in time. The second is what an application with
 * `withEnabledBlockingInitialNavigation()` does: that feature holds every
 * navigation until a root component has been bootstrapped, and here there is
 * none.
 */
export async function renderFragment(
  options: RenderFragmentOptions,
): Promise<FragmentPayload | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('[platform-router] the render did not finish in time')),
      options.timeoutMs ?? 10_000,
    );
  });
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document: EMPTY_DOCUMENT, url: options.url } },
    { provide: ɵSERVER_CONTEXT, useValue: 'fragment' },
    ...(options.platformProviders ?? []),
  ]);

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

    return {
      url: router.url,
      ...(FRAGMENT_BUILD === null ? {} : { build: FRAGMENT_BUILD }),
      markup: host.outerHTML,
      state: JSON.parse(injector.get(TransferState).toJson()) as Record<string, unknown>,
      events: [...new Set([...replay.regular, ...replay.capture])],
      styles: Array.from(doc.head.querySelectorAll(COMPONENT_STYLES), (style) => style.outerHTML),
    };
  };

  const rendering = render();
  // If the deadline wins, the render is still going when its platform is
  // destroyed, and whatever it rejects with then has nobody waiting for it.
  rendering.catch(() => undefined);
  try {
    return await Promise.race([rendering, deadline]);
  } finally {
    clearTimeout(timer);
    platformRef.destroy();
  }
}
