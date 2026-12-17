Short answers, each with the page that has the long one.

## What is in this project?

Three things around server rendering: [streaming](../streaming/overview.md) for
the first load, [the platform router](../platform-router/overview.md) for the clicks
after it, and the [server render cache](../caching/overview.md) for the next visitor. The
first works, and the other two are experimental. See the [Introduction](../getting-started/introduction.md).

## Doesn't Angular stream on its own?

No. Angular renders a page on the server and sends it whole, once every
request it made has answered. It has incremental hydration, which this builds
on, but nothing that sends a part of the page later. See
[Does Angular support streaming SSR?](../concepts/angular-streaming-ssr.md).

## How is this different from incremental hydration?

Incremental hydration decides when a part of the page becomes interactive in
the browser. The part's HTML is still in the page the server sent whole.
Streaming decides when that HTML arrives: the server sends the rest of the page
first, and the part when its data is there. This uses the first to do the
second; see
[What Angular has instead](../concepts/angular-streaming-ssr.md#what-angular-has-instead).

## Do I need the Angular CLI?

No. With the Angular CLI, `@angular/ssr` stays in charge and its server routes
stream. Without it, the app builds with Vite and ngp, on any of the other
runtimes, and gives up `@angular/ssr`'s server routes and status codes. See
[Requirements](../getting-started/installation.md#requirements).

## Which Angular versions does it support?

19.2, 20.3, 21.2 and 22, each from the patch the
[compatibility table](../getting-started/installation.md#compatibility) names,
zoneless and with Zone.js. The ngp setups build Angular `22.3.0-rc.0` only.

## Is it ready for production?

Judge it on what has been checked:

- **No release is out yet**; see [Releases and upgrading](releases.md).
- **The hosted platforms were checked locally**, with each platform's own
  tooling or a stand-in for it, not on a real deployment. Each runtime's page
  says what was checked.
- **ngp is a prototype**, pinned to an Angular release candidate. The Angular
  CLI setup doesn't use it.
- **It uses private Angular APIs**, and supports only the versions CI checks.
- **The platform router is experimental**, and its API may change.

[Going to production](../guides/production.md) has what to settle first.

## Does it hurt SEO?

A crawler that runs scripts, as Google's does, sees the whole page once the
stream ends. One that doesn't sees the shell, with each block's loading state.
Titles and meta tags have to be set before the shell goes out. See
[Crawlers and metadata](../guides/production.md#crawlers-and-metadata).

## Can I cache a streamed page?

Not as it stands: streamed responses are sent with `Cache-Control: no-store`.
Cache the data the page waits for instead, and the browser build as usual. See
[Caching](../guides/production.md#caching). Rendered parts of a page can be kept on
the server and written into the next one: see the
[server render cache](../caching/overview.md).

## Do pages stream when I click a link?

Not by themselves. On a click inside the app the browser renders the next page,
as in any Angular app. With [the platform router](../platform-router/overview.md)
the server renders it, as a fragment, and that
[streams in parts](../platform-router/streaming.md) the way a page does: the
page at once, and each `@defer` block when its data is there.

## Do I need fragments to stream, or the other way round?

Neither. Streaming works without the platform router, and the platform router
works on pages that Angular rendered itself or prerendered. Together they go
one step further: with streaming's two providers in the app config, a fragment
[arrives in parts](../platform-router/streaming.md) too. See
[What it needs](../platform-router/overview.md#what-it-needs).

## Are fragments like HTMX or Hotwire?

The wire looks alike: the server answers a click with HTML for one part of the
page. What happens next is different. The HTML is an Angular component, and
Angular hydrates it, so from then on it is the same running app with its state,
signals and router.

## What if my API is slow, or down?

Slow is what this is for: the rest of the page is there at once, and the slow
part follows. Down is an error state in the block, and the browser tries the
request again itself. See
[When a request fails](../streaming/data.md#when-a-request-fails).

## Does the data have to come through `HttpClient`?

No. The renderer follows `HttpClient` requests, and with them an
`httpResource()`. It also follows a `resource()` and anything else the
application holds in Angular's `PendingTasks`, though the browser then loads
that data again. A plain `fetch()` or an SDK needs a few lines to stream. See
[Data from outside `HttpClient`](../streaming/data.md#data-from-outside-httpclient).

## Why does my page arrive all at once?

Something kept it from streaming: a block that isn't set up to stream, data
the renderer isn't told about, compression, or a proxy. See
[The page arrives all at once](../guides/debugging.md#the-page-arrives-all-at-once).

## Can I use `@angular/service-worker`?

With the Angular CLI, yes: it is the CLI's build step, and `@angular/ssr` serves
the app as usual. The ngp setups have no such build step. An experimental
worker of this project's own renders the pages in the browser instead; see
[Service Worker](../guides/service-worker.md).

## Does it work with i18n?

With the Angular CLI, a localized build streams: `withStreaming()` provides
`LOCALE_ID` and sets `Content-Language` for each locale, as `@angular/ssr`
does. See the [API reference](angular-cli.md#withstreaming). The ngp setups
haven't been checked with a localized build.

## How is this different from Analog's streaming?

Both stream `@defer` blocks with a `hydrate` trigger. Here the first flush is
the page itself, and each block arrives and hydrates when its own data does.
In Analog the page, its data and hydration come together at the end. Analog in
turn takes a block anywhere, and serves crawlers a buffered document.
[Analog's streaming SSR, compared](../guides/analog-streaming-ssr.md) sends one
page through both and steps through the two responses.
