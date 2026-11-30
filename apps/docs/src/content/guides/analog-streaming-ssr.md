[Analog](https://analogjs.org), the Angular meta-framework, has a streaming
renderer of its own: [`renderStream()`][docs], added in version 2.7,
experimental and opt-in. It and this library build on the same piece of Angular,
[incremental hydration][ih], and an app marks its slow parts the same way in
both: a `@defer` block with a `hydrate` trigger. What differs is what reaches
the reader, and when.

This page loads one page three ways: through Analog with streaming off,
through Analog with streaming on, and through this library. It shows what a
reader gets from each, a moment at a time, explains why Analog's stream ends up
where its buffered render does, and says what it costs an Analog app that its
streaming works by editing Angular's code.

Everything said about Analog here is from version 3.0.0: its [docs][docs], the
[RFC][rfc] its renderer was built from, [its source][render], and responses
recorded from an app built with it. The RFC lists what is planned next, so
expect some of this to change.

## In short

- **Analog streams bytes, not the page.** Its first flush is loading boxes. The
  page itself, the heading, the data and every button, arrives in one piece
  when the slowest request is done: after 3.02 seconds in the recording below,
  0.01 seconds ahead of its buffered render of the same page. Here the page is
  on screen after 0.02 seconds, and each part fills in when its own data does.
- **Nothing in Analog answers a click until the end.** Angular's hydration
  data describes a whole document, so Analog hydrates the final one, all at
  once. Here the page answers clicks while its data loads, and each part
  starts working the moment it lands. See
  [Why Analog streams bytes, not the page](#why-analog-streams-bytes-not-the-page).
- **Analog's streaming is a patch to Angular.** Its build edits
  `@angular/core`'s code, and when an Angular release moves the code it looks
  for, the build prints a warning and production goes back to buffered pages
  without saying so. See
  [The patch, and what it means for you](#the-patch-and-what-it-means-for-you).
- **Analog asks less of the app, and of Angular.** A block may sit anywhere,
  crawlers get a complete document, and the browser hydrates with Angular's
  own hydration, untouched. See
  [What Analog does that this library does not](#what-analog-does-that-this-library-does-not).
- **They are not for the same app.** Analog's renderer is part of Analog. This
  library is for an app built by the Angular CLI, or one with a server of its
  own. See [Which one applies](#which-one-applies).

## Watch it load

The same page, recorded through all three and played back at the speed it
loaded. Press play, and click while it loads: the button under the heading
counts in each lane only once that lane's page answers.

<!-- figure analog-replay -->

Watch the tracks. Analog's streamed lane shows loading boxes early, then
turns readable and clickable at the same moment as its buffered lane. This
library's lane is readable and clickable from the start, with its blocks
filling in behind.

## Why Analog streams bytes, not the page

Streaming is worth having for what it lets a reader do sooner: read the page,
use it, see each part as soon as it exists. Analog's renderer flushes early,
but what it flushes early is not the page.

### What is streamed is a preview

Analog sends the document's head first, then each `@defer` block as soon as
the server has rendered it, appended to [a region at the top of
`<body>`][runtime]. Not the heading, not the navigation, not any component
outside a block: those come with the final document, when the application is
stable. The RFC:

> today the first flush is just the head plus an empty stream region, and only
> `@defer` blocks stream before the tail.

A block is sent once, in the state it had when it rendered. Both blocks here
showed their loading state then, so that is what the preview held until the
end, 3.02 seconds in, while the reviews' data had been on the server since
1 second.

### Hydration waits for the whole document

Angular hydrates from data the server writes into the page, and that data
describes the whole document: the root component's entry points to every
`@defer` block in it. It can only be written once every block has rendered.
The RFC names the consequence:

> **rendering streams progressively, but hydration begins when the tail
> arrives.**

So the application's script does nothing until the final document is in. The
[docs][docs]: "Bootstrap modules are preloaded with the shell and execute
after the complete, hydration-ready document is installed." A page whose
slowest request takes five seconds answers its first click after five, and a
reader who clicks before then clicks on nothing: the button is not there yet.

### The preview is thrown away

When the final document arrives, a script replaces the whole body with it,
preview and all. The RFC:

> `__analogFinalize` replaces the whole body in one `replaceChildren`, so the
> progressively-painted preview is torn down and rebuilt; that swap registers
> as a shift.

In this recording Chrome counted no layout shift for it: the layout-shift
metric only follows elements that were already on the page, and these are all
new. A reader sees the jump all the same, as the heading arrives above the
blocks and pushes them about 100 pixels down.

The blocks are sent twice for it: once for the preview, once in the final
document. The RFC measured that as twice the bytes of a buffered render. Here
it was 9.6 kB against 3.4 kB, with the inline runtime.

### Streamed and buffered come out the same

Put together, a reader of Analog's streamed page gets what a reader of its
buffered page gets, plus a preview to look at while they wait. In the
recording, every moment that matters came within 0.02 seconds of the
buffered render's:

| Moment                   | Analog, buffered | Analog, streamed | angular-ssr-stream |
| ------------------------ | ---------------: | ---------------: | -----------------: |
| Anything is on screen    |      3.04&nbsp;s |      0.02&nbsp;s |        0.03&nbsp;s |
| The heading is on screen |      3.03&nbsp;s |      3.02&nbsp;s |        0.02&nbsp;s |
| The page answers a click |      3.04&nbsp;s |      3.03&nbsp;s |        0.02&nbsp;s |
| The reviews can be read  |      3.03&nbsp;s |      3.02&nbsp;s |        1.01&nbsp;s |
| Bytes in the response    |      3.4&nbsp;kB |      9.6&nbsp;kB |        5.8&nbsp;kB |

Largest contentful paint does not tell them apart on this page, nor this
library: its largest element is the recommendations' text, which nobody has
before 3 seconds, so it came out at 3.02 to 3.04 seconds in all three. Analog's
authors found the same on theirs, where the largest element sat outside a
block: largest contentful paint came out the same streamed as buffered, and ["Streaming
improves LCP only when the LCP element streams early"][rfc-cwv]. Sending the
shell first is on the RFC's list of future work. Hydrating before the end is
left to a future Angular API.

### What this library does instead

The shell goes first: the application rendered up to the point where it waits
for data, in place, with its script. The browser hydrates it while the response
is still open. Each time a request finishes, the server annotates the
application for hydration again, cuts out the blocks that changed, and sends
them with their slice of the hydration data and transfer state. In the
browser, `provideStreamHydration()` puts a block's markup in place and rewrites
the hydration data Angular holds for it, so a block with a
`hydrate when <its data is there>` trigger hydrates as soon as it lands.

Annotating blocks one at a time is not something Analog ruled out. Its RFC
describes [a prototype][rfc-single-send] that does it, so that each block is
sent once, and reports that it works: the "single-send document hydrates
identically to buffered". In that prototype the shell and the transfer state
still arrive at the end, so it saves bytes and does not hydrate any sooner. It
was deferred because of how Analog would have to carry it, as
[the patch section](#the-patch-and-what-it-means-for-you) says.

## One page through both

The page is a product page cut down to what matters here: a heading with a
button under it, and two blocks that each wait for an API. The recommendations'
API answers after 3 seconds, and the reviews', below them, after 1.

```angular-html title="The page, in outline"
<h1>Trail shoes</h1>
<button (click)="count.set(count() + 1)">{{ count() }}</button>

<!-- Its API answers after 3 s. -->
<div>
  @defer (hydrate …) {
    <section>Recommendations … <button>…</button></section>
  }
</div>

<!-- Its API answers after 1 s. -->
<div>
  @defer (hydrate …) {
    <section>Reviews … <button>…</button></section>
  }
</div>
```

Step through what Analog's streaming renderer and this library sent, and what
the browser made of it:

<!-- figure analog-steps -->

All the moments, in seconds since the request:

| Moment                                       | Analog, buffered | Analog, streamed | angular-ssr-stream |
| -------------------------------------------- | ---------------: | ---------------: | -----------------: |
| First byte of the response                   |      3.01&nbsp;s |      0.00&nbsp;s |        0.00&nbsp;s |
| Anything is on screen                        |      3.04&nbsp;s |      0.02&nbsp;s |        0.03&nbsp;s |
| The heading is on screen                     |      3.03&nbsp;s |      3.02&nbsp;s |        0.02&nbsp;s |
| The button under the heading answers a click |      3.04&nbsp;s |      3.03&nbsp;s |        0.02&nbsp;s |
| The reviews can be read                      |      3.03&nbsp;s |      3.02&nbsp;s |        1.01&nbsp;s |
| The reviews answer a click                   |      3.05&nbsp;s |      3.04&nbsp;s |        1.02&nbsp;s |
| The recommendations can be read              |      3.03&nbsp;s |      3.02&nbsp;s |        3.02&nbsp;s |
| The recommendations answer a click           |      3.05&nbsp;s |      3.04&nbsp;s |        3.02&nbsp;s |
| The response ends                            |      3.01&nbsp;s |      3.01&nbsp;s |        3.01&nbsp;s |

**How this was captured:** Analog 3.0.0 on Angular 22.3.0 with
Zone.js, built with `experimental.streaming` on and served by its Nitro Node
server; its buffered render is the same page on a route with a
`streaming: false` rule, as in Analog's own [example app][example].
angular-ssr-stream from `main` on Angular 22.3.0-rc.0, zoneless, with the Node
adapter. All were production builds on one machine, and both APIs are timers.

- **The pieces and their sizes** are from reading each response with `fetch()`,
  noting when every read arrived.
- **The moments** are from Chrome. A script looked at the page every 8 ms and
  clicked each button until its counter moved. Each number is the median of
  five loads. Chrome ran headless with a desktop user agent, because Analog
  serves a headless one its [buffered render](#crawlers-get-a-complete-document).
- **Each app's blocks are written the way its own docs write one**:
  `@defer (hydrate on immediate)` with a `@placeholder` in Analog, as in its
  [example app][example], and `@defer (on immediate; hydrate when <its data>)`
  here, for the reasons in
  [Making something stream](making-something-stream.md#rules).
- **Both load their data with `HttpClient.get()`.**

## What is better here

The measurements again, as a picture. The first four rows are what a reader
has sooner here. The last two come when the slowest request does, in all
three.

<!-- figure analog-timeline -->

### The page is there from the first flush

Here the first flush is the shell, with every block in the state it has
without its data. The heading was on screen after 0.02 seconds. In Analog it
arrived with the final document, after 3.02.

### Each part arrives when its own data does

Here a chunk is data arriving. Each time an `HttpClient` request or a
resource finishes and the application has rendered the result, the server
sends the blocks that changed. The reviews were readable 1.01 seconds in,
while the recommendations' request was still running. In Analog the reviews'
data waited on the server for the rest of the page, and was readable after
3.02 seconds: a block that is ready early waits for the slowest one.

### The page answers clicks while it loads

The button under the heading answered a click after 0.02 seconds here, and
the reviews after 1.02. In Analog everything answered its first click between
3.03 and 3.04 seconds, 0.01 seconds ahead of its buffered render.

### What is on screen stays where it is

Here a chunk replaces the block's own nodes, in front of its anchor comment,
and touches nothing else. The page still shifts if a block's loading state and
its content differ in size, so give the loading state the room. In Analog the
whole body is replaced at the end.

### A block is sent once for each state

Here a block is sent once for each state it goes through: in the shell as a
loading state, and in a chunk as its content. What followed the first flush
was 1,451 bytes, the two blocks. What followed Analog's first flush was
4,319 bytes: 758 for the previews, and the whole document.
Sending each block once is first on the RFC's list of future work.

### A stream that breaks leaves a page that works

Here, if the response breaks off, the browser keeps what it has, already
hydrated, and the application fetches the rest itself. In Analog the page is
not usable until the final document is in, so there is nothing to keep. A
stream that ends without it [replaces what was shown][runtime] with a generic
error page.

### It runs in more places

This library supports Angular 19.2, 20.3, 21.2 and 22, on anything with web
`Request` and `Response`, and inside `@angular/ssr` for an app built by the
Angular CLI. Analog's renderer needs Angular 21 or later and
`node:async_hooks`, and is served by Nitro or a [custom server][custom].

## The patch, and what it means for you

Neither project can stream with Angular's public API alone. They reach in at
different places, and that decides what an Angular upgrade can do to you.

### What Analog's build does to Angular

When `experimental.streaming` is on, [a Vite plugin][plugin] in Analog's build
edits `@angular/core`'s own code, on its way into the server bundle. It
bundles `@angular/core` into the server build instead of loading it from
`node_modules`, finds the function `applyDeferBlockState` by name in
Angular's compiled code, checks that its five parameters are still called
`newState, lDetails, lContainer, tNode, hostLView`, and inserts a call to a
global function before its last line. It also exposes one more private
function, `collectNativeNodesInLContainer`, on `globalThis`. The renderer
listens on those two globals.

None of that is Angular's API. Function and parameter names in Angular's
compiled code can change in any release, without a line in the changelog. It
has happened already: Angular 20's bundle writes the event the patch looks for
as a number, which is [why the renderer needs Angular 21][rfc-floor].

### What happens when Angular moves that code

The plugin does not fail the build. It prints a warning, leaves Angular as it
is, and the app renders every page buffered. The renderer's own warning about
it is printed in development only. Pick a change and follow it from the build
to the reader:

<!-- figure analog-patch -->

For a team running Analog's streaming, that means:

- **An Angular update can switch streaming off and nothing turns red.** Tests
  pass, the build passes, pages render. They render whole, at the time of the
  slowest request, and the only sign is a slower page in your field metrics.
- **Make the warning fail your build.** Search the build output for
  `experimental streaming SSR` in CI, and stop on it, so an update that
  breaks the patch is caught where it can be fixed.
- **The Angular your server runs is not the one on npm.** Its `@angular/core`
  is bundled and edited. A stack trace from the server, or a bug report to
  Angular about it, comes from that copy.
- **Hydrating sooner needs a bigger patch.** The prototype that sends each
  block once [was deferred][rfc-single-send] because it "edits the middle of"
  an Angular function and matches several more private names: "That
  maintenance surface is exactly the line where a framework-carried string
  patch stops being reasonable." The RFC's conclusion is that "the durable form
  is an upstream API, not a patch a framework maintains against private
  symbols."

### What this library does instead

This library patches nothing: it rewrites none of Angular's code, on the
server or in the browser. It does lean on more of Angular than Analog does. It
imports about fifteen of Angular's private exports and calls them, to
annotate the application again on every flush and to rewrite the hydration
data Angular holds for a block whose markup was replaced. That is what lets a
block hydrate before the response has ended.

A private function that is renamed or removed fails the build, with its name
in the error. A change in how Angular lays out its hydration data does not,
and that is what [the compatibility check](../getting-started/installation.md#compatibility)
is for: every week, and on every change to the packages, CI builds a real
Angular CLI app against every supported Angular minor and against Angular's
next release, and checks that it streams and hydrates. The peer ranges list
what it checks. What both projects carry is the same risk, that Angular
changes any of this in a release; here it is meant to fail where it can be
seen.

## What Analog does that this library does not

These are the gaps on this side. Each says what to do about it today.

### Its first byte does not wait for the application

Analog sends the head before it starts rendering, so the browser can load the
stylesheets and scripts while the server works. Its time to first byte does
not depend on the page.

Here the first byte is the shell, and the shell is a render. In the recording
both first bytes arrived within 0.003 seconds, because this page renders at once. A
page whose first render is slow, behind a resolver or a heavy component tree,
keeps the browser waiting that long here and not in Analog. Keep what the
first render waits for short: a resolver holds the shell back for as long as
it takes.

### Crawlers get a complete document

Analog serves a crawler, recognised by its user agent, the buffered render:
the whole page with its data and a title or meta tag set while rendering, and
no scripts needed to read it.

Here crawlers get the same stream as everyone. One that runs scripts sees the
page as a reader does. One that does not keeps the shell: each block's loading
state, and a title set from data that streams in later is missing.
[Crawlers and metadata](production.md#crawlers-and-metadata) says what to put
in the shell for them.

### A block can sit anywhere in a template

Analog's own [example app][example] has its blocks at the root of a
component's template, with no element around them. Here a block has to sit
[directly inside an element](making-something-stream.md#rules): one at the
root of a template or of an `@if`, in an `<ng-container>` or in projected
content is left to the browser, with a warning in the server's log. Wrapping
it in a `<div>` is the whole fix, but it is a rule to know.

### Hydration is Angular's own

The document Analog hydrates is the one a buffered render would have made, so
every `hydrate` trigger behaves as it does on a page that was not streamed.

Here a block's markup is replaced after Angular has started, and that has
edges, listed under
[Caveats and limitations](../reference/limitations.md#streaming): a
`hydrate on viewport` block only takes markup that arrives before Angular
starts or after its trigger has fired, and `hydrate when` is rendered by hand
on the server.

## Side by side

| Topic                               | Analog 3.0.0                                                            | angular-ssr-stream                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Switching it on                     | `experimental: { streaming: true }` in `analog()`, and `renderStream()` | Two providers in the browser config, and a server entry                               |
| A part that streams                 | A `@defer` block with a `hydrate` trigger                               | The same, directly inside an element                                                  |
| The first flush                     | The head, then each block as a preview                                  | The shell: the page, with each block in its loading state                             |
| What a flush waits for              | A block finishing its render, then the application being stable         | A request or a resource finishing                                                     |
| When the page hydrates              | At the end, all of it                                                   | The shell at once, each block when its data arrives                                   |
| Data in the browser                 | Transfer state, in the final document                                   | Transfer state, in each chunk. A request the server is making is held back until then |
| Title and meta set while it renders | Applied by a script at the end                                          | In the shell, if set by then. A later one is set by the application, in the browser   |
| Crawlers                            | Served the buffered render, by user agent                               | The same stream as everyone                                                           |
| A failure after the first byte      | A generic error page replaces what was shown                            | The browser keeps what it has, and the application fetches the rest                   |
| How it reaches into Angular         | Edits `@angular/core`'s code in the server build                        | Imports and calls Angular's private functions; edits nothing                          |
| When Angular moves what it needs    | A build warning, then buffered pages                                    | A failed build, or a failed compatibility check                                       |
| `Cache-Control`                     | `no-store, no-transform`                                                | `no-store`                                                                            |
| Angular                             | 21 or later                                                             | 19.2, 20.3, 21.2 or 22                                                                |
| Where it runs                       | Nitro, or a [custom server][custom]. Needs `node:async_hooks`           | Anything with web `Request` and `Response`, and the adapters for the rest             |
| A route that should not stream      | A `streaming: false` route rule                                         | With `@angular/ssr`, any render mode but `RenderMode.Server`                          |

## What is the same

- **The template.** Both stream `@defer` blocks with a `hydrate` trigger, and
  both need incremental hydration switched on. A page written for one already
  has its slow parts marked for the other.
- **The status code goes out with the first flush.** Analog's docs: "Use a
  buffered route when its final HTTP status must be known before sending
  response headers."
- **A late part is put in place by an inline script**, in a response that is
  not cached.
- **A slow request is as slow as before.** The RFC measured it: "completion
  time is identical". All three responses above ended when the slowest API
  answered.

## Which one applies

They do not compete for the same app. Analog's renderer is part of Analog: its
Vite plugin applies the patch and its server calls `renderStream()`, so an
Analog app switches it on with one option and one import. Nothing here has
been tried inside an Analog app.

This library is only the streaming, for an Angular app built by the Angular
CLI and served by `@angular/ssr`, or one with a server of its own.
[Installation](../getting-started/installation.md) has the setup for each.

## Where to go next

- [Making something stream](making-something-stream.md): the rules for a
  block here, and which trigger to pick.
- [One response, flush by flush](../concepts/walkthrough.md): a real response
  from this library, taken apart.
- [Wire format and internals](../concepts/internals.md): what a chunk
  carries, and what the browser does with it.
- [Does Angular support streaming SSR?](../concepts/angular-streaming-ssr.md):
  what Angular itself sends, and what both projects build on.

[docs]: https://analogjs.org/docs/features/server/streaming-ssr
[custom]: https://analogjs.org/docs/features/server/custom-server#streaming
[ih]: https://angular.dev/guide/incremental-hydration
[rfc]: https://github.com/analogjs/analog/blob/v3.0.0/packages/router/RFC-streaming-ssr.md
[rfc-cwv]: https://github.com/analogjs/analog/blob/v3.0.0/packages/router/RFC-streaming-ssr.md#core-web-vitals-over-http-throttled
[rfc-floor]: https://github.com/analogjs/analog/blob/v3.0.0/packages/router/RFC-streaming-ssr.md#3-deferstreamingplugin--the-additive-angular-seam-analogjsplatform
[rfc-single-send]: https://github.com/analogjs/analog/blob/v3.0.0/packages/router/RFC-streaming-ssr.md#single-send-via-a-per-block-incremental-annotator
[render]: https://github.com/analogjs/analog/blob/v3.0.0/packages/router/server/src/render-stream.ts
[runtime]: https://github.com/analogjs/analog/blob/v3.0.0/packages/router/server/src/defer-reconcile-runtime.ts
[plugin]: https://github.com/analogjs/analog/blob/v3.0.0/packages/platform/src/lib/ssr/defer-streaming-plugin.ts
[example]: https://github.com/analogjs/analog/tree/v3.0.0/apps/streaming-app
