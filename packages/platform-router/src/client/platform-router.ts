import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { ɵwithHttpTransferCache } from '@angular/common/http';
import {
  ApplicationRef,
  DestroyRef,
  EnvironmentInjector,
  InjectionToken,
  PLATFORM_ID,
  type Signal,
  TransferState,
  type Type,
  inject,
  makeStateKey,
  reflectComponentType,
  runInInjectionContext,
  signal,
  ɵJSACTION_EVENT_CONTRACT,
} from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import {
  type ActivatedRouteSnapshot,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  PRIMARY_OUTLET,
  type Route,
  RouteConfigLoadEnd,
  RouteReuseStrategy,
  Router,
  type RouterStateSnapshot,
} from '@angular/router';
import { SERVER_REQUEST_TRACKER, nameTemplates } from '@push-based/ngstream-core';
import {
  FRAGMENT_BUILD,
  FRAGMENT_BUILD_HEADER,
  type FragmentPayload,
  type FragmentRequest,
  NGH,
  RESOURCES_KEY,
  type TransferredResources,
  fragmentUrl,
} from '../shared/protocol';
import { RESOURCE_TRANSFER, SENT_RESOURCES } from '../shared/transfer-resources';
import { PLATFORM_ROUTER_OPTIONS } from './provide-platform-router';
import {
  type RenderOn,
  type RenderOnChoice,
  type RenderOnNavigation,
  type RenderOnSource,
  renderOnOf,
} from './render-on';

/** Set by Angular: true on a server, and `false` or nothing in a browser bundle. */
declare const ngServerMode: boolean | undefined;

type SerializedView = Record<string, unknown>;
type SerializedDeferBlock = Record<string, unknown>;

const NGH_DATA_KEY = makeStateKey<SerializedView[]>(NGH.dataKey);
const NGH_DEFER_KEY = makeStateKey<Record<string, SerializedDeferBlock>>(NGH.deferKey);
const RESOURCES_STATE_KEY = makeStateKey<TransferredResources[] | undefined>(RESOURCES_KEY);

/** A `@defer` block's anchor comment: `<!--ngh=d3-->`. */
const BLOCK_ANCHOR = /^\s*ngh=(d\d+)\s*$/;
/**
 * A template id Angular gave out itself: `t` and a count, in the order one
 * server process came across its templates. Another render counts differently.
 */
const COUNTED_TEMPLATE = /^t\d+$/;
/** Angular's two text markers; see `adopt`. */
const EMPTY_TEXT_NODE = 'ngetn';
const TEXT_NODE_SEPARATOR = 'ngtns';

/**
 * Where the ids of a fragment's `@defer` blocks start. The page's own count up
 * from zero, on the server, for as long as its response is open; a fragment's
 * are given out here, far above anything a page reaches.
 */
const FIRST_FRAGMENT_BLOCK = 1_000_000;

/** What Angular's HTTP transfer cache goes by; it sets `isCacheActive` to false once the app is stable. */
interface TransferCacheOptions {
  isCacheActive: boolean;
}

/**
 * The token Angular keeps its transfer cache's options under. It is not
 * exported, so it is read off the providers that install the cache; they are
 * not run. `@push-based/ngstream-core` does the same.
 */
const TRANSFER_CACHE_OPTIONS = (ɵwithHttpTransferCache({}) as Array<{ provide?: unknown }>)[0]
  ?.provide as InjectionToken<TransferCacheOptions> | undefined;

/** What a resource with an `id` goes by; Angular sets `isActive` to false once the app is stable. */
interface ResourceCacheState {
  isActive: boolean;
}

/**
 * The token Angular keeps that under, from 22.0 on. It has no public name, so
 * it is read off the providers of `provideClientHydration()`, which are not
 * run: the one whose value is that state.
 */
const RESOURCE_CACHE_STATE = (
  [(provideClientHydration() as unknown as { ɵproviders?: unknown[] }).ɵproviders].flat(
    Infinity,
  ) as Array<{ provide?: unknown; useValue?: { isActive?: unknown } } | null | undefined>
).find((provider) => typeof provider?.useValue?.isActive === 'boolean')?.provide as
  | InjectionToken<ResourceCacheState>
  | undefined;

/** Angular's event contract, while event replay is still going. */
interface EventContractDetails {
  instance?: { addEvent(type: string): void };
}

/** The inline runtime of a streamed page, as far as a fragment has to know it. */
interface StreamRuntimeCounter {
  /** How long the runtime believes the page's hydration data is. */
  n: number;
}

