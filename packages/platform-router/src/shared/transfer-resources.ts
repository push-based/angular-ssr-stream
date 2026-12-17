import { isPlatformBrowser } from '@angular/common';
import {
  InjectionToken,
  Injector,
  PLATFORM_ID,
  type ResourceSnapshot,
  inject,
  resource,
  resourceFromSnapshots,
  untracked,
} from '@angular/core';
import * as router from '@angular/router';
import type { ActivatedRouteSnapshot } from '@angular/router';
import type { TransferredResources } from './protocol';

/** Where the values of a route's resources may travel, and where they load. */
export interface TransferResourcesOptions {
  /**
   * Whether the values the server's render resolved travel in the fragment, so
   * the browser's resources start with them and do not load. Default: true.
   * With `loadOn: 'server'` they always do.
   */
  toBrowser?: boolean;
  /**
   * Whether the values the browser holds go along with the request for a
   * fragment, for a route that stays on the page, so the server's resources
   * start with them and do not load. Default: false.
   *
   * The server then renders from what a browser sent. Leave it off for a
   * resource the server decides by what somebody may see.
   */
  toServer?: boolean;
  /**
   * Where the route's resources load. Default: `'anywhere'`, which is on the
   * server when it renders the page and in the browser otherwise.
   *
   * With `'server'` the browser never runs the route's `resources` function.
   * It gets the values with the page or the fragment, and asks the server for
   * them when it has to: the browser renders the page, a parameter of the
   * route changes, or a resource is reloaded. The function can then use what
   * only a server has.
   */
  loadOn?: 'anywhere' | 'server';
}

/** A route's `resources` function. Angular's own type is not named: it is not there before 22.2. */
export type ResourcesFn = (context: never) => unknown;

/** As much of what the router gives a `resources` function as is read here. */
interface RouteContext {
  params: () => unknown;
  queryParams: () => unknown;
}

/** As much of a resource as is used here. */
interface ResourceLike {
  status?: () => unknown;
  value?: () => unknown;
  set?: (value: unknown) => void;
}

/** On the function `transferResources()` returns: where its values may go. */
const TRANSFER = Symbol('transferResources');

interface Marked {
  [TRANSFER]?: Required<TransferResourcesOptions>;
}

/**
 * Angular's `nonBlocking()`, where the router has it: from 22.2, which is as
 * long as routes have resources. Read off the module, so that an application
 * on an older Angular still builds.
 */
const markNonBlocking = (router as { nonBlocking?: <T extends object>(resource: T) => T })
  .nonBlocking;

/**
 * The property `nonBlocking()` sets to false on a resource. The router keeps
 * it under a symbol of its own, which is found by marking something.
 */
function nonBlockingMark(): symbol | undefined {
  return markNonBlocking === undefined
    ? undefined
    : Object.getOwnPropertySymbols(markNonBlocking({}))[0];
}

/**
 * Goes around a route's `resources` function, and lets the values of its
 * resources travel between the server and the browser:
 *
 * ```ts
 * {
 *   path: 'trail/:id',
 *   component: TrailPage,
 *   resources: transferResources((ctx) => ({
 *     trail: resource({ params: () => ctx.params()['id'], loader: loadTrail }),
 *   })),
 * }
 * ```
 *
 * When the server renders the page for a navigation, what its resources
 * resolved to comes with the fragment, and the browser's resources start with
 * that instead of loading. They load as ever once their `params` change, or on
 * `reload()`.
 *
 * With `loadOn: 'server'` they never load in the browser: it asks the server
 * for the values instead.
 *
 * Returns a function of the same type, to put where the one it was given would
 * go. Without the platform router in between, it does what that one does,
 * unless it has `loadOn: 'server'`, which needs it.
 */
export function transferResources<F extends ResourcesFn>(
  resources: F,
  options: TransferResourcesOptions = {},
): F {
  const loadOn = options.loadOn ?? 'anywhere';
  const wrapped = ((context: never) => {
    // The router calls this in the route's injector, as it does `resources`.
    const transfer = inject(RESOURCE_TRANSFER);
    if (loadOn === 'server' && isPlatformBrowser(inject(PLATFORM_ID))) {
      return transfer.standIns(wrapped, context as RouteContext);
    }
    const made = resources(context);
    return made instanceof Promise
      ? made.then((later: unknown) => transfer.made(wrapped, later))
      : transfer.made(wrapped, made);
  }) as F & Marked;
  wrapped[TRANSFER] = {
    toBrowser: (options.toBrowser ?? true) || loadOn === 'server',
    toServer: options.toServer ?? false,
    loadOn,
  };
  return wrapped;
}

