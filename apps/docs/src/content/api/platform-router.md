```ts
import { PLATFORM_ROUTER } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
const PLATFORM_ROUTER: InjectionToken<PlatformRouter>;

class PlatformRouter {
  readonly last: Signal<NavigationReport | null>;
}

interface NavigationReport {
  url: string;
  source: 'fragment' | 'client';
  reason?: string; // one of the reasons below
  decidedBy?: 'navigation' | 'route' | 'outlet' | 'routes' | 'app' | 'default';
  loadMs?: number;
  markupLength?: number;
  streamed?: boolean;
}
```

It is provided in root: inject it, and provide nothing.

## Properties

`last` is a signal. It is `null` until the first navigation, then a report:

| Field          | Type                     | Description                                                                                  |
| -------------- | ------------------------ | -------------------------------------------------------------------------------------------- |
| `url`          | `string`                 | The URL navigated to                                                                         |
| `source`       | `'fragment' \| 'client'` | `'fragment'` when the server rendered the page, `'client'` when the browser did              |
| `reason`       | `string`                 | With `'client'`: why there was no fragment                                                   |
| `decidedBy`    | `string`                 | Which `renderOn` the navigation went by; see below                                           |
| `loadMs`       | `number`                 | How long the fragment took to arrive, in milliseconds: its first part, when it came in parts |
| `markupLength` | `number`                 | The size of its markup, in characters: of its first part, when it came in parts              |
| `streamed`     | `boolean`                | `true` when the fragment [came in parts](../platform-router/streaming.md). Not set otherwise |

## Reasons

| `reason`                | What happened                                                                    |
| ----------------------- | -------------------------------------------------------------------------------- |
| `'first navigation'`    | It was the page load                                                             |
| `'route reused'`        | The router kept the component, or put back one a `RouteReuseStrategy` had stored |
| `'browser asked for'`   | A `renderOn` says `'browser'`. `decidedBy` says which one                        |
| `'no fragment'`         | The server had none, or failed                                                   |
| `'hydration is off'`    | The page was not rendered on the server, or not hydrated                         |
| `'templates not named'` | The page's templates do not have the ids a fragment needs                        |
| `'not adopted'`         | A fragment came, and did not fit the page the browser was about to show          |

[When the browser renders instead](../platform-router/limits.md#when-the-browser-renders-instead)
says what to do about each.

## Who decided

`decidedBy` names the place whose `renderOn` answered first. It is not there when
the navigation never got to that question: the page load, a route the router
reused.

| `decidedBy`    | The answer came from                                              |
| -------------- | ----------------------------------------------------------------- |
| `'navigation'` | The link's `renderOn`, or `renderOn()` in the navigation's `info` |
| `'route'`      | `renderOn()` in the `data` of a route the navigation leads to     |
| `'outlet'`     | `[renderOn]` on `<platform-router-outlet />`                      |
| `'routes'`     | The option of [`platformRoutes()`](platform-routes.md)            |
| `'app'`        | [`providePlatformRouter()`](provide-platform-router.md)           |
| `'default'`    | Nobody said anything, so the server was asked                     |

## Usage

### Show who rendered the page

A component like this in the corner of the page saves a lot of guessing while you
develop:

<!-- code ../../../../examples/platform-router/src/app/navigation-log.ts -->

### Report it

Send each one to your analytics, to see how many navigations use a fragment:

```ts title="src/app/app.ts"
export class App {
  constructor() {
    const { last } = inject(PLATFORM_ROUTER);

    effect(() => {
      const navigation = last();
      if (navigation !== null) {
        console.log(navigation.source, navigation.reason ?? navigation.loadMs);
      }
    });
  }
}
```

## Good to know

- Its other methods are for the resolver and the outlet. Do not call them.

## See also

- [Fallbacks and limits](../platform-router/limits.md)
- [How a navigation works](../platform-router/how-it-works.md)