/**
 * Fetches the fragment for a page URL (path and query), or null when there is
 * none. `signal` aborts when the navigation it is for has been given up.
 * `request` is what goes to the server with it, when there is something to
 * send: the values of resources with `transferResources(…, { toServer: true })`.
 */
export type FragmentLoader = (
  url: string,
  signal?: AbortSignal,
  request?: FragmentRequest,
) => Promise<FragmentPayload | null>;

/**
 * How long `fetchFragment` waits for the server, in milliseconds. The router
 * holds the navigation while it does; past this, the route is rendered here.
 */
const FETCH_TIMEOUT = 10_000;

/** Asks the server for the fragment: what `FRAGMENT_LOADER` does unless told otherwise. */
export const fetchFragment: FragmentLoader = async (url, signal, request) => {
  const ask = (body?: string): Promise<Response> =>
    fetch(fragmentUrl(url), {
      ...(body === undefined ? {} : { method: 'POST', body }),
      headers: {
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(FRAGMENT_BUILD === null ? {} : { [FRAGMENT_BUILD_HEADER]: FRAGMENT_BUILD }),
      },
      signal: withTimeout(signal, FETCH_TIMEOUT),
    });
  let response = await ask(request === undefined ? undefined : JSON.stringify(request));
  if (request !== undefined && (response.status === 413 || response.status === 405)) {
    // More than the server takes, or a server that takes nothing: it loads
    // what was sent itself.
    response = await ask();
  }
  return response.status === 200 ? ((await response.json()) as FragmentPayload) : null;
};

/** `signal`, aborting after `ms` as well, where the browser can combine the two. */
function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal | undefined {
  if (typeof AbortSignal.timeout !== 'function') {
    return signal;
  }
  const timeout = AbortSignal.timeout(ms);
  if (signal === undefined) {
    return timeout;
  }
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : signal;
}

/**
 * How fragments are fetched. The default asks the server each time; provide
 * another to answer from somewhere else, such as what a prefetch has already
 * brought in.
 */
export const FRAGMENT_LOADER = new InjectionToken<FragmentLoader>('FRAGMENT_LOADER', {
  providedIn: 'root',
  factory: () => fetchFragment,
});

/** What became of one navigation. */
export interface NavigationReport {
  /** The URL navigated to. */
  url: string;
  /** Whose markup is on the page: the server's fragment, or the browser's own render. */
  source: 'fragment' | 'client';
  /** For `client`: why no fragment was used. */
  reason?:
    | 'first navigation'
    | 'hydration is off'
    | 'templates not named'
    | 'route reused'
    | 'browser asked for'
    | 'no fragment'
    | 'not adopted';
  /**
   * Who said that the server or the browser renders the page: the navigation,
   * the route, the outlet, `platformRoutes()`, the app's providers, or nobody
   * (`default`). Not there when the navigation never got to that question.
   */
  decidedBy?: RenderOnSource;
  /** How long the fragment took to arrive, in milliseconds. */
  loadMs?: number;
  /** The size of the fragment's markup, in characters. */
  markupLength?: number;
}

/** A fragment whose data Angular now holds, about to be hydrated. */
export interface AdoptedFragment {
  /** The routed component's host element, as the server rendered it; not in the document yet. */
  host: HTMLElement;
  /** Call when the component has been created on `host`, or could not be. */
  settle(hydrated: boolean): void;
}

interface StagedFragment {
  navigation: number;
  url: string;
  payload: FragmentPayload;
  loadMs: number;
  decidedBy: RenderOnSource;
  /** Whether its HTTP answers are in the app's transfer state, to be taken out again. */
  held: boolean;
}

/** Reads what the root outlet's `renderOn` says now. */
type OutletChoice = () => RenderOnChoice | null | undefined;

/**
 * On the server, gives the page's templates ids a fragment rendered later has
 * too. NgStream's renderer does that for a page it streams; this is for one that
 * Angular renders itself, on request or when it prerenders.
 *
 * Angular gives them ids of its own when it serializes the page, right after the
 * application is stable. This hears of that first.
 *
 * Not a method, so that a browser bundle goes without it.
 */
function nameTemplatesOfPage(appRef: ApplicationRef): void {
  if (appRef.injector.get(SERVER_REQUEST_TRACKER, null) === null) {
    appRef.isStable.subscribe((stable) => {
      if (stable) {
        nameTemplates(appRef);
      }
    });
  }
}

