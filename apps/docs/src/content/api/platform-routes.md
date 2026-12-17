```ts
import { platformRoutes } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
function platformRoutes(routes: Routes, options?: PlatformRoutesOptions): Routes;

interface PlatformRoutesOptions {
  renderOn?: 'server' | 'browser';
}
```

## Parameters

| Parameter          | Type                    | Default    | Description                                                          |
| ------------------ | ----------------------- | ---------- | -------------------------------------------------------------------- |
| `routes`           | `Routes`                | Required   | All of the app's routes                                              |
| `options.renderOn` | `'server' \| 'browser'` | `'server'` | Who renders the next page when neither the link nor the code says so |

## Returns

`Routes`, to pass to `provideRouter()`. It holds one route with an empty path and no
component, and your routes are its children. URLs, titles, parameters and outlets
are what they were.

## Usage

### Turn on the platform router

Put the call around the routes you already have, in the config the browser and the
server share:

<!-- code ../../../../examples/platform-router/src/app/app.config.ts -->

Wrap the whole list once. Children, and routes from `loadChildren`, are covered by
that.

### Let links opt in

By default the server renders every page. Turn that around, and only the links that
ask for it use the server:

```ts title="src/app/app.config.ts"
provideRouter(platformRoutes(routes, { renderOn: 'browser' }));
```

```html
<a routerLink="/trail/1" renderOn="server">Larch Saddle</a>
```

### Replace the routes while the app runs

`router.resetConfig()` takes the place of everything, the wrapper included. Wrap the
new routes too:

```ts
inject(Router).resetConfig(platformRoutes(newRoutes));
```

Without it, the browser renders every page from then on, and nothing is logged.

## Good to know

- **It needs `<platform-router-outlet />`.** With an ordinary `<router-outlet />` in the
  root component, fragments are fetched and never shown.
- **The route tree is one level deeper.** `routerState.root.firstChild` is the
  wrapper, and your route is below it.
- **Do not add `withEnabledBlockingInitialNavigation()`** to the router. No fragment
  can be rendered with it.

## See also

- [Define routes](../platform-router/routes.md): which routes get a fragment, and how
  guards and resolvers run.
- [`PlatformRouterOutlet`](platform-router-outlet.md)
- [`RenderOnLink`](render-on-link.md) and [`renderOn()`](render-on.md)