/** A route with `transferResources()`, in a router state. */
interface TransferRoute {
  key: string;
  route: ActivatedRouteSnapshot;
  resources: ResourcesFn;
  options: Required<TransferResourcesOptions>;
}

/**
 * The routes with `transferResources()` that a router state holds, in the
 * order the router has them, parents first. Counted, so that two routes with
 * the same path are told apart; with the path, so that two ends that count
 * differently do not take one route for another.
 */
function transferRoutes(root: ActivatedRouteSnapshot): TransferRoute[] {
  const found: TransferRoute[] = [];
  const visit = (route: ActivatedRouteSnapshot): void => {
    const resources = (route.routeConfig as { resources?: ResourcesFn & Marked } | null)?.resources;
    const options = resources?.[TRANSFER];
    if (resources !== undefined && options !== undefined) {
      found.push({
        key: `${found.length}:${route.routeConfig?.path ?? ''}`,
        route,
        resources,
        options,
      });
    }
    for (const child of route.children) {
      visit(child);
    }
  };
  visit(root);
  return found;
}

/**
 * What the route with this `resources` function goes by on the wire, in a
 * router state; undefined when the state has no such route.
 */
export function transferKey(root: ActivatedRouteSnapshot, of: ResourcesFn): string | undefined {
  return transferRoutes(root).find(({ resources }) => resources === of)?.key;
}

/** Asks the server what the resources of a route with `loadOn: 'server'` hold. */
export type AskServer = (of: ResourcesFn) => Promise<TransferredResources>;

/**
 * Keeps the resources each `transferResources()` made, and the values the
 * other end sent for them.
 *
 * It carries no decorator: it is reached through `RESOURCE_TRANSFER`, a
 * root-provided token.
 */
export class ResourceTransfer {
  /** What each route's `resources` function returned when the router last ran it. */
  private readonly resources = new WeakMap<ResourcesFn, Record<string, unknown>>();
  /** What arrived for a route whose resources the router has not made yet. */
  private readonly waiting = new Map<ResourcesFn, TransferredResources>();
  /** The names that were given a value that arrived, by route. */
  private readonly given = new WeakMap<ResourcesFn, Set<string>>();
  /** In a browser with the platform router: how the server is asked for values. */
  private ask: AskServer | null = null;

  /** The browser's platform router says here how the server is asked for values. */
  askWith(ask: AskServer): void {
    this.ask = ask;
  }

  /**
   * A route's `resources` function has run. Its resources are given the values
   * that arrived for them, right away: a resource starts loading the next time
   * effects run, and one that has a value by then does not.
   */
  made<R>(of: ResourcesFn, result: R): R {
    const values = this.waiting.get(of)?.values;
    this.waiting.delete(of);
    this.given.delete(of);
    if (result === null || typeof result !== 'object') {
      // No resources is an answer too, for a browser that asks which there are.
      this.resources.set(of, {});
      return result;
    }
    const resources = result as Record<string, unknown>;
    this.resources.set(of, resources);
    if (values !== undefined) {
      const given = new Set<string>();
      for (const [name, value] of Object.entries(values)) {
        const resource = resources[name] as ResourceLike | null | undefined;
        // One that cannot be set, such as `resource.asReadonly()`, loads as ever.
        if (typeof resource?.set === 'function') {
          resource.set(value);
          given.add(name);
        }
      }
      this.given.set(of, given);
    }
    return result;
  }

