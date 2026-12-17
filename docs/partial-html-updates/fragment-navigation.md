# Fragment navigation, built: a library, the movies app and a demo

_Written 2026-12-13. Follows [fragment-rendering.md](./fragment-rendering.md),
which asked whether Angular can render and hydrate one component without its
page, and answered from a spike. This record is the first real implementation:
what was built, what a browser showed, what broke on the way, and how it is
meant to join out-of-order streaming._

Everything here was run on this repository at Angular 22.3.0-rc.0, Node 26.15,
on one laptop. Where a statement is my reading and not something I ran, it says
so.

> **Since then.** The library was written as a private lib and became a package,
> `@push-based/ngstream-fragments` (`packages/fragments`), on
> 2026-12-16. Its code did not change; the paths below are the new ones. Packed
> and installed in an Angular CLI app it works on 21.2.13, 21.2.27, 22.0.8 and
> 22.3.3. It does not on 19.2.22 (no `Router.currentNavigation`) and 20.3.21
> (`createApplication()` takes no platform, `NG0401`).

> **Renamed on 2026-12-17**: fragment navigation is now the platform router, in
> `@push-based/ngstream-platform-router` (`packages/platform-router`), with its
> demo in `apps/demos/platform-router`. `<fragment-outlet />` is
> `<platform-router-outlet />`, `fragmentRoutes()` is `platformRoutes()`,
> `createFragmentHandler()` is `createPlatformRouterHandler()`,
> `FRAGMENT_CLIENT` is `PLATFORM_ROUTER` and `fragmentsBuild()` is
> `platformRouterBuild()`. A fragment is still what is sent. This record keeps
> the names it was written with.

