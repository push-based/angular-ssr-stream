```ts
import { providePlatformRouter } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
function providePlatformRouter(options?: PlatformRouterOptions): EnvironmentProviders;

interface PlatformRouterOptions {
  renderOn?: 'server' | 'browser' | RenderOnRule;
}
```

It configures the platform router for the whole app. The platform router works
without it: leave it out when the defaults are what you want.

## Parameters

| Parameter          | Type                                                           | Default    | Description                                                                                            |
| ------------------ | -------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------ |
| `options.renderOn` | `'server' \| 'browser' \|` [`RenderOnRule`](render-on-rule.md) | `'server'` | Who renders the next page when the navigation, the route, the outlet and `platformRoutes()` do not say |

## Returns

`EnvironmentProviders`, for the `providers` of the app config. Put it in the
config the browser and the server share.

## Usage

### Let pages opt in

By default the server renders every page. Turn that around, and only what asks
for a fragment gets one:

```ts title="src/app/app.config.ts"
import type { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { platformRoutes, providePlatformRouter } from '@push-based/ngstream-platform-router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(platformRoutes(routes)),
    providePlatformRouter({ renderOn: 'browser' }),
    // …
  ],
};
```

```ts title="src/app/app.routes.ts"
{ path: 'trail/:id', component: TrailPage, data: renderOn('server') }
```

### Decide for each navigation

Give it a [rule](render-on-rule.md). With the one that comes with the package,
the server renders a page until the browser has its code:

```ts title="src/app/app.config.ts"
providePlatformRouter({ renderOn: serverUntilLoaded });
```

## Good to know

- **It is asked last.** A link, a navigation in code, a route, the outlet and
  `platformRoutes()` are asked first, in that order.
  [Choose who renders a page](../platform-router/navigation.md#choose-who-renders-a-page)
  has all five.
- **It does not turn the platform router on.** That takes
  [`platformRoutes()`](platform-routes.md) around the routes and
  [`<platform-router-outlet />`](platform-router-outlet.md) in the root component.

## See also

- [`platformRoutes()`](platform-routes.md), which takes the same option for one list of routes
- [`serverUntilLoaded`](server-until-loaded.md)
