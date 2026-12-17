```ts
import { loadRouteResources } from '@push-based/ngstream-platform-router/server';
```

```ts title="Signature"
function loadRouteResources(options: LoadRouteResourcesOptions): Promise<ResourcesPayload | null>;

interface LoadRouteResourcesOptions {
  config: ApplicationConfig;
  url: string;
  platformProviders?: StaticProvider[];
  timeoutMs?: number;
}
```

It answers a browser that asks for values only: what the resources of the routes
with [`transferResources(…, { loadOn: 'server' })`](transfer-resources.md) hold
at a URL. [`createPlatformRouterHandler()`](create-platform-router-handler.md)
calls it for you. Call it yourself in a handler of your own.

## Options

| Option              | Type                | Default  | Description                                                  |
| ------------------- | ------------------- | -------- | ------------------------------------------------------------ |
| `config`            | `ApplicationConfig` | Required | The app's server config, the one its pages are rendered with |
| `url`               | `string`            | Required | The page's URL, absolute and without `/_fragment`            |
| `platformProviders` | `StaticProvider[]`  | None     | Providers for this request only, such as the request itself  |
| `timeoutMs`         | `number`            | `10_000` | How long it may take, in milliseconds, before it is given up |

## Returns

A promise of a `ResourcesPayload`: the URL the server's router ended up on, and
one entry for each route with `loadOn: 'server'` that the URL leads to. It is
`null` when a guard refused the navigation. It rejects when the navigation
fails, which it does when a resource that blocks it fails, and when it takes too
long.

## What it does

It creates the app as [`renderFragment()`](render-fragment.md) does, and
navigates its router to the URL. Guards, resolvers and redirects run as they do
for a page. The navigation waits for the resources that block it, and the others
are waited for after it. No component is created, and nothing is rendered.

## Usage

### Pass the request to the app

A request for values has the header `x-fragment-only: resources`. The handler in
[`renderFragment()`](render-fragment.md#pass-the-request-to-the-app) looks for
it, and gives both functions the request, so that a guard or a loader can read a
cookie.

## Good to know

- **It does not check the host**, and neither does `renderFragment()`. Check it
  before you call either.
- **Only routes with `loadOn: 'server'` are in the answer.** The resources of
  other routes are loaded for the navigation all the same, since the router
  loads them.
- **It waits for every resource**, the ones in `nonBlocking()` too, in an app
  that streams as well: no resource in its answer is still loading.
- **A resource that failed is named in `failed`**, without the error. One that
  blocks the navigation makes the whole call reject instead.

## See also

- [Load on the server only](../platform-router/data.md#load-on-the-server-only)
- [`RESOURCES_LOADER`](resources-loader.md), which asks in the browser
- [The wire format](../reference/platform-router.md#the-wire-format), for what it
  returns