> **Streamed on 2026-12-17**: a fragment now comes in parts, in an app with
> `provideStreamHydration()` and `streamHttpInterceptor`. What was built, what a
> browser showed and what broke on the way is in
> [section 14](#14-a-fragment-in-parts). Summary item 5, section 5 and the first
> limit in section 7 describe the state before that.

## Summary

1. **It works, in a real app, with ordinary Angular code.** In `apps/demos/movies`,
   a click from the list to a movie fetches one fragment
   (`/_fragment/detail/movie/<id>`), the browser keeps all 341 elements the
   server rendered, Angular hydrates 30 components and 656 nodes on them, and
   the browser makes no request to TMDB. Console empty, two rounds per server
   process, dev mode and production build.
2. **It is router-level.** The app wraps its routes once,
   `provideRouter(fragmentRoutes(ROUTES))`, and uses `<fragment-outlet />` as
   its root outlet. Every route gets it; no route opts in.
3. **Nothing in Angular is patched or subclassed.** The outlet implements the
   router's public `RouterOutletContract`. Hydration is triggered through
   `createComponent({ hostElement })`, which is public. The library uses six
   private exports; they are listed in [section 6](#6-what-it-leans-on-in-angular).
4. **The server renders the routed component and nothing above it**: no root
   component, no shell, no `index.html`. For the movie page that is a 69 kB
   response where the document is 136 kB.
5. **This version is buffered.** The fragment is sent when the render is
   stable, so its first byte comes later than a streamed document's (29 ms
   against 10 ms locally for the movie page). Streaming a fragment is the next
   step, and the data model was chosen for it: [section 5](#5-how-fragments-and-out-of-order-streaming-join).
   **Since built: [section 14](#14-a-fragment-in-parts).**
6. **Three things broke on the way**, none in Angular: a reducer in the movies
   app's store that loses a response when it arrives synchronously, the order
   in which the transfer cache has to be switched on, and one more case of the
   template-id problem the earlier record found. See [section 4](#4-what-broke-on-the-way).
7. **It was then made fit to merge**, the same day: a navigation that is
   replaced gives its fetch up, the route's code loads while the fragment
   does, a fragment that could not match is not used (a page or a fragment
   with counted template ids, a server of another build), and the cases the
   first pass left unrun were run: a fragment while the page's stream is open,
   a page from the buffered fallback, a tab open across a deployment. An
   independent review of the code then found nine things; six were fixed and
   three are written down as limits. See
   [section 8](#8-what-was-added-to-make-it-mergeable).

## 1. What was built

| Piece                     | Where                                                            | What it does                                                                                           |
| ------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `renderFragment()`        | `packages/fragments/src/server/render-fragment.ts`               | Renders the root outlet's component for one URL, in an empty document.                                 |
| `createFragmentHandler()` | `packages/fragments/src/server/fragment-handler.ts`              | Answers `/_fragment/*` with the payload as JSON; null for any other request.                           |
| `fragmentRoutes()`        | `packages/fragments/src/client/fragment-routes.ts`               | Puts the routes under one route whose resolver fetches the fragment.                                   |
| `FragmentClient`          | `packages/fragments/src/client/fragment-client.ts`               | Decides whether a navigation needs a fragment, fetches it, and folds it into Angular's hydration data. |
| `FragmentOutlet`          | `packages/fragments/src/client/fragment-outlet.ts`               | The root outlet. Creates the component on the fragment's markup, or the usual way.                     |
| `nameTemplates()`         | `packages/core/src/angular/template-ids.ts`                      | Template ids that are the same in every server process. Now also used by the streaming renderer.       |
| `fragmentsBuild()`        | `packages/fragments/src/vite.ts`                                 | A Vite plugin: one build id in the browser bundle and the server bundle (section 8.3).                 |
| Movies integration        | `apps/demos/movies/src/app/app.config.ts`, `app.ts`, `worker.ts` | Three edits: the routes, the outlet, the Worker entry. And the plugin in `vite.config.ts`.             |
| Demo                      | `apps/demos/fragments` (`pnpm dev:fragments`)                    | Three pages on a fake API, with a log of what each navigation did and a switch to turn fragments off.  |

The wire format is one JSON object, `FragmentPayload` in
`packages/fragments/src/shared/protocol.ts`:

```ts
interface FragmentPayload {
  url: string; // where the server's router ended up
  build?: string; // the server's build, when the app builds with fragmentsBuild()
  styles?: string[]; // the stylesheets of the markup's components (section 8.7)
  markup: string; // the routed component's host element, outerHTML
  state: Record<string, unknown>; // the render's TransferState
  events: string[]; // event types to replay
}
```

## 2. How it works, and why each choice

### 2.1 The server: a router with no outlet

`renderFragment()` does this, in order:

1. `platformServer()` with the document `<html><head></head><body></body></html>`.
2. `createApplication(config, { platformRef })`: no root component. The config
   is the page's own server config, plus the provider that stops `@defer`
   blocks rendering by themselves (`MANUAL_DEFER_BLOCKS` from core).
3. `router.navigateByUrl(path)`. Guards, resolvers, redirects and lazy routes
   run as for a page. The router has no outlet to activate and accepts that: it
   still records the route in `ChildrenOutletContexts`.
4. Read the primary context: its `route`, its `injector` (the route's
   environment injector) and its `children`.
5. `createComponent(route.component, …)` with those, and an element injector
   that provides `ActivatedRoute` and `ChildrenOutletContexts`, which is what
   `RouterOutlet` gives the component it creates.
6. Append the host to `<body>`, `attachView`, tick, wait for stability, render
   `hydrate when` blocks (`ServerDeferBlocks` from core), name the templates,
   `ɵannotateForHydration`, and serialize `host.outerHTML` and the transfer
   state.

Why no root component: it is the point. The earlier record measured what the
layers above a page cost and showed the router runs without them
([fragment-rendering.md §5](./fragment-rendering.md#5-a-routed-page-without-its-layouts)).
The cost is that a page which injects a component above the outlet cannot be
rendered this way. It fails on the server, the handler answers 500, and the
browser renders the route itself.

### 2.2 The hook: a resolver on a route around the routes

```ts
export function fragmentRoutes(routes: Routes): Routes {
  return [
    {
      path: '',
      runGuardsAndResolvers: 'always',
      resolve: { [FRAGMENT]: loadFragment },
      children: routes,
    },
  ];
}
```

The router waits for resolvers before it activates anything, which is exactly
when a fragment has to arrive. A route with no path and no component adds no
URL segment and no outlet level: its children are activated in the outlets
that were there. `runGuardsAndResolvers: 'always'` makes the resolver run on
every navigation, and the key is a symbol so it is in nobody's way in `data`.

The resolver, `FragmentClient.prepare()`, fetches nothing when:

| Case                                         | How it knows                                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| On the server                                | `PLATFORM_ID`                                                                            |
| The page load                                | `router.navigated` is false                                                              |
| Angular is not hydrating                     | No `__nghData__` in `TransferState`, which is what Angular's own check goes by           |
| The page's templates have counted ids        | A `t<number>` id anywhere in `__nghData__` (section 8.2)                                 |
| The router keeps the root outlet's component | `RouteReuseStrategy.shouldReuseRoute()` down the primary children, as the router does it |

When it does fetch, it first asks for the lazy components the navigation leads
to (`routeConfig.loadComponent`, called in the application's injector). The
router loads those after resolvers, which would be after the fragment; asked
for here, the code and the fragment travel together. And the fetch carries an
`AbortSignal`: the next navigation's `prepare()` aborts it, and a `prepare()`
that finds another navigation in progress when its fetch returns leaves what is
staged and reported alone.

The alternative I had proposed first, a `resolve` on each route that wants
fragments, was dropped on the user's direction: it makes fragments a property
of single routes, and the router-level form needs less from the app.

### 2.3 The outlet: the public contract, implemented whole

`RouterOutlet` cannot be extended for this without reaching into fields
TypeScript marks private (`activated`, `location`, `parentContexts`), and the
injector class it uses is not exported. The router publishes
`RouterOutletContract` for outlets that are not `RouterOutlet`, so
`FragmentOutlet` implements it: `activateWith`, `deactivate`, `detach`,
`attach`, and registration with `ChildrenOutletContexts`.

Its ordinary path is the stock outlet's, line for line in effect:
`viewContainer.createComponent(component, { index, injector, environmentInjector })`.
That is what hydrates the page load, and what runs when there is no fragment.

Its fragment path:

```ts
outletElement.after(host); // Angular only hydrates a connected element
const ref = createComponent(component, { hostElement: host, environmentInjector, elementInjector });
viewContainer.insert(ref.hostView);
```

Left out of this version: named outlets and `routerOutletData`.

The outputs of `RouterOutlet` and `withComponentInputBinding()` were left out at
first and added on 2026-12-17. The router's input binder is not exported, but its
token can be read off the providers the feature returns, as for the transfer
cache's options. It is written against an outlet's `activatedComponentRef`,
`activatedRoute` and `isActivated`, so the server's fragment render, which has no
outlet, passes it an object with those. Angular 21 and 22 differ in the binder's
second parameter and in how the feature lists its providers; the compatibility
matrix covers both.

### 2.4 The client data: one list, shared with the stream

A fragment's markup refers to hydration data by position (`ngh="3"`), numbered
from zero in its own render. Of the ways to give that data to Angular that the
earlier record tried
([§4.1](./fragment-rendering.md#41-the-ways)), this uses **merged**: the
fragment's entries go on the end of the application's own `__nghData__`, and
the `ngh` attributes in the markup are moved up by the list's previous length.

`FragmentClient.adopt()` does, before the component exists:

1. Parse the markup into a `<template>`. Scripts in it do not run.
2. Check the host matches the component's selector
   (`reflectComponentType()`). If the server's router went somewhere else, the
   fragment is dropped.
3. Append the hydration data; rebase `ngh` attributes.
4. Rename the fragment's `@defer` blocks. The server numbers them `d0`, `d1`,
   …, and so did the page. The client gives each a new id from 1 000 000 up, in
   the anchor comments (`<!--ngh=d0-->`), the `ngb` attributes, the `di` field
   of every serialized view and the keys and `p` (parent) fields of
   `__nghDeferData__`, which is merged into the application's.
5. Resolve Angular's text markers: `<!--ngetn-->` becomes an empty text node,
   `<!--ngtns-->` is removed. Angular does this once for the whole document at
   bootstrap, so markup that arrives later has to arrive resolved. The stream's
   inline runtime does the same for chunks.
6. Put the rest of the transfer state (the HTTP responses) in the
   application's `TransferState`, and turn Angular's HTTP transfer cache back
   on until the application is next stable. Angular switched it off when the
   page was first stable. Afterwards the fragment's responses are removed, so a
   later window cannot answer from them.
7. Tell the event contract, if event replay is still going, which event types
   the markup listens for.

Why merged and not a `TransferState` of the fragment's own: a streamed chunk
for a block inside the fragment would have to find the block in the same list
and registry the page's chunks use. See section 5.

### 2.5 Template ids

The earlier record found that Angular names templates `t0`, `t1`, … from a
per-process counter, and that a fragment from another process then fails to
match ([§4.3](./fragment-rendering.md#43-template-ids-the-one-thing-that-breaks)).
The fix from the spike is now `nameTemplates()` in core. It runs before every
annotation: in `renderStreamingAngular`, in each `ChunkRenderer.flush`, and
in `renderFragment`. It derives the offset of a view's own slots
(`bindingStartIndex - decls`) instead of hard-coding Angular's `HEADER_OFFSET`.

This changes the page stream's output: template ids in a streamed page are now
names like `c2060624494.2` (the component's id and the slot) and no longer
`t7`. Full page loads in the movies app
hydrate as before (341 of 341 elements on the movie page, 248 of 248 on the
list).

## 3. What a browser showed

Headless Chrome over the DevTools protocol, each sequence twice per server
process. "Kept" counts elements that were created from the fragment's markup
and are still in the page afterwards; a re-created element is a new object.
Hydrated counts are Angular's own dev-mode status on each element.

### 3.1 Movies, dev mode

| Step                                     | Requests the browser made          | Elements kept | Hydrated  | Console |
| ---------------------------------------- | ---------------------------------- | ------------- | --------- | ------- |
| Page load, `/list/category/popular`      | (document)                         |               | 248 / 248 | empty   |
| Click a movie                            | `/_fragment/detail/movie/1584720`  | 341 / 341     | 341 / 341 | empty   |
| Click a genre link inside the movie page | `/_fragment/list/genre/35`         | 248 / 248     | 248 / 248 | empty   |
| `history.back()`                         | `/_fragment/detail/movie/1584720`  | 341 / 341     | 341 / 341 | empty   |
| Click the page's Back button             | `/_fragment/list/category/popular` | 248 / 248     | 248 / 248 | empty   |

No request to `api.themoviedb.org` in any step. The movie fragment hydrated 30
components and 656 nodes by Angular's counters. Its three `@defer` blocks, one
nested in another, all hydrated through their `hydrate when` triggers.

Other routes, navigated through the router: `/detail/person/<id>` (223 / 223),
`/list/search/alien` (248 / 248), `/page-not-found` (7 / 7), and
`/nothing/here`, which the app redirects to the popular list: the browser's
router redirects first and the fragment is fetched for the final URL.
`/list/search/alien` to `/list/category/top_rated` is one route with other
parameters, so the router keeps the component, no fragment is fetched, and the
browser asks TMDB itself. The same holds from one movie to another.

Apart from Angular's NG02956 preconnect warning, which the app logged before
this work.

**Run again on 2026-12-13, after the branch was rebased onto the redesigned
movie browser** (`88565aa`), which added `withViewTransitions()` and a
`TitleStrategy` to the router and more `hydrate when` blocks to the pages. Same
sequence, twice: the list is 246 / 246, the movie page (`/detail/movie/1003596`)
415 / 415 with 29 components and 818 nodes hydrated by the fragment, the genre
list 246 / 246; one `/_fragment/…` request per step, none to TMDB, console
empty. The tab title follows each fragment navigation ("Science Fiction ·
NgStream movie browser"), set by the page's own code as it hydrates.
The view transition was on for all of it; what it looks like while it runs was
not looked at, only the page after it. (The movie browser's view transitions
were removed on 2026-12-15, so that a navigation shows as it happens.) The Worker's
crawler block from main now comes before the fragment handler too, so a crawler
gets its `403` for a fragment as for a page; read from the code, not requested.

### 3.2 Production builds

`vp build` and `vp preview` for both apps, same sequences: every fragment
navigation keeps all its elements (341 and 248 in movies; 39, 42 and 35 in the
demo), listeners work, console empty. Production has no hydration status to
read; kept elements with an unchanged element count is the evidence, since
without hydration Angular would render a second set of children into the host.

### 3.3 The demo

`apps/demos/fragments`, dev mode and production build:

| Navigation                        | Log says | Fragment              | API requests from the browser |
| --------------------------------- | -------- | --------------------- | ----------------------------- |
| Page load `/`                     | document |                       | 0                             |
| Trail (data takes 250 and 600 ms) | fragment | 3.0 kB, after ~615 ms | 0                             |
| Next trail (same route, other id) | browser  | none: route reused    | 2                             |
| How it works (no data)            | fragment | 3.3 kB, after ~10 ms  | 0                             |
| Trails                            | fragment | 1.7 kB, after ~165 ms | 0                             |
| Trail, with the switch off        | browser  | none: switched off    | 2                             |
| Back, forward                     | fragment |                       | 0                             |

The Save button on a trail, which has a click listener, works on a page that
came as a fragment.

### 3.4 Size and time, movies, production build

Local `workerd`, warm, median of 7 requests with curl. TMDB answers in about
20 ms from here, which is most of every number.

| Response                           | Bytes   | First byte | Complete |
| ---------------------------------- | ------- | ---------- | -------- |
| `/detail/movie/1584720`, document  | 136 157 | 9.6 ms     | 36.3 ms  |
| `/_fragment/detail/movie/1584720`  | 69 148  | 29.3 ms    | 31.1 ms  |
| `/list/category/popular`, document | 107 507 | 7.6 ms     | 25.7 ms  |
| `/_fragment/list/category/popular` | 46 597  | 22.1 ms    | 22.3 ms  |

The movie fragment is about 40 kB of markup, 25 kB of HTTP responses and
1.4 kB of hydration data, as JSON. Uncompressed in every row: the local server does
not compress.

What the table says: a fragment is about half the bytes, and it finishes a
little sooner. What it does not say is that fragments are faster to the first
paint. The document is streamed and shows its shell at 10 ms; the fragment
shows nothing until 29 ms. That is the price of buffering, not of fragments.

## 4. What broke on the way

### 4.1 A response that arrives in the same turn as its request

After the first working navigation, the movie page's main block stayed
unhydrated: its trigger is `hydrate when movie()`, and `movie()` stayed null in
the browser, though the cast and the recommendations loaded.

The cause is in the movies app's store, not in the fragment path. The store is
an `RxState`, and it applies what it is given on RxJS's `queueScheduler`.
`MovieState` merged each emission into the state in a `connect()` projection,
`(oldState, update) => …`. A fragment's responses come from Angular's transfer
cache, which answers synchronously, inside the router-state emission that
asked. The three emissions of `withLoadingEmission()` (`{ loading: true }`,
`{ value }`, `{ loading: false }`) were then all projected from the state as it
was before the first, and the last replaced the value. Observed directly:
`movies: { loading: false, value: {} }`.

On a page load this does not show, because the stream holds each request until
its response has arrived, which puts it in a later turn.

Fixed in the app: the merging moved from the projection into the stream
(`accumulateKeyedContext()` in
`apps/demos/movies/src/app/shared/cdk/loading/merge-keyed-context.ts`, a `scan`), in
all five places that had the pattern (`movie.state.ts`, `discover.state.ts`,
`person.state.ts`). Each slice is written only by its own `connect`, so the
result is the same when responses are asynchronous.

The general point for the library's docs: **with fragments, HTTP responses can
arrive synchronously on a client-side navigation.** Until now that only
happened during the first hydration.

### 4.2 The cache has to be on before the component exists

The first version switched the transfer cache on after `createComponent`. A
component that asks for its data in its constructor, which the movie page does
on a second visit because its adapter replays the id, then went to the network
for what the fragment had just brought (two TMDB requests on `history.back()`).
The cache is now switched on in `adopt()`, before the component is created.

### 4.3 The buffered fallback names templates the old way

`createBufferedRender` in core, the fallback when a streamed render fails
before its first byte, calls Angular's `renderApplication`, which offers no
place to run `nameTemplates()`. A page from the fallback therefore has `tN`
template ids, and a fragment that lands in it has stable ones. By the earlier
record's result that means an assertion in dev mode and re-rendered `@if` and
`@for` views in production. **Since reproduced and fixed: section 8.2.** At
the time I could not make the fallback happen for a page and then navigate (the first request after a dev-server
restart sometimes falls back with the known "malformed tail" error, sometimes
not, and did so identically with all of this work taken out).

That fallback has a cause and a fix on main since: `8fed82b`, a shell holding
an `İ` (a Turkish film title in the popular list) made the renderer cut the
document one character before `</body>`. The branch has it after the rebase. The mismatch described here
is still there for any other reason a render falls back.

## 5. How fragments and out-of-order streaming join

Not built when this was written, and built since: [section 14](#14-a-fragment-in-parts)
says what was done and where it differs from the design below. This is the
design the data model was chosen for; my analysis at the time.

Today the two share the server-side pieces already: `MANUAL_DEFER_BLOCKS`,
`ServerDeferBlocks` and `nameTemplates()`, all from core. On the client they
share the two things that matter:

- **One `__nghData__` list.** A streamed chunk appends its blocks' data to the
  end and rebases its markup (`StreamBlock.n`, the inline runtime's `S.n`). A
  fragment does the same thing to the same list. `FragmentClient` already
  moves the runtime's counter (`window.__ngs.n`) when it appends, so a fragment
  that lands while the page's stream is still open does not shift the chunks
  that follow.
- **One block registry and one `__nghDeferData__`.** A fragment's blocks are
  registered with Angular under ids no page uses.

A streamed fragment would then be:

1. **A shell**: the payload as it is now, taken when the route's structure
   exists and not when everything is stable. `hydrate when` blocks whose data
   is not there yet hold their placeholders. The request tracker and the
   stability overrides `renderStreamingAngular` uses apply unchanged.
2. **Chunks**: the existing `StreamChunk` format, one per flush, produced by
   the existing `ChunkRenderer`. The response becomes a stream of JSON lines
   (or the fetch is kept open and chunks are read off it); `ChunkRenderer`
   needs to start from a component's view and not a document's, which is the
   one real change on the server.
3. **On the client**, `FragmentClient` hands each chunk to
   `StreamHydrationClient` (`STREAM_HYDRATION_CLIENT` in core), which already
   knows how to replace a block's markup in front of its anchor, rewrite the
   block's data in place, hold the HTTP requests the server is still making,
   and keep the transfer cache on while a stream is open. Two things it needs
   that it does not have: block ids translated through the fragment's rename
   map, and its index of views (`indexViews`) told about the fragment's views.

What would not carry over as it is: the inline runtime swaps markup before
Angular starts, which a fragment never needs (Angular is running), so chunks
would go straight to the sink. And the router shows the new page only when the
resolver returns, so the resolver would return at the shell, not at the end.

One thing a streamed fragment inherits from the page stream, seen in the demo
(section 8.5): a block is sent again whole when anything in its own content
changes, and the browser declines a block it has already hydrated. Content
that depends on a slower response has to be inside the nested block that waits
for it, all of it.

## 6. What it leans on in Angular

Public API: `createApplication`, `createComponent` with `hostElement`,
`platformServer`, `INITIAL_CONFIG`, `TransferState`, `Injector.create`,
`reflectComponentType`, `ViewContainerRef`, `Router`, `ChildrenOutletContexts`,
`RouterOutletContract`, `RouteReuseStrategy`, `ResolveFn`.

Private exports (`ɵ`), all present in 22.3.0-rc.0:

| Export                     | Used for                                                      | Also used by core |
| -------------------------- | ------------------------------------------------------------- | ----------------- |
| `ɵannotateForHydration`    | Writing `ngh` attributes and hydration data for one component | yes               |
| `ɵSERVER_CONTEXT`          | Labelling the render                                          | yes               |
| `ɵisHostAllowed`           | The host guard on the endpoint                                | yes               |
| `ɵJSACTION_EVENT_CONTRACT` | Adding the fragment's event types to event replay             | yes               |
| `ɵwithHttpTransferCache`   | Finding the token of the transfer cache's options             | yes               |
| `ɵCONTAINER_HEADER_OFFSET` | Walking view containers in `nameTemplates()`                  | yes               |

And knowledge of Angular's formats, none of it an API: the `ngh` and `ngb`
attributes, the `ngetn` / `ngtns` / `ngh=dN` comments, the `c`, `di` and `p`
fields of serialized views and defer data, the `__nghData__` and
`__nghDeferData__` keys, and in `nameTemplates()` the positions of `TVIEW`,
`HOST` and `CONTEXT` in a view and the `ssrId` field of a template. The
streaming renderer depends on the same formats already; this adds the template
names and the block renaming to that list.

## 7. Limits

- **Buffered**, unless the app is set up for streaming: section 14. What is
  outside a `@defer` block is sent once, before its data, also then.
- **One level**: the fragment is the root outlet's content. A layout route
  with its own outlet is part of the fragment (its `<router-outlet />` hydrates
  normally), but the fragment is then the whole layout, not the inner page.
  Read from the code; neither app has such a route.
- **Nothing above the outlet exists on the server.** A page that injects a
  parent component, or relies on something the root component or the shell
  sets up when created, renders differently or fails there. The earlier
  record's "parents, no DOM" mode is the known way to close this
  ([§5](./fragment-rendering.md#5-a-routed-page-without-its-layouts)).
- **`@defer` triggers other than `hydrate when`** are set up by Angular once,
  at bootstrap (`bootstrapIncrementalHydration`). A block with only `hydrate
  on viewport`, `on timer`, `on idle`, `on interaction` or `on hover` in a
  fragment would stay server markup. Read from Angular's source; not run.
- **Event replay** inside a fragment only works while Angular's event contract
  is still alive, which is until the page's last dehydrated block has
  hydrated. After that, a click on a fragment block that has not hydrated yet
  is not queued. With a buffered fragment and the transfer cache the window is
  a few milliseconds.
- **The transfer cache is on for everyone while a fragment hydrates**,
  including for responses the page load left in `TransferState`. A request
  made in that window for a URL the page load also fetched gets the page
  load's answer. The fragment's own responses are removed afterwards; the page
  load's are Angular's and are left alone.
- **Hydration data is never freed.** Each fragment appends to `__nghData__`,
  and positions are what markup refers to, so entries cannot be removed. About
  1.4 kB per visit to the movie page.
- **Styles are sent with every fragment**, whether the browser has them or
  not: 1.8 to 2.9 kB gzipped on the movies pages measured (section 8.7). The
  server does not know what the tab has.
- **Server-only views are not cleaned up.** When the server rendered a view
  the browser does not create (an `@if` branch that is false in the browser),
  Angular removes its nodes in `cleanupDehydratedViews()`, which it runs once
  when the application first becomes stable and again whenever a `@defer`
  block finishes hydrating. Neither is exported. A fragment with no `@defer`
  block that differs that way keeps the server's nodes. Read from Angular's
  source, not run; with the fragment's HTTP responses answered from its
  transfer state the two renders see the same data.
- **The application's own resolvers run before the fragment's state is in.**
  The fragment is fetched in a resolver on the outer route, and the router
  runs the routes' own resolvers after it, before the outlet activates
  anything. A request made in a route's resolver therefore goes to the
  network although the server made it too. Read from the code; neither app has
  a resolver. _No longer so since 2026-12-17: the state goes in when the
  fragment arrives, section 11._
- **No fragments with `withEnabledBlockingInitialNavigation()`.** That
  feature holds every navigation until a root component is bootstrapped, and a
  fragment render has none. Angular already calls the feature a contradiction
  with hydration (NG05001), which fragments need. The render is given up after
  ten seconds (section 8.7).
- **One build id per build process.** `fragmentsBuild()` keeps the id in
  `process.env`, so a build that runs the browser and server bundles in two
  processes needs `FRAGMENTS_BUILD` set for both.
- **Caching** is off (`cache-control: no-store`). A fragment is as personal as
  the page it belongs to.
- **The request does not reach the render.** `createFragmentHandler()` passes
  the URL and nothing else, as core's `createStreamingHandler()` does for a
  page. `renderFragment()` takes `platformProviders`, for a caller that wants
  to provide `REQUEST` or a locale itself.
- **A tab open across a deployment** gets no fragments until it is reloaded,
  when the app builds with `fragmentsBuild()` (section 8.3). Without the
  plugin nothing is compared, and such a tab hydrates markup from newer
  components than its own.
- **The same route with other parameters** is not a fragment navigation: the
  router keeps the component. In the movies app that is a click from one movie
  to a recommended one.

## 8. What was added to make it mergeable

_2026-12-13, after the branch was rebased onto the redesigned movie browser.
Each subsection says what was run; where something was only read, it says so._

### 8.1 A fragment while the page's own stream is open

The first pass kept the inline runtime's counter in step for this and never ran
it. Two runs, each twice per server process, console empty in all of them.

**The demo, production build** (`stream-open-check.mjs`). `/trail/2` keeps its
stream open for 600 ms, and Angular has hydrated the shell after about 110 ms.
A click at that moment:

| Navigation, stream still open | Elements from the fragment kept | Stream when the fragment was in | Then                                                                |
| ----------------------------- | ------------------------------- | ------------------------------- | ------------------------------------------------------------------- |
| To `/how` (no data)           | 42 / 42                         | open (`__ngs.done` false)       | The stream ends; back to the trail by fragment, 39 / 39; Save works |
| To `/` (one request, 150 ms)  | 35 / 35                         | open when asked for             | The same                                                            |

**Movies, dev mode** (`movies-stream-open-check.mjs`), with the shell's genre
list held back six seconds by a temporary wrapper around the Worker's `fetch`,
so a chunk of the page's stream arrives after the fragment has been hydrated:

| Moment                                    | What is on the page                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| List hydrated, stream open                | List 246 / 246 hydrated; no genre links yet; runtime counter 9                                           |
| Click a movie                             | One request, the fragment; movie page 415 / 415 from the fragment, 415 hydrated; counter 15; stream open |
| Six seconds: the genre chunk, stream ends | 19 genre links in the side drawer; counter 16; drawer 159 elements, 140 hydrated and 19 without a status |
| Control: the same page, no navigation     | Drawer 159 elements, 140 hydrated and 19 without a status                                                |
| Click a genre                             | Fragment, list 246 / 246 hydrated                                                                        |

The drawer counts the same with and without a fragment in between, which is
the point: the chunk that came after the fragment found its place in the list
the fragment had added to. (The 19 are the icons' inner elements, one for each
genre link, in both runs.)

### 8.2 Counted template ids: the fallback, and what refuses them

Section 4.3 could not reproduce a page from the buffered fallback. With a
temporary switch in core's handler that throws before the streamed render
(taken out again), in the demo, dev mode, a fresh server process:

| Step                                | Before the fix                                                 | After                                  |
| ----------------------------------- | -------------------------------------------------------------- | -------------------------------------- |
| Page from the fallback              | 5 counted ids (`t0` …) in its hydration data                   | 0                                      |
| Navigate from it                    | (would mismatch; refused by the guard below once that existed) | Fragment, 39 / 39 and 42 / 42 hydrated |
| A streamed page later, same process | 5 counted ids on `/`, 1 on `/trail/3`: the names stuck         | 0                                      |
| Navigate from that streamed page    | The same                                                       | Fragment, 39 / 39 and 42 / 42 hydrated |

The second row of that is the finding. Angular keeps a template's id on the
template, for the life of the process, and `nameTemplates()` only names what
has no id. So one fallback render, typically the first request a process ever
serves, gave its templates counted ids that every later streamed page from that
process then carried.

What changed:

1. **The fallback names its templates too.** `createBufferedRender()` hands
   `renderApplication` a bootstrap function that waits for the application to
   be stable and calls `nameTemplates()` before it returns the application.
   Angular serializes after that.
2. **`nameTemplates()` cannot fail a render.** It reads private view arrays. If
   an Angular release lays them out differently, it warns once and leaves the
   ids to Angular: pages hydrate as before, and fragments are refused by the
   next two points.
3. **`nameTemplates()` takes another pass** when it met a view whose own
   template had no name yet, which is a template instantiated outside the view
   that declares it and visited first. Read from the code; neither app has one.
4. **The browser refuses a page with counted ids.** `FragmentClient.prepare()`
   looks through `__nghData__` (each entry once; the list only grows) and
   fetches nothing when a template goes by `t<number>`. The report's reason is
   `templates not named`. Observed with the switch above, before point 1: the
   log said the browser rendered the page, console empty.
   Until 2026-12-17 this also refused every page that Angular itself rendered, on
   request or when prerendering. Now `PlatformRouter`, which the outlet creates on
   the server, names the templates each time the application is stable. Angular
   serializes after that. Checked on 21.2.13 and 22.3.3, with no adapter and
   nothing of the core in the app's config.
5. **The browser refuses a fragment with counted ids**, in `adopt()`, before
   anything of it is taken in. Read from the code; with point 1 in place I had
   no server that produces one.

### 8.3 A tab that is open across a deployment

A fragment only fits a page of the same build. After a deployment an open tab
still runs the old components; a fragment from the new server has the new
ones' markup and hydration data. Production does not validate what it
hydrates, so that would not fail loudly.

`fragmentsBuild()` (`@push-based/ngstream-fragments/vite`) defines one id for
the build, `FRAGMENT_BUILD`, in the browser bundle and the server bundle. The
browser sends it with each fragment request (`x-fragment-build`), and a server
of another build answers `204` without rendering. The payload carries the
server's id as well, for a loader that does not send the header. Without the
plugin the id is null on both sides and nothing is compared.

The first version of the plugin made the id when the plugin was created. The
two bundles then had different ids: Vite creates the plugins once for each
environment it builds. Read off the built files (`dist/ssr/index.js` and
`dist/client/assets/index-*.js`). The id now lives in the build process's
environment (`FRAGMENTS_BUILD`, which can also be set from outside, to a commit
hash for instance), and both bundles of both apps were checked to hold the
same one.

Run (`deploy-skew-check.mjs`, the demo's production build):

| Request to `/_fragment/how` | Answer         |
| --------------------------- | -------------- |
| No build header             | `200`, payload |
| The server's own build      | `200`, payload |
| Another build               | `204`, empty   |

| Step, one tab                                | Fragment response | Page                                                       |
| -------------------------------------------- | ----------------- | ---------------------------------------------------------- |
| Build one: a trail, back to the trails       | `200`, `200`      | Fragment both times                                        |
| Build two deployed; the tab clicks the trail | `204`             | Rendered by the browser, "data from the browser"; no error |
| The tab clicks back to the trails            | `204`             | The same                                                   |
| The tab reloads, clicks the trail            | `200`             | Fragment                                                   |

What it does not cover: the tab's lazy chunks. A route the old tab has not
visited needs a file of the old build, which a deployment may have removed.
That is true of any Angular app with lazy routes, with or without fragments.

### 8.4 Smaller changes

- **A replaced navigation gives its fetch up.** `FragmentLoader` takes an
  `AbortSignal`. Run in the demo's build: a click on a trail and, 100 ms later,
  on "How it works" ends on `/how` by fragment, 42 / 42, console empty.
- **The route's code loads with the fragment.** In the demo's build the two
  requests of a navigation go out together (`/assets/how-….js`,
  `/_fragment/how`); before, the chunk was asked for when the fragment had
  arrived. Not timed: both take a few milliseconds here.
- **The demo was not deployed by the merge.** CI runs `nx affected -t deploy`
  on main, and the demo's `package.json` had a `deploy` script copied from the
  streaming demo. It was taken out for the merge, so that a new public Worker
  was a decision and not a side effect, and put back the day after
  (2026-12-14): the demo is at
  <https://ngstream-fragments-demo.chris-holder.workers.dev/>.
- **The movies Worker refuses a crawler's fragment request** like its page
  request, since the rebase. Read from the code.

### 8.5 The demo's own pages

On a direct load of a trail page, in dev mode, 11 of its 39 elements had no
hydration status: the reports list had been rendered by the browser. The tag
beside the "Trail reports" heading depended on the reports and sat outside the
nested block that waits for them. When the reports arrived, the outer block's
own content had changed, so the server sent the outer block again, whole; the
browser had hydrated that block 350 ms earlier and declined it, as it is meant
to. With the heading and the tag inside the nested block, the second chunk is
the nested block alone (`d1`), and the page load hydrates 39 / 39. The same on
the trails page, 35 / 35. This is the page stream's rule, not a fragment's: a
fragment of the same page always hydrated 39 / 39, because it arrives whole.

### 8.6 Checks run on the final state

| Check                                                                              | Result                                                    |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `demo-check.mjs`, dev, twice                                                       | Section 3.3's table, and the page loads now 35 / 35       |
| `demo-check.mjs`, production build with the build id, twice                        | The same navigations, all elements kept                   |
| `movies-check.mjs`, dev, twice                                                     | 415 / 415, 246 / 246, one request per step, console empty |
| axe (WCAG A and AA, best practice), the demo's pages, 1280 and 390 px, both themes | 0 violations in 16 runs, no horizontal overflow           |
| `stream-open-check.mjs` and `deploy-skew-check.mjs`, after the review's fixes      | As in sections 8.1 and 8.3                                |
| `styles-check.mjs`, movies production build, twice each way                        | Section 8.7                                               |
| `vp check`                                                                         | 0 errors                                                  |
| `nx run-many -t typecheck build`                                                   | All 31 projects                                           |
| Angular compatibility (`compat/run.mjs`) with the changed core                     | 12 rows passed, twice; `next` did not install             |

The twelve rows: 19.2.22, 19.2, 20.3.21, 20.3, 21.2.13, 21.2, 22.0, 22.1, 22.2
and 22.3 zoneless, and 19.2 and 22.3 with Zone.js. The `next` row stopped at
`npm install`: Angular 22.4.0-next.1 is outside the packages' peer range. That
is the row CI lets fail, and it has nothing to do with this change.

The compatibility run matters because `nameTemplates()` now runs in every
streamed render of the published core, on every Angular version it supports.
The fixture has no fragments; what the run shows is that naming templates does
not disturb a streamed page on those versions.

### 8.7 An independent review, and what it changed

A second reader was given the code and no conclusions. It found nine things.
The races between `prepare`, `take` and `adopt`, the markup rewrite, the
template naming and the handler's path handling it found sound.

| #   | Finding                                                                                                              | What was done                                                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | With `withEnabledBlockingInitialNavigation()` the server's navigation never ends, and the request hangs              | The render has a deadline (`timeoutMs`, 10 s) and so has the fetch. Run, below                              |
| 2   | The server's router can end on another URL than the browser's, on a component with the same selector                 | A payload whose `url` is not the URL asked for is not used. Read, not run: no route here redirects that way |
| 3   | Server-only views are not cleaned up                                                                                 | A limit, section 7. Angular's function is not exported, and copying it means more private API               |
| 4   | A fragment's state overwrote keys the page already had, and deleted them afterwards                                  | Only keys that were not there are dropped again                                                             |
| 5   | The application's own resolvers run before the fragment's state is in                                                | A limit, section 7                                                                                          |
| 6   | The outlet removed the old page's host itself, which cuts a leave animation short                                    | Removed. Angular takes the host out, because the view is in the outlet's container. Run, below              |
| 7   | A component first met inside a `@defer` block that has not hydrated is unstyled until the block's code has loaded    | The fragment brings the stylesheets. Run, below                                                             |
| 8   | The build id is per build process                                                                                    | A limit, section 7                                                                                          |
| 9   | An error while the markup is taken in (a Trusted Types policy refusing `innerHTML`) left the navigation with no page | The outlet catches it and renders the route. Read, not run                                                  |

**The stylesheets (7), run.** `styles-check.mjs` loads the movies list from
the production build, opens a movie by fragment, and counts the fragment's
elements whose component scope (`_ngcontent-…`) no `<style>` in the document
mentions, in the task the fragment lands in.

| Payload                | Scopes without a stylesheet as the fragment lands | Elements | Three seconds later |
| ---------------------- | ------------------------------------------------- | -------- | ------------------- |
| Stylesheets taken out  | 6 of 13                                           | 230      | 1 scope, 1 element  |
| Stylesheets in, as now | 1 of 13                                           | 1        | 1 scope, 1 element  |

Twice each, the same numbers. The one scope left is there in every case: a
component whose styles do not mention its own scope. Locally the 230 elements
are unstyled for milliseconds; on a network it is as long as the blocks' code
takes to load. Angular adds its own copy of a stylesheet when it creates the
component (17 `<style>` elements in the head against 13), and removes that
copy with the component; the fragment's copy stays, and the next fragment
that brings the same text adds nothing.

What it costs, same build, gzip:

| Fragment                 | With stylesheets | Without | Stylesheets        |
| ------------------------ | ---------------- | ------- | ------------------ |
| `/list/category/popular` | 10.0 kB          | 8.2 kB  | 6, 6.8 kB of text  |
| `/detail/movie/<id>`     | 14.7 kB          | 11.8 kB | 8, 12.2 kB of text |
| `/list/genre/28`         | 10.3 kB          | 8.5 kB  | 6, 6.8 kB of text  |

In dev the stylesheets are `<link>` elements, 98 bytes for the demo's one
styled page.

**The deadline (1), run.** With `withEnabledBlockingInitialNavigation()` and
`timeoutMs: 1500` put into the demo for the test, `/_fragment/how` answered
500 after 1.52 s, twice, the server logged
`[fragments] the render did not finish in time`, and the page requests after
it were served as before. Angular itself logs NG05001 for the combination with
hydration. The browser side was not finished under that setup, because the
demo does not work with a contradiction in its config; the browser's own
ten-second limit on the fetch is read, not run.

**The host (6), run.** Without the outlet's `host.remove()`, `demo-check.mjs`
shows one page in `<main>` after every step, twice, and `movies-check.mjs`
shows the old page gone. A leave animation itself was not run.

**One more case, seen by chance.** On the first request to a freshly started
server, the check's click came before the router's first navigation had
ended. The library treats that navigation as the page load, fetches nothing,
and the browser rendered `/how` itself: 42 elements, one page, console empty.
From the second load on the same click was a fragment navigation.

## 9. Who renders a page, link by link

_2026-12-16, on the package (`packages/fragments`)._

Section 2.2 made fragments a property of the router, for every navigation.
`renderOn` keeps that as the default and lets one navigation differ:

| Where              | How                                                             |
| ------------------ | --------------------------------------------------------------- |
| The app's default  | `fragmentRoutes(routes, { renderOn: 'server' \| 'browser' })`   |
| One link           | `<a routerLink="/trail/3" renderOn="browser">` (`RenderOnLink`) |
| Navigation in code | `router.navigate(commands, { info: renderOn('browser') })`      |

**The choice travels in the navigation's `info`**, under a symbol, which
`FragmentClient.prepare()` reads from `router.currentNavigation()`. `RouterLink`
hands its `info` input to the navigation, so the directive only sets that and
the link stays Angular's. It does so in `ngDoCheck`, when both directives have
their inputs, and keeps an `info` object the app bound itself.

**Why not a link directive of its own** (`fragmentRouterLink`): switching would
mean swapping directives, every input of `RouterLink` would have to be mirrored,
and in Angular's router "fragment" is already the `#hash`, an input of
`RouterLink` too.

**Why `info` and not the history `state`:** the router carries `info` through a
guard's redirect and `state` not; `state` is restored on back and forward and
`info` not (both read in 22.3.0-rc.0's `_router-chunk.mjs`). So back and
forward go by the app's default. Saving the choice in `state` as well would
change that.

Run in the demo, headless Chrome, with `render-on-check.mjs`, two rounds each,
console empty. The numbers are requests to `/_fragment`:

| Navigation                     | Default `server`, dev and production | Default `browser`, dev |
| ------------------------------ | ------------------------------------ | ---------------------- |
| Link with `renderOn="browser"` | 0, the browser rendered it           | 0, the browser         |
| Link with `renderOn="server"`  | 1, a fragment                        | 1, a fragment          |
| Link that says nothing         | 1, a fragment                        | 0, the browser         |
| `history.back()`               | 1, a fragment                        | 0, the browser         |

And once each in dev, with temporary links in the demo and the default
`browser`: a link with `[info]` of its own (both arrive, also after either has
changed), `[renderOn]` from `null` to `server` and back, a guard that redirects
(the fragment is the redirect's target), and `router.navigate()` with
`renderOn('server')`. A link whose `info` is a string keeps it, and its
`renderOn` is ignored.

On Angular 21.2.27, the packed packages in the `compat/` app: with the default
`browser` and a link with `renderOn="server"` put in for the run, its
navigation check passed, which it only does when the page came as a fragment.

What it does not do: a link to the route that is already there still keeps the
component, so `renderOn="server"` gets no fragment from one trail to the next.

## 10. Who renders a page: more places, and rules

_2026-12-17, issue 184._

Section 9 had two places to say who renders a page, a link and the app's
default, and two answers, fixed when written. Three things were missing: a
route could not say it, nothing could be bound where the outlet is, and nothing
could decide at the time of the click.

| Where              | How                                         | `decidedBy`  |
| ------------------ | ------------------------------------------- | ------------ |
| One navigation     | `renderOn` on a link, `info: renderOn(…)`   | `navigation` |
| A route            | `data: renderOn(…)`                         | `route`      |
| The root outlet    | `<platform-router-outlet [renderOn]="…" />` | `outlet`     |
| The list of routes | `platformRoutes(routes, { renderOn })`      | `routes`     |
| The app            | `providePlatformRouter({ renderOn })`       | `app`        |
| Nobody             | The server                                  | `default`    |

They are asked in that order, and the first answer wins. Each takes `'server'`,
`'browser'` or a rule: `(navigation) => 'server' | 'browser' | null | undefined`,
called in the app's injection context when the navigation reaches the resolver
of section 2.2. `null`, `undefined`, anything else and a rule that throws are
no answer, and the next place is asked. The report (`PLATFORM_ROUTER.last()`)
says which place answered.

**The route's choice is in its `data`, under the symbol `info` uses**, so one
function, `renderOn()`, makes both. It is read from `routeConfig.data` of each
route from the last one in the primary outlet up to the root, not from the
snapshot's merged `data`: Angular hands a parent's data to a child only when
the parent has no component or no path (or with
`paramsInheritanceStrategy: 'always'`), and who renders a layout's children
should not depend on that. Input binding does not see it: the binder goes
through `Object.keys(data)`, which leaves symbols out
(`RoutedComponentInputBinder` in 22.3.0-rc.0's `_router-chunk.mjs`).

**The outlet hands the platform router a reader for its input** when it is
created, and takes it back when destroyed. The decision is made in the
resolver, before the outlet is asked to show anything, so the outlet cannot
make it itself.

**`loaded`, for `serverUntilLoaded`.** The router emits `RouteConfigLoadEnd`
with the route, for `loadChildren` and for `loadComponent`, and for what a
preloading strategy loads (`RouterConfigLoader` in the same file calls one
listener for all of them). The platform router keeps, per route, the id of the
navigation that was going on then. A route counts as loaded when it has an
entry from another navigation than the current one: the children of a
`loadChildren` route are loaded during recognition, before resolvers, so in the
navigation that first needs them they are there and must still count as not
loaded. Angular keeps the same fact in `route._loadedComponent` and
`_loadedRoutes`, which are private.

What it cannot know: a route loaded before the platform router existed. It is
created with the root outlet, which is before the first navigation in an app
that bootstraps normally.

### Checks

`apps/examples/platform-router` on `ng serve`, headless Chrome, with
`render-on-rules-check.mjs` and the hooks its header shows put into the app for
the run (a rule in each of the five places that asks a global). Two rounds,
console empty apart from the one error the check provokes:

| Case                                                                                                      | Result                                  |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Nobody says                                                                                               | a fragment, `default`                   |
| App says `browser`                                                                                        | the browser, `app`, no request          |
| App `browser`, link `renderOn="server"`                                                                   | a fragment, `navigation`                |
| App `browser`, `platformRoutes()` `server`                                                                | a fragment, `routes`                    |
| `platformRoutes()` `server`, outlet `browser`                                                             | the browser, `outlet`                   |
| Outlet `browser`, route `server`                                                                          | a fragment, `route`                     |
| Route `server`, link rule `browser`                                                                       | the browser, `navigation`               |
| Back from there, then forward                                                                             | `default` for `/`, `route` for the page |
| Link `null`, route `undefined`, outlet a string that is neither, `platformRoutes()` throws, app `browser` | the browser, `app`, one error logged    |
| `loaded`: first click to a lazy route                                                                     | `false`, a fragment                     |
| `loaded`: to a route with `component`                                                                     | `true`, the browser                     |
| `loaded`: the lazy route again, by link and by `router.navigate()`                                        | `true`, the browser                     |
| `loaded`: a `loadChildren` route, first and second time                                                   | `false`, then `true`                    |

Not run: an Angular version other than 22.3.0-rc.0, a production build, and a
preloading strategy. The compat matrix still checks one navigation, with
nothing said.

## 11. The fragment's answers, before resolvers and resources

_2026-12-17, issue 185._

Section 2.4 put the fragment's HTTP answers into the application's transfer
state in `adopt()`, when the outlet takes the fragment. That is after the
router has run the routes' own resolvers, and after route resources (Angular
22.2, `withRouterResources()`), so a request made in either went out twice.
Measured before the change, in `apps/examples/platform-router` with the trail
loaded by a resource on its route (`httpResource`), a click from the list:

```
requests: [ '/_fragment/trail/1', '/api/trails/1' ]
```

and the navigation waited for both in turn.

**They go in when the fragment arrives**, at the end of `prepare()`. That is
early enough for both, by the router's own order (22.3.0-rc.0,
`_router-chunk.mjs`):

- `resolveData` goes through the routes with `concatMap`, each route after its
  parent. `prepare()` is the resolver of the route `platformRoutes()` puts
  around all others, so it has finished before any of theirs starts.
- Resources are set up and run in the step after resolvers
  (`setupAndRunResources`, next to `loadComponents`).

**Every hold has one release.** What a fragment brought is dropped, and the
transfer cache turned off again, when the application is next stable: after the
component was created on the fragment, after a fragment that did not fit was
refused, or when the navigation ended without the outlet taking the fragment
(`NavigationEnd`, `NavigationCancel` or `NavigationError` with its id, or the
next `prepare()`). Angular's router keeps the application unstable for as long
as a navigation is going on, so "stable" is after it.

### Checks

The example app on `ng serve`, headless Chrome, two rounds, console empty. For
the run, the list's route had a resolver asking `/api/trails/3` and one that
waits as long as a global says, and the trail's route the resource above. The
numbers are what the browser asked for:

| Navigation                                                                                    | Requests                                              |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| To the list (resolver)                                                                        | `/_fragment/`                                         |
| To a trail (resource)                                                                         | `/_fragment/trail/1`                                  |
| To the next trail: the router keeps the component                                             | `/api/trails/2`                                       |
| The first trail again, `renderOn('browser')`, after its fragment had been used                | `/api/trails/1`: nothing was left over                |
| To the list, replaced by another navigation while a resolver waited, the fragment being there | `/_fragment/`, `/_fragment/trail/2`                   |
| The list after that, `renderOn('browser')`                                                    | `/api/trails/3`, `/api/trails`: nothing was left over |

Not run: a fragment that arrives and does not fit (`not adopted`), which takes
the same release.

## 12. Route resources over the wire

_2026-12-17, issue 186._

Angular 22.2 lets a route load its data as resources (`resources` on a route,
`withRouterResources()`, developer preview). Section 11 covers the ones that
load through `HttpClient`. One that loads another way was loaded twice, on a
navigation the server renders and on the page load alike: by the server to
render, and by the browser when the router ran the same `resources` function.

### What Angular has already: `id`

`resource({ id })` writes its value to the transfer state on the server, and a
resource with that `id` starts with it in the browser. Angular does that while
a token says so (`ɵCACHE_ACTIVE`, from 22.0; `provideClientHydration()`
provides `{ isActive: true }` and sets it to false when the app is first
stable), which is the same arrangement as the HTTP transfer cache's
`isCacheActive`.

A fragment's transfer state already went into the application's (section 2.4),
so all that was missing was the flag. `hold()` turns it on with the HTTP
cache, and `release()` off again. The token has no public name before 22.0 and
a private one after; it is read off the providers `provideClientHydration()`
returns, as the HTTP cache's is, so 21.2 goes without.

The `id` is the whole key. Angular does not look at `params`, and never takes a
key out of the transfer state. So: a page loaded with `id: 'tip'` keeps that
value; if a later fragment renders the same component and does not bring the
key (its resource failed on the server), the browser's new resource takes the
page's old value. Run below by taking the key out of a fragment on its way.
The docs name it under Limits.

### `transferResources()`

For a route's resources there is a way without ids. `transferResources()`
goes around the route's `resources` function. The function it returns is
marked with a symbol and its options, calls the route's own, and hands what
that returned to `ResourceTransfer` (a root-provided token, like
`PLATFORM_ROUTER`).

**To the browser.** On the server, `PlatformRouter` registers
`TransferState.onSerialize()` under `__ngsResources__`: when the state is
written out, it walks the router's state, and for each marked route takes the
values of its resources that are `resolved` or `local` and survive
`JSON.stringify()`. That is one mechanism for a page and a fragment: a
fragment's `state` is the same transfer state. In the browser, `prepare()`
reads the key from the application's state on the first navigation, and from
the fragment's on later ones, and hands the values to `ResourceTransfer`. The
router then calls the wrapped `resources` function, and each resource is
given its value with `set()` before the function returns.

That is early enough. A `ResourceImpl` loads from an effect, which first runs
after the function has returned; `set()` leaves it in `local`, and the effect
loads only from `loading`. The router's `waitForResource` resolves once the
resource is not loading, so a blocking resource that was set does not hold the
navigation. With an `async` `resources` function the values are set when its
promise resolves, which is still before the effect, as long as the resources
are made after the last `await`.

**To the server**, when the route asks for it (`toServer: true`). Before it
fetches, `prepare()` collects the values of marked routes that stay as they
are: the router reuses them (`shouldReuseRoute`, from the root down), and
their `params` and `queryParams` are what they were. Those are the routes whose
resources hold what the server would load. They go as the JSON body of a
`POST` to the same `/_fragment/…` URL; a request with nothing to send stays a
`GET`. The handler reads at most `maxRequestBytes` (65 536), counted as the body
arrives, and answers `413` beyond that; `fetchFragment` then asks again
without. `renderFragment({ resources })` provides them as `SENT_RESOURCES`,
`PlatformRouter.prepare()` on the server hands them to `ResourceTransfer`, and
the wrapped function sets them as in the browser. Only a route marked
`toServer` takes any, and what the server was given it does not send back.

**How a route on one side is matched to the same route on the other.** By
`<n>:<path>`: its place among the marked routes in the router's state, parents
first, and its `path`. Both sides walk the state the router made for the same
URL from the same routes. The path is there so that two sides that count
differently (a guard that led elsewhere) drop a value instead of giving it to
another route.

### What does not travel

- A route the router keeps with other parameters. Its resources reload in the
  browser when the parameters change, whatever was set before; and the browser
  has nothing for the server that fits the new ones. Both load.
- A value JSON cannot write (`bigint`, `undefined`, a cycle), a resource that
  is loading or failed, and a resource without `set()`.

### Checks

The example app on `ng serve`, headless Chrome, two rounds, console empty
(`transfer-resources-check.mjs`, with its patch applied). The example's own
route loads a trail's conditions with `fetch()`; the patch adds a route
without a component whose resources go to the server too. Requests are what
the browser asked for:

| Step                                                                 | Requests                                     | Resource                                                      |
| -------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------- |
| The page `/trail/3`, loaded                                          | none                                         | `local`, loader not run                                       |
| To a trail, from the list                                            | `/_fragment/trail/1`                         | `local`, loader not run                                       |
| To the next trail: the router keeps the route                        | `/api/trails/2/conditions`, `/api/trails/2`  | `resolved`                                                    |
| `reload()`                                                           | `/api/trails/2/conditions`                   |                                                               |
| A trail with `renderOn('browser')`                                   | `/api/trails/1/conditions`, `/api/trails/1`  |                                                               |
| A page with `resource({ id })`                                       | `/_fragment/solo`                            | value shown                                                   |
| The same with `renderOn('browser')`, after its fragment was used     | `/api/trails/3`: nothing was left over       |                                                               |
| Under the route without a component, first time                      | `/_fragment/area/2/a`                        | `local`; the `bigint` one `resolved`; `nonBlocking()` `local` |
| To its other child                                                   | `POST /_fragment/area/2/b`, 6 ms against 310 | the server's count of API requests did not move               |
| To a child with another parameter                                    | `/_fragment/area/3/a`, `/api/trails/3`       | nothing sent                                                  |
| The `POST` answered `413` (made up in the page)                      | `/_fragment/area/3/b`                        | the fragment is used                                          |
| The page `/solo`, then a fragment for it with the `id` key taken out | `/_fragment/solo`                            | the page's old value                                          |

The handler itself, asked with `curl`, twice: a `POST` of 70 kB is answered
`413`, one that is not JSON `400`, a `PUT` `405`. A `POST` with values for
`trail/:id`, which does not say `toServer`, is rendered from what the server
loaded: the values were ignored.

Not run: a route reached through `loadChildren` with resources, two marked
routes in one URL (parent and child), and Angular 22.2 (the run was on
22.3.0-rc.0).

## 13. A fragment from a prerendered page

_2026-12-17, issue 187._

A fragment is rendered when it is asked for. An app that prerenders its pages
has their HTML as files already, and one that is served as files only had no
fragments at all (setup said so). `fetchFragmentFromPage`, as the
`FRAGMENT_LOADER`, fetches the page's own document and cuts the fragment out
of it (`fragmentOfPage()` in `client/page-fragment.ts`). Nothing changes on a
server, and nothing is added to a build.

### The cut

A page's document holds what `renderFragment()` returns:

- **The markup** is the element after `<platform-router-outlet>`: the outlet
  inserts the page as its next sibling, as `RouterOutlet` does. An element
  without `ngh` there, or none, means no server rendered the page: the CLI's
  `index.csr.html`, which a static host sends for routes it has no file for.
- **Hydration data** is in `<script id="ng-state">` under `__nghData__`, for
  the whole page. The `ngh` attributes are positions in that list. The cut
  takes the views its elements refer to, in the order it meets them, and
  rewrites the attributes to the new positions, so the fragment counts from
  zero as one from the server does; `adopt()` then moves them up as ever.
  `@defer` blocks are kept by the anchors (`<!--ngh=dN-->`) and `ngb`
  attributes in the markup, with the blocks they are in.
- **The rest of the transfer state** goes along whole: the HTTP answers, and
  the values of route resources (section 12). It is the page's, so it can hold
  what the root component asked for too.
- **Event types** are read off the `jsaction` attributes in the markup. The
  page lists them in an inline script, for the whole document.
- **Stylesheets** are the `ng-app-id` ones in `<head>`, as on the server.

The page has to have named templates (section 2.5), which it has when the
platform router is in the app: `PlatformRouter` names them for a page Angular
renders, prerendering included.

### Which routes

The loader asks for the page's URL. For a route that is not prerendered, a
server would render a whole page for it, and a static host sends the shell. So
the routes say which they are, with what section 10 added and nothing new:
`providePlatformRouter({ renderOn: 'browser' })`, and
`data: renderOn('server')` on the prerendered routes. `app.routes.server.ts`
has the same list as `RenderMode.Prerender`, but it is the server's file. The
CLI writes `prerendered-routes.json` next to the `browser` folder, where no
host serves it.

### A page of another build

A page carries no build id. What tells builds apart is the scripts a page
starts with (`script[type=module][src]`): the CLI names them by their content,
so two builds share none. A fetched page that shares none with the document is
not used. With `outputHashing` off, and in a dev server, all builds have
`main.js` and nothing is told apart.

### Checks

A development build of the example with `prerender-check.patch` (the packing
list prerendered and marked, the app's `renderOn` `'browser'`, and a
`@defer (hydrate when …)` block on the page), headless Chrome, two rounds,
console empty (`prerender-check.mjs`).

Served by its own server (`node …/server/server.mjs`):

| Step                                | Asked           | Result                                                             |
| ----------------------------------- | --------------- | ------------------------------------------------------------------ |
| From `/trail/1` to the packing list | `/packing-list` | `fragment`, 3 to 6 ms, the host `hydrated`, decided by `route`     |
| A checkbox on it                    |                 | Counts. The `@defer` block is still the server's                   |
| A second checkbox                   |                 | The block hydrates, and its own listener works                     |
| To the list                         | `/api/trails`   | `client`, `browser asked for`, decided by `app`. No document asked |

Served as files (`static-server.mjs`: files, a directory's `index.html`, the
shell for everything else; no API):

| Step                                                           | Result                                              |
| -------------------------------------------------------------- | --------------------------------------------------- |
| The packing list loaded, to the list, back to the packing list | `fragment`, the host `hydrated`, the block as above |
| The same after the file's `main.js` was renamed in its HTML    | `client`, `no fragment`                             |
| The list loaded (the shell), to the packing list               | `client`, `hydration is off`                        |

Before the app was configured that way, the loader alone on `ng serve`, where
every document is rendered when it is asked for: the list, a trail with its
nested outlet and its tab, the packing list and a trail by URL were all
`fragment` and `hydrated`, with no request to the API (the HTTP answers and the
resource's value came out of `ng-state`).

A production build of the same (`main-F4BVY6YX.js`, `PROD=1`), with its server
and as files, two rounds each: the same results, without the `hydrated` mark,
which only a development build has. The page of another build was made there
by renaming that hashed script in the file.

Not run: the loader that takes prerendered pages from their files and the rest
from the fragment handler (each half ran, not the two in one app); a page
NgStream streams, which the docs rule out by what a stream is, not by a run;
and a real static host.

## 14. A fragment in parts

_2026-12-17, on the package (`packages/platform-router`). Names are the current
ones._

A fragment is now streamed the way a page is: the routed component as soon as
the route's structure exists, then each `@defer` block when its request has
been answered. Section 5 was the design; this is what was built, and what
differs.

### 14.1 What was built

**On the server**, `renderFragment({ stream: true })` provides a
`RequestTracker` as `SERVER_REQUEST_TRACKER` on the render's platform. That is
the one switch `provideStreamHydration()` goes by: with a tracker there, it
takes HTTP requests and pending tasks out of `whenStable()`, and
`streamHttpInterceptor` reports each request to it. So:

1. `whenRendered()` resolves when the route's structure is there. If the
   tracker is idle then, the fragment is whole, as before.
2. Otherwise the payload is taken as it is, with `pending`, the requests that
   are out, and `ChunkRenderer.begin()` records what the browser is about to
   get.
3. Each time a request is answered (`tracker.nextCompletion()`), the blocks
   are rendered (`ServerDeferBlocks.render()`), and `ChunkRenderer.flush()`
   cuts the changed ones out of a fresh annotation pass. That is the page
   stream's own loop, with the same classes.

Section 5 expected that `ChunkRenderer` "needs to start from a component's view
and not a document's". It did not: a fragment render has a document too, an
empty one with the component's host in its body, and the renderer reads the
application's views, not the document's structure.

An app without `provideStreamHydration()` never reports to the tracker and
never leaves `whenStable()` to it, so its fragments stay whole without any
check for it. Run on the compat fixture with the two providers taken out: one
JSON value after 2.03 s, hydrated.

**On the wire**, a fragment in parts is `application/x-ndjson`: a line of JSON
for each part, the `FragmentPayload` first, then a `FragmentChunk`
(`{ chunk, markup, styles? }`) per flush. `chunk` is the page stream's
`StreamChunk`, unchanged; the markup is next to it because there is no document
to put `<template>` elements in. A whole fragment is still `application/json`.

The server sends parts only to a request whose `Accept` names
`application/x-ndjson`. `fetchFragment` sends it. A browser tab on
`/_fragment/…`, `curl`, and a `FRAGMENT_LOADER` that reads one JSON value do
not, and get the fragment whole. Without that, a tab would have offered the
response as a download.

`renderFragment()` itself defaults to `stream: false`, the other way round from
the handler. The documented handler of one's own ends in
`Response.json(fragment)`; with parts on by default it would have sent the
first part as if it were all of it. `acceptsFragmentParts()` and
`fragmentResponse()` are exported for such a handler.

The first part's answers go into transfer state when it arrives (section 11),
and are dropped with those of the later parts once the last one is in and the
application is stable.

**In the browser**, `fetchFragment` resolves with the first line and leaves the
rest as `payload.chunks`, an async iterable over the response. The resolver
returns at the first part, so the router shows the page then. The platform
router is the "runtime" for what follows (`PlatformRouter.applyChunk`): it
translates block ids through the fragment's rename map, rebases `ngh`
attributes, puts each block's markup in front of its `<!--ngh=dN-->` anchor,
and hands the chunk to `StreamHydrationClient`.

For that the core has one new method, `StreamHydrationClient.join(views,
pending)`: a stream beside the page's own. It indexes the fragment's views,
holds the browser's requests the server is still making (per stream, so a
fragment that ends does not release the page's), and returns a sink for the
chunks. `leave()` ends one whose markup has gone.

### 14.2 What a browser showed

`apps/demos/platform-router`, dev mode, headless Chrome,
`spike/navigation/streamed-fragment-check.mjs`, two rounds per server process.
The trail page makes two requests, 250 and 600 ms, the slower one inside a
block nested in the other's.

| A click to `/trail/2`         | Whole         | In parts      |
| ----------------------------- | ------------- | ------------- |
| First byte of the response    | 617 to 635 ms | 8 ms          |
| The page is in the outlet     | 636 to 640 ms | 24 to 32 ms   |
| The trail's block is filled   | the same      | 275 to 300 ms |
| The reports' block is filled  | the same      | 630 to 650 ms |
| Elements from the server      | 39 of 39      | 39 of 39      |
| Hydrated, by Angular's status | 39            | 39            |
| API requests from the browser | 0             | 0             |

"Whole" is the same demo with `stream: false` on its handler, two rounds.

The same run covers: `/how`, which has no data and is whole (49/49); `/`, one
request (43/43); leaving `/trail/4` 350 ms in, with its reports still out, and
coming back; and a fragment in parts while the page's own stream of `/trail/2`
is still open (`done: false` at the click, 43/43). Console empty in each. The
"Save" button, a listener inside the outer block, works after every one.

Against the production build (`vp preview`, `DEV=0`), twice: the same counts,
first byte 26 ms, last part at 641 ms.

Movies, dev, `movies-check.mjs`, two rounds: the list's fragment is an 882
character first part and one chunk of 28 kB with four stylesheets. Movie page
360/360 hydrated, genre list 246/246, back 360/360, back again 246/246. Only
`/_fragment/…` requests, none to TMDB, console empty.

The streaming demo (`apps/demos/streaming`), which has no platform router, gives
the same counts on `/`, `/walkthrough`, `/inspect` and `/replay` with the
changed `StreamHydrationClient` as with main's.

The compatibility matrix navigates to a page with a block that waits two
seconds, and checks the parts on the wire and in Chrome. Run here for 21.2.13
with Zone.js, 21.2.27 and 22.3.3 without: 51 checks each, all pass, from a
streamed page, a prerendered one and a page Angular rendered. 19.2 and 20.3,
which have no platform router, pass their 38 with the changed core.

### 14.3 What broke on the way

**A block that hydrated before its part.** In movies, after list to movie, the
later navigations were mostly rendered by the browser: 4 of 246 elements
hydrated on the genre list. The app's store still had the data from the page
before, so `hydrate when` was true the moment the first part was adopted.
Angular hydrated the block's loading state, and the part that arrived later
had nothing to replace. A page stream never meets this, since Angular starts
after the shell. Fix: `join()` holds every block of the fragment out of
Angular's block registry until a chunk brings it, or the stream ends. Angular's
`triggerHydrationFromBlockName` parks its callback when the block is not in
the registry, and runs it when it is added.

**Angular's block registry is not there until a template asks for it.** On a
page with no inline runtime (the buffered fallback, or a page Angular
rendered), `join()` first returned null and the fragment was declined. Reading
`ɵDEHYDRATED_BLOCK_REGISTRY` eagerly made it worse: Angular 22's factory
returns null until a template with a `hydrate` trigger has run
(`ɵɵenableIncrementalHydrationRuntime`), and the injector caches that null. So
`StreamHydrationClient` now goes by whether `provideStreamHydration()` ran, and
looks the registry up when it first needs it.

**A response that fails mid-way.** When the render gave up after the first
part, the handler errored the response body. Behind Vite's dev server that
appended an HTML error page to the lines of JSON. Now the response ends there,
without a last part: the browser reads an early end the same way everywhere.
Run with `timeoutMs: 450` on the demo: the trail's block from the server, the
reports rendered by the browser from its own request, the page still live,
console empty.

**A type, not a bug:** Cloudflare's Worker types declare a global `Comment`
(HTMLRewriter's), which hides the DOM's in a file both bundles compile. The
anchor is typed `ChildNode`.

### 14.4 What a fragment in parts does not do

- **What is outside a block is not sent again.** A request made outside a
  `@defer` block is answered in the last part's transfer state, and the browser
  renders what depends on it. Run on the compat fixture: the text is there, says
  "Answered by the server", and no request leaves the browser. The page stream
  has the same rule.
- **Other triggers than `hydrate when`**: as section 7 has it. Not run again
  with parts.
- **A block is sent again whole** when anything in it changes, and the browser
  declines one it has hydrated already: section 5's last paragraph holds.

- **A route resource that does not block the navigation** (section 11) starts
  in the browser before the outlet takes the fragment, and the requests the
  server is still making are held from then on, in `takeIn()`. If its answer
  is not in the first part, the browser asks for it too. Read from the code,
  not run. Holding them from `prepare()` on would close it, and needs the
  parts read from then on as well: a request that blocks the navigation and
  is held would otherwise wait for a part nobody reads yet.

- **The values of route resources travel with the first part only**
  (`transferResources()`, section 12). Run after the two were rebased onto one
  another, on the demo with a temporary route: three resources on `trail/:id`,
  one that blocks the navigation (40 ms), and two in `nonBlocking()` (20 ms and
  450 ms). The fragment came as `application/x-ndjson`. Its first part had the
  first two under `__ngsResources__`, and the browser's resources started with
  them: status `local`, the server's value, their loaders never called. The
  450 ms one was in no part, and the browser loaded it. Twice, console empty.
  A later part's state is what `ChunkRenderer` cuts out of a new pass, and
  nothing gives it to a resource that has been made already.

Also run after that rebase: main's `transfer-resources-check.mjs` on the example
app, which has no streaming set up, so its fragments are whole. 68 checks, the
`POST` with the browser's values among them, through the loader that also reads
parts.

Not run: a deployed Worker, a proxy or compression between the two, and two
fragments in parts open at once (the router aborts the first when the second
navigation starts, which is the case that was run).

## 15. Route resources that load on the server only

_2026-12-17, issue 188._

With section 12, a route's resource loads on the server when the server renders
the page, and in the browser every other time: the browser renders the page,
the router keeps the route with another parameter, or the app calls
`reload()`. A loader that reads a database or uses a secret has nowhere to run
then. `transferResources(fn, { loadOn: 'server' })` is for that: the browser
never runs `fn`.

### In the browser: stand-ins

The router still needs a `resources` result for the route. The wrapper returns
one that it makes itself (`ResourceTransfer.standIns()`):

- **One `resource()` for the route**, whose value is the route's whole entry
  as it travels (`TransferredResources`). Its `params` are the route's
  parameters and the query, as text: the router's parameter signals have no
  equality, and hand out a new object on every navigation that keeps the
  route. Its loader asks the server.
- **One resource for each name**, made with `resourceFromSnapshots()` from the
  first: the value under that name, or an error when the server lists the name
  as failed. `reload()` reloads the first. A name the route marked with
  `nonBlocking()` is marked here too.

The names come from the server, since `fn` is not run: an entry for a route
with `loadOn: 'server'` carries `names`, `failed`, `loading` and `nonBlocking` next to
`values`, in a page's transfer state, in a fragment's and in an answer for
values only. When the entry came with the page or the fragment, the first
resource is `set()` with it before effects run, and nothing is asked. When
nothing came (the browser renders the page), the wrapper asks first and
returns a promise, which the router awaits as it does for an async `resources`
function.

`nonBlocking()` is read off `@angular/router`'s module object, and its symbol
off a marked `{}`: the function is not there before 22.2, and a named import
would stop an app on 21.2 from building. esbuild says nothing about a missing
member of a namespace import inside `node_modules`, and still drops what is
unused (tried with esbuild 0.28).

### The request for values

`GET /_fragment/<url>` with `x-fragment-only: resources`. The handler calls
`loadRouteResources()`: the app is created as for a fragment, the router
navigates, the app is waited on until stable, and
`ResourceTransfer.collectLoadedOnServer()` reads the resources. No component
is created. The answer is `{ url, resources }`.

- The URL is the one the navigation in progress leads to, when the request is
  made during one (`PlatformRouter.prepare()` keeps it), and `router.url`
  otherwise.
- Requests for one URL that overlap share an answer: a parent and a child that
  both ask make one request.
- An answer for another URL than was asked is a redirect on the server. The
  loader throws a `RedirectCommand`, which the router follows for a resource
  that blocks; outside a navigation the platform router navigates itself.
- One URL has two answers, told apart by a request header. Both are sent with
  `Cache-Control: no-store` and `Vary: accept, x-fragment-only, x-fragment-build`, and
  the browser takes an answer of the wrong kind for none: a fragment without
  `markup` is not staged, and values without a list are an error.
- The build is not compared, unlike for a fragment: a tab from before a
  deployment has nowhere else to get the values.
- A route that stays while its parameter changes, on a navigation the server
  renders, finds its entry in the fragment: the first resource's loader takes
  what `accept()` put aside, and asks only when there is nothing.

### In an app that streams (section 14)

With `provideStreamHydration()`, a page's transfer state and a fragment's
first part are written while tasks are still out, and a `resource()` loader is
one. A resource in `nonBlocking()` can therefore be `loading` when its route's
entry is written; one that blocks cannot, since the navigation waited for it.
The server has no later place to put its value: a later part carries markup
and HTTP responses.

- `loadedOnServer()` lists such a name in `loading`, not in `failed`.
- The stand-in for it has the status `loading`. The same is in the server's
  markup, so hydration matches.
- The browser asks for values once, beside the route's resource
  (`complete()`), and fills in the names that were loading (`filledIn()`); the
  others keep what they came with, so an input bound to a blocking one is not
  set again. A name that is not settled in that answer either counts as
  failed, and so do all of them when the request fails. The answer is dropped
  when the route's resource has moved on (other parameters, a reload).
- An entry that comes with a fragment for a route that stays takes the same
  path, in the resource's loader.
- `loadRouteResources()` has no request tracker, so `whenStable()` waits for
  every loader there, and its answer has no `loading`.

The cost is a second load on the server of that route's resources. Sending the
value in a later part instead would need the parts to carry values, which they
do not.

### What it costs, and what it cannot do

- One request brings all the resources of a route, and it is made again when
  the query changes, whether or not a loader reads the query.
- The reason for a failure stays on the server. The browser's error names the
  resource.
- The stand-ins have no `set()`.
- `fn` is in the browser's bundle, with the routes. What must not be there
  goes behind a token only the server's config provides; the example does
  that (`RANGER_LOG`).
- A host without a server: the values come with a prerendered page, through
  `fetchFragmentFromPage` too, and a request for new ones fails. Not run.

### Checks

`transfer-resources-check.mjs` with its patch, on `ng serve`, headless Chrome,
two rounds, 68 checks each, console empty. The patch adds `vault/:id`,
`safe/:id` (no component, two children) and `moved`, whose `resources`
functions throw when they run in a browser. `VALUES` is a request for values
only:

| Step                                                              | Asked                                         | Result                                                                |
| ----------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------- |
| The page `/vault/7`, loaded                                       | none                                          | `resolved`; `undefined` arrives as that; the `bigint` one is an error |
| To `/vault/8`: the router keeps the route                         | `VALUES /_fragment/vault/8`                   | shown                                                                 |
| `reload()`                                                        | `VALUES /_fragment/vault/8`                   | the server loaded again                                               |
| To `/vault/half`: a `nonBlocking()` loader throws                 | `VALUES /_fragment/vault/half`                | the page is shown; that one is an error without the loader's message  |
| To `/vault/boom`: a blocking loader throws                        | `VALUES /_fragment/vault/boom` (`500`)        | the navigation rejects, the URL stays; the next navigation works      |
| From the list, the server renders `/vault/3`                      | `/_fragment/vault/3`                          | `fragment`, hydrated, values shown                                    |
| From the list, `/vault/4` with `renderOn('browser')`              | `VALUES /_fragment/vault/4`                   | shown; the `nonBlocking()` one has the server's value                 |
| `/safe/1/a`, then `/safe/2/b`                                     | `/_fragment/safe/1/a`, `/_fragment/safe/2/b`  | the new values, out of the fragment: no request for values            |
| `/safe/2/a`                                                       | `/_fragment/safe/2/a`                         | what the browser held                                                 |
| `/moved` with `renderOn('browser')`: the server's guard redirects | `VALUES /_fragment/moved`                     | the browser ends on `/packing-list`                                   |
| `/moved`, a fragment asked for                                    | `/_fragment/moved`, `VALUES /_fragment/moved` | the same                                                              |

The example as it ships has two marked routes in one URL since this change,
`trail/:id` and its "About" child (keys `0:trail/:id` and `1:`), which section
12 had not run. Its steps passed as before, with one more request where the
router keeps the trail's route: `VALUES /_fragment/trail/2`.

The docs' own handler (`renderFragment()`'s page) was put in the example by
the patch and asked with `curl`: values for `/trail/1`, a fragment for it, and
`500` for `/vault/boom`.

A production build of the example as it ships, served by its own server
(`node …/server/server.mjs`), two rounds, console empty: the page `/trail/1`
asks nothing and shows the note; `/trail/2` and `/trail/3`, where the router
keeps the routes, ask `VALUES /_fragment/trail/…` next to the API; from
"Reviews" back to "About", `VALUES /_fragment/trail/3`; from the list,
`/_fragment/trail/1` only. The text of the notes is in the server's bundle and
in no file of the browser's.

Two more, with the patch changed by hand for the run (two rounds, console
empty):

- `vault/:id` with `RenderMode.Client` in `app.routes.server.ts`, so the
  server sends the shell for it. The page `/vault/7` asks
  `VALUES /_fragment/vault/7` during its first navigation and shows the values;
  the `nonBlocking()` one has the server's.
- `safe/:id` with `toServer: true` as well. From `/safe/1/a` to `/safe/1/b`
  the request is a `POST` that carries `box`, and the server's count of loads
  does not move; to `/safe/2/a` it is a `GET`, and the server loads.

After the rebase onto section 14's change (`fetchResources` has its own time
limit now, `renderFragment()` is main's with `loadRouteResources()` beside it,
the handler answers with `fragmentResponse()`): `transfer-resources-check.mjs`
again on `ng serve`, 68 checks in each of two rounds, console empty; the docs'
handler, which now passes `stream: acceptsFragmentParts(request)`, compiled in
the example and asked with `curl` (values, a whole fragment, `500` for
`/vault/boom`); `streamed-fragment-check.mjs` on the demo, as in section 14,
console empty; and the production build of the example, served by its own
server, with the results above.

`server-only-stream-check.mjs` with its patch, on the demo (`vp dev`), two
rounds, 20 checks each, console empty. The patch adds `withRouterResources()`
and two routes whose `resources` throw in a browser: a blocking `fast` (50 ms)
and a `nonBlocking()` `slow` (900 ms).

| Step                                                   | Asked                                                 | Result                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| The page `/probe/1`, streamed                          | `VALUES /_fragment/probe/1`                           | `slow` is `loading`, then `resolved`; `fast` keeps the page's value       |
| From "How it works" to `/probe/2`: a fragment in parts | `/_fragment/probe/2`, `VALUES /_fragment/probe/2`     | shown with `slow` loading; the block comes in a later part; then resolved |
| To `/probe/3`: the router keeps the route              | `VALUES /_fragment/probe/3`                           | resolved, one request                                                     |
| To `/probe/bad`: the `slow` loader throws              | `/_fragment/probe/bad`, `VALUES /_fragment/probe/bad` | the page is shown; `slow` is an error without the loader's message        |
| To `/probe/5`, and away after 350 ms                   | `/_fragment/probe/5`, `VALUES …`, `/_fragment/how`    | on "How it works", nothing in the console                                 |
| `/wing/1/a` to `/wing/2/b`: the parent's route stays   | `/_fragment/wing/2/b`, `VALUES /_fragment/wing/2/b`   | the new child, `slow` resolved for 2                                      |

The first page load after the dev server rebuilt is loaded twice by Vite, and
asks twice; a warm server asks once.

Not run: a host without a server, a route reached through `loadChildren`, and
Angular 22.2 (the run was on 22.3.0-rc.0).

## Not verified / open

- A redirect on the server that the browser's router does not make, a Trusted
  Types policy, a leave animation on a page, and the browser's ten-second
  limit on a fragment fetch: section 8.7 says which of the review's fixes were
  read and not run.

- A navigation while the page's stream is open, to a page whose fragment needs
  a request the page's stream is still waiting on. The two cases run in
  section 8.1 do not overlap that way.
- Page and fragment from two different server processes, in this
  implementation. The spike showed stable template names make it work
  ([fragment-rendering.md §4.2](./fragment-rendering.md#42-results)); here both
  came from one `workerd` process each time.
- A `@defer` block whose deferred dependencies bring their own providers,
  inside a fragment. Angular treats `RouterOutlet`'s injector specially there
  (`__ngOutletInjector`), and `FragmentOutlet`'s is a plain `Injector.create`.
- A custom `RouteReuseStrategy` that detaches and re-attaches views. `detach`
  and `attach` are implemented and were never called.
- Zone.js, in the two apps: both are zoneless. The compatibility matrix runs
  its navigation with and without it.
- **A server with Zone.js that gets a fragment request before any page**
  answers it with `500` (`NG0908: In this configuration Angular requires
  Zone.js`). Seen on 2026-12-17 with the compat fixture on Angular 21.2.13:
  `@angular/ssr` loads the polyfills with the first page it serves, a
  prerendered one included, and `createPlatformRouterHandler()` does not. The
  browser renders the page itself then, so nothing breaks, and the next
  fragment is served. It predates the streamed fragments and is not fixed.
- Deployed Workers. Everything ran in local `workerd`; nothing was deployed.
  The movies Worker runs on the Free plan's 10 ms CPU limit, and a fragment
  render's CPU time there is not measured.
- Whether the duplicated TMDB requests on a movie-to-movie navigation (each
  URL twice) predate this work. They are made by the app when the router
  reuses the component, where no fragment code runs.

## Running it

```bash
pnpm dev:fragments   # the demo, apps/demos/fragments
pnpm dev             # movies, with fragment navigation
```

Open a fragment by itself: `/_fragment/trail/2` in the demo,
`/_fragment/detail/movie/<id>` in movies.

The browser checks are in [`spike/navigation/`](./spike/navigation/), on a
small DevTools-protocol driver (`cdp.mjs`). They need Chrome, and print what
each step left on the page; each file's first lines say what to start.

| Script                         | What it drives                                                                                               | Section |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------ | ------- |
| `demo-check.mjs`               | The demo: every kind of navigation, twice. Dev, or `DEV=0` for a build.                                      | 3.3     |
| `movies-check.mjs`             | Movies: list, movie, genre, back, back, twice. Dev.                                                          | 3.1     |
| `stream-open-check.mjs`        | The demo's build: a fragment while the stream is open; a replaced navigation                                 | 8.1     |
| `movies-stream-open-check.mjs` | Movies, dev, with the shell's genre list held back by a temporary patch                                      | 8.1     |
| `deploy-skew-check.mjs`        | The demo built twice, with one tab open across the two builds                                                | 8.3     |
| `styles-check.mjs`             | Movies' build: are a fragment's elements styled as they land                                                 | 8.7     |
| `render-on-check.mjs`          | The demo: `renderOn` on links, and back. Dev or a build; `DEFAULT=browser`                                   | 9       |
| `transfer-resources-check.mjs` | The example app with its patch: route resources to the browser and the server, and loaded on the server only | 12, 15  |
| `prerender-check.mjs`          | A build of the example with its patch: fragments cut out of prerendered pages                                | 13      |
| `streamed-fragment-check.mjs`  | The demo: a fragment in parts, leaving mid-stream, with the page stream open                                 | 14      |
| `server-only-stream-check.mjs` | The demo with its patch: a server-only resource that is loading when a streamed part is written              | 15      |

Judge hydration in dev mode: only there does Angular validate node matches and
mark each element (`element.__ngDebugHydrationInfo__.status`). Repeat every
request at least twice per server process: Angular's server-side `hydrate when`
problem (NG0600) only shows from the second request on.

## Sources

Code in this repository, at the paths given above. Angular behaviour is from
the 22.3.0-rc.0 bundles in `node_modules` (`@angular/core`, `@angular/router`,
`@angular/platform-server`), and from what the runs above showed; the earlier
records in this folder hold the line references.