  /**
   * In a browser, for a route with `loadOn: 'server'`: resources that stand in
   * for the ones the server makes. The route's `resources` function is not
   * run. They hold what came with the page or the fragment; when nothing did,
   * the server is asked first, which is also how their names get here, and the
   * router waits for that as it does for a `resources` function that is async.
   *
   * One request brings the values of all of them. It is made again when the
   * route's parameters or the query change, and when one of them is reloaded.
   */
  standIns(
    of: ResourcesFn,
    context: RouteContext,
  ): Record<string, unknown> | Promise<Record<string, unknown>> {
    const ask = this.ask;
    if (ask === null) {
      throw new Error(
        "[platform-router] transferResources() with loadOn: 'server' needs the routes to be in platformRoutes()",
      );
    }
    const injector = inject(Injector);
    const arrived = this.waiting.get(of);
    this.waiting.delete(of);
    this.given.delete(of);

    // An answer that was written while some were loading: a streamed page or
    // fragment does not wait for a resource that does not block. The server
    // is asked for those; the others keep the values they came with.
    const complete = (part: TransferredResources): Promise<TransferredResources> =>
      ask(of).then(
        (now) => filledIn(part, now),
        () => filledIn(part, undefined),
      );

    const make = (first: TransferredResources): Record<string, unknown> => {
      const source = resource<TransferredResources, string>({
        injector,
        // As text: the router hands out new objects for parameters that are the same.
        params: () => JSON.stringify([context.params(), context.queryParams()]),
        loader: () => {
          // A fragment that is on its way in has them for a route that stays.
          const came = this.waiting.get(of);
          this.waiting.delete(of);
          if (came === undefined) {
            return ask(of);
          }
          return isLoading(came) ? complete(came) : Promise.resolve(came);
        },
      });
      // Before effects run, so it does not load: see `made`.
      source.set(first);
      if (isLoading(first)) {
        // Asked for beside the resource, so that the ones that are here stay
        // as they are meanwhile. Dropped when the resource has moved on by then.
        void complete(first).then((entry) => {
          if (untracked(() => source.hasValue() && source.value() === first)) {
            source.set(entry);
          }
        });
      }

      const standIns: Record<string, unknown> = {};
      for (const name of first.names ?? Object.keys(first.values)) {
        const standIn = resourceFromSnapshots(() => snapshotOf(source.snapshot(), name));
        // What the router calls for `reload()`, and to try again after an error.
        (standIn as { reload?: () => boolean }).reload = () => source.reload();
        standIns[name] =
          first.nonBlocking?.includes(name) === true && markNonBlocking !== undefined
            ? markNonBlocking(standIn)
            : standIn;
      }
      this.resources.set(of, standIns);
      return standIns;
    };

    return arrived === undefined ? ask(of).then(make) : make(arrived);
  }

  /**
   * Takes in what the other end sent for the routes of `root`. `from` is where
   * it came from: a route only takes what it said it would.
   */
  accept(root: ActivatedRouteSnapshot, sent: unknown, from: 'server' | 'browser'): void {
    this.waiting.clear();
    if (!Array.isArray(sent) || sent.length === 0) {
      return;
    }
    const byKey = new Map<string, TransferredResources>();
    for (const entry of sent as ReadonlyArray<TransferredResources | null | undefined>) {
      if (
        typeof entry?.route === 'string' &&
        entry.values !== null &&
        typeof entry.values === 'object'
      ) {
        byKey.set(entry.route, entry);
      }
    }
    for (const { key, resources, options } of transferRoutes(root)) {
      const entry = byKey.get(key);
      if (
        (from === 'server' ? options.toBrowser : options.toServer) &&
        entry !== undefined &&
        // The same route twice in one state: the first one has them.
        !this.waiting.has(resources)
      ) {
        this.waiting.set(resources, entry);
      }
    }
  }

  /** Drops values that arrived for a route the router did not make after all. */
  forget(): void {
    this.waiting.clear();
  }

  /**
   * The values to send to the other end for the routes of `root`: of the
   * resources that have one, and whose value can be written as JSON. `route`
   * says for each route whether its values go; `to` is where they go.
   */
  collect(
    root: ActivatedRouteSnapshot,
    to: 'server' | 'browser',
    route: (route: ActivatedRouteSnapshot) => boolean = () => true,
  ): TransferredResources[] {
    const collected: TransferredResources[] = [];
    for (const { key, route: snapshot, resources: of, options } of transferRoutes(root)) {
      const resources = this.resources.get(of);
      if (
        resources === undefined ||
        !(to === 'browser' ? options.toBrowser : options.toServer) ||
        !route(snapshot)
      ) {
        continue;
      }
      if (to === 'browser' && options.loadOn === 'server') {
        // The browser makes its resources from this, so it gets all of them.
        collected.push(loadedOnServer(key, resources));
        continue;
      }
      const given = this.given.get(of);
      const values: Record<string, unknown> = {};
      let some = false;
      for (const [name, resource] of Object.entries(resources)) {
        // What the browser sent for this render is not sent back to it.
        if (
          !(to === 'browser' && given?.has(name) === true) &&
          hasJsonValue(resource as ResourceLike | null)
        ) {
          values[name] = (resource as { value: () => unknown }).value();
          some = true;
        }
      }
      if (some) {
        collected.push({ route: key, values });
      }
    }
    return collected;
  }

  /**
   * On the server: what the resources of the routes with `loadOn: 'server'`
   * hold, for a browser that asked for values only.
   */
  collectLoadedOnServer(root: ActivatedRouteSnapshot): TransferredResources[] {
    const collected: TransferredResources[] = [];
    for (const { key, resources: of, options } of transferRoutes(root)) {
      const resources = this.resources.get(of);
      if (resources !== undefined && options.loadOn === 'server') {
        collected.push(loadedOnServer(key, resources));
      }
    }
    return collected;
  }
}

