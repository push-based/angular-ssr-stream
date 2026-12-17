```ts
import type { RenderOnNavigation, RenderOnRule } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
type RenderOnRule = (navigation: RenderOnNavigation) => 'server' | 'browser' | null | undefined;

interface RenderOnNavigation {
  readonly url: string;
  readonly route: ActivatedRouteSnapshot;
  readonly loaded: boolean;
}
```

A rule decides who renders a page when the navigation to it starts. It goes
wherever `renderOn` takes a value: [on a link](render-on-link.md), in
[`renderOn()`](render-on.md) for a route or a navigation in code,
[on the outlet](platform-router-outlet.md), in [`platformRoutes()`](platform-routes.md)
and in [`providePlatformRouter()`](provide-platform-router.md).

## Parameters

A rule is called with the navigation:

| Field    | Type                     | Description                                                                                                                           |
| -------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `url`    | `string`                 | The URL navigated to, path and query: `/trail/3?tab=map`                                                                              |
| `route`  | `ActivatedRouteSnapshot` | The route the navigation leads to: the last one in the primary outlet. Its `parent` is the route above it                             |
| `loaded` | `boolean`                | Whether the browser had the code of every lazy route on the way before this navigation. `true` when the navigation needs no lazy code |

## Returns

| Answer                | What happens                                                                 |
| --------------------- | ---------------------------------------------------------------------------- |
| `'server'`            | The browser asks for a fragment. It renders the page itself if there is none |
| `'browser'`           | The browser renders the page. No fragment is asked for                       |
| `null` or `undefined` | The rule has no answer, and the next place is asked                          |

## Usage

### Use the one that comes with the package

[`serverUntilLoaded`](server-until-loaded.md) answers from `loaded`:

```ts title="src/app/app.config.ts"
providePlatformRouter({ renderOn: serverUntilLoaded });
```

### Decide from the URL or the route

```ts title="src/app/render-rules.ts"
import type { RenderOnRule } from '@push-based/ngstream-platform-router';

/** Search results change with every key: the browser renders them. */
export const browserForSearch: RenderOnRule = ({ url }) =>
  url.startsWith('/search') ? 'browser' : null;

/** A route says in its own data whether it has data to wait for. */
export const serverForData: RenderOnRule = ({ route }) =>
  route.data['hasData'] === true ? 'server' : 'browser';
```

### Decide from a service

A rule runs in the app's injection context, so `inject()` works in it:

```ts title="src/app/render-rules.ts"
import { Service, inject, signal } from '@angular/core';
import type { RenderOnRule } from '@push-based/ngstream-platform-router';

@Service()
export class Settings {
  readonly useLessData = signal(false);
}

export const browserToSaveData: RenderOnRule = () =>
  inject(Settings).useLessData() ? 'browser' : null;
```

### Bind a rule in a template

A template cannot hold a function. Keep the rule in a property, and bind that:

```ts title="src/app/app.ts"
@Component({
  selector: 'app-root',
  imports: [PlatformRouterOutlet],
  template: `<main><platform-router-outlet [renderOn]="rule" /></main>`,
})
export class App {
  protected readonly rule = browserToSaveData;
}
```

## Good to know

- **It runs once per navigation that could use a fragment**, in the browser, before
  anything is fetched. It does not run for the page load, or when the router keeps
  the page's component.
- **It has to answer at once.** A rule cannot wait for anything: a promise is no
  answer, and the next place is asked.
- **A rule that throws is skipped.** The error is logged, and the next place is
  asked. The navigation goes on.
- **`loaded` is what the router has loaded.** It counts `loadComponent` and
  `loadChildren`, and what a preloading strategy loaded ahead. It does not know
  about code a page imports by itself, in a `@defer` block for instance.

## See also

- [Choose who renders a page](../platform-router/navigation.md#choose-who-renders-a-page)
- [`PLATFORM_ROUTER`](platform-router.md): its report says which place decided
