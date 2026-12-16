A part of a page streams when three things are true:

- it is a `@defer` block with a `hydrate` trigger;
- the block sits directly inside an element;
- its data comes through `HttpClient` or a resource.

Everything else on the page is the shell, which the server sends at once.

## The least code

Three steps. The first two are per part; the third is once per app.

### 1. Put the slow part in a `@defer` block

```angular-html title="page.html"
<section>
  @defer (on immediate; hydrate when widget()) {
    <div>
      @if (widget(); as data) {
        <app-widget [data]="data" />
      } @else {
        <p>Loading…</p>
      }
    </div>
  }
</section>
```

The block is what the server can send later. Give it a `hydrate when` trigger
that turns true when its data is there. The `@else` branch goes out with the
shell, so it is what paints first.

Angular leaves such a block's markup alone until the trigger fires, which is
what lets the server replace it underneath a running application.

### 2. Load its data

```ts title="page.ts"
export class Page {
  // An ordinary request. Nothing here knows about streaming.
  readonly widget = toSignal(inject(HttpClient).get<WidgetData>('/api/widget'));
}
```

The server makes the request and streams the block when the response is in. The
browser asks for the same data, but its request is held back and answered from
the stream. Nothing is fetched twice.

An `httpResource()` streams the same way, since its request goes through
`HttpClient` too. The trigger then asks the resource:

```ts title="page.ts"
export class Page {
  readonly widget = httpResource<WidgetData>(() => '/api/widget');
}
```

```angular-html title="page.html"
<section>
  @defer (on immediate; hydrate when widget.hasValue()) {
    <div>
      @if (widget.value(); as data) {
        <app-widget [data]="data" />
      } @else {
        <p>Loading…</p>
      }
    </div>
  }
</section>
```

### 3. Switch streaming on

This is the setup, and your runtime's page has all of it: pick it from
[the table in Installation](../getting-started/installation.md#install). It
comes to two additions to the app's providers and a server entry that renders
with the streaming renderer.

<!-- include ../_shared/browser-config.md -->

The server entry is where runtimes differ. On Cloudflare Workers it is this:

```ts title="src/worker.ts"
import { createStreamingWorker } from '@push-based/angular-ssr-stream-cloudflare';
import { App } from './app/app';
import { config } from './app/app.config.server';

// config is appConfig plus provideServerRendering().
export default createStreamingWorker({
  rootComponent: App,
  config,
  allowedHosts: ['localhost'],
});
```

With the Angular CLI, it is `withStreaming()` around `@angular/ssr`'s engine;
see [Angular CLI](../getting-started/angular-cli.md).

[The demo](https://angular-ssr-stream-demo.chris-holder.workers.dev/) is a page
built this way: one widget whose data takes five seconds, timed as its HTML
arrives and as it hydrates.

## Rules

- **A block sits directly inside an element.** Angular finds nodes by counting,
  and a block at the root of an `@if`, in an `<ng-container>` or in projected
  content is part of its parent's count. The server logs a warning for such a
  block and leaves it to the client. Wrap it in a `<div>`.
- **Blocks nest.** A block that changes inside an unchanged one is sent by
  itself, and can still be swapped in after the outer block has hydrated.
- **The shell is sent once.** Anything outside a block that changes after the
  shell is taken is rendered by the client, and never appears in the server
  HTML. Text that depends on data, a heading named after what loads, say,
  belongs inside a block, or must not depend on that data. That matters most
  for what crawlers and the first paint see.
- **What a block renders with no data is what paints first.** It is part of the
  shell, so make it a proper loading state, not an empty state: "No results"
  shown until the results arrive reads as an answer.
- **Chunks follow the network, not the document.** They go out in the order
  requests finish, and a request that finishes before the shell is taken lands
  in the shell, with no chunk at all. So a fast API makes a page that doesn't
  seem to stream, and tests must not expect a fixed sequence of chunks. Nothing
  coordinates the order sibling blocks appear in, the way React's experimental
  [`SuspenseList`](https://17.reactjs.org/docs/concurrent-mode-reference.html#suspenselist)
  does: each block appears when its own chunk arrives.
- **Everything in transfer state ships.** A chunk carries the full response of
  each request that finished, whether the page uses all of it or not.

## Choosing the trigger

The trigger decides when a block becomes interactive, and on a streamed page it
also decides whether the block has to wait for the others:

| Trigger                                 | On a streamed page                                                                      |
| --------------------------------------- | --------------------------------------------------------------------------------------- |
| `hydrate when <its data is there>`      | Hydrates as soon as its own chunk has landed. **The one to use**                        |
| `hydrate on idle`, `immediate`, `timer` | Say nothing about the data, so they are held until the stream ends                      |
| `hydrate on viewport`                   | The same, and it only takes markup that arrives before Angular starts or after it fires |
| `hydrate on hover`, `interaction`       | Need Angular's event dispatch contract in the template, which the handler adds          |

The `on immediate` in the examples is the block's other trigger, for when there
is no server markup: on a navigation the browser renders itself, it is what
shows the block.

## Where to go next

- [Data and failures](../streaming/data.md): timeouts, error states, and data
  that does not come through `HttpClient`.
- [Troubleshooting](debugging.md), for a page that arrives all at once or a
  block that stays inert.
- [React Suspense streaming, in Angular](coming-from-react-suspense.md), if you
  know `<Suspense>` from React or Next.js.
- [Analog's streaming SSR, compared](analog-streaming-ssr.md), if you know
  Analog's `renderStream()`.
