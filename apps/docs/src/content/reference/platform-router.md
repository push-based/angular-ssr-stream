```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-platform-router@next
```

It depends on [`@push-based/ngstream-core`](core.md), and needs Angular 21.2.13
or later, or 22.

> [!WARNING]
> Experimental: this API may change. This page is for looking things up. To learn
> it, start with [What it does](../platform-router/overview.md) and
> [Setting it up](../platform-router/setup.md).

## At a glance

Most apps use these five:

| API                                                             | What it is for                            | Where it goes                        | Import from                                   |
| --------------------------------------------------------------- | ----------------------------------------- | ------------------------------------ | --------------------------------------------- |
| [`platformRoutes()`](#platformroutes)                           | Fetches a fragment on each navigation     | `provideRouter()`, in the app config | `@push-based/ngstream-platform-router`        |
| [`PlatformRouterOutlet`](#platformrouteroutlet)                 | Shows the page, and hydrates the fragment | The root component's template        | `@push-based/ngstream-platform-router`        |
| [`RenderOnLink`](#renderonlink)                                 | Chooses, per link, who renders the page   | Next to a `routerLink`               | `@push-based/ngstream-platform-router`        |
| [`createPlatformRouterHandler()`](#createplatformrouterhandler) | Answers the requests for fragments        | The server entry                     | `@push-based/ngstream-platform-router/server` |
| [`platformRouterBuild()`](#platformrouterbuild)                 | Gives both bundles one build id           | `vite.config.ts`                     | `@push-based/ngstream-platform-router/vite`   |

And these when you need them:

| API                                   | What it is for                                              |
| ------------------------------------- | ----------------------------------------------------------- |
| [`renderOn()`](#renderon)             | The choice `RenderOnLink` makes, for a navigation from code |
| [`PLATFORM_ROUTER`](#platform_router) | Tells what became of the latest navigation                  |
| [`FRAGMENT_LOADER`](#fragment_loader) | Replaces how fragments are fetched                          |
| [`renderFragment()`](#renderfragment) | Renders one fragment, for a handler of your own             |

## Browser

### `platformRoutes()`

```ts
function platformRoutes(routes: Routes, options?: PlatformRoutesOptions): Routes;

interface PlatformRoutesOptions {
  /** Who renders the next page when the navigation doesn't say. Default: 'server'. */
  renderOn?: RenderOn;
}

type RenderOn = 'server' | 'browser';
```

Turns on fragments for an app's routes. Pass it the whole list, and its result to
`provideRouter()`:

```ts title="src/app/app.config.ts"
provideRouter(platformRoutes(routes));
```

| Parameter          | Type                    | Default    | What it does                                                                                                     |
| ------------------ | ----------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------- |
| `routes`           | `Routes`                |            | The app's routes, all of them                                                                                    |
| `options.renderOn` | `'server' \| 'browser'` | `'server'` | Who renders a page when neither the link nor the code says. With `'browser'`, only those that ask get a fragment |

**Returns** one route with no path and no component, with yours as its children,
so URLs and outlets stay what they were. Its resolver runs on every navigation
and fetches the fragment, if the navigation is to have one.

- Use it with [`<platform-router-outlet />`](#platformrouteroutlet). With an ordinary root
  `<router-outlet />`, fragments are fetched and not used.
- Pass new routes through it as well: `router.resetConfig(platformRoutes(newRoutes))`.

Guide: [Define routes](../platform-router/routes.md).

### `PlatformRouterOutlet`

```ts
@Directive({ selector: 'platform-router-outlet' })
class PlatformRouterOutlet implements RouterOutletContract {
  readonly isActivated: boolean;
  readonly component: object | null;
  readonly activatedRoute: ActivatedRoute | null;
  readonly activatedRouteData: Data;

  readonly activateEvents: EventEmitter<unknown>; // (activate)
  readonly deactivateEvents: EventEmitter<unknown>; // (deactivate)
  readonly attachEvents: EventEmitter<unknown>; // (attach)
  readonly detachEvents: EventEmitter<unknown>; // (detach)
}
```

The app's root outlet. Import the class, and put the element where the outermost
`<router-outlet />` was:

```ts title="src/app/app.ts"
@Component({
  selector: 'app-root',
  imports: [PlatformRouterOutlet],
  template: `<main><platform-router-outlet /></main>`,
})
export class App {}
```

| Output         | Type      | Emits the page's component when                 |
| -------------- | --------- | ----------------------------------------------- |
| `(activate)`   | `unknown` | It was created                                  |
| `(deactivate)` | `unknown` | It was destroyed                                |
| `(attach)`     | `unknown` | A `RouteReuseStrategy` put the stored page back |
| `(detach)`     | `unknown` | A `RouteReuseStrategy` took it out to store it  |

It has **no inputs and no `exportAs`**. To read its members, query it:
`viewChild.required(PlatformRouterOutlet)`.

| Member               | Type                     | What it holds                                                      |
| -------------------- | ------------------------ | ------------------------------------------------------------------ |
| `isActivated`        | `boolean`                | Whether a page is shown                                            |
| `component`          | `object \| null`         | The page's component instance, `null` when there is none           |
| `activatedRoute`     | `ActivatedRoute \| null` | The route the page belongs to                                      |
| `activatedRouteData` | `Data`                   | That route's `data`, resolved values included; `{}` without a page |

`activateWith()`, `deactivate()`, `attach()` and `detach()` are public because
the router calls them. Don't call them yourself.

- It stands on the router's own
  [`RouterOutletContract`](https://angular.dev/api/router/RouterOutletContract),
  and does not extend `RouterOutlet`: a query for `RouterOutlet` does not find it.
- With `withComponentInputBinding()` it sets the page's inputs, as `RouterOutlet`
  does. Named outlets and `[routerOutletData]` are
  [not supported](../platform-router/outlet.md#what-it-supports).
- Outlets inside a page stay `<router-outlet />`.

Guide: [Show pages with the outlet](../platform-router/outlet.md).

### `RenderOnLink`

```ts
@Directive({ selector: '[routerLink][renderOn]' })
class RenderOnLink {
  readonly renderOn: InputSignal<RenderOn | null | undefined>; // required
}
```

Says who renders the page a link leads to. Import it next to `RouterLink`:

```ts
@Component({
  imports: [RouterLink, RenderOnLink],
  template: `
    <a routerLink="/trail/3" renderOn="browser">Larch Saddle</a>
    <a routerLink="/trail/4" [renderOn]="mode()">Mill Valley Loop</a>
  `,
})
```

| Input      | Type                                         | What it does                                                                                     |
| ---------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `renderOn` | `'server' \| 'browser' \| null \| undefined` | Who renders the page. `null` and `undefined` leave it to the default given to `platformRoutes()` |

- `'server'` is a preference: where there is no fragment to be had, the browser
  renders the page.
- Without the import, `renderOn="browser"` is an attribute that does nothing.
- The choice travels in the link's `info`, next to what you bind to `[info]`
  yourself. That has to be an object then: with any other value, `renderOn` is
  ignored and a warning is logged.

Guide: [Choose who renders a page](../platform-router/navigation.md#choose-who-renders-a-page).

### `renderOn()`

```ts
function renderOn(where: RenderOn): object;
```

The same choice for a navigation started in code. Pass the result as `info`:

```ts
router.navigate(['/trail', 3], { info: renderOn('browser') });

// With info of your own:
router.navigate(['/trail', 3], { info: { ...renderOn('browser'), from: 'menu' } });
```

**Returns** an object that holds the choice under a symbol, so it does not get in
the way of your own keys.

### `PLATFORM_ROUTER`

```ts
const PLATFORM_ROUTER: InjectionToken<PlatformRouter>;

class PlatformRouter {
  readonly last: Signal<NavigationReport | null>;
}

interface NavigationReport {
  url: string;
  source: 'fragment' | 'client';
  reason?:
    | 'first navigation'
    | 'hydration is off'
    | 'templates not named'
    | 'route reused'
    | 'browser asked for'
    | 'no fragment'
    | 'not adopted';
  loadMs?: number;
  markupLength?: number;
}
```

Says what became of the latest navigation. It is provided in root:

```ts
readonly last = inject(PLATFORM_ROUTER).last;
```

`last()` is `null` until the first navigation has been looked at, then a report:

| Field          | What it holds                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `url`          | The URL navigated to                                                                                                          |
| `source`       | Whose markup is on the page: the server's `'fragment'`, or the browser's own render, `'client'`                               |
| `reason`       | For `'client'`: why no fragment was used. [Each one explained](../platform-router/limits.md#when-the-browser-renders-instead) |
| `loadMs`       | How long the fragment took to arrive, in milliseconds                                                                         |
| `markupLength` | The size of the fragment's markup, in characters                                                                              |

The client's other methods are for the resolver and the outlet.

### `FRAGMENT_LOADER`

```ts
const FRAGMENT_LOADER: InjectionToken<FragmentLoader>;

type FragmentLoader = (url: string, signal?: AbortSignal) => Promise<FragmentPayload | null>;

const fetchFragment: FragmentLoader;
```

How a fragment is fetched. `fetchFragment` is the default: it asks the server each
time, and gives up after ten seconds. Provide another function to answer from a
prefetch or a cache, or to turn fragments off for some pages:

```ts title="src/app/app.config.ts"
{
  provide: FRAGMENT_LOADER,
  useValue: (async (url, signal) =>
    url.startsWith('/settings') ? null : fetchFragment(url, signal)) satisfies FragmentLoader,
}
```

| Parameter | What it is                                                          |
| --------- | ------------------------------------------------------------------- |
| `url`     | The page's path and query, as the router has it: `/trail/3?tab=map` |
| `signal`  | Aborts when another navigation takes over                           |

**Return** the fragment, or `null` to have the browser render the page. A promise
that rejects does the same, with a warning in the console.

Guide: [Fetch a page ahead of the click](../platform-router/navigation.md#fetch-a-page-ahead-of-the-click).

## Server

### `createPlatformRouterHandler()`

```ts
function createPlatformRouterHandler(
  options: PlatformRouterHandlerOptions,
): (request: Request) => Promise<Response> | null;
```

Answers the requests for fragments. Put it in front of the page handler: it
returns `null` for a request that isn't under `/_fragment`.

```ts title="src/worker.ts"
const fragments = createPlatformRouterHandler({ config, allowedHosts });

export default {
  fetch: (request, env) => fragments(request) ?? pages.fetch(request, env),
};
```

| Option         | Type                | Default  | What it does                                                              |
| -------------- | ------------------- | -------- | ------------------------------------------------------------------------- |
| `config`       | `ApplicationConfig` | Required | The server config the pages are rendered with                             |
| `allowedHosts` | `readonly string[]` | Required | Hostnames the app may be served from. The same list as the page handler's |
| `timeoutMs`    | `number`            | `10_000` | How long one render may take, in milliseconds                             |

It answers with:

| Status | When                                                          |
| ------ | ------------------------------------------------------------- |
| `200`  | A fragment, as JSON, with `Cache-Control: no-store`           |
| `204`  | The browser runs another build than this server               |
| `403`  | The host is not in `allowedHosts`                             |
| `404`  | The URL leads to no component, or a guard refused it          |
| `405`  | The method is not `GET`                                       |
| `500`  | The render failed or ran out of time. The error is in the log |

For anything but a `200`, the browser renders the page itself.

Setup for each server: [Answer fragment requests](../platform-router/setup.md#3-answer-fragment-requests).

### `renderFragment()`

```ts
function renderFragment(options: RenderFragmentOptions): Promise<FragmentPayload | null>;
```

What `createPlatformRouterHandler()` calls. Use it in a handler of your own, to pass the
request on to the app for instance:

```ts
const fragment = await renderFragment({
  config,
  url: 'https://my-app.example.com/trail/3',
  platformProviders: [{ provide: REQUEST, useValue: request }],
});
```

| Option              | Type                | Default  | What it does                                                       |
| ------------------- | ------------------- | -------- | ------------------------------------------------------------------ |
| `config`            | `ApplicationConfig` | Required | The server config the pages are rendered with                      |
| `url`               | `string`            | Required | The page's URL, absolute, without `/_fragment`                     |
| `platformProviders` | `StaticProvider[]`  | None     | Providers for the platform injector, such as request-scoped tokens |
| `timeoutMs`         | `number`            | `10_000` | How long the render may take, in milliseconds                      |

**Returns** the fragment, or `null` when the URL leads to no component. It rejects
when the render fails or runs out of time. It does not check the host: do that
before you call it, as in
[Pass the request to the app](../platform-router/routes.md#pass-the-request-to-the-app).

## Vite

### `platformRouterBuild()`

```ts
function platformRouterBuild(): Plugin;
```

Compiles one id into the browser bundle and the server bundle:

```ts title="vite.config.ts"
export default defineConfig({
  plugins: [ngp(), platformRouterBuild()],
});
```

The browser names its build with each fragment request, and a server of another
build answers that it has none. The id is made up for each build; set the
environment variable `PLATFORM_ROUTER_BUILD` to choose it, and when the two bundles are
built by two processes. The Angular CLI has no such plugin, so there nothing is
compared: a tab from before a deployment hydrates the new build's markup against
its old components.

## The wire format

```ts
const FRAGMENT_PREFIX = '/_fragment';
const FRAGMENT_BUILD_HEADER = 'x-fragment-build';
const FRAGMENT_BUILD: string | null;

function fragmentUrl(url: string): string;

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

`FragmentPayload` is what the server sends, as JSON. `fragmentUrl(url)` is where a
page URL's fragment is served: `fragmentUrl('/trail/3')` is
`/_fragment/trail/3`. `FRAGMENT_BUILD` is the id the code was built with, `null`
without the plugin, and `FRAGMENT_BUILD_HEADER` the request header it's sent in.
All but `fragmentUrl()` are exported by both the browser and the server entry
point; `fragmentUrl()` by the browser's.
