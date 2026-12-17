A fragment does not have to wait for the page's slowest request. In an app that
is set up for [out-of-order streaming](../streaming/overview.md), the server
sends the page's component as soon as the route is settled, with a loading state
where data is missing. Each part follows in the same response when its request
has been answered, and the browser hydrates it.

In [the demo](https://ngstream-fragments-demo.chris-holder.workers.dev/), a
trail's page makes two requests, which take 250 and 600 ms. After a click on a
trail, measured in Chrome against a local server:

| The fragment is sent… | The page is shown after | With the trail after | With its reports after |
| --------------------- | ----------------------- | -------------------- | ---------------------- |
| Whole                 | about 640 ms            | about 640 ms         | about 640 ms           |
| In parts              | about 30 ms             | about 290 ms         | about 640 ms           |

Either way all 39 elements of the page are the server's, Angular hydrates every
one of them, and the browser sends no request to the API.

## What it needs

The two providers a streamed page needs, in the app config:

<!-- code ../../../../demos/platform-router/src/app/app.config.ts -->

- **`streamHttpInterceptor`** tells the server's render which requests are still
  out. In the browser it holds a request back while the server is making the
  same one, and answers it from the part that brings the response.
- **`provideStreamHydration()`** goes after `provideClientHydration()`. It lets a
  `@defer` block take markup that arrives after its page.

Both come from [`@push-based/ngstream-core`](../reference/core.md), which the
platform router brings with it. On Angular 21, add `withIncrementalHydration()` to
`provideClientHydration()`; Angular 22 has it on by default.

That is all. The server needs no change: `createPlatformRouterHandler()` sends
parts to an app with these providers, and whole fragments to one without. Your
pages do not have to be streamed for it either. An
[adapter](../getting-started/installation.md) streams the first load, and a
fragment comes in parts on a page that Angular rendered itself too.

## Write the page for it

The rule is the one for a streamed page: what waits for data goes in a `@defer`
block with a `hydrate` trigger, and the block shows a loading state until the
data is there. This is the demo's
[first page](../../../../demos/platform-router/src/app/pages/catalog.ts),
shortened:

```ts title="src/app/pages/catalog.ts"
@Component({
  selector: 'demo-catalog',
  imports: [RouterLink],
  template: `
    <h1>Open a trail</h1>

    @defer (on immediate; hydrate when trails()) {
      @if (trails(); as list) {
        <ul>
          @for (trail of list.trails; track trail.id) {
            <li>
              <a [routerLink]="['/trail', trail.id]">{{ trail.name }}</a>
            </li>
          }
        </ul>
      } @else {
        <p>The trails are on their way.</p>
      }
    }
  `,
})
export class Catalog {
  protected readonly trails = toSignal(inject(HttpClient).get<TrailsResponse>('/api/trails'));
}
```

The heading is in the first part. So is the block, showing "The trails are on
their way." The list follows in a second part, and Angular hydrates the block
then. Blocks can be nested: the demo's
[trail page](../../../../demos/platform-router/src/app/pages/trail.ts) has one
inside another, and arrives in three parts.

[Making something stream](../guides/making-something-stream.md) has the rules for
such a block, and [Data and failures](../streaming/data.md) says which data the
server waits for.

### What is not in a block

It is in the first part, as it is before the data arrives. The response still
comes with the fragment, so the browser does not ask for it again, but it is the
browser that renders what depends on it:

```angular-html
<h1>Open a trail</h1>
<!-- Not in a block: empty in the first part, then rendered by the browser. -->
@if (trails(); as list) {
  <p>{{ list.trails.length }} trails</p>
}
```

That works, and nothing is hydrated in it. Put it in a block to have the server
render it.

## See the parts

Ask for a fragment the way the browser does. The server answers a request that
accepts `application/x-ndjson` in parts, a line of JSON for each:

```bash
curl -N -H 'accept: application/x-ndjson' http://localhost:4200/_fragment/trail/2
```

```text
{"url":"/trail/2","markup":"<demo-trail …>…This trail is on its way.…","pending":["GET /api/trails/2","GET /api/trails/2/reports"],…}
{"chunk":{"b":[{"id":"d0",…}],"p":["GET /api/trails/2/reports"],…},"markup":{"d0":"…<h1>Three Tarns</h1>…"}}
{"chunk":{"b":[{"id":"d1",…}],"p":[],"done":true,…},"markup":{"d1":"…<ul class=\"reports\">…"}}
```

Without that header the same URL answers with the whole fragment as one JSON
value, which is what a browser tab gets.
[What is sent](how-it-works.md#what-is-sent) describes both.

In the app, the report on the latest navigation says whether its fragment came
in parts:

```ts
readonly navigation = inject(PLATFORM_ROUTER).last;
// { url: '/trail/2', source: 'fragment', streamed: true, loadMs: 29, markupLength: 369 }
```

`loadMs` and `markupLength` are those of the first part.

## When a fragment is whole

- **The app does not have the two providers.** The server then waits for every
  request, as Angular's own render does.
- **No request is out when the route is settled.** A page without data, or one
  whose data a resolver loaded, is complete in its first part.
- **The request does not accept `application/x-ndjson`.** `fetchFragment` does.
  A [loader of your own](../api/fragment-loader.md) that fetches the URL itself
  gets one JSON value.
- **The fragment is cut out of a prerendered page**, with
  [`fetchFragmentFromPage`](prerendering.md). Such a page was rendered to its
  end before it became a file.
- **The handler was created with `stream: false`**:

  ```ts
  createPlatformRouterHandler({ config, allowedHosts, stream: false });
  ```

- **Something between the server and the browser holds the response back**, such
  as a proxy or compression that buffers. The parts then arrive together, and
  the page is right all the same. See
  [Proxies and timeouts](../guides/production.md#proxies-and-timeouts).

## When something goes wrong

- **The visitor leaves the page before its last part.** The request is aborted,
  the server stops rendering, and the parts that are still out are dropped.
- **The render fails or runs out of time after its first part.** `timeoutMs` is
  for the whole render, all parts included. The response ends where it is. The
  browser keeps what it has hydrated and makes the requests that were still out
  itself, so the rest of the page is rendered by the browser. The server logs
  the error after `[platform-router]`.
- **The connection breaks.** The same: the browser fetches what is missing.

Before the first part, a failure is what it is for a whole fragment: the server
answers `500`, and the browser renders the page.

## Good to know

- **The first part is live while the rest loads.** Its links and buttons are
  hydrated when it is shown.
- **A block hydrates when its part has arrived**, not before. That holds when its
  condition is already true in the browser, because a store has the data from an
  earlier page: the block waits for the server's markup, and is not rendered
  twice.
- **Of the `@defer` triggers, `hydrate when` is the one that works in a
  fragment**, in parts or whole; see
  [What the page may use](limits.md#what-the-page-may-use).
- **Requests are held back from the moment the page is put in the outlet.** A
  resolver's request was answered before the first part, on the server too, so
  it is in it. A [route resource](routes.md#load-data) that does not block the
  navigation starts earlier than the outlet: if its answer is not in the first
  part, the browser asks for it as well.
- **A route's resources travel with the first part.** With
  [`transferResources()`](data.md#route-resources), the values the server has
  when it sends the first part are in it, and the browser's resources start with
  them. A resource that is still loading then, which only one in `nonBlocking()`
  can be, is loaded by the browser too. On a route whose resources
  [load on the server only](data.md#load-on-the-server-only), the browser asks
  the server for its value instead.
- **A fragment in parts can be read once.** A loader that keeps fragments, to
  [fetch a page ahead of the click](navigation.md#fetch-a-page-ahead-of-the-click)
  for instance, hands each out once.

Next: [How a navigation works](how-it-works.md).
