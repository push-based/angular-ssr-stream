You write routes as you always do, and pass them through `platformRoutes()`:

<!-- code ../../../../examples/platform-router/src/app/app.routes.ts -->

```ts title="src/app/app.config.ts"
provideRouter(platformRoutes(routes));
```

Wrap the whole list, once, at the root. Child routes and the ones `loadChildren`
returns are covered by that, so don't wrap them again.

## Which routes get a fragment

A fragment is the component the root outlet is about to show. What matters is
whether a navigation puts a new one there:

| The navigation leads to                   | Who renders it                                                                                           |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| A route with a `component`                | The server                                                                                               |
| A route with `loadComponent`              | The server. The browser loads the component's code while the fragment is on its way                      |
| A route from `loadChildren`               | The server                                                                                               |
| A route with `redirectTo`                 | The server, for the URL it redirects to                                                                  |
| A route with children, from outside of it | The server: the layout, with the child in its outlet                                                     |
| Another child of the layout on the page   | The browser. The layout stays, and only its [inner outlet](outlet.md#nested-routes) changes              |
| The same route with other parameters      | The browser. The router keeps the component, as from `/trail/3` to `/trail/4`, and it loads its new data |

That is the default. A route can say otherwise in its `data`, as the packing list
above does with `renderOn('browser')`; see
[Choose who renders a page](navigation.md#for-one-route).

## Guards run on both sides

The browser runs a route's guards first. If they let the navigation through, it
asks for the fragment, and the server runs the same guards before it renders.
So a guard has to work in both places:

- **If the server's guard refuses**, there is no fragment, and the browser
  renders the page. The visitor still gets there, since the browser's guard has
  already said yes. What is lost is the fragment, and the time spent asking.
- **If the server's guard throws**, the same happens, with the error in the
  server's log. Reading `localStorage` is the usual reason.

A guard that depends on who is logged in needs to find that out on the server
too. It reads `REQUEST` there, and the browser's own state in the browser:

```ts title="src/app/session.guard.ts"
import { REQUEST, inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';

/** The server has the request, the browser has the document. */
export const sessionGuard: CanActivateFn = () => {
  const cookies = inject(REQUEST, { optional: true })?.headers.get('cookie') ?? '';
  return typeof document === 'undefined'
    ? cookies.includes('session=')
    : document.cookie.includes('session=');
};
```

As in any Angular app, a guard decides what to show, not who may have the data: that
is for your API to check.

### Pass the request to the app

`createPlatformRouterHandler()` renders without the request. To give it to your guards
and services, write the handler yourself around `renderFragment()`. It is about thirty
lines, and they are [all here](../api/render-fragment.md#pass-the-request-to-the-app).

That is for navigations only. The page load is rendered by your page handler, and
[Going to production](../guides/production.md) says how the request reaches the app
there.

## Load data

On a navigation the server renders, the server makes the page's requests, and
their answers come with the fragment. The browser runs the same code, to hydrate
the page, and its requests are answered from the fragment instead of the network:

| Where the request is made                                                                                                | Answered from the fragment                            |
| ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| In a component                                                                                                           | Yes                                                   |
| In a route's `resolve`                                                                                                   | Yes                                                   |
| In a route's `resources`, with [`withRouterResources()`](https://angular.dev/guide/routing/data-fetching-with-resources) | Yes                                                   |
| In a guard                                                                                                               | No. Guards run before the fragment is asked for       |
| Anywhere, without `HttpClient`: `fetch()`, an SDK                                                                        | No. The fragment holds what went through `HttpClient` |

Here the page loads its trail itself, with `httpResource()`:

<!-- code ../../../../examples/platform-router/src/app/pages/trail-page.ts -->

On a navigation, the server makes this request and renders the name into the
fragment. The browser creates the component too, to hydrate it, and gets the
answer from the fragment. Going from one trail to the next keeps the component,
and then it is the browser that makes the request.

The answers are held for that one navigation. Once the page has settled they are
dropped, so a later request for the same URL goes to the network.

## What the wrapper adds to the router

`platformRoutes()` returns one route, with an empty path and no component, that
has yours as its children. Its resolver fetches the fragment. URLs, relative
links, titles, parameters and route data are the same as without it. Two things
differ for code that looks at the router itself:

- **The route tree is one level deeper.** `routerState.root.firstChild` is the
  wrapper, and your route is below it. Code that walks down to the last child
  needs no change.
- **`router.config` has one entry.** To replace the routes while the app runs,
  wrap the new ones too, or no navigation gets a fragment from then on:

  ```ts
  router.resetConfig(platformRoutes(newRoutes));
  ```

## Where to go next

- [Show pages with the outlet](outlet.md): where the component appears.
- [Navigate between pages](navigation.md): who renders what, link by link.
- [`platformRoutes()`](../api/platform-routes.md) in the API.
