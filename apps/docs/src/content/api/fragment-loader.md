```ts
import {
  FRAGMENT_LOADER,
  type FragmentLoader,
  fetchFragment,
} from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
const FRAGMENT_LOADER: InjectionToken<FragmentLoader>;

type FragmentLoader = (url: string, signal?: AbortSignal) => Promise<FragmentPayload | null>;

const fetchFragment: FragmentLoader; // the default
```

## Parameters

| Parameter | Type          | Description                                                         |
| --------- | ------------- | ------------------------------------------------------------------- |
| `url`     | `string`      | The page's path and query, as the router has it: `/trail/1?tab=map` |
| `signal`  | `AbortSignal` | Aborts when another navigation takes over                           |

## Returns

A promise of the fragment, or of `null` to have the browser render the page. If it
rejects, the browser renders the page too, and a warning is logged.

`fetchFragment` asks the server each time, and gives up after ten seconds.

## Usage

### Skip the server for some pages

```ts title="src/app/app.config.ts"
export const appConfig: ApplicationConfig = {
  providers: [
    // …
    {
      provide: FRAGMENT_LOADER,
      useValue: (async (url, signal) =>
        url.startsWith('/settings') ? null : fetchFragment(url, signal)) satisfies FragmentLoader,
    },
  ],
};
```

To leave a page to the browser, [`renderOn`](../platform-router/navigation.md#choose-who-renders-a-page)
is simpler: on a link, a route, the outlet or the app.

### Fetch a page ahead of the click

[The navigation guide](../platform-router/navigation.md#fetch-a-page-ahead-of-the-click)
has a loader that answers from fragments fetched when the pointer reaches a link.

## Good to know

- **A fragment holds data as it was when it was fetched.** If you keep one, decide how
  long it may be used.
- **A fragment can be personal.** The server sends it with `Cache-Control: no-store`.
  Do not share one between visitors.

## See also

- [The wire format](../reference/platform-router.md#the-wire-format), for what a
  `FragmentPayload` holds
