```bash
npm install @push-based/angular-ssr-stream-core@next @push-based/angular-ssr-stream-fragments@next
```

Fragment navigation: on a navigation inside the running app, the server renders
the component the router is about to show, alone, and the browser hydrates that
markup instead of rendering the page itself. See it in
[the live demo](https://angular-ssr-stream-fragments-demo.chris-holder.workers.dev/).

> [!WARNING]
> Experimental. A fragment is sent whole, not streamed, and the API may change.
> Read [the limits](#limits) first.

It depends on [`@push-based/angular-ssr-stream-core`](core.md), and needs
Angular 21.2.13 or later, or 22: on older versions, a server can't start an app
without a root component. `provideClientHydration()` has to be there, as for any
server-rendered Angular app, and the page has to come from the core's renderer,
through any runtime's setup. That renderer gives templates
[the same names](../concepts/internals.md#template-names) in every server
process, which is what lets markup from a later render fit a page that is
already open.

Three entry points: `@push-based/angular-ssr-stream-fragments` for the browser,
`@push-based/angular-ssr-stream-fragments/server` for the server entry, and
`@push-based/angular-ssr-stream-fragments/vite` for the Vite config.

## Setup

Wrap the routes, so that every navigation asks for a fragment:

```ts title="src/app/app.config.ts"
import { fragmentRoutes } from '@push-based/angular-ssr-stream-fragments';

provideRouter(fragmentRoutes(routes));
```

Use `<fragment-outlet />` as the root outlet. Outlets inside a page stay
`<router-outlet />`:

```ts title="src/app/app.ts"
import { FragmentOutlet } from '@push-based/angular-ssr-stream-fragments';

@Component({
  selector: 'app-root',
  imports: [FragmentOutlet],
  template: `<app-shell><fragment-outlet /></app-shell>`,
})
export class App {}
```

Answer fragment requests in front of the page handler. `config` is the server
`ApplicationConfig` the page is rendered with:

```ts title="src/worker.ts"
import { createFragmentHandler } from '@push-based/angular-ssr-stream-fragments/server';

const fragments = createFragmentHandler({ config, allowedHosts });

export default {
  fetch: (request, env) => fragments(request) ?? page.fetch(request, env),
} satisfies ExportedHandler<Env>;
```

In an app built by the Angular CLI, it's a middleware before the one for pages:

```ts title="src/server.ts"
import { createWebRequestFromNodeRequest, writeResponseToNodeResponse } from '@angular/ssr/node';
import { createFragmentHandler } from '@push-based/angular-ssr-stream-fragments/server';
import { config } from './app/app.config.server';

const fragments = createFragmentHandler({ config, allowedHosts: ['localhost'] });

app.use((req, res, next) => {
  const fragment = fragments(createWebRequestFromNodeRequest(req));
  if (fragment === null) {
    next();
  } else {
    fragment.then((response) => writeResponseToNodeResponse(response, res)).catch(next);
  }
});
```

With Vite, give the build an id, so that a tab from before a deployment isn't
handed markup of the new build:

```ts title="vite.config.ts"
import { fragmentsBuild } from '@push-based/angular-ssr-stream-fragments/vite';

plugins: [ngp(), fragmentsBuild()];
```

## Choose per link

By default every navigation asks for a fragment. `renderOn` on a `routerLink`
says who renders the page that link leads to, the server or the browser:

```ts title="src/app/pages/catalog.ts"
import { RouterLink } from '@angular/router';
import { RenderOnLink } from '@push-based/angular-ssr-stream-fragments';

@Component({
  imports: [RouterLink, RenderOnLink],
  template: `
    <a routerLink="/trail/3" renderOn="server">Larch Saddle</a>
    <a routerLink="/trail/3" renderOn="browser">Larch Saddle</a>
  `,
})
export class Catalog {}
```

To have only some links use fragments, turn the default around:

```ts title="src/app/app.config.ts"
provideRouter(fragmentRoutes(routes, { renderOn: 'browser' }));
```

A navigation started in code says it in its `info`:

```ts
router.navigate(['/trail', 3], { info: renderOn('browser') });
```

`server` is a preference: where there is no fragment to be had, the browser
renders the page. Back and forward follow no link, so they go by the app's
default.

## What happens on a navigation

1. The router matches the URL and runs guards, as always.
2. A resolver that `fragmentRoutes()` put around the routes fetches
   `/_fragment` + the URL. The router waits for resolvers, so the fragment is
   there before anything is activated. The route's lazy component is loaded at
   the same time. If another navigation starts first, the fetch is aborted.
3. The server starts the app without its root component, navigates its router to
   the URL, and creates the component the router settled on. It answers with the
   component's markup, the render's transfer state, the event types the markup
   listens for, and its stylesheets.
4. `<fragment-outlet />` puts the markup in the document and creates the
   component on it. Angular hydrates: the server's nodes are kept, and
   listeners and bindings are attached.
5. The component's HTTP requests are answered from the fragment's transfer
   state, so the browser doesn't fetch what the server rendered from.

The browser renders the route itself, as without this package, when:

- it's the page load, whose own markup is hydrated;
- the router keeps the component that is there (`/detail/1` to `/detail/2`);
- the link or the app's default says `renderOn: 'browser'`;
- the page wasn't rendered by the core's renderer;
- the server has no fragment for the URL, is of another build, or ended up at
  another URL;
- the request fails or takes longer than ten seconds.

## `fragmentRoutes()`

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

## `RenderOnLink`

The directive behind `renderOn` on a `routerLink`. Import it next to
`RouterLink`: without it, `renderOn="browser"` is an attribute that does
nothing. Bind it to switch, `[renderOn]="mode()"`; `null` and `undefined` leave
the choice to the app's default.

The choice travels in the link's `info`, next to what you bind to `[info]`
yourself. That has to be an object then: with any other value, `renderOn` is
ignored and a warning is logged.

## `renderOn()`

```ts
function renderOn(where: RenderOn): object;
```

The same choice as `info` for `router.navigate()` and `navigateByUrl()`. Spread
it to send `info` of your own along: `{ ...renderOn('browser'), from: 'menu' }`.

## `FragmentOutlet`

The directive behind `<fragment-outlet />`: a root outlet on the router's own
`RouterOutletContract`. Without a fragment, it creates the component the way
`<router-outlet />` does.

## `FRAGMENT_CLIENT`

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
navigation. Read it first when a page you expected as a fragment was rendered
by the browser. The client's other methods are for the resolver and the outlet.

## `FRAGMENT_LOADER`

```ts
const FRAGMENT_LOADER: InjectionToken<FragmentLoader>;
const fetchFragment: FragmentLoader;

type FragmentLoader = (url: string, signal?: AbortSignal) => Promise<FragmentPayload | null>;
```

How a fragment is fetched. `fetchFragment` is the default, and asks the server
each time. Provide another to answer from a prefetch or a cache, or return
`null` to have the browser render the route.

## `createFragmentHandler()`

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
renders the route itself.

## `renderFragment()`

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

## `fragmentsBuild()`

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

## Limits

- **Not streamed.** The fragment is sent once the server render is stable. The
  old page stays on screen until then.
- **One level.** A fragment is what the root outlet shows. Components above the
  outlet are not created on the server, so a page that injects one of them
  fails to render there, and the browser renders it.
- **`@defer` triggers.** `hydrate when` works in a fragment, nested blocks
  included. Angular sets up the timer, idle, viewport, immediate, hover and
  interaction triggers once, at bootstrap, and not for a fragment.
- **Outlet features left out:** named outlets, the `(activate)` family of
  outputs, and `withComponentInputBinding()`.
- **A route's own resolvers** run before the fragment's transfer state is in, so
  a request made in one goes to the network.
- **HTTP responses arrive synchronously** from the transfer state. Code that
  assumes a response never comes in the same turn as its request can break.
- **Styles travel with every fragment**, whether the browser has them or not.
- **Server-only views stay.** If the server rendered a view the browser doesn't
  create, Angular removes its nodes only when a `@defer` block in the app
  finishes hydrating.
- **`withEnabledBlockingInitialNavigation()`** gets no fragments: without a root
  component the server's navigation never ends, and the render is given up
  after `timeoutMs`.
- **The request is not passed to the render.** Call `renderFragment()` with
  `platformProviders` to provide `REQUEST`.

What was measured, and how it is meant to join streaming, is in
[the research record](../../../../../docs/partial-html-updates/fragment-navigation.md).