/**
 * The app's half of the platform router.
 *
 * On a navigation that puts a new component in the root outlet, `prepare`
 * fetches that component from the server before the router activates it: it
 * runs as a resolver on a route around the application's own, so every route
 * gets it. `PlatformRouterOutlet` then asks for what was fetched, and `adopt` makes
 * the fragment part of what Angular hydrates from:
 *
 *  - the fragment's hydration data goes on the end of the application's own
 *    list, and the `ngh` attributes in the markup, which are positions in that
 *    list, are moved up by as much;
 *  - its `@defer` blocks get ids the page has not used, in the markup and in
 *    the data alike;
 *  - Angular's text markers are resolved. Angular does that once, for the
 *    whole document, when it bootstraps;
 *  - the rest of the fragment's transfer state, which is the HTTP responses
 *    the server rendered from, is in the application's by then: `prepare`
 *    puts it there as soon as the fragment has arrived, and the HTTP transfer
 *    cache answers again until the application is next stable. The routes'
 *    own resolvers and resources run after that resolver, and the component is
 *    created later still, so all three get their data without asking the
 *    network twice. A resource with an `id` finds its value there the same
 *    way;
 *  - the values of the resources of routes with `transferResources()` are
 *    handed to `ResourceTransfer`, which gives them to those resources as the
 *    router makes them.
 *
 * This is the list a streamed page's chunks already add to, so a fragment's
 * blocks can later be streamed into the same way.
 *
 * It carries no decorator: it is reached through `PLATFORM_ROUTER`, a
 * root-provided token.
 */
export class PlatformRouter {
  private readonly router = inject(Router);
  private readonly reuse = inject(RouteReuseStrategy);
  private readonly transferState = inject(TransferState);
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly document = inject(DOCUMENT);
  private readonly load = inject(FRAGMENT_LOADER);
  private readonly options = inject(PLATFORM_ROUTER_OPTIONS);
  private readonly transfer = inject(RESOURCE_TRANSFER);
  /** On the server: what the browser sent with its request for this fragment. */
  private readonly sent = inject(SENT_RESOURCES);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly eventContract: EventContractDetails | null = inject(ɵJSACTION_EVENT_CONTRACT, {
    optional: true,
  });
  private readonly transferCache =
    TRANSFER_CACHE_OPTIONS === undefined
      ? null
      : inject(TRANSFER_CACHE_OPTIONS, { optional: true });
  private readonly resourceCache =
    RESOURCE_CACHE_STATE === undefined ? null : inject(RESOURCE_CACHE_STATE, { optional: true });

  private staged: StagedFragment | null = null;
  /** Aborts the fetch of the navigation in progress. */
  private fetching: AbortController | null = null;
  /** How much of the hydration data has been looked through for counted template ids. */
  private viewsChecked = 0;
  private countedTemplates = false;
  private nextBlock = FIRST_FRAGMENT_BLOCK;
  /** Fragments whose answers are held: the transfer cache answers while there is one. */
  private holds = 0;
  /** Whether the transfer cache is on because of that, and not of Angular's accord. */
  private cacheKeptOn = false;
  /** The same for the cache of resources with an `id`. */
  private resourceCacheKeptOn = false;
  /** Transfer state a fragment brought, to drop once nothing can ask for it. */
  private readonly broughtState = new Set<string>();
  /** The root outlet's `renderOn`, while there is a root outlet. */
  private outletChoice: OutletChoice | null = null;
  /**
   * The lazy routes whose code the router has loaded, each with the navigation
   * it was loaded in: 0 for one loaded outside of any, by a preloader.
   */
  private readonly loadedIn = new WeakMap<Route, number>();

  private readonly lastReport = signal<NavigationReport | null>(null);
  /** What became of the latest navigation; null before the first one that is not the page load. */
  readonly last: Signal<NavigationReport | null> = this.lastReport.asReadonly();

  constructor() {
    if (typeof ngServerMode !== 'undefined' && ngServerMode) {
      nameTemplatesOfPage(this.appRef);
      // The values of route resources go where the HTTP answers go: into the
      // transfer state, of a page and of a fragment alike. Read when it is
      // written out, which is when the render is over.
      this.transferState.onSerialize(RESOURCES_STATE_KEY, () => {
        const resources = this.transfer.collect(this.router.routerState.snapshot.root, 'browser');
        return resources.length === 0 ? undefined : resources;
      });
    } else if (this.isBrowser) {
      // The router says so for `loadChildren` and for `loadComponent`, and for
      // what a preloading strategy loads as well.
      const events = this.router.events.subscribe((event) => {
        if (event instanceof RouteConfigLoadEnd) {
          this.loadedIn.set(event.route, this.router.currentNavigation()?.id ?? 0);
        } else if (
          event instanceof NavigationEnd ||
          event instanceof NavigationCancel ||
          event instanceof NavigationError
        ) {
          // The router has made the resources it was going to make.
          this.transfer.forget();
          if (this.staged?.navigation === event.id) {
            // Its navigation is over, and no outlet took the fragment.
            this.abandon();
          }
        }
      });
      inject(DestroyRef).onDestroy(() => events.unsubscribe());
    }
  }

