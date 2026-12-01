## Streaming

- **It leans on Angular internals**: the layout of serialized hydration data,
  `ɵannotateForHydration`, the dehydrated block registry,
  `DeferBlockFixture`'s way of rendering a block, and for event replay the
  early event dispatch contract (`window._ejsas`), the event contract Angular
  replaces it with, and the switch that turns the HTTP transfer cache off. This
  is why the supported
  Angular versions are the ones CI checks, listed under
  [Compatibility](../getting-started/installation.md#compatibility).
- **`hydrate when` is rendered by hand on the server.** Angular renders it during
  a template update, which throws `NG0600` from the second request on if the
  component has signal queries. The buffered fallback cannot work around that, so
  it renders without incremental hydration and leaves `@defer` blocks to the
  client.
- **`hydrate on viewport`** blocks only take streamed markup that arrives before
  Angular starts, or after the trigger has fired; its observer cannot follow
  replaced elements.
- **A click made before Angular starts is lost when its block hydrates as
  Angular starts.** That is a `hydrate when` block whose chunk arrived before
  Angular did: its condition is true from the first moment, Angular hydrates
  the block before it replays the clicks it queued, and the click is dropped.
  Angular does the same on a page that was not streamed. Every other click on
  a block that has not hydrated yet is replayed: one made once Angular is
  running, which also hydrates the block at once, and one on a block with any
  other trigger.
- **A click on a block that is held until the stream ends waits for it.**
  Blocks with an `idle`, `immediate`, `timer` or `viewport` trigger are held;
  the click hydrates the block and runs when the last chunk has arrived.
- **Event replay needs Angular's event dispatch contract in the template**,
  which the handler adds when given `eventDispatchContract`. So do
  `hydrate on hover` and `hydrate on interaction`.
- **No CSP nonce** on the inline scripts yet, so a strict Content Security
  Policy blocks the stream; see
  [Content Security Policy](../guides/production.md#content-security-policy).
- **Not cacheable.** Streamed responses are sent with `Cache-Control: no-store`.
- **If the response breaks off**, the browser keeps what it has and the client
  fetches the rest itself.

## Without `@angular/ssr`

Every setup but [Angular CLI](../getting-started/angular-cli.md) compiles
Angular with ngp and renders without `@angular/ssr`, which brings its own
limits:

- **No HTTP status codes.** The server answers every page with `200`, so a
  not-found page is served with `200` too. A server that knows its routes can
  set the status from outside, as
  [the demo's Worker](../../../../cloudflare-demo/src/worker.ts) does: it
  answers `404` for an address that is no page, with the body the handler
  streamed. Per-route render modes and `AngularAppEngine` are not available
  either.
- **No critical CSS inlining or SRI, and no `@angular/service-worker`
  build step.** The [Service Worker guide](../guides/service-worker.md) has an
  experimental worker of its own, which renders the pages.
- **The app doesn't get the request.** `createStreamingHandler()` and the
  adapters built on it don't provide `REQUEST`, so the app can't read the
  incoming request's cookies or headers. Rendering with
  `renderStreamingAngular()` and passing it in `platformProviders` works; see
  [Request context](../guides/production.md#request-context).
- **Inline component `styles` are plain CSS.** There is no
  `inlineStyleLanguage`; `styleUrl` files do go through Vite's Sass pipeline.
- **ngp is a prototype.** Any Angular commit can break it, hence the exact
  Angular pin.

The Angular CLI setup has none of these: `@angular/ssr` serves the app, and
only its `RenderMode.Server` routes are rendered differently.

## With `@angular/ssr`

- **Status and headers are settled when the shell goes out.** Changes the app
  makes to `RESPONSE_INIT` after that, once data has arrived, can't reach the
  response any more. Set a status from the route, or from a component that
  exists before the data does.
- **Streamed routes are not cached.** They carry `Cache-Control: no-store`,
  whatever the route's `headers` say.
- **It reaches into `@angular/ssr`'s internals** to swap the renderer, so the
  supported `@angular/ssr` versions are as narrow as the Angular ones.
