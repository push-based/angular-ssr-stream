```ts
import { transferResources } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
function transferResources<F extends (context: never) => unknown>(
  resources: F,
  options?: TransferResourcesOptions,
): F;

interface TransferResourcesOptions {
  toBrowser?: boolean;
  toServer?: boolean;
  loadOn?: 'anywhere' | 'server';
}
```

It needs route resources: Angular 22.2 or later, with
[`withRouterResources()`](https://angular.dev/guide/routing/data-fetching-with-resources)
in `provideRouter()`.

## Parameters

| Parameter   | Type                       | Description                                                                                                           |
| ----------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `resources` | A route's `resources`      | The function you would give the route: it takes the context and returns the resources, or a promise of them. Required |
| `options`   | `TransferResourcesOptions` | Where the values may travel, and where the resources load. Optional                                                   |

## Options

| Option      | Type                     | Default      | Description                                                                                                                                                                             |
| ----------- | ------------------------ | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `toBrowser` | `boolean`                | `true`       | The values the server's render loaded travel with its HTML. The browser's resources start with them and do not load. Always on with `loadOn: 'server'`                                  |
| `toServer`  | `boolean`                | `false`      | The values the browser holds go along with the request for a fragment, for a route that stays on the page. The server's resources start with them and do not load                       |
| `loadOn`    | `'anywhere' \| 'server'` | `'anywhere'` | Where the resources load. With `'server'` the browser never runs `resources`: it gets the values with the server's HTML, and asks the server for them whenever it needs them after that |

## Returns

A function of the same type as `resources`, to put on the route in its place. It
calls yours, and hands the resources it returns to the platform router. With
`loadOn: 'server'` it calls yours on the server only.

## Usage

### Send what the server loaded to the browser

Write the route's `resources` function as Angular has it, and wrap it. This one
loads with `fetch()`, which nothing would answer for the browser:

<!-- code ../../../../examples/platform-router/src/app/trail-resources.ts -->

Standing alone like this, the function needs its parameter typed: `ResourceContext`
comes from `@angular/router`. Written in the route itself, TypeScript knows it:

```ts title="src/app/app.routes.ts"
{
  path: 'trail/:id',
  component: TrailPage,
  resources: transferResources((ctx) => ({
    conditions: resource({
      params: () => ctx.params()['id'] as string,
      loader: ({ params }) => loadConditions(params),
    }),
  })),
}
```

On a navigation the server renders, and on the page load, the browser's
`conditions` starts with the server's value. Its loader runs when the `id`
changes, or on `reload()`.

### Send what the browser holds to the server

For a route that stays while the pages under it change:

```ts title="src/app/app.routes.ts"
{
  path: 'region/:region',
  resources: transferResources(
    (ctx: ResourceContext) => ({
      region: resource({
        params: () => ctx.params()['region'] as string,
        loader: ({ params }) => loadRegion(params),
      }),
    }),
    { toServer: true },
  ),
  children: [
    { path: 'trails', component: RegionTrails },
    { path: 'huts', component: RegionHuts },
  ],
}
```

From `/region/alps/trails` to `/region/alps/huts`, the browser sends `region` with
its request, and the server renders the huts without loading it.
[Send values to the server](../platform-router/data.md#send-values-to-the-server)
says when a route sends, and what the server accepts.

### Keep the server's values on the server

`toBrowser: false` turns the default off: the browser loads the resources itself
when it hydrates the page. That is for values that do not survive JSON, such as an
object whose methods the page calls, on a route that still sends to the server:

```ts
resources: transferResources(regionResources, { toBrowser: false, toServer: true }),
```

A route whose values should not travel at all needs no `transferResources()`.

### Load on the server only

For a loader that only a server can run: one that reads a database, or uses a
secret. The function injects what only the server's config provides:

<!-- code ../../../../examples/platform-router/src/app/note-resources.ts -->

The browser does not run it. Its route gets resources with the same names, which
hold what the server sent and ask the server for more: when the route's
parameters or the query change, on `reload()`, and when the browser renders the
page. [Load on the server only](../platform-router/data.md#load-on-the-server-only)
has the token, the server's config and every case.

## Good to know

- **A value travels as JSON.** A `Date` arrives as a string. A value JSON cannot
  write, such as a `bigint`, stays behind, and is loaded where it is needed.
- **The resource has to have `set()`.** `resource()`, `rxResource()` and
  `httpResource()` do. After it was given a value, its `status()` is `'local'`.
- **A resource that failed or is still loading sends nothing.** The other side
  loads it.
- **With `toServer`, the server renders from what a browser sent.** Leave it off
  for a resource that decides what somebody may see.
- **`toServer` is for a route that is on the page and stays as it is**, with the
  same parameters and the same query. Any other route's values are not sent.
- **Both sides must have the same routes.** A value is matched to its route by the
  route's `path` and its place among the routes with `transferResources()` that the
  URL leads to. Where the two sides disagree, the value is dropped and loaded.
- **Without the platform router it does nothing.** In an app that does not use
  `platformRoutes()`, the function it returns behaves like yours. With
  `loadOn: 'server'` it throws in the browser then: there is nobody to ask.
- **With `loadOn: 'server'`, the browser's resources are read-only**, and one
  request brings the values of all the resources of the route. A loader's error
  arrives without its cause, and a value JSON cannot write arrives as an error.
- **`loadOn: 'server'` needs the server to answer requests for values.**
  [`createPlatformRouterHandler()`](create-platform-router-handler.md) does. A
  handler of your own calls
  [`loadRouteResources()`](load-route-resources.md).

## See also

- [Load data](../platform-router/data.md), for every way a page's data is kept
  from loading twice
- [`createPlatformRouterHandler()`](create-platform-router-handler.md), whose
  `maxRequestBytes` limits what a browser may send
- [`RESOURCES_LOADER`](resources-loader.md), which is how the browser asks the
  server for values
- [Data fetching with resources](https://angular.dev/guide/routing/data-fetching-with-resources),
  in Angular's docs