  /**
   * The root outlet says here what its `renderOn` reads from, and takes it
   * back when it is destroyed.
   */
  outletRenderOn(choice: OutletChoice): () => void {
    this.outletChoice = choice;
    return () => {
      if (this.outletChoice === choice) {
        this.outletChoice = null;
      }
    };
  }

  /**
   * Fetches the fragment for the navigation in progress, if it needs one.
   * Resolves once it is here, or once it is clear there will be none.
   * `ofRoutes` is what `platformRoutes()` was told about who renders a page.
   */
  async prepare(state: RouterStateSnapshot, ofRoutes?: RenderOnChoice): Promise<boolean> {
    if (!this.isBrowser) {
      // A fragment is being rendered, or a page. For a fragment, the routes
      // that take values from the browser get what it sent.
      this.transfer.accept(state.root, this.sent, 'browser');
      return false;
    }
    this.abandon();
    this.transfer.forget();
    // Whatever was being fetched was for a navigation this one replaces.
    this.fetching?.abort();
    this.fetching = null;
    const navigation = this.router.currentNavigation();
    if (navigation === null) {
      return false;
    }

    const url = state.url;
    if (!this.router.navigated) {
      // The page's own markup is in the document, and Angular is hydrating it.
      // What its resources resolved to on the server came with it.
      this.transfer.accept(
        state.root,
        this.transferState.get(RESOURCES_STATE_KEY, undefined),
        'server',
      );
      return this.rendersItself(url, 'first navigation');
    }
    const views = this.transferState.get(NGH_DATA_KEY, null);
    if (views === null) {
      // The page was not rendered on the server, so Angular is not hydrating at all.
      return this.rendersItself(url, 'hydration is off');
    }
    if (this.hasCountedTemplates(views)) {
      // The server could not name the page's templates, so they go by other ids
      // than a fragment's and Angular would not find the fragment's views.
      return this.rendersItself(url, 'templates not named');
    }
    if (!this.changesPage(state.root, this.router.routerState.snapshot.root)) {
      return this.rendersItself(url, 'route reused');
    }
    const { where, decidedBy } = this.whoRenders(navigation.extras.info, state, ofRoutes, {
      url,
      route: lastPrimary(state.root),
      loaded: this.isLoaded(state.root, navigation.id),
    });
    if (where === 'browser') {
      return this.rendersItself(url, 'browser asked for', decidedBy);
    }

    // The router loads a lazy route's component after its resolvers, which is
    // after this. Asked for now, the code arrives while the fragment does.
    this.loadComponents(state.root);

    // What the routes that stay hold, for the server to start from.
    const held = this.transfer.collect(state.root, 'server', this.staysAsItIs(state.root));
    const fetching = new AbortController();
    this.fetching = fetching;
    const started = performance.now();
    let payload: FragmentPayload | null = null;
    try {
      payload = await this.load(
        url,
        fetching.signal,
        held.length === 0 ? undefined : { resources: held },
      );
    } catch (error) {
      if (!fetching.signal.aborted) {
        console.warn('[platform-router] no fragment, the route is rendered here', error);
      }
    }
    if (fetching.signal.aborted || this.router.currentNavigation()?.id !== navigation.id) {
      // Another navigation has taken over; what is staged and reported is its.
      return false;
    }
    this.fetching = null;
    if (payload === null || fromAnotherBuild(payload) || !sameUrl(payload.url, url)) {
      // The last of these: the server's router ended up somewhere else, after
      // a guard or a redirect that went another way there. Its component can
      // have the same selector as this one, and would hydrate as if it fitted.
      return this.rendersItself(url, 'no fragment', decidedBy);
    }

    this.staged = {
      navigation: navigation.id,
      url,
      payload,
      loadMs: performance.now() - started,
      decidedBy,
      held: true,
    };
    // Now, and not when the outlet takes the fragment: the router runs the
    // routes' own resolvers after this one, and their resources after those.
    this.hold(payload);
    this.transfer.accept(state.root, payload.state[RESOURCES_KEY], 'server');
    return true;
  }

