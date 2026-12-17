/**
 * The wire contract between the fragment handler on the server and the
 * fragment client in the app bundle.
 */

import type { StreamChunk } from '@push-based/ngstream-core';

/** Where fragments are served: the page's own URL, behind this prefix. */
export const FRAGMENT_PREFIX = '/_fragment';

/**
 * The request header a browser names its build in, so a server of another
 * build can decline before it renders anything.
 */
export const FRAGMENT_BUILD_HEADER = 'x-fragment-build';

/**
 * The `Content-Type` of a fragment that is sent in parts: one JSON value per
 * line, the fragment first and a `FragmentChunk` for each part after it. A
 * fragment that is whole when it is sent is `application/json`.
 */
export const FRAGMENT_STREAM_TYPE = 'application/x-ndjson';

/**
 * The request header a browser asks with for less than a fragment. With
 * `resources`: the values of the route resources that load on the server only,
 * and no markup; the answer is a `ResourcesPayload`.
 */
export const FRAGMENT_ONLY_HEADER = 'x-fragment-only';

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
  /**
   * Only on a fragment that is sent in parts: the requests its server was
   * still making when the markup was taken. The `@defer` blocks that wait for
   * them hold what they show meanwhile, and follow as `chunks`. The browser
   * holds its own request for each back until the server's has been answered.
   */
  pending?: string[];
  /**
   * The parts that follow, in the order the server rendered them. Not on the
   * wire as a field: the server's handler writes each on a line of its own,
   * and the browser's loader reads them off the response as they arrive. It
   * can be read once.
   */
  chunks?: AsyncIterable<FragmentChunk>;
}

/**
 * One part of a fragment after the first: the `@defer` blocks the server
 * rendered again when a request was answered. It is the chunk a streamed page
 * is sent, with the markup next to it and not in the document.
 */
export interface FragmentChunk {
  /**
   * The blocks that changed, by the ids the fragment's markup gave them, with
   * their hydration data, the responses they were rendered from, and the
   * requests still to come. `done` on the last one.
   */
  chunk: StreamChunk;
  /** The new markup of each block in `chunk`, by the block's id. */
  markup: Record<string, string>;
  /** Stylesheets of components that are new to the page with this part; see `FragmentPayload.styles`. */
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
  /**
   * For a route with `loadOn: 'server'`: the names of all its resources. The
   * browser does not run the route's `resources` function, so this is how it
   * knows them. One that is not in `values` and not in `failed` has no value.
   */
  names?: string[];
  /** Of `names`: those the server could not load, or whose value has no JSON. */
  failed?: string[];
  /**
   * Of `names`: those that were still loading when this was written, as a
   * resource that does not block can be in the first part of a streamed page
   * or fragment. The browser asks for them.
   */
  loading?: string[];
  /** Of `names`: those the route marked with `nonBlocking()`. */
  nonBlocking?: string[];
}

/**
 * What the server answers a request for values only: what the resources of the
 * routes with `loadOn: 'server'` hold at a URL.
 */
export interface ResourcesPayload {
  /** The URL the server's router ended up on: path and query. */
  url: string;
  /** One entry for each route with `loadOn: 'server'` that the URL leads to. */
  resources: TransferredResources[];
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
