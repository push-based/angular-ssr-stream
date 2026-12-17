On a navigation the server renders, the page's data is loaded twice unless
something prevents it: the server loads it to render the HTML, and the browser
runs the same code to hydrate that HTML. This page says what the platform router
does about each way of loading data, and what you add where it does nothing by
itself.

| How the data is loaded                                                 | Does the browser load it again?                                        |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `HttpClient`, `httpResource()`: in a component, a resolver, a resource | No. [The answer comes with the fragment](#requests-through-httpclient) |
| A route's `resources`, wrapped in `transferResources()`                | No. [The value comes with the fragment](#route-resources)              |
| `resource()` with an `id`                                              | No. [Angular carries it](#a-resource-with-an-id)                       |
| `fetch()`, an SDK or a socket, with none of the above                  | Yes                                                                    |
| Anything in a guard                                                    | Yes. Guards run before the fragment is asked for                       |

All of it holds for the page load as well: the same values are in the page's
HTML, where Angular's hydration reads them.

## Requests through `HttpClient`

Nothing to set up. The server makes the page's requests, and their answers come
with the fragment. The browser's requests are answered from the fragment instead
of the network, wherever they are made: in a component, in a route's `resolve`, or
in a route's `resources`.

Here the page loads its trail itself, with `httpResource()`:

<!-- code ../../../../examples/platform-router/src/app/pages/trail-page.ts -->

On a navigation, the server makes this request and renders the name into the
fragment. The browser creates the component too, to hydrate it, and gets the
answer from the fragment. Going from one trail to the next keeps the component,
and then it is the browser that makes the request.

The answers are held for that one navigation. Once the page has settled they are
dropped, so a later request for the same URL goes to the network.

## Route resources

From Angular 22.2 a route can load its data as
[resources](https://angular.dev/guide/routing/data-fetching-with-resources): the
router waits for them, and binds their values to the page's inputs. Route
resources are in developer preview in Angular. Turn them on with
`withRouterResources()`:

<!-- code ../../../../examples/platform-router/src/app/app.config.ts -->

A resource that loads through `HttpClient` is covered by the section above. One
that loads another way is not: the server would load it, and the browser again.
`transferResources()` goes around the route's `resources` function and sends the
values along:

<!-- code ../../../../examples/platform-router/src/app/trail-resources.ts -->

The route takes what it returns, in place of the function:

<!-- code ../../../../examples/platform-router/src/app/app.routes.ts -->

The page gets the value as an input, as it does without the platform router. It is
`conditions` in the trail's page above.

### What happens on a navigation

1. The server runs the route's `resources` function and loads `conditions`, to
   render the page.
2. The value travels with the fragment.
3. The browser runs the same function. Its resource is given the value at once,
   and never calls its loader.

After that the resource is the browser's own:

| What happens next                                                  | Who loads                                                  |
| ------------------------------------------------------------------ | ---------------------------------------------------------- |
| The route is kept with another parameter: `/trail/1` to `/trail/2` | The browser. The resource's `params` changed               |
| The app calls `reload()`                                           | The browser                                                |
| The browser renders the page: `renderOn`, or no fragment came      | The browser                                                |
| The visitor goes to the page again, and the server renders it      | The server. The route's resources are made anew every time |

### What can travel

- **Values that JSON can carry.** A value is written with `JSON.stringify()`, so a
  `Date` arrives as a string, and a `Map` or a class instance as a plain object.
  A value JSON cannot write at all, such as a `bigint` or `undefined`, stays
  behind, and the browser loads it.
- **Resources that are done.** One that is still loading when the render is over,
  or that failed, has no value to send. The browser's loader runs for it. For a
  page that [arrives in parts](streaming.md), the render is over for a resource
  when the first part is sent: the later parts bring no values.
- **Resources that can be set.** The browser gives the value with the resource's
  `set()`, so its `status()` is `'local'` afterwards, not `'resolved'`.
  `resource()`, `rxResource()` and `httpResource()` have `set()`. A resource made
  read-only with `asReadonly()` does not, and loads as ever.

`nonBlocking()` resources and an `async` `resources` function work the same.

### Send values to the server

The server renders a fragment in an app that starts from nothing. A route that
stays on the page, such as a route without a component around a section of the
app, has loaded its resources in the browser already, and the server loads them
again for every page under it.

With `toServer`, the browser sends what it holds, and the server's resources
start with that:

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

From `/region/alps/trails` to `/region/alps/huts`, the request for the fragment
carries `region`, and the server renders the huts without loading the region.

- **Only a route that stays as it is sends.** It has to be on the page already,
  with the same parameters and the same query. From `/region/alps/trails` to
  `/region/jura/huts` nothing is sent: the server loads the Jura, and so does the
  browser, whose resource has new `params`.
- **The request becomes a `POST`**, with the values as its JSON body. Other
  requests for fragments stay a `GET`.
- **The server takes 64 kB at most.** A request with more is refused, and the
  browser asks again without the values. `maxRequestBytes` of
  [`createPlatformRouterHandler()`](../api/create-platform-router-handler.md)
  changes the limit.

> [!WARNING]
> With `toServer`, the server renders from what a browser sent, and a browser can
> send anything. That is safe for data the visitor could have had anyway. Leave it
> off where the resource decides what somebody may see: load the user, their role
> and their permissions on the server, every time.

## A resource with an `id`

Angular carries the value of a `resource()` that has an `id` from the server to the
browser, in the page's transfer state. The platform router makes that hold for a
fragment too, so it also covers a resource in a component:

```ts title="src/app/pages/packing-tips.ts"
import { Component, resource } from '@angular/core';
import { loadTips } from '../tips';

@Component({
  selector: 'app-packing-tips',
  template: `
    @for (tip of tips.value(); track tip) {
      <p>{{ tip }}</p>
    }
  `,
})
export class PackingTips {
  protected readonly tips = resource({ id: 'packing-tips', loader: loadTips, defaultValue: [] });
}
```

The `id` is all Angular goes by. It does not look at the resource's `params`, so
give two resources that can be on a page together two ids. For a route's
resources, prefer `transferResources()`: it needs no ids, and it matches a value
to the route it was loaded for. `id` needs Angular 22.

## What still loads twice

- **A request in a guard.** Guards run before the fragment is asked for. Keep what
  a guard needs small, or read it from state the app already has.
- **`fetch()`, an SDK or a socket in a component**, without an `id`. Move it into
  the route's `resources`, or give the resource an `id`.

## Where to go next

- [`transferResources()`](../api/transfer-resources.md) in the API.
- [How a navigation works](how-it-works.md): when each of these runs.
- [Fallbacks and limits](limits.md#data): what a fragment cannot do yet.