  /**
   * Says of a route the navigation leads to whether the router keeps it, with
   * the parameters and the query it has now. What such a route's resources
   * hold is what they would load again; of any other, the resources are new or
   * about to load.
   */
  private staysAsItIs(future: ActivatedRouteSnapshot): (route: ActivatedRouteSnapshot) => boolean {
    const stays = new Set<ActivatedRouteSnapshot>();
    const visit = (next: ActivatedRouteSnapshot, now: ActivatedRouteSnapshot): void => {
      if (sameValues(next.params, now.params) && sameValues(next.queryParams, now.queryParams)) {
        stays.add(next);
      }
      for (const child of next.children) {
        const current = now.children.find(({ outlet }) => outlet === child.outlet);
        if (current !== undefined && this.reuse.shouldReuseRoute(child, current)) {
          visit(child, current);
        }
      }
    };
    visit(future, this.router.routerState.snapshot.root);
    return (route) => stays.has(route);
  }

  /** Gives up a fragment that was fetched and not taken, and what it brought. */
  private abandon(): void {
    const staged = this.staged;
    this.staged = null;
    if (staged?.held === true) {
      this.release();
    }
  }

  /**
   * Who renders the page: the first to answer of the navigation, the routes it
   * leads to from the last one up, the outlet, `platformRoutes()` and the
   * app's providers. The server, when none does.
   */
  private whoRenders(
    info: unknown,
    state: RouterStateSnapshot,
    ofRoutes: RenderOnChoice | undefined,
    navigation: RenderOnNavigation,
  ): { where: RenderOn; decidedBy: RenderOnSource } {
    const asked: Array<[RenderOnSource, RenderOnChoice | null | undefined]> = [
      ['navigation', renderOnOf(info)],
    ];
    for (const route of [...navigation.route.pathFromRoot].reverse()) {
      // The route's own, not what it inherited: each is asked in its turn.
      asked.push(['route', renderOnOf(route.routeConfig?.data)]);
    }
    asked.push(
      ['outlet', this.outletChoice?.()],
      ['routes', ofRoutes],
      ['app', this.options.renderOn],
    );

    for (const [decidedBy, choice] of asked) {
      const where = this.answerOf(choice, navigation);
      if (where !== null) {
        return { where, decidedBy };
      }
    }
    return { where: 'server', decidedBy: 'default' };
  }

  /** What a choice comes to for this navigation; null when it leaves it open. */
  private answerOf(
    choice: RenderOnChoice | null | undefined,
    navigation: RenderOnNavigation,
  ): RenderOn | null {
    let where: unknown = choice;
    if (typeof choice === 'function') {
      try {
        where = runInInjectionContext(this.injector, () => choice(navigation));
      } catch (error) {
        // A rule is not worth a failed navigation: the next in line decides.
        console.error('[platform-router] a renderOn rule threw, and is skipped', error);
        return null;
      }
    }
    return where === 'server' || where === 'browser' ? where : null;
  }

  /**
   * Whether the router had loaded every lazy route the navigation leads to
   * before it began. What this navigation loaded itself does not count: the
   * children of a `loadChildren` route are in by the time resolvers run.
   */
  private isLoaded(route: ActivatedRouteSnapshot, navigation: number): boolean {
    const config = route.routeConfig;
    if (config !== null && (config.loadComponent ?? config.loadChildren) !== undefined) {
      const loadedIn = this.loadedIn.get(config);
      if (loadedIn === undefined || loadedIn === navigation) {
        return false;
      }
    }
    return route.children.every((child) => this.isLoaded(child, navigation));
  }

  /** The fragment fetched for the navigation in progress, once. */
  take(): FragmentPayload | null {
    const staged = this.staged;
    return staged !== null && staged.navigation === this.router.currentNavigation()?.id
      ? staged.payload
      : null;
  }

  /**
   * Takes a fragment's data in and returns its host element for `component`
   * to be created on, or null when it cannot be used.
   */
  adopt(payload: FragmentPayload, component: Type<unknown>): AdoptedFragment | null {
    const staged = this.staged?.payload === payload ? this.staged : null;
    this.staged = null;
    let adopted: AdoptedFragment | null = null;
    try {
      adopted = this.takeIn(payload, component, staged);
      return adopted;
    } finally {
      // Not used after all: what it brought goes when nothing can ask for it any more.
      if (adopted === null && staged?.held === true) {
        this.release();
      }
    }
  }

