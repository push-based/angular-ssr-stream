```ts
import { serverUntilLoaded } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
const serverUntilLoaded: RenderOnRule;
```

A [rule](render-on-rule.md) for `renderOn`. The server renders a page for as long
as the browser does not have the code of its route, and the browser does from
then on.

| The navigation leads to                        | Who renders it |
| ---------------------------------------------- | -------------- |
| A lazy route the browser has not loaded yet    | The server     |
| A lazy route it has loaded, or has preloaded   | The browser    |
| A route with a `component`, in the main bundle | The browser    |

## Usage

### For the whole app

```ts title="src/app/app.config.ts"
import { provideRouter } from '@angular/router';
import {
  platformRoutes,
  providePlatformRouter,
  serverUntilLoaded,
} from '@push-based/ngstream-platform-router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(platformRoutes(routes)),
    providePlatformRouter({ renderOn: serverUntilLoaded }),
    // …
  ],
};
```

The first click to a lazy page shows the server's HTML, and the page's code
loads meanwhile. Every later click to it is rendered by the browser: no request
for a fragment, and no render on your server.

### For one route

```ts title="src/app/app.routes.ts"
{
  path: 'trail/:id',
  loadComponent: () => import('./pages/trail-page').then((m) => m.TrailPage),
  data: renderOn(serverUntilLoaded),
}
```

### In a rule of your own

It is a function. Call it, and decide the rest yourself:

```ts title="src/app/render-rules.ts"
import { type RenderOnRule, serverUntilLoaded } from '@push-based/ngstream-platform-router';

/** The trail's page always comes from the server; the others until their code is here. */
export const rule: RenderOnRule = (navigation) =>
  navigation.url.startsWith('/trail/') ? 'server' : serverUntilLoaded(navigation);
```

## Good to know

- **The browser then loads the page's data itself.** A page that makes several
  requests, one after the other, was faster from the server, and still is. Use
  this for pages where the code is what takes long, not the data.
- **A preloading strategy counts.** With `withPreloading(PreloadAllModules)`, most
  routes are loaded soon after the page, and the browser renders them from then on.
- **A route in the main bundle is always loaded**, so the browser renders it.

## See also

- [`RenderOnRule`](render-on-rule.md), for what `loaded` counts
- [Decide at the click](../platform-router/navigation.md#decide-at-the-click)
