```ts
import {
  FRAGMENT_LOADER,
  type FragmentLoader,
  fetchFragment,
} from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
const FRAGMENT_LOADER: InjectionToken<FragmentLoader>;

type FragmentLoader = (
  url: string,
  signal?: AbortSignal,
  request?: FragmentRequest,
) => Promise<FragmentPayload | null>;

const fetchFragment: FragmentLoader; // the default
```

## Parameters

| Parameter | Type              | Description                                                                                                                                                            |
| --------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `url`     | `string`          | The page's path and query, as the router has it: `/trail/1?tab=map`                                                                                                    |
| `signal`  | `AbortSignal`     | Aborts when another navigation takes over                                                                                                                              |
| `request` | `FragmentRequest` | What goes to the server with it: the values of route resources with [`toServer`](../platform-router/data.md#send-values-to-the-server). Not there when nothing is sent |

## Returns

A promise of the fragment, or of `null` to have the browser render the page. If it
rejects, the browser renders the page too, and a warning is logged.

`fetchFragment` asks the server each time, and gives up after ten seconds. With a
`request` it sends a `POST`; if the server refuses that as too large, it asks
again without.

A fragment that [comes in parts](../platform-router/streaming.md) resolves with its
first part. The rest is its `chunks`, an `AsyncIterable` that `fetchFragment` fills
from the response as it arrives and the platform router reads. The ten seconds are for
the first part; what follows has the server's own limit. `signal` then also aborts
when the page is left before its last part.

## Usage

### Skip the server for some pages

```ts title="src/app/app.config.ts"
export const appConfig: ApplicationConfig = {
  providers: [
    // …
    {
      provide: FRAGMENT_LOADER,
      useValue: (async (url, signal, request) =>
        url.startsWith('/settings')
          ? null
          : fetchFragment(url, signal, request)) satisfies FragmentLoader,
    },
  ],
};
```

To leave a page to the browser, [`renderOn`](../platform-router/navigation.md#choose-who-renders-a-page)
is simpler: on a link, a route, the outlet or the app.

### Take fragments from prerendered pages

[`fetchFragmentFromPage`](fetch-fragment-from-page.md) is a loader that fetches the
page's own document and cuts the fragment out of it, so that no server renders
anything for a click:

```ts
{ provide: FRAGMENT_LOADER, useValue: fetchFragmentFromPage }
```

### Fetch a page ahead of the click

[The navigation guide](../platform-router/navigation.md#fetch-a-page-ahead-of-the-click)
has a loader that answers from fragments fetched when the pointer reaches a link.

## Good to know

- **A fragment holds data as it was when it was fetched.** If you keep one, decide how
  long it may be used.
- **A fragment in parts can be used once**, because its `chunks` can be read once.
  Hand each out one time, as the prefetching loader does.
- **A loader that fetches the URL itself gets a whole fragment**, unless it sends
  `Accept: application/x-ndjson` and reads the lines. Go through `fetchFragment` to
  get parts.
- **A fragment can be personal.** The server sends it with `Cache-Control: no-store`.
  Do not share one between visitors.
- **Pass `request` on.** A loader that leaves it out still gets a fragment: the
  server then loads what the browser would have sent. A fragment rendered from a
  `request` fits that request only, so do not keep it for another.

## See also

- [The wire format](../reference/platform-router.md#the-wire-format), for what a
  `FragmentPayload` holds
