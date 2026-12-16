# @angular-ssr-stream/fragments

Fragment navigation for Angular, as a spike. On a navigation inside the running
application, the server renders the component the router is about to show,
alone, and the browser hydrates that markup instead of rendering the page
itself.

Private and unpublished. It is tried out in `apps/demos/movies` and shown step by
step in `apps/demos/fragments` (`pnpm dev:fragments`). What was measured, what
works and what does not is in
[`docs/partial-html-updates/fragment-navigation.md`](../../docs/partial-html-updates/fragment-navigation.md).

## Setup

Three places in the app, all ordinary Angular, and one line in the Vite config.

```ts
// app.config.ts: every route gets fragment navigation
import { fragmentRoutes } from '@angular-ssr-stream/fragments';

provideRouter(fragmentRoutes(ROUTES));
```

```ts
// app.ts: the root outlet
import { FragmentOutlet } from '@angular-ssr-stream/fragments';

@Component({
  selector: 'app-root',
  imports: [FragmentOutlet],
  template: `<app-shell><fragment-outlet /></app-shell>`,
})
export class App {}
```

```ts
// worker.ts (or any server that speaks Request and Response)
import { createFragmentHandler } from '@angular-ssr-stream/fragments/server';

const fragments = createFragmentHandler({ config, allowedHosts });

export default {
  fetch: (request, env) => fragments(request) ?? page.fetch(request, env),
};
```

```ts
// vite.config.ts: one id for the browser bundle and the server bundle
import { fragmentsBuild } from '@angular-ssr-stream/fragments/vite';

plugins: [ngp(), fragmentsBuild()];
```

`provideClientHydration()` has to be there, as for any server-rendered Angular
app. Nothing is patched and no Angular class is extended.

The page has to come from this repository's streaming renderer
(`createStreamingHandler()` or an adapter on it), which gives templates the
same ids in every server process; see "No fragment is fetched" below.

The plugin is what keeps a tab that was open before a deployment from hydrating
markup of the new build: the browser names its build with each fragment
request, and a server of another build answers `204`. Leave it out and nothing
is compared.

## What happens on a navigation

1. The router matches the URL and runs guards, as always.
2. `fragmentRoutes()` has put the application's routes under one route with no
   path and no component. Its resolver runs on every navigation and fetches
   `/_fragment` + the URL. The router waits for resolvers, so the fragment is
   there before anything is activated. The route's lazy component is asked for
   at the same moment, so its code and the fragment arrive together. If another
   navigation starts first, the fetch is aborted.
3. On the server, `renderFragment()` starts the application with no root
   component in an empty document, navigates its router to the URL, and creates
   the component the router settled on with the route's injectors. It answers
   with the component's markup, the render's transfer state (hydration data and
   the HTTP responses it used), the event types the markup listens for, and the
   stylesheets of the components in the markup.
4. `<fragment-outlet />` puts the markup in the document and creates the
   component on it with `createComponent({ hostElement })`. Angular hydrates:
   the server's nodes are kept, and listeners and bindings are attached.
5. The component's HTTP requests are answered from the fragment's transfer
   state, so the browser does not fetch what the server rendered from.

No fragment is fetched, and the route is rendered the usual way, when:

