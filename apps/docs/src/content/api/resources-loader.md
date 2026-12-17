```ts
import {
  RESOURCES_LOADER,
  type ResourcesLoader,
  fetchResources,
} from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
const RESOURCES_LOADER: InjectionToken<ResourcesLoader>;

type ResourcesLoader = (url: string) => Promise<ResourcesPayload | null>;

const fetchResources: ResourcesLoader; // the default
```

It is how the browser asks the server for the values of route resources with
[`transferResources(…, { loadOn: 'server' })`](transfer-resources.md). An app
without such a route never calls it.

## Parameters

| Parameter | Type     | Description                                                         |
| --------- | -------- | ------------------------------------------------------------------- |
| `url`     | `string` | The page's path and query, as the router has it: `/trail/1?tab=map` |

## Returns

A promise of the values, or of `null` when the server has none. On `null`, and
when it rejects, the resources that asked have the status `'error'`.

`fetchResources` sends a `GET` to the fragment's URL with the header
`x-fragment-only: resources`, and gives up after ten seconds. It does not send
the build's id: a tab from before a deployment still gets its values.

## Usage

### Ask the way your fragment loader asks

An app that replaced [`FRAGMENT_LOADER`](fragment-loader.md), to send a header
with every request, does the same here. `fragmentUrl()` gives the address, and
the header says that values are asked for:

```ts title="src/app/app.config.ts"
import {
  FRAGMENT_ONLY_HEADER,
  RESOURCES_LOADER,
  type ResourcesLoader,
  type ResourcesPayload,
  fragmentUrl,
} from '@push-based/ngstream-platform-router';
import { Session } from './session';

function loadValuesAs(session: Session): ResourcesLoader {
  return async (url) => {
    const response = await fetch(fragmentUrl(url), {
      headers: {
        [FRAGMENT_ONLY_HEADER]: 'resources',
        authorization: `Bearer ${session.token()}`,
      },
    });
    return response.ok ? ((await response.json()) as ResourcesPayload) : null;
  };
}

export const appConfig: ApplicationConfig = {
  providers: [
    // …
    { provide: RESOURCES_LOADER, useFactory: () => loadValuesAs(inject(Session)) },
  ],
};
```

## Good to know

- **The answer has to be for the URL that was asked.** When its `url` is another,
  the browser takes it for a redirect and navigates there.
- **Values can be personal.** The server sends them with `Cache-Control: no-store`.
  Do not share an answer between visitors.
- **One request at a time for a URL.** Routes that ask for the same URL while a
  request is under way share its answer.

## See also

- [Load on the server only](../platform-router/data.md#load-on-the-server-only),
  for when the browser asks
- [`loadRouteResources()`](load-route-resources.md), which answers on the server
- [The wire format](../reference/platform-router.md#the-wire-format), for what a
  `ResourcesPayload` holds
