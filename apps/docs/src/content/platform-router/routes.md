You write routes as you always do, and pass them through `platformRoutes()`:

```ts title="src/app/app.routes.ts"
import type { Routes } from '@angular/router';
import { Catalog } from './pages/catalog';

export const routes: Routes = [
  { path: '', component: Catalog, title: 'Trails' },
  {
    path: 'trail/:id',
    loadComponent: () => import('./pages/trail').then((m) => m.Trail),
  },
  { path: 'hike/:id', redirectTo: 'trail/:id' },
];
```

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

`createPlatformRouterHandler()` does not provide `REQUEST`. The next section has a
handler that does. As in any Angular app, a guard decides what to show, not
who may have the data: that is for your API to check.

### Pass the request to the app

Render the fragment with [`renderFragment()`](../reference/platform-router.md#renderfragment)
and provide the request yourself:

```ts title="src/fragments.ts"
import { REQUEST } from '@angular/core';
import { FRAGMENT_PREFIX, renderFragment } from '@push-based/ngstream-platform-router/server';
import { config } from './app/app.config.server';

const allowedHosts = ['localhost', 'my-app.example.com'];

/** In place of createPlatformRouterHandler(), for an app that reads the request. */
export function fragments(request: Request): Promise<Response> | null {
  return new URL(request.url).pathname.startsWith(`${FRAGMENT_PREFIX}/`) ? respond(request) : null;
}

async function respond(request: Request): Promise<Response> {
  const page = new URL(request.url);
  // renderFragment() does not check the host, so check it here.
  if (!allowedHosts.includes(page.hostname)) {
    return new Response('Forbidden.', { status: 403 });
  }
  page.pathname = page.pathname.slice(FRAGMENT_PREFIX.length);

  try {
    const fragment = await renderFragment({
      config,
      url: page.href,
      platformProviders: [{ provide: REQUEST, useValue: request }],
    });
    return fragment === null
      ? new Response('No fragment.', { status: 404 })
      : Response.json(fragment, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('The fragment failed, the browser renders the page', error);
    return new Response('Fragment failed.', { status: 500 });
  }
}
```

The server entry calls it where it would call the other handler. This is for
navigations only. The page load is rendered by your page handler, and
[Going to production](../guides/production.md) says how the request reaches
the app there.

## Load data in the component

A component's requests are answered from the fragment, so the browser does not
send them again. A route's `resolve` is different: the router runs resolvers in
the browser before the fragment is taken in, so a request made in one goes out
twice, once from each side.

```ts title="src/app/pages/trail.ts"
import { httpResource } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';

@Component({
  selector: 'app-trail',
  template: `
    @if (trail.hasValue()) {
      <h1>{{ trail.value().name }}</h1>
    }
  `,
})
export class Trail {
  private readonly id = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id'))),
  );
  protected readonly trail = httpResource<{ name: string }>(() => `/api/trails/${this.id()}`);
}
```

On a navigation, the server makes this request and renders the name into the
fragment. The browser creates the component too, to hydrate it, and gets the
answer from the fragment. Going from one trail to the next keeps the component,
and then it is the browser that makes the request.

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
- [`platformRoutes()`](../reference/platform-router.md#platformroutes) in the API.
