Without a fragment, the browser renders the page itself, as it does in any
Angular app. That makes most problems quiet: the page is right, and only the gain
is missing. This page says when that happens, how to see it, and what a fragment
cannot do yet.

## When the browser renders instead

`PLATFORM_ROUTER` keeps a report on the latest navigation. Put it somewhere you
can see it while you develop:

```ts
import { PLATFORM_ROUTER } from '@push-based/ngstream-platform-router';

readonly navigation = inject(PLATFORM_ROUTER).last;
// { url: '/movie/7', source: 'fragment', decidedBy: 'default', loadMs: 31, markupLength: 40120 }
// { url: '/movie/8', source: 'client', reason: 'route reused' }
```

| `reason`              | What happened                                                                                                                  | What to do                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `first navigation`    | It was the page load. Its own HTML was hydrated                                                                                | Nothing                                                                                                                                                |
| `route reused`        | The router kept the component, as from `/movie/7` to `/movie/8`, or a `RouteReuseStrategy` put back one it had stored          | Nothing: there is no new component to render                                                                                                           |
| `browser asked for`   | A `renderOn` says `'browser'`: the link, the route, the outlet or the app. The report's `decidedBy` says which                 | Nothing, if that was meant; see [Choose who renders a page](navigation.md#choose-who-renders-a-page)                                                   |
| `hydration is off`    | Angular is not hydrating this page                                                                                             | Add `provideClientHydration()`, and check that the server rendered the page                                                                            |
| `templates not named` | The server could not give the page's templates [names that fit a fragment's](how-it-works.md#why-it-needs-names-for-templates) | Check that the server that rendered the page has `<platform-router-outlet />` too, and look in its log for `templates keep the ids Angular gives them` |
| `no fragment`         | The server had none, is of another build, ended up at another URL, failed, or took longer than ten seconds                     | Open the `/_fragment/…` request: see the table below                                                                                                   |
| `not adopted`         | A fragment came, but it did not fit what the browser was about to show, or it came in parts to an app that cannot take them    | Compare what the route leads to on the server and in the browser, and check that both have the same app config                                         |

The status of the `/_fragment/…` response narrows down `no fragment`:

| Status | Meaning                                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------------------ |
| `204`  | The server is of another build: the tab was open before a deployment. Reload it                                          |
| `403`  | The host is not in `allowedHosts`                                                                                        |
| `404`  | The URL leads to no component, or a guard refused it. With HTML in the body, the request never reached the handler       |
| `500`  | The render failed or ran out of time before anything was sent. The server's log has the error, after `[platform-router]` |
| `200`  | With HTML in the body, the page handler answered: put the fragment handler in front of it                                |

A fragment that [comes in parts](streaming.md) has a `200` before its data is
in. If its render fails later, the response ends early and the browser fetches
what is missing; see
[When something goes wrong](streaming.md#when-something-goes-wrong).

## Limits

### What a fragment is

- **It is sent whole unless the app is set up for streaming.** Without
  `provideStreamHydration()` and `streamHttpInterceptor`, it is sent when the
  server render is stable, and the old page stays up until then. With them it
  [comes in parts](streaming.md).
- **In parts, only `@defer` blocks follow.** What is outside a block is sent
  once, as it is before the data arrives, and the browser renders the rest of
  it; see [What is not in a block](streaming.md#what-is-not-in-a-block).
- **It is what the root outlet shows.** A layout route with an outlet of its own
  is sent whole, layout included.
- **The same route with other parameters gets none**, because the router keeps
  its component.

### What the page may use

- **Nothing from above the outlet.** Those components do not exist in the
  server's render. A page that injects one fails there, and the browser renders
  it.
- **`hydrate when`, of the `@defer` triggers.** It works in a fragment, in
  nested blocks too, whole or in parts. Angular sets up the idle, timer, viewport, immediate, hover
  and interaction triggers once, when the app starts, and not for a fragment: a
  block with only one of those stays inert.
- **The primary outlet.** Named outlets and `[routerOutletData]` are not supported
  in the root outlet. They are in
  a page's own `<router-outlet />`. [What it supports](outlet.md#what-it-supports)
  has the whole list, and what to do instead.
- **`withEnabledBlockingInitialNavigation()` does not work with it.** Without a
  root component the server's navigation never ends, and the render is given up
  after `timeoutMs`.

### Data

- **A request in a guard goes to the network**, although the server made it too.
  Guards run before the fragment is asked for. Requests in resolvers, in a
  route's `resources` and in components are answered from the fragment.
- **Only what goes through `HttpClient` is answered from the fragment.** A
  `fetch()` of your own runs on the server and again in the browser, unless it
  is in a route's resources with
  [`transferResources()`](data.md#route-resources), or in a `resource()` with an
  [`id`](data.md#a-resource-with-an-id).
- **A route that is kept with other parameters loads in the browser**, and when
  the server renders a page under it, on the server as well. Its resources' values
  travel only for a route the router creates, or one that stays as it is.
- **A route with `loadOn: 'server'` asks the server for all its resources at
  once**, and again when the query changes, whether or not a loader reads it. On
  a host without a server such a request fails; see
  [Load on the server only](data.md#load-on-the-server-only).
- **A resource's `id` is all Angular goes by.** If the server could not load a
  resource for a fragment, and the page that was first loaded had one with the
  same `id`, the browser takes that older value. Route resources with
  `transferResources()` have no such case.
- **Answers arrive in the same turn as the request.** Code that counts on a
  response coming later can lose it; see
  [Responses that arrive at once](../streaming/data.md#responses-that-arrive-at-once).
- **The server's render does not get the request.** Cookies and headers are not
  passed on by `createPlatformRouterHandler()`.
  [Pass the request to the app](routes.md#pass-the-request-to-the-app) has a
  handler that does.

### Prerendered pages

- **A tab that started from the app's empty shell does not hydrate.** On a host
  without a server, a visitor who arrives on a route that was not prerendered
  gets every page rendered by the browser, with `hydration is off`.
- **A page's file is the same for every query**, and holds data as old as the
  build.
- **A page NgStream streams is not cut.**
  [`fetchFragmentFromPage`](../api/fetch-fragment-from-page.md) is for pages
  Angular rendered whole.

### Over time

- **Stylesheets travel with every fragment**, whether the browser has them or
  not: about 2 to 3 kB compressed on the movie browser's pages.
- **Hydration data adds up.** Each fragment adds to the page's list, about 1.4 kB
  for a movie page, and nothing is removed until the page is reloaded.
- **HTML that only the server rendered can stay.** If the server took another
  branch of an `@if` than the browser does, Angular removes its elements only when
  a `@defer` block in the app finishes hydrating.