  private takeIn(
    payload: FragmentPayload,
    component: Type<unknown>,
    staged: StagedFragment | null,
  ): AdoptedFragment | null {
    const report = (hydrated: boolean): void => {
      if (staged === null) {
        return;
      }
      this.lastReport.set(
        hydrated
          ? {
              url: staged.url,
              source: 'fragment',
              decidedBy: staged.decidedBy,
              loadMs: staged.loadMs,
              markupLength: payload.markup.length,
            }
          : {
              url: staged.url,
              source: 'client',
              reason: 'not adopted',
              decidedBy: staged.decidedBy,
              loadMs: staged.loadMs,
            },
      );
    };

    const views = this.transferState.get(NGH_DATA_KEY, null);
    const fragmentViews = (payload.state[NGH.dataKey] ?? []) as SerializedView[];
    const template = this.document.createElement('template');
    template.innerHTML = payload.markup;
    const host = template.content.firstElementChild;
    const selector = reflectComponentType(component)?.selector;
    if (
      views === null ||
      !(host instanceof HTMLElement) ||
      template.content.childNodes.length !== 1 ||
      selector === undefined ||
      // The server's router went somewhere this one did not.
      !host.matches(selector) ||
      // The server could not name one of its templates; the page may know it by another id.
      fragmentViews.some(namesCountedTemplate)
    ) {
      report(false);
      return null;
    }

    // Hydration data: onto the end of the application's list.
    const base = views.length;
    views.push(...fragmentViews);
    // A streamed page's runtime counts that list too, for the chunks still to come.
    const runtime = (globalThis as { __ngs?: StreamRuntimeCounter }).__ngs;
    if (runtime !== undefined) {
      runtime.n += fragmentViews.length;
    }

    // `@defer` blocks: ids of their own, wherever the fragment names one.
    const names = new Map<string, string>();
    const rename = (id: string): string => {
      let name = names.get(id);
      if (name === undefined) {
        name = `d${this.nextBlock++}`;
        names.set(id, name);
      }
      return name;
    };
    for (const view of fragmentViews) {
      renameBlocks(view, rename);
    }
    let blocks = this.transferState.get(NGH_DEFER_KEY, null);
    if (blocks === null) {
      blocks = {};
      this.transferState.set(NGH_DEFER_KEY, blocks);
    }
    const fragmentBlocks = (payload.state[NGH.deferKey] ?? {}) as Record<
      string,
      SerializedDeferBlock
    >;
    for (const [id, info] of Object.entries(fragmentBlocks)) {
      const parent = info[NGH.parentBlockId];
      if (typeof parent === 'string') {
        info[NGH.parentBlockId] = rename(parent);
      }
      blocks[rename(id)] = info;
    }

    this.rewriteMarkup(template.content, base, rename);

    this.addStyles(payload.styles ?? []);

    // Event replay, where it is still going: a click on a block that has not
    // hydrated yet makes Angular hydrate it and run the listener.
    const contract = this.eventContract?.instance;
    for (const type of payload.events) {
      contract?.addEvent(type);
    }

    // Before the component exists: it may ask for its data as it is created.
    // `prepare` has done it for a fragment it fetched.
    if (staged?.held !== true) {
      this.hold(payload);
    }

    return {
      host,
      settle: (hydrated) => {
        report(hydrated);
        this.release();
      },
    };
  }

  /**
   * Puts the fragment's stylesheets in `<head>`, except those that are there:
   * from the page, from a fragment before, or added by Angular when it created
   * the component. Angular adds its own when it creates a component it has no
   * stylesheet for; two of the same do no harm.
   */
  private addStyles(styles: string[]): void {
    if (styles.length === 0) {
      return;
    }
    const sheets = this.document.createElement('template');
    sheets.innerHTML = styles.join('');
    const have = new Set<string>();
    for (const sheet of this.document.querySelectorAll('style, link[rel="stylesheet"]')) {
      have.add(stylesheetKey(sheet));
    }
    for (const sheet of Array.from(sheets.content.children)) {
      const key = stylesheetKey(sheet);
      // Nothing but stylesheets is taken, whatever the payload says.
      if ((sheet.localName === 'style' || sheet.localName === 'link') && !have.has(key)) {
        have.add(key);
        this.document.head.appendChild(sheet);
      }
    }
  }

  private rendersItself(
    url: string,
    reason: NavigationReport['reason'],
    decidedBy?: RenderOnSource,
  ): false {
    this.lastReport.set({
      url,
      source: 'client',
      reason,
      ...(decidedBy === undefined ? {} : { decidedBy }),
    });
    return false;
  }

  /**
   * Whether the page's hydration data names a template by a counted id. The
   * list only grows, by the page's own chunks and by fragments, so each entry
   * is looked at once.
   */
  private hasCountedTemplates(views: SerializedView[]): boolean {
    for (; this.viewsChecked < views.length && !this.countedTemplates; this.viewsChecked++) {
      this.countedTemplates = namesCountedTemplate(views[this.viewsChecked]);
    }
    return this.countedTemplates;
  }

