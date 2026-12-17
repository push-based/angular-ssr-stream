/**
 * The wire contract between the fragment handler on the server and the
 * fragment client in the app bundle.
 */

/** Where fragments are served: the page's own URL, behind this prefix. */
export const FRAGMENT_PREFIX = '/_fragment';

/**
 * The request header a browser names its build in, so a server of another
 * build can decline before it renders anything.
 */
export const FRAGMENT_BUILD_HEADER = 'x-fragment-build';

/** What `platformRouterBuild()` from `@push-based/ngstream-platform-router/vite` compiles in. */
declare const __PLATFORM_ROUTER_BUILD__: string | undefined;

/**
 * The id of the build this code is part of, the same in the browser bundle and
 * the server bundle of one build; null when the app's Vite config does not have
 * `platformRouterBuild()`, and nothing is compared then.
 *
 * A fragment only fits a page of the same build: after a deployment, a tab
 * that was open before still runs the old components, and markup the new
 * server renders is not theirs to hydrate.
 */
export const FRAGMENT_BUILD: string | null =
  typeof __PLATFORM_ROUTER_BUILD__ === 'string' ? __PLATFORM_ROUTER_BUILD__ : null;

/** One routed component, rendered on the server without the page around it. */
export interface FragmentPayload {
  /** The URL the server's router ended up on: path and query. */
  url: string;
  /** The build of the server that rendered it; see `FRAGMENT_BUILD`. */
  build?: string;
  /** The routed component's host element and everything in it. */
  markup: string;
  /**
   * The render's transfer state. Hydration data is in it under Angular's own
   * keys, numbered from zero; the rest is what the render put there, which is
   * mostly the HTTP responses it got. Under `RESOURCES_KEY`: what the
   * resources of the routes with `transferResources()` resolved to, as a list
   * of `TransferredResources`.
   */
  state: Record<string, unknown>;
  /** Event types the markup listens for, for event replay. */
  events: string[];
  /**
   * The stylesheets of the components in the markup, as Angular's server
   * renderer put them in `<head>`: `<style>` elements, or `<link>` elements in
   * dev. The browser adds the ones it does not have. A component inside a
   * `@defer` block is created when the block hydrates, which can be a chunk
   * load after its markup is on screen; without these it would be unstyled
   * until then.
   */
  styles?: string[];
}

/**
 * Where the values of route resources are in a transfer state: a page's, and a
 * fragment's. The browser's resources start with them.
 */
export const RESOURCES_KEY = '__ngsResources__';

/** The values of one route's resources, as they travel. */
export interface TransferredResources {
  /**
   * Which route: its place among the routes with `transferResources()` that
   * the URL leads to, and its `path`. Both ends have to agree on it.
   */
  route: string;
  /** The resources' values by name, as JSON. */
  values: Record<string, unknown>;
}

/**
 * What a browser sends along when it asks for a fragment: the body of a
 * `POST`. A request with nothing to send is a `GET`.
 */
export interface FragmentRequest {
  /** What the browser holds for the routes that stay on the page and send theirs. */
  resources?: TransferredResources[];
}

/** Keys Angular uses in transfer state, in a serialized view and in markup. */
export const NGH = {
  dataKey: '__nghData__',
  deferKey: '__nghDeferData__',
  /** On an element: which entries of the hydration data are its own. */
  attribute: 'ngh',
  /** On an element with listeners: the `@defer` block it is in. */
  blockAttribute: 'ngb',
  containers: 'c',
  /** In a view: the ids of the templates declared in it, by slot. */
  templates: 't',
  /** In a view inside a container: the id of the template it was made from. */
  templateId: 'i',
  blockId: 'di',
  parentBlockId: 'p',
} as const;

/** The fragment URL for a page URL (path and query, as the router has it). */
export function fragmentUrl(url: string): string {
  return FRAGMENT_PREFIX + (url.startsWith('/') ? url : `/${url}`);
}
