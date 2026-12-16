```bash
npm install @push-based/angular-ssr-stream-core@next @push-based/angular-ssr-stream-fragments@next
```

Three entry points: `@push-based/angular-ssr-stream-fragments` for the browser,
`@push-based/angular-ssr-stream-fragments/server` for the server entry, and
`@push-based/angular-ssr-stream-fragments/vite` for the Vite config. It depends
on [`@push-based/angular-ssr-stream-core`](core.md), and needs Angular 21.2.13 or
later, or 22.

> [!WARNING]
> Experimental: this API may change. [What a fragment is](../fragments/overview.md)
> explains the feature, [Setting it up](../fragments/setup.md) has the setup, and
> [Fallbacks and limits](../fragments/limits.md) what does not work yet.

## Browser

### `fragmentRoutes()`

```ts
function fragmentRoutes(routes: Routes, options?: FragmentRoutesOptions): Routes;

interface FragmentRoutesOptions {
  /** Who renders the next page when the navigation doesn't say. Default: 'server'. */
  renderOn?: RenderOn;
}

type RenderOn = 'server' | 'browser';
```

The app's routes under one route with no path and no component, so URLs and
outlets stay what they were. Its resolver runs on every navigation and fetches
the fragment, if the navigation is to have one.

### `RenderOnLink`

The directive behind `renderOn` on a `routerLink`. Import it next to
`RouterLink`: without it, `renderOn="browser"` is an attribute that does
nothing. Bind it to switch, `[renderOn]="mode()"`; `null` and `undefined` leave
the choice to the app's default.

The choice travels in the link's `info`, next to what you bind to `[info]`
yourself. That has to be an object then: with any other value, `renderOn` is
ignored and a warning is logged.

### `renderOn()`

```ts
function renderOn(where: RenderOn): object;
```

The same choice as `info` for `router.navigate()` and `navigateByUrl()`. Spread
it to send `info` of your own along: `{ ...renderOn('browser'), from: 'menu' }`.

### `FragmentOutlet`

The directive behind `<fragment-outlet />`: a root outlet on the router's own
`RouterOutletContract`. Without a fragment, it creates the component the way
`<router-outlet />` does.

### `FRAGMENT_CLIENT`

```ts
const FRAGMENT_CLIENT: InjectionToken<FragmentClient>;

/** What FRAGMENT_CLIENT's last() returns. */
interface FragmentReport {
  url: string;
  /** Whose markup is on the page. */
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
  /** How long the fragment took to arrive, in milliseconds. */
  loadMs?: number;
  /** The size of the fragment's markup, in characters. */
  markupLength?: number;
}
```

`inject(FRAGMENT_CLIENT).last()` is a signal that says what became of the latest
navigation, and `null` until the first one has been looked at. What each reason
means is under
[When the browser renders instead](../fragments/limits.md#when-the-browser-renders-instead).
The client's other methods are for the resolver and the outlet.

### `FRAGMENT_LOADER`

```ts
const FRAGMENT_LOADER: InjectionToken<FragmentLoader>;
const fetchFragment: FragmentLoader;

type FragmentLoader = (url: string, signal?: AbortSignal) => Promise<FragmentPayload | null>;
```

How a fragment is fetched. `fetchFragment` is the default, and asks the server
each time. Provide another to answer from a prefetch or a cache, or return
`null` to have the browser render the route.

## Server

### `createFragmentHandler()`

```ts
function createFragmentHandler(
  options: FragmentHandlerOptions,
): (request: Request) => Promise<Response> | null;

interface FragmentHandlerOptions {
  /** The server ApplicationConfig the page is rendered with. */
  config: ApplicationConfig;
  /** Hostnames the app may be served from. Any other host gets a 403. */
  allowedHosts: readonly string[];
  /** How long one render may take, in milliseconds. Default: 10 000. */
  timeoutMs?: number;
}
```

Returns `null` for a request that isn't under `/_fragment`, so the page handler
can take it. A fragment is sent with `Cache-Control: no-store`: it's as personal
as the page it's part of. A URL without a component gets a `404`, a browser of
another build a `204`, and a failed render a `500`; in all three the browser
renders the route itself. A host that is not in `allowedHosts` gets a `403`, and
any method but `GET` a `405`.

### `renderFragment()`

```ts
function renderFragment(options: RenderFragmentOptions): Promise<FragmentPayload | null>;

interface RenderFragmentOptions {
  config: ApplicationConfig;
  /** The page's URL, absolute. */
  url: string;
  /** Providers for the platform injector, such as request-scoped tokens. */
  platformProviders?: StaticProvider[];
  /** How long the render may take, in milliseconds. Default: 10 000. */
  timeoutMs?: number;
}
```

What `createFragmentHandler()` calls: one URL's fragment, or `null` when the URL
leads to no component. Call it yourself to pass the request on to the app.

## Vite

### `fragmentsBuild()`

```ts
function fragmentsBuild(): Plugin;
```

The Vite plugin that compiles one id into the browser bundle and the server
bundle. The browser names its build with each fragment request, and a server of
another build answers that it has none. The id is made up for each build; set
the environment variable `FRAGMENTS_BUILD` to choose it, and when the two
bundles are built by two processes. The Angular CLI has no such plugin, so
there nothing is compared: a tab from before a deployment hydrates the new
build's markup against its old components.

## The wire format

`FragmentPayload` is what the server sends, as JSON. `fragmentUrl(url)` is where
a page URL's fragment is served: behind `FRAGMENT_PREFIX`, `/_fragment`.
`FRAGMENT_BUILD` is the id the code was built with, `null` without the plugin,
and `FRAGMENT_BUILD_HEADER` the request header it's sent in.

```ts
interface FragmentPayload {
  /** The URL the server's router ended up on: path and query. */
  url: string;
  /** The build of the server that rendered it. */
  build?: string;
  /** The routed component's host element and everything in it. */
  markup: string;
  /** The render's transfer state: hydration data and HTTP responses. */
  state: Record<string, unknown>;
  /** Event types the markup listens for, for event replay. */
  events: string[];
  /** The stylesheets of the components in the markup. */
  styles?: string[];
}
```