  /** Starts loading the lazy components the navigation leads to. */
  private loadComponents(route: ActivatedRouteSnapshot): void {
    const load = route.routeConfig?.loadComponent;
    if (load !== undefined) {
      try {
        // The router loads it again when it gets there, and is the one to
        // report a failure; by then the module is the one fetched here.
        void Promise.resolve(runInInjectionContext(this.injector, load)).catch(() => undefined);
      } catch {
        // As above.
      }
    }
    for (const child of route.children) {
      this.loadComponents(child);
    }
  }

  /**
   * Whether the navigation puts a component in the root outlet that is not
   * there now. If the router keeps the one that is there, there is nothing to
   * hydrate: the component takes the new parameters itself. Nor is there for a
   * page that was stored and is put back.
   */
  private changesPage(future: ActivatedRouteSnapshot, current: ActivatedRouteSnapshot): boolean {
    let next = primaryChild(future);
    let now = primaryChild(current);
    while (next !== null) {
      if (now === null || !this.reuse.shouldReuseRoute(next, now)) {
        return leadsToComponent(next) && !this.isStored(next);
      }
      if (hasComponent(next)) {
        return false;
      }
      next = primaryChild(next);
      now = primaryChild(now);
    }
    return false;
  }

  /** Whether a `RouteReuseStrategy` has kept the page the route leads to, and puts it back. */
  private isStored(route: ActivatedRouteSnapshot): boolean {
    for (let next: ActivatedRouteSnapshot | null = route; next !== null;) {
      if (this.reuse.shouldAttach(next)) {
        return true;
      }
      next = hasComponent(next) ? null : primaryChild(next);
    }
    return false;
  }

  /** Makes the fragment's markup say what its data now says. */
  private rewriteMarkup(content: DocumentFragment, base: number, rename: (id: string) => string) {
    const walker = this.document.createTreeWalker(
      content,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_COMMENT,
    );
    const comments: Comment[] = [];
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node.nodeType === Node.COMMENT_NODE) {
        comments.push(node as Comment);
        continue;
      }

      const element = node as Element;
      const positions = element.getAttribute(NGH.attribute);
      if (positions !== null) {
        element.setAttribute(
          NGH.attribute,
          positions
            .split('|')
            .map((part) => (part === '' ? part : String(Number(part) + base)))
            .join('|'),
        );
      }
      const block = element.getAttribute(NGH.blockAttribute);
      if (block !== null) {
        element.setAttribute(NGH.blockAttribute, rename(block));
      }
    }

    for (const comment of comments) {
      if (comment.data === EMPTY_TEXT_NODE) {
        // An empty text node, which HTML cannot say.
        comment.replaceWith(this.document.createTextNode(''));
      } else if (comment.data === TEXT_NODE_SEPARATOR) {
        // It kept two text nodes apart through parsing; they stay two without it.
        comment.remove();
      } else {
        const anchor = BLOCK_ANCHOR.exec(comment.data);
        if (anchor?.[1] !== undefined) {
          comment.data = `ngh=${rename(anchor[1])}`;
        }
      }
    }
  }

  /**
   * Puts what the fragment's render left in its transfer state, apart from
   * hydration data, into the application's: the responses to its HTTP
   * requests, mostly. Then turns Angular's HTTP transfer cache back on, so
   * whoever asks for one of them gets it from there and not from the network:
   * a resolver, a route's resource, the fragment's component. Angular turned
   * the cache off when the page was first stable.
   *
   * What was not here before is dropped again by `release`. A key the page
   * already had gets the fragment's value and stays: it is the page's own (the
   * application's config, say), or Angular's.
   */
  private hold(payload: FragmentPayload): void {
    for (const [key, value] of Object.entries(payload.state)) {
      if (key !== NGH.dataKey && key !== NGH.deferKey && key !== RESOURCES_KEY) {
        const stateKey = makeStateKey<unknown>(key);
        if (!this.transferState.hasKey(stateKey)) {
          this.broughtState.add(key);
        }
        this.transferState.set(stateKey, value);
      }
    }
    const cache = this.transferCache;
    if (cache !== null && !cache.isCacheActive) {
      cache.isCacheActive = true;
      this.cacheKeptOn = true;
    }
    // A resource with an `id` reads its value from the transfer state while
    // this is on, as it does when the page loads.
    const resourceCache = this.resourceCache;
    if (resourceCache !== null && !resourceCache.isActive) {
      resourceCache.isActive = true;
      this.resourceCacheKeptOn = true;
    }
    this.holds++;
  }

  /**
   * Turns it off again once the application is next stable, which is when the
   * navigation is over and the component has made the requests it starts
   * with, and drops the fragment's responses. The cache would otherwise answer
   * from them again the next time it is on, however old they are by then.
   * Once for every `hold`.
   */
  private release(): void {
    void this.appRef.whenStable().then(() => {
      if (--this.holds > 0) {
        return;
      }
      for (const key of this.broughtState) {
        this.transferState.remove(makeStateKey<unknown>(key));
      }
      this.broughtState.clear();
      const cache = this.transferCache;
      if (cache !== null && this.cacheKeptOn) {
        cache.isCacheActive = false;
        this.cacheKeptOn = false;
      }
      const resourceCache = this.resourceCache;
      if (resourceCache !== null && this.resourceCacheKeptOn) {
        resourceCache.isActive = false;
        this.resourceCacheKeptOn = false;
      }
    });
  }
}

