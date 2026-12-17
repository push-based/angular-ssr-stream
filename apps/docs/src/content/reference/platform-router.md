```bash
npm install @push-based/ngstream-platform-router@next
```

It brings [`@push-based/ngstream-core`](core.md) with it, and needs Angular 21.2.13
or later, or 22. It needs none of this project's adapters.

> [!WARNING]
> Experimental: this API may change. New here? Start with
> [What it does](../platform-router/overview.md) and
> [Setting it up](../platform-router/setup.md).

## In the browser

From `@push-based/ngstream-platform-router`:

| API                                                            | Description                                                          | Where it goes                           |
| -------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------- |
| [`platformRoutes()`](../api/platform-routes.md)                | Wraps the routes, so that a navigation can be rendered by the server | `provideRouter()`, in the app config    |
| [`PlatformRouterOutlet`](../api/platform-router-outlet.md)     | Marks where pages are shown                                          | The root component's template           |
| [`providePlatformRouter()`](../api/provide-platform-router.md) | Configures it for the app: who renders a page by default             | The app config's providers              |
| [`renderOn()`](../api/render-on.md)                            | Says who renders a route's page, or one navigation's                 | A route's `data`, a navigation's `info` |
| [`RenderOnLink`](../api/render-on-link.md)                     | Says who renders the page a link leads to                            | On a `routerLink`                       |
| [`RenderOnRule`](../api/render-on-rule.md)                     | A function that decides who renders, for each navigation             | Wherever `renderOn` takes a value       |
| [`serverUntilLoaded`](../api/server-until-loaded.md)           | A rule: the server, until the browser has the route's code           | Wherever `renderOn` takes a value       |
| [`transferResources()`](../api/transfer-resources.md)          | Sends the values of a route's resources between server and browser   | A route's `resources`                   |
| [`RESOURCES_LOADER`](../api/resources-loader.md)               | Replaces how the values of server-only resources are fetched         | The app config's providers              |
| [`PLATFORM_ROUTER`](../api/platform-router.md)                 | Tells what became of the latest navigation                           | `inject()`, anywhere                    |
| [`FRAGMENT_LOADER`](../api/fragment-loader.md)                 | Replaces how fragments are fetched                                   | The app config's providers              |
| [`fetchFragmentFromPage`](../api/fetch-fragment-from-page.md)  | A loader that takes a fragment out of the page's own HTML            | The value of `FRAGMENT_LOADER`          |

## On the server

From `@push-based/ngstream-platform-router/server`:

| API                                                                         | Description                                          | Where it goes                                       |
| --------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------- |
| [`createPlatformRouterHandler()`](../api/create-platform-router-handler.md) | Answers the browser's requests for fragments         | The server entry, in front of what renders pages    |
| [`renderFragment()`](../api/render-fragment.md)                             | Renders one fragment                                 | A handler of your own                               |
| [`acceptsFragmentParts()`](../api/render-fragment.md#the-two-helpers)       | Says whether a request can read a fragment in parts  | The same, as `renderFragment()`'s `stream`          |
| [`fragmentResponse()`](../api/render-fragment.md#the-two-helpers)           | Makes the response for a fragment, whole or in parts | The same, for what `renderFragment()` resolved with |
| [`loadRouteResources()`](../api/load-route-resources.md)                    | Loads a URL's server-only route resources            | A handler of your own                               |

## In the build

From `@push-based/ngstream-platform-router/vite`:

| API                                                        | Description                          | Where it goes    |
| ---------------------------------------------------------- | ------------------------------------ | ---------------- |
| [`platformRouterBuild()`](../api/platform-router-build.md) | Gives both bundles the same build id | `vite.config.ts` |

## The wire format

```ts
const FRAGMENT_PREFIX = '/_fragment';
const FRAGMENT_BUILD_HEADER = 'x-fragment-build';
const FRAGMENT_ONLY_HEADER = 'x-fragment-only';
const FRAGMENT_BUILD: string | null;
const FRAGMENT_STREAM_TYPE = 'application/x-ndjson';

function fragmentUrl(url: string): string;

interface FragmentPayload {
  /** The URL the server's router ended up on: path and query. */
  url: string;
  /** The build of the server that rendered it. */
  build?: string;
  /** The routed component's host element and everything in it. */
  markup: string;
  /** The render's transfer state: hydration data, HTTP responses, resources' values. */
  state: Record<string, unknown>;
  /** Event types the markup listens for, for event replay. */
  events: string[];
  /** The stylesheets of the components in the markup. */
  styles?: string[];
  /** In parts only: the requests the server was still making, as `METHOD url`. */
  pending?: string[];
  /** In parts only, and not sent as a field: the parts that follow. Read once. */
  chunks?: AsyncIterable<FragmentChunk>;
}

interface FragmentChunk {
  /** The blocks that changed, their hydration data, the responses, what is pending. */
  chunk: StreamChunk;
  /** The new markup of each block in `chunk`, by the block's id. */
  markup: Record<string, string>;
  /** Stylesheets of components that are new to the page with this part. */
  styles?: string[];
}

const RESOURCES_KEY = '__ngsResources__';

interface TransferredResources {
  /** Which route: its place among the routes with transferResources(), and its path. */
  route: string;
  /** The resources' values by name, as JSON. */
  values: Record<string, unknown>;
  /** For a route with loadOn: 'server': the names of all its resources. */
  names?: string[];
  /** Of those: the ones the server could not load, or whose value has no JSON. */
  failed?: string[];
  /** Of those: the ones still loading when a page or a fragment in parts was written. */
  loading?: string[];
  /** Of those: the ones the route marked with nonBlocking(). */
  nonBlocking?: string[];
}

interface ResourcesPayload {
  /** The URL the server's router ended up on: path and query. */
  url: string;
  /** One entry for each route with loadOn: 'server' that the URL leads to. */
  resources: TransferredResources[];
}

interface FragmentRequest {
  /** What the browser holds for the routes that stay on the page and send theirs. */
  resources?: TransferredResources[];
}
```

`FragmentPayload` is what the server sends, as JSON. A fragment that is whole is
one JSON value, `application/json`. One that
[comes in parts](../platform-router/streaming.md) is `FRAGMENT_STREAM_TYPE`: a line
of JSON for each part, the `FragmentPayload` first and a `FragmentChunk` for each
time a request was answered. `StreamChunk` is
[the chunk of a streamed page](../concepts/internals.md#the-wire-format), from
`@push-based/ngstream-core`. The server sends parts only to a request whose
`Accept` header names `FRAGMENT_STREAM_TYPE`.

`fragmentUrl(url)` is where a
page URL's fragment is served: `fragmentUrl('/trail/3')` is
`/_fragment/trail/3`. `FRAGMENT_BUILD` is the id the code was built with, `null`
without the plugin, and `FRAGMENT_BUILD_HEADER` the request header it's sent in.
All but `fragmentUrl()` are exported by both the browser and the server entry
point; `fragmentUrl()` by the browser's.

The values of route resources with
[`transferResources()`](../api/transfer-resources.md) are in `state` under
`RESOURCES_KEY`, as a list of `TransferredResources`; a page's transfer state has
them under the same key. `FragmentRequest` is what a browser sends when it has
values for the server: the JSON body of a `POST`. A request without is a `GET`.

A request with the header `FRAGMENT_ONLY_HEADER: resources` asks for values and
no markup, and is answered with a `ResourcesPayload`. A route with
[`loadOn: 'server'`](../platform-router/data.md#load-on-the-server-only) has
`names` in its entry, in a fragment and a page as well: the browser does not run
that route's `resources` function, and makes its resources from the names.
