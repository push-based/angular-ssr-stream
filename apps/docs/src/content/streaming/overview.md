A server-rendered Angular page is sent when it is finished, so it is as slow as
its slowest request. Streamed, it is sent as it gets ready, over one response:

1. **The shell.** The server starts the app, waits for the route and its
   `@defer` blocks to exist, not for their data, and sends that. The browser
   loads Angular and hydrates it while the response is still open.
2. **The chunks.** Each time a request finishes and the app has rendered the
   result, the server sends every `@defer` block that changed: its markup, its
   hydration data, and the responses it was made from. A small inline script
   puts the markup in place, whether or not Angular is running yet.
3. **Hydration.** A block hydrates against the streamed markup when its trigger
   fires. Nothing is fetched twice: the browser holds back a request the server
   is already making until the answer arrives on the stream.

## One page load, step by step

There is no second request, and the browser does not fetch. Step through one
page load. Its two slow parts arrive in the order their data does, not the
order of the page, and each one hydrates on its own:

<!-- figure response -->

The page and its response are made up, and cut down to what does the work.
[One response, flush by flush](../concepts/walkthrough.md) takes a real one
apart.

## What you write

Each slow part goes in a `@defer` block with a `hydrate` trigger. Its data is
loaded the way it always was:

```ts title="product.ts"
export class Product {
  readonly reviews = toSignal(inject(HttpClient).get<Review[]>('/api/reviews'));
}
```

```angular-html title="product.html"
<section>
  @defer (on immediate; hydrate when reviews()) {
    <div>
      @if (reviews(); as list) {
        <app-reviews [reviews]="list" />
      } @else {
        <p>Loading the reviews…</p>
      }
    </div>
  }
</section>
```

Once per app, two providers go in the config and the server entry renders with
the streaming renderer. Your [runtime's page](../getting-started/installation.md#install)
has both.

Anything outside such a block is the shell, and the shell waits for nothing but
the route. [Making something stream](../guides/making-something-stream.md) has
the rules, and [Data and failures](data.md) what counts as data.

## What changes for the reader

- **The first paint no longer waits for data.** The shell holds every part that
  needs none, and a loading state for each part that does.
- **The page can be used early.** The shell is hydrated while the slow parts
  load, so its links and buttons work.
- **Parts arrive in the order their data does.** A slow part at the top does
  not hold back a fast one below it. That is what
  ["out of order"](../concepts/why-stream-out-of-order.md) means.

## What it does not change

- **A slow request is as slow as before.** The page is complete at the same
  moment. Streaming keeps the rest of it from waiting.
- **The status code goes out with the shell.** A part that fails later cannot
  turn the response into an error page or a redirect; see
  [Status codes and redirects](../guides/production.md#status-codes-and-redirects).
- **Later pages are Angular's own navigation.** This is about the first load.
  With the [platform router](../platform-router/overview.md), the page after a
  click is rendered by the server too, and
  [arrives in parts](../platform-router/streaming.md) the same way.
- **A streamed page is rendered for every request.** It is sent with
  `Cache-Control: no-store`. Keeping rendered parts between requests is what
  the [server render cache](../caching/overview.md) is for.

## How it gets into the page

Angular has no streaming of its own, but it has the half that is hard to add
from outside. A `@defer` block with a `hydrate` trigger stays plain server HTML
until the trigger fires. The running app is not looking at that markup yet, so
the server can replace it underneath.
[Does Angular support streaming SSR?](../concepts/angular-streaming-ssr.md)
has the longer answer, and
[Wire format and internals](../concepts/internals.md) the details.

This leans on Angular internals, which is why the supported versions are the
ones CI proves; see
[Compatibility](../getting-started/installation.md#compatibility).