/** The application's one `PlatformRouter`. */
export const PLATFORM_ROUTER = new InjectionToken<PlatformRouter>('PLATFORM_ROUTER', {
  providedIn: 'root',
  factory: () => new PlatformRouter(),
});

/** Whether a server of another build rendered it: its components are not this page's. */
function fromAnotherBuild(payload: FragmentPayload): boolean {
  return FRAGMENT_BUILD !== null && payload.build !== undefined && payload.build !== FRAGMENT_BUILD;
}

/** Whether the server's router and this one ended up on the same URL; a `#fragment` never reaches a server. */
function sameUrl(served: string, asked: string): boolean {
  const withoutHash = (url: string): string => url.split('#', 1)[0] ?? '';
  return withoutHash(served) === withoutHash(asked);
}

/** Whether two sets of parameters say the same. */
function sameValues(one: Record<string, unknown>, other: Record<string, unknown>): boolean {
  const keys = Object.keys(one);
  return (
    keys.length === Object.keys(other).length &&
    keys.every((key) => String(one[key]) === String(other[key]))
  );
}

/** What makes two stylesheets the same one: the URL of a `<link>`, the text of a `<style>`. */
function stylesheetKey(sheet: Element): string {
  return sheet.localName === 'link'
    ? `link ${sheet.getAttribute('href') ?? ''}`
    : `style ${sheet.textContent ?? ''}`;
}

function primaryChild(route: ActivatedRouteSnapshot | null): ActivatedRouteSnapshot | null {
  return route?.children.find((child) => child.outlet === PRIMARY_OUTLET) ?? null;
}

/** The last route in the primary outlet, from `route` down. */
function lastPrimary(route: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
  for (let last = route; ;) {
    const next = primaryChild(last);
    if (next === null) {
      return last;
    }
    last = next;
  }
}

/** A lazy component is not loaded yet when resolvers run; its route says it will be. */
function hasComponent(route: ActivatedRouteSnapshot): boolean {
  return route.component !== null || route.routeConfig?.loadComponent !== undefined;
}

function leadsToComponent(route: ActivatedRouteSnapshot | null): boolean {
  for (let next = route; next !== null; next = primaryChild(next)) {
    if (hasComponent(next)) {
      return true;
    }
  }
  return false;
}

/** Whether `view`, or a view in one of its containers, names a template by a counted id. */
function namesCountedTemplate(view: SerializedView | null | undefined): boolean {
  if (view === null || typeof view !== 'object') {
    return false;
  }
  const id = view[NGH.templateId];
  if (typeof id === 'string' && COUNTED_TEMPLATE.test(id)) {
    return true;
  }
  const templates = view[NGH.templates];
  if (templates !== null && typeof templates === 'object') {
    for (const name of Object.values(templates)) {
      if (typeof name === 'string' && COUNTED_TEMPLATE.test(name)) {
        return true;
      }
    }
  }
  const containers = view[NGH.containers];
  if (containers !== null && typeof containers === 'object') {
    for (const children of Object.values(containers)) {
      if (Array.isArray(children) && (children as SerializedView[]).some(namesCountedTemplate)) {
        return true;
      }
    }
  }
  return false;
}

/** Renames the block of every view under `view` that is a `@defer` block's. */
function renameBlocks(view: SerializedView, rename: (id: string) => string): void {
  const blockId = view[NGH.blockId];
  if (typeof blockId === 'string') {
    view[NGH.blockId] = rename(blockId);
  }

  const containers = view[NGH.containers];
  if (containers === null || typeof containers !== 'object') {
    return;
  }
  for (const views of Object.values(containers)) {
    if (Array.isArray(views)) {
      for (const child of views as SerializedView[]) {
        renameBlocks(child, rename);
      }
    }
  }
}