const isLoading = (entry: TransferredResources): boolean => (entry.loading ?? []).length > 0;

/**
 * `part` with what `now`, a later answer, has for the resources that were
 * loading in it. One that is not settled there either counts as failed.
 */
function filledIn(
  part: TransferredResources,
  now: TransferredResources | undefined,
): TransferredResources {
  const values = { ...part.values };
  const failed = [...(part.failed ?? [])];
  for (const name of part.loading ?? []) {
    if (now !== undefined && Object.hasOwn(now.values, name)) {
      values[name] = now.values[name];
    } else if (
      now === undefined ||
      now.names?.includes(name) !== true ||
      now.failed?.includes(name) === true ||
      now.loading?.includes(name) === true
    ) {
      failed.push(name);
    }
  }
  return {
    route: part.route,
    values,
    ...(part.names === undefined ? {} : { names: part.names }),
    ...(failed.length === 0 ? {} : { failed }),
    ...(part.nonBlocking === undefined ? {} : { nonBlocking: part.nonBlocking }),
  };
}

/** Everything a browser needs to stand in for the resources of one route. */
function loadedOnServer(key: string, resources: Record<string, unknown>): TransferredResources {
  const values: Record<string, unknown> = {};
  const failed: string[] = [];
  const loading: string[] = [];
  const nonBlocking: string[] = [];
  const mark = nonBlockingMark();
  for (const [name, made] of Object.entries(resources)) {
    const resource = made as (ResourceLike & Record<symbol, unknown>) | null;
    if (mark !== undefined && resource?.[mark] === false) {
      nonBlocking.push(name);
    }
    let status: unknown;
    let value: unknown;
    try {
      status = resource?.status?.();
      // In error, reading the value throws.
      value = status === 'error' ? undefined : resource?.value?.();
    } catch {
      status = 'error';
    }
    if (status === 'loading' || status === 'reloading') {
      loading.push(name);
    } else if (status !== 'resolved' && status !== 'local' && status !== 'idle') {
      failed.push(name);
    } else if (value !== undefined) {
      if (hasJson(value)) {
        values[name] = value;
      } else {
        failed.push(name);
      }
    }
  }
  return {
    route: key,
    values,
    names: Object.keys(resources),
    ...(failed.length === 0 ? {} : { failed }),
    ...(loading.length === 0 ? {} : { loading }),
    ...(nonBlocking.length === 0 ? {} : { nonBlocking }),
  };
}

/**
 * What a stand-in shows of the one answer that holds the values of all the
 * resources of its route.
 */
function snapshotOf(
  all: ResourceSnapshot<TransferredResources | undefined>,
  name: string,
): ResourceSnapshot<unknown> {
  if (all.status === 'error') {
    return all;
  }
  const entry = all.value;
  if (entry === undefined) {
    return { status: all.status, value: undefined };
  }
  if (entry.loading?.includes(name) === true) {
    return { status: 'loading', value: undefined };
  }
  if (entry.failed?.includes(name) === true) {
    // What went wrong stays on the server, where it is logged or handled.
    return { status: 'error', error: new Error(`[platform-router] the server has no "${name}"`) };
  }
  // It was set here, and loaded there: to the application it is a loaded value.
  return { status: all.status === 'local' ? 'resolved' : all.status, value: entry.values[name] };
}

/** Whether a resource has loaded, or was set, and its value survives `JSON.stringify`. */
function hasJsonValue(resource: ResourceLike | null | undefined): boolean {
  try {
    const status = resource?.status?.();
    if ((status !== 'resolved' && status !== 'local') || typeof resource?.value !== 'function') {
      return false;
    }
    return hasJson(resource.value());
  } catch {
    return false;
  }
}

/** `undefined`, a function and a symbol have no JSON; a cycle and a BigInt throw. */
function hasJson(value: unknown): boolean {
  try {
    return JSON.stringify(value) !== undefined;
  } catch {
    return false;
  }
}

/** The application's one `ResourceTransfer`. */
export const RESOURCE_TRANSFER = new InjectionToken<ResourceTransfer>('RESOURCE_TRANSFER', {
  providedIn: 'root',
  factory: () => new ResourceTransfer(),
});

/**
 * What the browser sent with the request for the fragment that is being
 * rendered; `renderFragment` provides it. Null in a browser, and for a page.
 */
export const SENT_RESOURCES = new InjectionToken<readonly TransferredResources[] | null>(
  'SENT_RESOURCES',
  { providedIn: 'root', factory: () => null },
);
