import { InjectionToken, inject } from '@angular/core';
import type { ActivatedRouteSnapshot } from '@angular/router';
import type { TransferredResources } from './protocol';

/** Where the values of a route's resources may travel. */
export interface TransferResourcesOptions {
  /**
   * Whether the values the server's render resolved travel in the fragment, so
   * the browser's resources start with them and do not load. Default: true.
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
}

/** A route's `resources` function. Angular's own type is not named: it is not there before 22.2. */
type ResourcesFn = (context: never) => unknown;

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
 * Returns a function of the same type, to put where the one it was given would
 * go. Without the platform router in between, it does what that one does.
 */
export function transferResources<F extends ResourcesFn>(
  resources: F,
  options: TransferResourcesOptions = {},
): F {
  const wrapped = ((context: never) => {
    // The router calls this in the route's injector, as it does `resources`.
    const transfer = inject(RESOURCE_TRANSFER);
    const made = resources(context);
    return made instanceof Promise
      ? made.then((later: unknown) => transfer.made(wrapped, later))
      : transfer.made(wrapped, made);
  }) as F & Marked;
  wrapped[TRANSFER] = {
    toBrowser: options.toBrowser ?? true,
    toServer: options.toServer ?? false,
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
 * Keeps the resources each `transferResources()` made, and the values the
 * other end sent for them.
 *
 * It carries no decorator: it is reached through `RESOURCE_TRANSFER`, a
 * root-provided token.
 */
export class ResourceTransfer {
  /** What each route's `resources` function returned when the router last ran it. */
  private readonly resources = new WeakMap<ResourcesFn, Record<string, unknown>>();
  /** Values that arrived for a route whose resources the router has not made yet. */
  private readonly waiting = new Map<ResourcesFn, Record<string, unknown>>();
  /** The names that were given a value that arrived, by route. */
  private readonly given = new WeakMap<ResourcesFn, Set<string>>();

  /**
   * A route's `resources` function has run. Its resources are given the values
   * that arrived for them, right away: a resource starts loading the next time
   * effects run, and one that has a value by then does not.
   */
  made<R>(of: ResourcesFn, result: R): R {
    const values = this.waiting.get(of);
    this.waiting.delete(of);
    this.given.delete(of);
    if (result === null || typeof result !== 'object') {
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
   * Takes in what the other end sent for the routes of `root`. `from` is where
   * it came from: a route only takes what it said it would.
   */
  accept(root: ActivatedRouteSnapshot, sent: unknown, from: 'server' | 'browser'): void {
    this.waiting.clear();
    if (!Array.isArray(sent) || sent.length === 0) {
      return;
    }
    const byKey = new Map<string, unknown>();
    for (const entry of sent as ReadonlyArray<TransferredResources | null | undefined>) {
      if (typeof entry?.route === 'string') {
        byKey.set(entry.route, entry.values);
      }
    }
    for (const { key, resources, options } of transferRoutes(root)) {
      const values = byKey.get(key);
      if (
        (from === 'server' ? options.toBrowser : options.toServer) &&
        values !== null &&
        typeof values === 'object' &&
        // The same route twice in one state: the first one has them.
        !this.waiting.has(resources)
      ) {
        this.waiting.set(resources, values as Record<string, unknown>);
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
}

/** Whether a resource has loaded, or was set, and its value survives `JSON.stringify`. */
function hasJsonValue(resource: ResourceLike | null | undefined): boolean {
  try {
    const status = resource?.status?.();
    if ((status !== 'resolved' && status !== 'local') || typeof resource?.value !== 'function') {
      return false;
    }
    // `undefined`, a function and a symbol have no JSON; a cycle and a BigInt throw.
    return JSON.stringify(resource.value()) !== undefined;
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
