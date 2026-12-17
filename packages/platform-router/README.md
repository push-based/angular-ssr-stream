<p align="center">
  <img
    src="https://raw.githubusercontent.com/push-based/ngstream/main/press-kit/logo/png/ngstream-logo.png"
    alt="NgStream"
    width="500"
  />
</p>

# @push-based/ngstream-platform-router

The platform router for Angular: for each navigation, the server or the browser
renders the next page. On a navigation inside the running app, the
server renders the component the router is about to show, alone, and the
browser hydrates that markup instead of rendering the page itself. It builds on
[`@push-based/ngstream-core`](https://www.npmjs.com/package/@push-based/ngstream-core),
whose renderer the page itself has to come from.

**Experimental.** The API may change. It needs Angular 21.2.13 or later, or 22.

```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-platform-router@next
```

```ts
// src/app/app.config.ts: every route goes through the platform router
import { platformRoutes } from '@push-based/ngstream-platform-router';

provideRouter(platformRoutes(routes));
```

```ts
// src/app/app.ts: the root outlet, in place of <router-outlet />
import { PlatformRouterOutlet } from '@push-based/ngstream-platform-router';

@Component({
  selector: 'app-root',
  imports: [PlatformRouterOutlet],
  template: `<platform-router-outlet />`,
})
export class App {}
```

```ts
// The server entry, in front of the page handler
import { createPlatformRouterHandler } from '@push-based/ngstream-platform-router/server';

const fragments = createPlatformRouterHandler({ config, allowedHosts });

export default {
  fetch: (request, env) => fragments(request) ?? page.fetch(request, env),
};
```

With `provideStreamHydration()` and `streamHttpInterceptor` from
`@push-based/ngstream-core` in the app config, a page that waits for data
arrives in parts: its component at once, with its loading states, and each
`@defer` block when its request has been answered. Without them a fragment is
sent whole.

`renderOn` says who renders a page: `'server'`, `'browser'`, or a rule that
decides when the navigation starts. A link, a route, the outlet and the app's
config all take it, and the most specific one wins:

```html
<!-- With RenderOnLink in the component's imports -->
<a routerLink="/trail/3" renderOn="browser">Larch Saddle</a>
```

```ts
// A route, in its data
{ path: 'packing-list', component: PackingList, data: renderOn('browser') }

// The app: the server, until the browser has a route's code
providePlatformRouter({ renderOn: serverUntilLoaded });
```

What the server loaded to render a page, the browser does not load again:
`HttpClient` requests are answered from the fragment, and `transferResources()`
sends the values of a route's resources, in either direction:

```ts
// A route's resources (Angular 22.2, withRouterResources())
{
  path: 'trail/:id',
  component: TrailPage,
  resources: transferResources((ctx) => ({
    conditions: resource({
      params: () => ctx.params()['id'],
      loader: ({ params }) => loadConditions(params),
    }),
  })),
}
```

With `{ loadOn: 'server' }` as its second argument, the route's resources load
on the server only: the browser never runs the function, and asks the server for
the values when it needs new ones. That is for a loader that reads a database or
uses a secret.

An app that prerenders its pages needs no server for a click: with
`fetchFragmentFromPage` as its `FRAGMENT_LOADER`, the fragment is cut out of the
page's own file.

- [The docs](https://push-based.github.io/ngstream/docs/platform-router/overview):
  the whole setup, what happens on a navigation, the API and the limits.
- [The live demo](https://ngstream-fragments-demo.chris-holder.workers.dev/),
  and [its source](https://github.com/push-based/ngstream/tree/main/apps/demos/platform-router).