- it is the page load (the document's own markup is hydrated);
- the router reuses the component in the root outlet (`/detail/1` to
  `/detail/2`);
- the page was not server-rendered, so Angular is not hydrating;
- the page's hydration data names a template by a counted id (`t0`, `t1`, …),
  which means it was not rendered by this repository's renderer: a fragment's
  views would not match it;
- the server has no fragment for the URL, is of another build, ended on
  another URL than the browser (a redirect only the server makes), or the
  request fails or takes longer than ten seconds.

`FRAGMENT_CLIENT.last()` is a signal that says which of these happened.

## API

| Export                                                | What it is                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `fragmentRoutes(routes)`                              | The routes, wrapped so every navigation fetches its fragment.                                                            |
| `FragmentOutlet`                                      | `<fragment-outlet />`: the root outlet. Implements the router's `RouterOutletContract`.                                  |
| `FRAGMENT_LOADER`, `fetchFragment`                    | How a fragment is fetched: `(url, signal?)`. Provide another loader to answer from a prefetch or a cache.                |
| `FRAGMENT_CLIENT`, `FragmentReport`                   | The client service. `last()` reports the latest navigation: `fragment` or `client`, why, and how long the fragment took. |
| `createFragmentHandler(options)` (`/server`)          | `(request) => Promise<Response> \| null`. Null for a request that is not under `/_fragment`.                             |
| `renderFragment(options)` (`/server`)                 | Renders one URL's fragment and returns the payload, or null when the URL leads to no component.                          |
| `FragmentPayload`, `FRAGMENT_PREFIX`, `fragmentUrl()` | The wire format: `{ url, build?, markup, state, events, styles? }`, and where it is served.                              |
| `fragmentsBuild()` (`/vite`)                          | The Vite plugin that gives a build its id. `FRAGMENTS_BUILD` in the environment sets the id; otherwise it is made up.    |
| `FRAGMENT_BUILD`, `FRAGMENT_BUILD_HEADER`             | The id this code was built with (null without the plugin), and the request header the browser sends it in.               |

## Limits of this version

- **Buffered.** The fragment is sent whole, once the server render is stable.
  The old page stays on screen until then. Streaming it is the next step; see
  the record for how it joins the page stream.
- **One level.** The fragment is what the root outlet shows. Components above
  the outlet are not created on the server, so a page that injects one of them
  fails to render there and is rendered by the browser. Outlets inside the page
  stay `<router-outlet />` and work.
- **`@defer` triggers.** `hydrate when` works in a fragment, nested blocks
  included. Timer, idle, viewport, immediate, hover and interaction triggers are
  set up by Angular once, at bootstrap, and are not set up for a fragment.
- **Outlet features left out:** a named outlet, the `(activate)` family of
  outputs, and `withComponentInputBinding()`.
- **Same build on both sides.** With `fragmentsBuild()`, a tab from before a
  deployment renders its routes itself until it is reloaded. Without it, such a
  tab is handed the new build's fragments and hydrates them against its old
  components.
- **The same route with other parameters** (`/detail/1` to `/detail/2`) is not
  a fragment navigation: the router keeps the component.
- **Styles travel with every fragment**, whether the browser has them or not:
  2 to 3 kB gzipped on the movies app's pages. Without them a component inside
  a `@defer` block is unstyled until the block's code has loaded.
- **A route's own resolvers** run after the fragment has arrived and before its
  transfer state is in, so a request made in a resolver goes to the network.
- **Server-only views stay.** If the server rendered a view the browser does
  not create, Angular removes its nodes only when a `@defer` block in the
  application finishes hydrating.
- **`withEnabledBlockingInitialNavigation()`** gets no fragments: the server
  render has no root component, so its navigation never ends, and the render
  is given up after `timeoutMs` (ten seconds unless set on
  `createFragmentHandler()` or `renderFragment()`). Angular already reports
  that feature as a contradiction with hydration.
- **One build id per build process.** A build that makes the browser and
  server bundles in two processes sets `FRAGMENTS_BUILD` for both.
- **The request is not passed to the render**, as it is not for a page by
  `createStreamingHandler()`. `renderFragment()` takes `platformProviders` for
  a caller that provides `REQUEST` itself.
- The transfer cache answers a fragment's requests **synchronously**. Code that
  assumes a response never arrives in the same turn as its request can break;
  `apps/demos/movies` had one such reducer.

## Why it is a lib and not in `packages/`

`FragmentOutlet` is a directive, and published packages here carry no Angular
decorators, because they are not compiled by Angular. Everything else is
written the way `packages/core` is (plain classes behind `InjectionToken`s), so
it can move once the directive has somewhere to live.
