# Caching part of a server render

> **Research and a spike, 2026-12-02.** What came of it is `packages/ssr-cache`,
> made new on 2026-12-17: a component kept by a key. The route caches below are
> not in it, and the text is left as it was written. Read against
> Angular 22.3.0-rc.0, the version this workspace pins; line numbers are those of its
> published bundles in `node_modules`. The spike is in [`spike/`](spike/) and runs
> against the workspace's Angular. What other frameworks have done is in
> [prior-art.md](prior-art.md).
>
> **Since then.** On 2026-12-16 `packages/core/src` was put in other folders, and
> `HydrationStream` became `ChunkRenderer`. The names and paths of our own code
> below are the new ones.

## 1. The idea

React has `memo` and pure components, and Angular has something close: a component
whose output only depends on its inputs. On the server that suggests a cache. The
first time a request renders such a component, keep the HTML it produced. The next
time a request renders it with the same inputs, write the stored HTML out and do not
render the component at all: no instance, no template, no child components.

The stored HTML has to carry whatever hydration needs, so that the browser hydrates
the page exactly as it would have. In the browser the feature does nothing. It is
there to let one server answer more requests in the same time, by not rendering
again what it already knows the result of.

The question for now is only whether this can be done in Angular, and how.

## 2. The short answer

It can. The spike does it, with a structural directive, on unpatched Angular:

```html
<app-card *ssrCache="'card:' + item.id" [item]="item" />
```

- **A page made from stored regions is the same document to the browser.** Compared
  with a render that does not use the cache, it has the same nodes and the same
  hydration data; only the numbering of that data differs (§5.2). In Chrome, with
  Angular in dev mode, both hydrate 55 components and 656 nodes, keep all 317
  elements the server sent, log nothing, and replay a click made before Angular
  started (§5.3).
- **The components in a stored region are not constructed.** 202 `Card` instances
  on a render without the cache, 0 on a hit.
- **It cannot be an attribute directive or a host directive on the component.**
  Nothing a directive does stops its host component's template from running, and a
  component's bound inputs are not set yet when it does (§4.1). The boundary has to
  be a view that is created later, when the key is known: an `<ng-template>`, which
  is what `*ssrCache` is, or a `@defer` block.
- **The HTML is the easy part.** Six things around it are per response or per
  process and have to be repaired on a hit (§3). All six are done in the spike.
- **The gain only exists if the stored HTML never becomes DOM again.** Written into
  the response as text, a page of 200 cached cards renders in 2.8 ms instead of
  12.5 ms. Parsed back into the server's document, the same page takes 14.6 ms,
  which is slower than rendering it (§5.4). So this needs a renderer that owns the
  serialized string. This library's does.
- **A stored region is only valid in the process that stored it.** Its hydration
  data names templates by ids that a counter in that process hands out (§3, §5.5). A
  cache in Redis or Workers KV shared between processes would break hydration
  without an error.
- **A miss costs more than a plain render**, about 60% more in the spike, because
  the region is rendered and then also cut out and stored. In the spike a region
  has to hit a bit under half the time to pay for itself (§5.4).

- **Nobody has done this for Angular, and the frameworks that had it let it go.**
  Vue 2 shipped it in its server renderer and Vue 3 did not carry it over. For React
  it only existed in libraries that patched or forked the renderer, the last of them
  from 2018. Marko deprecated its tag. The one sketch for Angular is a comment from
  2017 (§10).

- **The renderer is a second switch, and a gentler one.** A stored region's
  components can run with a renderer that builds nothing instead of not running.
  That keeps what they do besides DOM, needs far fewer repairs, and still gives 3 to
  4 times the renders, because nearly all of a component's cost on the server is
  its DOM (§12).
- **The aim is partial prerendering**, and this is one half of it (§11).

What it does not answer is how much throughput a real application gains. The spike's
page is almost nothing but cached cards. §8 is what to measure.

## 3. What Angular writes for a region

A server render is more than markup. This is everything in a response that belongs
to one region of the page, where it lives, and why a stored copy of the markup alone
is not enough.

| What                                          | Where it is                                                                                                                                                                                                                                                      | Why it cannot be pasted                                                                                                                                 | In the spike                                                                                                             |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `ngh="N"` on every component host             | `N` is a position in `__nghData__`, a list in transfer state with one entry per component view. Each annotation pass numbers from zero and gives equal entries one position (`SerializedViewCollection`, `core.mjs:2459`).                                       | The numbers mean something else in the next response.                                                                                                   | The markup is cut at every `ngh`. On a hit the entries are added to this response's list and the new numbers written in. |
| The region's own view: `{i, r, n, c, t, …}`   | Not an entry of its own. An embedded view is written inside the entry of the view its container is in, under `c[slot]` (`serializeLContainer`, `core.mjs:2560`).                                                                                                 | On a hit the container is empty, so the view around it records `c[slot] = []`. The browser would then render the region itself, next to the stored one. | Stored with the fragment and written into the surrounding view's entry.                                                  |
| Deduplication and folding                     | Equal entries share a position. Equal views that follow each other in a container are written once with a count, `x` (`core.mjs:2641`).                                                                                                                          | The entry to write into may be shared with other hosts, and the view inside it may stand for a hundred rows of a `@for`.                                | The entry is copied to a position of its own, the list unfolded, the write made, and the list folded again.              |
| Node counts: `r` and `e`                      | An embedded view records how many root nodes it has (`r`), an `<ng-container>` how many nodes it wraps (`e`). Both include the nodes of a container directly inside (`calcNumRootNodes`, `core.mjs:2483`).                                                       | Counted on a hit, they come out short by the region's nodes. The browser finds the nodes after it by counting.                                          | Every count above the region, up to the first element, is raised by the region's root nodes.                             |
| Template ids: `t0`, `t1`, …                   | `tViewSsrId`, a counter in the module (`core.mjs:2476`). A template gets the next number the first time the process serializes it. The browser reads the id for each template from the first component that mentions it (`_debug_node-chunk.mjs:11258`).         | Another process numbers the same templates differently. With two numberings in one page, views that do not match are thrown away and rendered again.    | The store is a `Map` in the process.                                                                                     |
| Event replay: `jsaction` and the event types  | `jsaction="click:;"` on each element with a listener, and one script, `__jsaction_bootstrap(document.body, appId, [types], [capture types])`, written from the listeners that were rendered. With none, Angular removes the contract (`platform-server.mjs:55`). | A stored region's listeners were not rendered. Their types are missing from the call, and a click before hydration is lost.                             | The types are stored. The call is rewritten, and the contract put back if Angular removed it.                            |
| Component styles                              | A `<style ng-app-id>` in `<head>`, added when a component first renders in an application (`SharedStylesHost`).                                                                                                                                                  | On a hit no component in the region renders. The markup arrives unstyled until the browser renders the component.                                       | The stylesheets that mention the region's `_ngcontent-*` and `_nghost-*` attributes are stored and added to `<head>`.    |
| Text markers: `<!--ngetn-->`, `<!--ngtns-->`  | Comments the annotation pass puts beside empty and adjoining text nodes.                                                                                                                                                                                         | Nothing: they are markup.                                                                                                                               | Stored with it.                                                                                                          |
| `@defer` blocks with a `hydrate` trigger      | `<!--ngh=dN-->`, `ngb="dN"`, and `__nghDeferData__` in transfer state. A pass numbers blocks from `d0` (`core.mjs:2598`).                                                                                                                                        | The numbers again, and a parent chain between blocks.                                                                                                   | Not handled: a region with one inside is rendered every time. `ChunkRenderer.extract()` already renumbers these (§7).    |
| Transfer state written from inside the region | `TransferState`, for instance HTTP responses kept by the transfer cache.                                                                                                                                                                                         | On a hit the request is not made, so nothing is kept, and the browser makes the request itself after hydration.                                         | Not handled. See §6.                                                                                                     |

The order Angular does this in matters for where a cache can step in
(`renderInternal`, `platform-server.mjs:103`): it annotates the document and writes
the event replay call, then runs the `BEFORE_APP_SERIALIZED` callbacks, one of which
writes transfer state into the document, then serializes. The spike's callback is
provided before `provideServerRendering()`, so it runs after annotation and before
transfer state is written.

## 4. Where the boundary can be

### 4.1 Not on the component itself

The natural API would be a directive on the component, or one of its
`hostDirectives`: declare once that `Card` is pure and cache it wherever it is used.
A directive cannot do that, for two reasons that are both in how a view is rendered.

A view is rendered in two passes. The creation pass runs the template once to make
its nodes, and at the end of it renders every child component's creation pass too
(`renderView`, `_debug_node-chunk.mjs:5917`, which calls `renderChildComponents`).
Bound inputs are set after that, in the parent's update pass.

1. There is no step between creating a component and running its template where
   something can say "skip this one". `renderComponent`
   (`_debug_node-chunk.mjs:5896`) goes straight to `renderView`. A directive on the
   host has been constructed by then, but there is nothing for it to call.
2. When the component's template runs, `[item]="item"` has not been set. A key made
   from the inputs does not exist yet, and by the time it does, every element and
   every child component outside a control flow block has been created.

So the boundary has to be a view that Angular creates later and on request. An
embedded view is exactly that: a structural directive gets its inputs in the update
pass and then decides whether to call `createEmbeddedView`.

### 4.2 Four places it could go

|     | Boundary                                                                | How a hit skips the render                                                                             | What it costs                                                                                                                                                                                                                                                          |
| --- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | `<app-card *ssrCache="key" />`, a structural directive where it is used | The directive does not create its view.                                                                | The repairs in §3, with Angular's internal view arrays read to find the entry to write into. **This is the spike.**                                                                                                                                                    |
| B   | A `@defer (hydrate …)` block, with the key on the element around it     | `ServerDeferBlocks` already renders these blocks by hand. On a hit it would not.                       | Least new code here: `ChunkRenderer.extract()` already cuts a block out with its hydration data renumbered, and the client already takes it. Only works where a block may be streamed, and the region becomes a `@defer` block in the browser too. Not tried.          |
| C   | An outlet that creates the component with `createComponent`             | The outlet does not create it.                                                                         | The surrounding view records a constant for such a component, `{i: <component id>, r: 1}` (`core.mjs:2582`), so there is less to repair. But the component is no longer written as an element in a template: no bindings, outputs or content the usual way. Not tried. |
| D   | The component's own template, wrapped at definition time                | Server only: the definition's template is replaced by one that holds the original in an embedded view. | Keeps `<app-card [item]="item" />` as written, and allows a key computed from the inputs. Rewrites a compiled definition, and the hydration data it produces has one level too many, which has to be flattened on every render, hit or miss. Not tried.                |

A is the one to continue with if this stays a directive. B is the one that fits this
library best, since a streamed block and a cached block are the same thing sent at
different times: markup and hydration data that the server cut out of a render.

### 4.3 The key

With A, the key is an expression in the parent's template. On a hit nothing else in
the region is evaluated, including the bindings on the component, so the key is the
only thing that decides what is shown. It has to cover everything the region's
output depends on: the inputs, and also the locale, the user and what they may see,
feature flags, and any injected state a component in the region reads.

"Pure if the inputs did not change" cannot be decided by identity on a server. Each
request builds its objects again, so two requests never share an input object. The
key has to be a value, and the application is the one that knows a cheap one:
`item.id + ':' + item.updatedAt`, not a serialization of `item`.

## 5. The spike

### 5.1 What it is

| File                                                                                                             | What it is                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| [`ssr-cache.mjs`](spike/ssr-cache.mjs)                                                                           | The directive. In the browser it renders its template and nothing else.                                                       |
| [`ssr-cache.server.mjs`](spike/ssr-cache.server.mjs)                                                             | The store, capture on a miss, replay on a hit, and `renderWithCache()`, which writes stored regions into the rendered string. |
| [`app.mjs`](spike/app.mjs)                                                                                       | The page: a list of cards behind `*ssrCache`, and two more inside a component used twice.                                     |
| [`render.mjs`](spike/render.mjs)                                                                                 | Renders the page with the cache off, on a miss and on a hit, compares the documents, and times them.                          |
| [`serve.mjs`](spike/serve.mjs), [`client.mjs`](spike/client.mjs), [`browser-check.mjs`](spike/browser-check.mjs) | The same page served to headless Chrome, and what hydration did with it.                                                      |
| [`template-ids.mjs`](spike/template-ids.mjs)                                                                     | Shows that a fragment's template ids depend on what the process rendered before.                                              |
| [`renderer-ceiling.mjs`](spike/renderer-ceiling.mjs), [`ssr-cache.renderer.mjs`](spike/ssr-cache.renderer.mjs)   | The second way, §12: the region's components run with a renderer that builds nothing.                                         |
| [`hydrate-never.mjs`](spike/hydrate-never.mjs)                                                                   | What Angular writes for a `@defer (hydrate never)` block.                                                                     |

It is plain JavaScript compiled by Angular's JIT, so that it runs without a build
and is not a workspace package. That is also why its components call `Component()`
as a function and declare inputs in metadata.

```bash
cd docs/component-ssr-cache/spike
node link-deps.mjs            # once: links the workspace's Angular into ./node_modules
node render.mjs               # the comparison, then the timings
node render.mjs --dev --check # the comparison only, Angular in dev mode
node template-ids.mjs && node template-ids.mjs --other-first
node serve.mjs &              # http://localhost:4310/?cache=on
node browser-check.mjs        # needs Chrome; CHROME=<path> to say where
```

The page has three shapes on purpose. A card directly inside a `@for` row is the
root node of an embedded view, so the row's node count depends on it, and equal rows
are folded into one. Two instances of `Shelf` have equal hydration data, so they
share an entry, and each holds a region with a different key. Both are the cases
where writing into the hydration data is not a plain assignment.

On a hit the directive inserts one comment per root node the region had, and
`renderWithCache()` replaces those comments with the stored markup in the string
Angular returns. The comments are there because Angular finds some nodes by walking
siblings while it annotates, so the number of nodes has to be right at that moment.

### 5.2 Is a hit the same document?

`render.mjs` renders the page four times in one process and compares them in a
canonical form: every `ngh` attribute replaced by the entry it points at, folded
views unfolded. Two documents with the same canonical form give the browser the same
nodes and the same hydration data.

```
render          Card instances   bytes   ngh entries
cache off                  202  256979            11
miss                       202  256979            11
hit                          0  257231            14
hit again                    0  257231            14

miss == cache off, canonically: true
hit == cache off, canonically: true
hit again == cache off, canonically: true
```

A hit is not byte for byte the same. It has three entries more: an entry that was
copied to be written into leaves the original behind, unused. Removing it would
mean renumbering every `ngh` attribute in the document.

Before the node counts were repaired, the same comparison failed on the first row of
the list: `"r":2` without the cache, `"r":1` on a hit.

### 5.3 Does the browser agree?

`serve.mjs` runs Angular in dev mode on both sides, the only mode in which it checks
each node it hydrates. Two scripts run while the document is parsed, before Angular
starts: one marks every element the server sent, the other clicks the first card's
button. `browser-check.mjs` loads the page in headless Chrome and reports what is
left afterwards.

| Load                          | Elements kept | Components / nodes hydrated | Views removed | Click before hydration | Console |
| ----------------------------- | ------------- | --------------------------- | ------------- | ---------------------- | ------- |
| Cache off                     | 317 of 317    | 55 / 656                    | 0             | replayed               | nothing |
| Cache on, miss                | 317 of 317    | 55 / 656                    | 0             | replayed               | nothing |
| Cache on, hit                 | 317 of 317    | 55 / 656                    | 0             | replayed               | nothing |
| Hit, event types not repaired | 317 of 317    | 55 / 656                    | 0             | **lost**               | nothing |

The last row is the control. On this page the only `click` listeners are inside
cached cards (the page's own button listens for `dblclick`), so without the repair
the bootstrap call does not name `click`. Nothing reports it. The click is just
gone, which is the kind of failure this feature would produce if a repair were
missed.

The hit's HTML also has both component stylesheets in `<head>`, though neither
`Card` nor `Badge` rendered.

### 5.4 Is it faster?

One process, renders one after another, 150 each after 20 to warm up. Angular in
production mode, compiled by the JIT. Node 26.14, Apple M4 Max. Milliseconds per
render, mean.

| Cards in the list | No directive | Directive, cache off | Every region a miss | Every region a hit, parsed into DOM | Every region a hit |
| ----------------- | ------------ | -------------------- | ------------------- | ----------------------------------- | ------------------ |
| 20                | 2.97         | 2.92                 | 3.69                | 3.00                                | 1.61               |
| 200               | 12.48        | 12.69                | 20.36               | 14.55                               | 2.76               |
| 1000              | 66.70        | 70.01                | 110.37              | 79.23                               | 6.73               |

- **A hit**: 1.8, 4.5 and 9.9 times the renders per second. What is left at 20
  cards, about 1.6 ms, is bootstrapping the application, annotating and serializing
  the rest of the page. A cache does not touch that.
- **The directive with the cache off** costs between nothing and 5%: one more
  embedded view per card.
- **A miss** costs about 60% more than a plain render: per region, some 39 µs to
  clone its nodes, serialize them and its entries, on top of rendering it. A hit
  saves some 48 µs. So a region has to hit about 45% of the time before the cache is
  worth having, with capture as naive as it is here.
- **Parsed into DOM**: on a hit, set the stored markup as `innerHTML` in the
  server's document instead of writing it into the response. Slower than rendering.
  Parsing markup and serializing it again costs as much as Angular creating the
  nodes. Whatever is built has to put stored regions into the output as text.

These are not throughput numbers. There is no HTTP server, no concurrency and no
data fetching, the components are tiny, and nearly all of the page is cached.

### 5.5 One process

```
$ node template-ids.mjs
the region itself: t6
the templates inside it: [{"4":"t1","7":"t2","12":"t3"},null]
$ node template-ids.mjs --other-first
the region itself: t8
the templates inside it: [{"4":"t3","7":"t4","12":"t5"},null]
```

The same region, stored by two processes that rendered different pages first, names
its templates differently. What the browser does with a page that mixes the two is
read from the code, not run: a template takes the id of the first component that
mentions it, a view with another id for the same template does not match
(`findMatchingDehydratedView`), and it is removed and rendered again. Dev mode
asserts on it. Production mode says nothing.

Component views are the exception. Their id is the component's own
(`_debug_node-chunk.mjs:5384`), which is derived from its definition and is the
same everywhere. A region with no control flow and no `<ng-template>` in it would
survive another process, but that is not a rule anyone could hold to.

## 6. What a cached region may not do

Found while building the spike, or following from how it works. The first group is
what the application has to guarantee, the second what the spike refuses or leaves
out.

**The region has to be pure, in a stricter sense than its inputs.**

- Its output depends on the key and nothing else. Anything that varies and is not in
  the key is served to the wrong request. If that is a user's name, it is served to
  the wrong user.
- Nothing outside it depends on it having run. On a hit its components do not
  exist, so nothing they would have done happens: no `Title` or `Meta` change, no
  response status, no HTTP request, nothing written to transfer state or to a shared
  service, no pending task.
- That includes data. A component that fetches inside a cached region has its HTML
  served from the store, but its response is not in transfer state, so the browser
  has to fetch it again when it hydrates. What it shows until that answer arrives
  is whatever its template shows without data, in place of the server's markup. Not
  tried. Fetch outside the region and pass the result in.
- It is a snapshot. The region is stored as it is when the application is stable,
  under the key it had when it was first rendered.

**What the spike does not do.**

- Regions inside regions. An outer region is not stored while an inner one is a hit.
  Rails calls the working version Russian-doll caching.
- `@defer` blocks with a `hydrate` trigger inside a region. Refused, rendered every
  time.
- A region projected into a component. Its nodes are counted inside that
  component's views, wherever `<ng-content>` is. Refused, rendered every time. This
  is the rule `hasIndependentFootprint` has for streamed blocks.
- Components created with `createComponent` above the region. Not resolved.
- Eviction. The store is a `Map` that grows. It needs a size limit, an expiry and a
  way to drop a key.
- A CSP nonce. Stored styles are added without one.
- A view that moves after its placeholders were inserted. The placeholders are DOM
  nodes Angular does not know about, so it would not move them along.
- Stylesheets of components without emulated encapsulation. They are found by the
  scoping attributes in the region's markup, and those components have none.
- i18n blocks and `ngSkipHydration` inside or around a region. Not tried.

**What it leans on.** `ViewContainerRef`'s `_hostLView` and `_hostTNode`, the slots
`HOST`, `TVIEW`, `PARENT` and `T_HOST` of a view, `HEADER_OFFSET` (28 in this
version), the keys of the serialized format (`c`, `r`, `e`, `x`, `t`, `i`), the
`ngh` and `jsaction` attributes, and the text of the event replay bootstrap call.
None of it is public. `chunk-renderer.ts` already depends on about half of that
list.

## 7. How it would fit this library

- **The string is already ours.** `renderStreamingAngular()` calls `ɵrenderInternal`
  and then cuts the result into shell and tail; `transformDocument` is a hook at
  exactly that point. Writing stored regions into the shell is one `replace` there.
  A streamed chunk's markup is a string too, before `frameChunk()`.
- **Capture is already written, for blocks.** `ChunkRenderer.extract()` cuts a
  `@defer` block out of an annotated document, with its markup, its view, the
  entries it refers to renumbered from zero, and its block ids translated. That is
  a fragment. The client runtime already takes one and rebases it. For option B, a
  hit is a chunk the server sends without having rendered the block, and it is
  known before the shell goes out.
- **Styles and event types have a place.** `ComponentStyles.takeNew()` sends
  whatever is new in `<head>`, and a chunk names its event types (`e`, `ec`).
- **The key needs no directive in option B.** `ServerDeferBlocks` could read it
  from an attribute on the element around the block, `[attr.data-ssr-cache]="key"`,
  after the application is stable. Then the browser has no code for this at all.
- **A directive would be the packages' first.** They carry no Angular decorators,
  since they are not compiled by Angular when published. Option A means either
  compiling one package for Angular or writing the directive's definition by hand.
- **Workers are the hard runtime.** A store per process means a store per isolate.
  Isolates come and go and each has a memory limit, so the hit rate there is the
  first thing to measure. Node, with one long-lived process per core, is where this
  is most likely to pay.
- **The compatibility matrix.** The packages support Angular 19.2 to 22, and what
  this reads moves between versions: `HEADER_OFFSET` is 27 in Angular 21.0 and 28
  in 22.3. `compat/` would need a check that hydrates a page with a hit.

## 8. Measuring throughput

The spike's numbers say a hit is cheap. They do not say what an application gains.
For that:

1. **Profile first.** A CPU profile of the server rendering a real page, to see how
   much of a render is inside regions that could be cached. That share is the
   ceiling: if cards are 30% of the render, a perfect cache gives 1.4 times.
2. **A real page.** The movie browser's list page, built for production, on the
   Node adapter (`apps/examples/node` is the smallest server to copy), with the TMDB
   responses served from memory so that the measurement is the render.
3. **Load, not a loop.** A load generator at fixed concurrency against one process:
   requests per second at saturation, and p50, p95 and p99 latency. Rendering is
   synchronous work on one thread, so latency under load is where it shows.
4. **Three builds**: without the directive, with it and the cache off, with the
   cache on. And the cache at several hit rates (0, 50, 90, 100%), since a miss is
   dearer than a plain render.
5. **Memory** against the number of keys, and what an eviction limit does to the
   hit rate.
6. **Streaming on and off.** With streaming, the shell is sent before data arrives,
   and a cached region is most useful in whatever is rendered late.

## 9. Open questions

- Is option B (a `@defer` block as the boundary, keyed by an attribute) as small a
  change as it looks from reading `ChunkRenderer`? It is step 2 in §11.7.
- Can template ids be made the same in every process, so that the store could be
  shared? Rendering every route once at start-up in a fixed order would do it, as
  long as lazy routes load in that order too.
- Can capture be made cheap enough that a miss costs about what a plain render
  does? It clones the region's nodes to rewrite attributes on a copy; rewriting the
  serialized string instead would avoid that.
- Should a hit keep the response byte for byte equal to a fresh one? Only needed if
  something compares or hashes responses.
- What invalidates a region besides its key: a deploy does (a new process), a
  change of data does not unless the key says so.
- Why did Vue 3 and Marko drop theirs? Neither says. If the reason was that a faster
  renderer made it not worth its rules, the profile in §8 answers the same question
  for Angular.

## 10. What others did

All of it, with sources pinned to the commit that was read, is in
[prior-art.md](prior-art.md). What bears on the above:

- **Vue 2 is the closest precedent.** A component opts in with
  `serverCacheKey(props)`, and the renderer checks the store where it enters a
  component, before an instance exists. That is the hook §4.1 says Angular does not
  have. Its entry is not only HTML: it also holds what the subtree registered on the
  render context, replayed on a hit because no hook runs. The spike's stored event
  types and stylesheets are the same thing.
- **The React 15 libraries had the `ngh` problem.** Every element carried a
  `data-reactid`, numbered per render, and `electrode-react-ssr-caching` renumbered
  the stored markup on every hit. React 16 removed the ids, and the caching library
  for it could paste. Angular's hydration is in the React 15 position.
- **Everyone states the same rule as §6**: a hit skips the whole subtree, so nothing
  in it may read request or global state, or do anything the page needs outside its
  own HTML. The warning about what a wrong key does is from the first of them: such
  mistakes "are often liable to leak private information between users".
- **Data beside the HTML has to be stored with it.** `nuxt-multi-cache`, the one
  maintained implementation, stores the component's fetched payload next to its
  markup and puts both back, because without it the client reports a hydration
  mismatch. That is the transfer state row in §3, which the spike leaves out.
- **Projected content is never cached blind.** Electrode refuses a component with
  children, `nuxt-multi-cache` demands an explicit key, Next.js renders it per
  request into a hole. The spike refuses.
- **The numbers that exist are small and old.** Walmart, 2016, a home page's
  `renderToString()` with header, footer and carousels cached: from "124.80 ms" to
  "96.80 ms". The only requests-per-second figure is a user's report on the Vue
  tracker in 2021 for one landing page: 7 req/s without the cache, 28 with it.
- **Where the frameworks went instead.** Islands rendered by their own endpoint and
  cached over HTTP by URL (Nuxt, Astro), and caches of data or of a serialized
  component tree rather than HTML (Next.js `use cache`). Both avoid hydration
  markers in a stored string. Both are further from "do not render this again"
  than what the spike does.
- **For Angular there is one comment.** On
  [angular/universal#811](https://github.com/angular/universal/issues/811), 2017:
  "Somehow mark a component as Pure, maybe assume that OnPush means pure(?), if it's
  Pure then cache it while it's @Input()'s remain the same … However something like
  this would have to be implemented right into platform-server". The issue was
  closed without it. `OnPush` does not mean pure in the sense §6 needs, and the
  spike shows it does not have to be inside `platform-server`.

Three things from there that the spike lacks and a real version should have: a
limit on the store by size rather than by entries, a mode that renders a region
anyway and compares it with what is stored (`render.mjs` does this for the whole
page), and capture that copies the output as it is written instead of cutting it
out afterwards.

## 11. Partial prerendering: the same idea from the other end

Where this is meant to go is what Next.js calls partial prerendering: most of a page
is stored, and a request only renders the small part that is its own. The spike
caches leaves and still renders the page around them. Partial prerendering stores
the page and renders the holes. They meet in the middle, and this library already
has half of the second one.

### 11.1 What it is in React and Next.js

- Next.js: "At build time, Next.js renders your route's component tree", which
  "generates a static shell consisting of HTML for initial page loads". What is
  dynamic is what needs the request: "Runtime APIs require information that is only
  available when a user makes a request", namely `cookies`, `headers`,
  `searchParams` and `params`, and "Components that access runtime APIs should be
  wrapped in `<Suspense>`". Then "The fallback ships with the prerendered shell
  while the async work runs at request time"
  ([Cache Components](https://nextjs.org/docs/app/getting-started/cache-components)).
- React 19.2 has the two halves as APIs. `prerender` returns the HTML so far and
  `postponed`, "a JSON-serializeable, opaque object that can be passed to `resume`
  if `prerender` did not finish"
  ([prerender](https://react.dev/reference/react-dom/static/prerender)). And
  "`resume` re-renders from the root until it finds a component that was not fully
  pre-rendered. Only fully prerendered Components (the Component and its children
  finished prerendering) are skipped entirely"
  ([resume](https://react.dev/reference/react-dom/server/resume)).

The second quote matters most. Resuming is not "render only the holes". React runs
the components on the way from the root to each hole again and skips the subtrees
that were finished. That is what the spike does with `*ssrCache`: the application
starts, the page around the regions renders, finished regions are skipped.

### 11.2 The same things here

| Partial prerendering                                    | Here                                                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| The static shell                                        | The first flush of `renderStreamingAngular()`: the page as it is before any request has answered. |
| A `<Suspense>` boundary around what is dynamic          | A `@defer (hydrate …)` block.                                                                     |
| Dynamic: needs the request, or data that is not cached  | Depends on HTTP data. The library's rule already puts that in a `@defer` block.                   |
| Streaming the holes behind the shell                    | Chunks. Built.                                                                                    |
| Storing the shell and sending it without rendering      | Not built.                                                                                        |
| `resume`: from the root, skipping what is finished      | The spike: start the application, skip stored regions.                                            |
| `postponed`: what a later render needs to fit the shell | Nothing yet. See below.                                                                           |

The shell is closer to static than it looks. HTTP does not count towards the
stability the renderer waits for, so no response is in the shell by construction.
It has loaders where the data will go. What can still differ between two requests
for the same URL is what a component reads synchronously: the request itself
(`REQUEST`, cookies, headers), the clock, a random id.

### 11.3 Two savings, not one

- **Time to first byte.** A stored shell can be sent before Angular has done
  anything. This is the part of partial prerendering a visitor sees.
- **Work per request.** This is the part that raises throughput, and a stored shell
  alone gives little of it. To render a block, Angular needs the components above
  it: their injectors, the router's state, the inputs they pass down. So the
  application still starts and still renders the page, and only the serializing of
  the shell is saved. The work goes away when what is stored is also not built,
  which is the spike's half.

The floor is what the spike measured with everything cached: 1.6 ms of the 3.0 ms
at 20 cards. That is starting the application, the page around the regions,
annotating and serializing. In an application with a router and real providers the
floor will be higher, and it is the first number to get from a profile.

### 11.4 What a stored shell needs

Read from the code, not built.

- **Chunks that fit it.** A later request's chunks are applied to a shell that
  another request rendered. Blocks are matched by id, and ids are given in the
  order the annotation pass meets the blocks (`d0`, `d1`, …), so the same page
  structure gives the same ids. A chunk's hydration entries are numbered within the
  chunk and rebased by the client, so they do not depend on the shell's numbering.
  The request still has to reach the shell's state and run `ChunkRenderer.begin()`
  before it can send anything.
- **The same process, again.** Template ids (§5.5) are in the shell and in the
  chunks. A shell stored by one process and chunks rendered by another disagree.
  "Serve the shell from a CDN" therefore needs either identical numbering in every
  process, or the shell to carry its numbering so that chunks can be translated to
  it. That carried state is what `postponed` is in React.
- **The rest of the first flush.** The pending requests the runtime is told about,
  the transfer state written so far, the event replay contract and the stylesheets
  already sent all have to be the same for every request with that key, or be sent
  again per request.
- **A key.** The URL, and whatever else the shell shows: locale, signed in or not.

### 11.5 Marking things idempotent, and holding them to it

Everything here rests on one promise: this part renders the same for every request
with this key. A wrong promise does not fail. It shows one visitor what was
rendered for another. So the marking needs something that checks it.

- **What is marked.** With `@defer` as the hole, the promise is the default:
  everything outside a hole belongs to the shell. With `*ssrCache`, each region
  promises it for its key. The first is how Next.js does it and needs the fewest
  annotations. The second can be adopted one component at a time.
- **Render anyway and compare.** A mode that renders what would have been served
  from the store and compares the two. Always in development and in CI, on a sample
  of requests in production. It finds a broken promise, and where the two first
  differ. §11.8 describes it. It is not built.
- **Make the request unreachable.** Next.js turns reading `cookies()` inside a
  cached scope into an error. The Angular form would be to create a region's view
  with an injector of its own (`createEmbeddedView` takes one) in which `REQUEST`
  and the other request tokens throw. Then a region that is not pure fails the
  first time it renders, with the component's name in the stack. It only catches
  what is injected inside the region, not a root service that read the request
  earlier. Not tried.
- **Refuse rather than guess.** What cannot be stored safely is rendered normally,
  as the spike already does for projected content and nested blocks.

### 11.6 Better boundaries

What makes a region cheap and safe to store, from §3 to §6:

- It sits directly inside an element, so no count outside it depends on it. The
  same rule as for a block that can be streamed.
- Its key is cheap and already at hand: an id and a version, not a serialization.
- It takes no projected content.
- It is large. Every region has a fixed cost, and a miss costs more than a render,
  so one region around a whole list beats one per item, unless items change one at
  a time.
- Its holes are explicit. A stored region with a dynamic part inside needs that
  part cut out and rendered per request. That is a `@defer` block inside a stored
  region, which the spike refuses today and partial prerendering depends on.

### 11.7 In what order

1. **Store the shell** in `renderStreamingAngular()`, per URL, in the process. Send
   it at once, render as before, send the chunks. Measure time to first byte, and
   check in a browser that chunks from one request hydrate in a shell from another.
2. **Skip stored regions** in that renderer, with a `@defer` block as the boundary
   (option B in §4.2). Measure the work per request.
3. **Holes in stored regions**, which joins the two.
4. **The checks** in §11.5 and §11.8, before any of it is used on a page that
   shows a visitor something of their own.

### 11.8 The double render (documented, not built)

The check that has to exist before any of this serves a page with something of a
visitor's own on it. It is not built. This is what it should be.

- **What it does.** For a region that is a hit, render it anyway, and compare what
  was rendered with what is stored. Serve the fresh one.
- **What is compared.** Not the HTML as sent, which differs in numbering. The form
  a region is stored in is already free of that: markup cut at every number a
  response gives out, the hydration entries, the event types. So the comparison is
  "store this region again and see whether the result equals the stored one". For
  a whole stored shell, the canonical form `render.mjs` compares.
- **What it reports.** The key, the component, and the first place the two differ,
  with some markup on either side. In development that should be an error on the
  page. In CI it should fail the run. In production it should be counted and
  logged, and the entry dropped.
- **When it runs.** On every hit in development and in tests. In production on a
  sample, one hit in some hundreds, because a checked hit costs what a miss costs
  (§5.4) and the point of the cache is not to pay that.
- **What it finds.** Markup that depends on something the key does not say: the
  visitor, the locale, the time, a random id, the order something arrived in.
- **What it does not find.** A difference on a path the sample never took. And,
  when stored regions are skipped rather than run without a DOM, anything the
  region does besides markup, which is not in the comparison at all.

It goes with the other check in §11.5, the injector in which request tokens throw.
That one fails at the first render and names the line. This one finds what gets
past it.

## 12. Switching the renderer instead of skipping the view

A second way to reuse a stored region, tried after the first: do create the region's
view and let its components run, but hand them a renderer that builds nothing, and
put the stored markup where their nodes would have been.

### 12.1 Why the renderer is a place to switch

Angular asks the `RendererFactory2` for a renderer once per component, with the
component's host element, before the component's template runs
(`createComponentLView`, `_debug_node-chunk.mjs:5416`). A factory provided in the
server config sees every component at that moment and can answer with the real
renderer or with another one. A component whose host was made by a renderer that
builds nothing gets the same one, so the choice made for a region's first component
carries down to everything inside it.

It does not make an attribute directive on the component possible after all. The
renderer is asked for in the creation pass, before a bound key is set (§4.1), so
the region is still an `<ng-template>` that the directive creates once it has the
key. A key that is a constant would be on the host element as an attribute by then.
That was not tried.

[`renderer-ceiling.mjs`](spike/renderer-ceiling.mjs) measures what there is to gain
before anything is stored: the page with hydration off, and the same page with the
cards given a renderer that builds nothing.

```
hydration off, plain                             10.14 ms   244145 bytes   202 cards
hydration off, cards run but build no DOM         2.97 ms     4709 bytes   202 cards
```

Every card was constructed, bound and checked in both. So almost all of what a card
costs on the server is its DOM: creating the nodes and serializing them. Running
the component is the small part.

### 12.2 What was built

[`ssr-cache.renderer.mjs`](spike/ssr-cache.renderer.mjs), run with `MODE=renderer`
in front of `render.mjs` or `serve.mjs`. The directive and the page are unchanged.
A region is one component.

On a hit the directive creates its view. The factory gives the region's component
the renderer that builds nothing, after asking the real factory for the real one
once, which is what marks the host for style encapsulation and adds the
component's stylesheet to `<head>`. The host element is real, since the view
around it made it. It is marked `ngSkipHydration` while Angular annotates, so that
Angular does not look for nodes that were never built. Afterwards the mark is
removed, the host gets its `ngh`, and the stored markup goes inside it as text.

|                                      | Skip the view (§5)                                                                    | Run without a DOM                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Components in a stored region        | Not constructed                                                                       | Constructed, bound and checked                                         |
| `Card` instances on a hit            | 0                                                                                     | 202                                                                    |
| Repairs on a hit (§3)                | The surrounding view's record, node counts, unfolding, numbering, event types, styles | Numbering and event types                                              |
| Entries in the hit's hydration data  | 14, three of them unused copies                                                       | 11, as in a render without the cache                                   |
| What it reads of Angular's internals | View slots, `ViewContainerRef`'s private fields, the serialized format                | The `ngh` and `ngSkipHydration` attributes, the list in transfer state |
| Hit, 20 / 200 / 1000 cards           | 1.61 / 2.76 / 6.73 ms                                                                 | 2.04 / 3.86 / 14.99 ms                                                 |
| Against no cache, 200 / 1000 cards   | 4.5 / 9.9 times the renders per second                                                | 3.1 / 4.3 times                                                        |

The same two checks pass. The documents are canonically equal to a render without
the cache, and in Chrome a hit hydrates 55 components and 656 nodes, keeps 317 of
317 elements, logs nothing and replays the early click. The event types still need
the repair: with it left out the click is lost here too.

### 12.3 What changes

- **The promise gets smaller.** The components run, so what they do besides DOM
  still happens: a request is made and its response lands in transfer state, the
  title is set, a service is told. A region then only has to promise the same
  markup for the same key, not that nothing depends on it having run. This follows
  from the components running and was not tested on its own.
- **Most of the fragile code goes.** Nothing is written into the surrounding
  view's record, because that view really was created.
- **It costs 5 to 8 µs a card** over skipping. If a region is there to avoid its
  requests as well as its DOM, skipping is the one that does that.
- **A component in a stored region has no element.** Its `ElementRef` holds a
  placeholder on a hit. Code that reads or changes its element directly on the
  server would fail there.
- **Projected content is still out.** Nodes the parent made would be handed to a
  renderer that drops them.

Both ways can live behind the same directive: skip a region that is pure in the
strict sense of §6, run it without a DOM when it is not.

### 12.4 Other places to switch

- **`PlatformState`**, the platform-server class whose `renderToString()`
  serializes the document. Providing another one would put the text splice inside
  `renderApplication` instead of around it. Not tried.
- **`@defer (hydrate never)`**, for a region that is never hydrated at all.
  [`hydrate-never.mjs`](spike/hydrate-never.mjs) shows what Angular writes for one:
  no `ngh` attribute and no `jsaction` inside it, only the block's anchor
  (`<!--ngh=d0-->`) and one record with the block's id. So its markup can be pasted
  as it is, with one id to translate, which `ChunkRenderer` already does. This is
  the static part of a page in the sense of §11, and the browser loads no code for
  it.
- **The server's DOM itself.** If most of a render is DOM work, a lighter document
  than domino would make every render faster, stored or not. That is a different
  project, and it is what React and Vue did instead of keeping a component cache
  (§10).

## 13. In the movie browser

The second way (§12), in the real application, under the streaming renderer, on a
plain Node server. Not committed.

### 13.1 What it looks like

In the list page's template, on the component that draws the list:

```html
@defer (on immediate; hydrate when listReady()) {
<ui-movie-list *ssrCache="listKey()" (paginate)="paginate()" [movies]="movies$" />
}
```

The key says which list it is and what is in it:

```ts
readonly listKey = computed(() => {
  const route = this.route();
  const movies = this.movies();
  return route === undefined || movies === undefined
    ? null
    : `list:${route.type}:${route.identifier}:` +
        movies.map((movie) => `${movie.id}.${movie.vote_average}`).join(',');
});
```

And in the server's config, before `provideServerRendering()`:

```ts
mergeApplicationConfig({ providers: [provideSsrCache()] }, config);
```

The browser's config does not change. Nor does the Worker's, where the directive
only renders what it is on.

| File                                                                                                                                                       | What it is                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [`apps/demos/movies/src/server.node.ts`](../../apps/demos/movies/src/server.node.ts), [`vite.node.config.ts`](../../apps/demos/movies/vite.node.config.ts) | The movie browser on `node:http`, with the core's handler. TMDB can be answered from memory.        |
| [`ssr-cache.directive.ts`](../../apps/demos/movies/src/app/shared/ssr-cache/ssr-cache.directive.ts)                                                        | `*ssrCache`.                                                                                        |
| [`ssr-cache.server.ts`](../../apps/demos/movies/src/app/shared/ssr-cache/ssr-cache.server.ts)                                                              | The store, the renderer that builds nothing, capture, and what replaces a marker.                   |
| [`packages/core/src/server/fragments.ts`](../../packages/core/src/server/fragments.ts)                                                                     | `STREAM_FRAGMENTS`: three calls the streaming renderer makes if an application provides it.         |
| [`movies-bench/`](movies-bench/)                                                                                                                           | `bench.mjs` and `load.mjs` for the numbers, `canonical.mjs` and `browser-check.mjs` for the checks. |

```bash
cd apps/demos/movies && pnpm exec vp build -c vite.node.config.ts
TMDB_REPLAY=on SSR_CACHE=regions node dist/node/server/server.node.js   # http://localhost:3000
cd ../../docs/component-ssr-cache/movies-bench && node bench.mjs     # starts its own servers
```

### 13.2 What the real application needed that the spike did not

- **A hook in the streaming renderer.** A stored region has to be written into the
  shell's string and into each block's markup, and a block numbers its hydration
  data by itself. `STREAM_FRAGMENTS` is asked at those two places, and after each
  annotation pass. Without a provider nothing is asked.
- **The host stays marked.** The streaming renderer annotates the whole document
  again for every flush, so the host of a stored region keeps `ngSkipHydration` in
  the server's document for good. What is replaced is the text
  ` ngskiphydration=""><!--marker-->` in what was serialized.
- **The block's id.** Inside a `@defer` block with a hydrate trigger, every element
  with a listener carries `ngb="d2"`, the block it is in, numbered per pass and
  translated for the client. In stored markup that is a second kind of hole.
- **Waiting for the key.** A block's content is created with the shell, before its
  data. With a key read once at creation, the list was stored never, because it had
  no key yet. The directive now renders nothing until it has a key.
- **Elements that leave the region.** `NgOptimizedImage` adds a preload `<link>` to
  `<head>` for a priority image, through its component's renderer. A renderer that
  builds nothing dropped both of the list's. Head elements appended to a real node
  are now built after all.

### 13.3 What it gains

`bench.mjs`: the popular list (20 movies, 106 kB of HTML), one Node process, TMDB
answered from memory, 15 s per row after 5 s of warm-up. With TMDB answering at
once the list is in the shell; with 25 ms of delay it arrives as a chunk. Node
26.14, Apple M4 Max, the load generator on the same machine. The cache here is what
is now `SSR_CACHE=regions`; §15 adds to it.

| The list arrives | Connections | No cache: req/s | Cache: req/s |        | No cache: last byte p50 / p99 | Cache: last byte p50 / p99 |
| ---------------- | ----------- | --------------- | ------------ | ------ | ----------------------------- | -------------------------- |
| In the shell     | 1           | 106.4           | 147.6        | 1.39 x | 9.5 / 12.1 ms                 | 7.0 / 8.8 ms               |
| In the shell     | 8           | 131.5           | 208.0        | 1.58 x | 55.4 / 89.5 ms                | 34.6 / 63.3 ms             |
| In the shell     | 32          | 133.1           | 210.7        | 1.58 x | 230.2 / 353.1 ms              | 147.0 / 224.5 ms           |
| As a chunk       | 1           | 27.2            | 29.1         | 1.07 x | 36.8 / 40.0 ms                | 34.4 / 38.4 ms             |
| As a chunk       | 8           | 158.2           | 217.6        | 1.38 x | 49.3 / 64.3 ms                | 36.2 / 45.3 ms             |
| As a chunk       | 32          | 175.5           | 241.8        | 1.38 x | 178.7 / 211.2 ms              | 127.7 / 162.0 ms           |

Every request after the first of each run was a hit. A second run gave 1.61 and
1.67 times at 8 and 32 connections with the list in the shell, and 1.39 and 1.43
with it as a chunk.

At one connection the delayed rows mostly measure the delay.

A profile of the server without the cache says why this is not the spike's 3 to 4
times. The list is 26 kB of the 106 kB, and rendering is not most of a request:

| Share of CPU | What                                                                              |
| ------------ | --------------------------------------------------------------------------------- |
| about 23%    | `ChunkRenderer.extract()`: copying each block out of the document and signing it  |
| about 22%    | Change detection, which is where components build their DOM                       |
| about 7%     | Garbage collection                                                                |
| about 6%     | Angular's annotation passes                                                       |
| about 4%     | Serializing the shell                                                             |
| about 2%     | `splitOpenBodyDocument()`, which lower-cases the whole document to find `</body>` |

A stored list saves at three of those places: its DOM is not built, not annotated,
and not copied and serialized again inside its block. The rest of a request is the
application starting, the router, the page around the list, and the streaming
renderer's own passes over the document. Those passes are the larger opportunity,
and they need no cache.

### 13.4 Is the response still right?

- **The same document.** With the list in the shell, a hit and a render without the
  cache are canonically the same (`canonical.mjs`), but for one thing: the two
  preload links have no style scoping attribute on a hit. It does nothing on a
  `<link>`.
- **In Chrome**, production build, both ways the list can arrive: 20 list items
  enter the document and none is removed, a click on the first one navigates
  within the page (so the stored markup's listeners were hydrated), and the console
  is empty. The same as without the cache.
- **Not done:** Angular's dev mode, which checks every node it hydrates, as in
  §5.3. The Node build is a production build.

### 13.5 What it does not do yet

- A region is one component, and takes no projected content.
- The store is 500 entries, first in first out, per process.
- If the streaming renderer fails before its first byte and the handler falls back
  to a buffered render, nothing fills the markers. The browser then renders those
  regions itself, since their hosts say `ngSkipHydration`.
- The list's key is long. A hash, or a version from the API, would do.
- Nothing checks the promise a key makes (§11.8).

## 14. Deciding at the router

A question that follows from §13: if every request a page makes were created in the
router, in route resolvers, would the cache know sooner that a whole route is
stored, and gain more? Not built. This is the reasoning, and one measurement.

### 14.1 What decides how early: the key

In §13 the list's key is made from the list's data: the ids and ratings of the
movies. That makes a stored list impossible to serve stale, and it means the
request to TMDB is made, awaited and parsed on every hit, before the cache can even
be asked. What a hit saves is the list's DOM and nothing before it.

To know sooner, the key has to be something that exists sooner. The earliest thing
a request has is its URL, and the route the router matched it to. A key made of
those is known before any request for data is made. So is the choice not to make
one.

So the gain is not in moving the requests. It is in a key that does not need their
answers. Moving them is what makes such a key possible to write down.

### 14.2 What the router adds

- **The requests, before any component.** With requests created inside components
  and services, what a subtree will ask for is only known by running it. A route
  that declares its requests says it at the moment the route is matched. The key
  can then be "this route, these request URLs", which is exact about what the
  markup depends on without waiting for a single answer.
- **A boundary that costs nothing to repair.** The router creates a route's
  component with `createComponent`, in `RouterOutlet.activateWith()`. For a
  component created that way, the view around it records a constant (§4.2, option
  C), so a stored route can be skipped altogether, the first way (§5), without the
  writes into the surrounding view that made that way fragile. And an outlet can be
  replaced: `RouterOutletContract` is public, for outlets other than Angular's own.
- **A hit goes into the shell.** A stored route waits for nothing, so its markup
  can go out with the first byte instead of as a chunk when the data arrives.
- **The request is not made.** With the route skipped and the key known without
  it, the server does not ask TMDB at all on a hit. The browser still needs the
  data to hydrate the list, so the transfer state the route produced has to be
  stored with its markup and written out again (§3, last row; `nuxt-multi-cache`
  does exactly this, §10).

### 14.3 Why not a resolver as Angular means it

A resolver holds the navigation until its data is there, and the navigation holds
the shell. The streaming renderer waits for the router before it sends anything:
"What still holds the shell is what never went through `PendingTasks`: the router's
navigation with its guards and resolvers" (`followed-pending-tasks.ts`). A route
whose resolver waits for TMDB sends its first byte after TMDB has answered, and the
data's markup is in the shell. That is a buffered render with extra steps, which is
what this library exists to avoid.

What fits is a resolver that starts the request and does not wait for it: it
returns the handle (an observable, a promise, a `resource`) at once. The router
then knows what the route asked for, the navigation ends immediately, the shell
goes out, and the answer arrives into a `@defer` block as now. On a hit the
resolver starts nothing.

### 14.4 The price: a key without the data can be stale

A key made from the data is always right and never early. A key made from the URL
is early and has to be told when it stops being right. The choices are the usual
ones:

- **An age.** Popular movies may be five minutes old. Simple, and wrong for
  anything that must not be.
- **Serve and check.** Send what is stored, make the request anyway afterwards,
  and replace the entry if the answer changed. The visitor never waits, and the
  server makes the request it was trying to save, but off the response's path.
- **A version from the API.** An `ETag`, a `last_updated`, a revision. The request
  is still made, but it is small, and a key can be built on it.
- **An event.** Something tells the server that a key is gone.

Which one is right is a property of the data, so it belongs where the route
declares its requests: next to each one.

### 14.5 How much there is to gain

One process, 8 connections, the build of §13:

| What the request renders                                                | req/s | CPU per request |
| ----------------------------------------------------------------------- | ----- | --------------- |
| The popular list, no cache                                              | 131   | about 7.6 ms    |
| The popular list, the list stored (§13)                                 | 217   | about 4.6 ms    |
| `/page-not-found`: the application's shell around an almost empty route | 280   | about 3.6 ms    |

The last row stands in for a route that is stored whole and skipped. It is the
ceiling for deciding at the router while the rest of the page is still rendered:
about 2.1 times no cache, against 1.6 today. It leaves out what a real hit would
add, the stored markup and its transfer state written into the response.

Below that line is the application starting, the router, and the shell component
with its navigation: 68 kB of HTML that is the same for every visitor. Stored as a
region too, what is left is close to starting Angular and nothing else. And when
every part of a page is stored and none of it is a visitor's own, the request does
not need Angular at all: the response can be kept by URL in front of the handler.
That is a page cache (`@rx-angular/isr` is one, §10), and it is the right tool
exactly when a page has no holes.

### 14.6 What it could look like

```ts
{
  path: 'list/:type/:identifier',
  loadComponent: () => import('./pages/movie-list-page/movie-list-page.component'),
  // What the route asks for. Started here, not waited for.
  resolve: { movies: startRequest((route) => movieListRequest(route.params)) },
  // What its markup depends on, and for how long it may be reused.
  data: { ssrCache: { vary: ['locale'], maxAge: 300 } },
}
```

`startRequest` and `ssrCache` do not exist. The first would return the request's
handle and register its URL with the route. The second would be read by an outlet
that, on the server, asks the store for "this route, these URLs, this locale"
before it activates the route.

This is a larger change to the application than `*ssrCache` on a component: every
request a route depends on has to move out of its services and into the route. The
movie browser's adapters start theirs from router state today, so the information
is there, one layer too deep.

### 14.7 In what order

1. A key from the route instead of from the data, on the list as it is: store the
   list's transfer state with its markup, give it an age, and skip the request on a
   hit. No router change, and it shows what not asking TMDB is worth.
2. The outlet as the boundary, with the route skipped, for routes that say they may
   be.
3. Requests declared on the route, when more than one page wants the above.

The first two are built: §15. The third turned out not to be needed for them.

## 15. Routes stored by URL

§14, built in the movie browser. Not committed.

### 15.1 It did not need resolvers

§14 assumed the requests had to move into the router for the server to know them
and skip them. They do not. Angular's HTTP transfer cache answers from transfer
state before it sends anything, on the server as in the browser
(`transferCacheInterceptorFn`, `http.mjs:104`). So a request is skipped by starting
the render with the transfer state the same URL's last response ended with. The
application's services make the calls they always make. Each is answered from
memory, at once, nothing reaches the network, and the entries are still in the
response for the browser. No service changed.

What the router gives is the two other things: a place for a route to say it may be
stored, and the outlet as the boundary.

### 15.2 What it looks like

```ts
// routes.ts
{
  path: 'list/:type/:identifier',
  loadComponent: () => import('./pages/movie-list-page/movie-list-page.component'),
  data: { ssrCache: { maxAge: 300 } },
}
```

```html
<!-- app.ts -->
<router-outlet ssrCacheRoute />
```

`provideSsrCache()` in the server's config is the same as before. In the browser
the directive does nothing.

- **The first request for a URL** renders as always. When nothing is in flight any
  more, two things are kept under the URL for `maxAge` seconds: the response's
  transfer state, and the markup of the route's component, as a region (§12).
- **A later request** starts with that transfer state in place. The router
  navigates, the outlet is asked to activate the route, and it creates the
  component with a renderer that builds nothing. The component runs, with its data
  there from the first moment. Its stored markup goes into the shell.
- **After `maxAge`** the entry is dropped and the next request renders.

### 15.3 What this needed

- **`@defer` blocks inside a region.** A route's component has them, and §13
  refused a region with one inside. A stored block needs four things renumbered:
  its anchor comment, the `ngb` attribute of the elements in it, its id in the
  hydration entries of the views around it, and its record in
  `__nghDeferData__`, which names its parent. Stored blocks get ids of their own
  (`dc0`, `dc1`), which the client takes: it only asks that an id starts with `d`.
- **Storing at the end.** A route's component is created before its data, and what
  it shows changes until the last chunk. It is stored when the stream is done.
  `STREAM_FRAGMENTS.annotated()` is now told.
- **A region inside a region.** The list is a region of its own, keyed by its data
  (§13). When a route is stored again after its age and its list has not changed,
  the list is a hit inside the route being stored, and its stored form is merged
  into the route's, renumbered.
- **The outlet.** The directive replaces `activateWith` on the `RouterOutlet`
  instance it sits on, on the server only. A subclass of `RouterOutlet` would be
  the proper form, and changes the element's name.

### 15.4 What it gains

`bench.mjs`, the popular list, one process, 10 s per row. `SSR_CACHE=regions` is
§13; `data` adds the route's transfer state; `on` adds its markup. Ratios are
against no cache in the same run. This run's machine was busier than §13.3's, so
compare within the table.

Requests per second, TMDB answering at once (every request is CPU):

| Kept                   | 1 connection | 8 connections | 32 connections |
| ---------------------- | ------------ | ------------- | -------------- |
| Nothing                | 92.9         | 110.7         | 113.3          |
| The list (§13)         | 123.1        | 170.2, 1.54 x | 176.1, 1.55 x  |
| And the route's data   | 128.5        | 175.8, 1.59 x | 188.7, 1.67 x  |
| And the route's markup | 137.8        | 190.0, 1.72 x | 197.2, 1.74 x  |

The same with TMDB answering after 70 ms, which is about what it takes from here:

| Kept                   | 1 connection: req/s, last byte p50 | 8 connections: req/s, last byte p50 | 32 connections: req/s |
| ---------------------- | ---------------------------------- | ----------------------------------- | --------------------- |
| Nothing                | 11.8, 84.8 ms                      | 101.3, 78.3 ms                      | 147.0                 |
| The list (§13)         | 12.6, 78.8 ms                      | 103.8, 76.4 ms                      | 214.1                 |
| And the route's data   | 132.6, 7.6 ms                      | 176.4, 41.6 ms                      | 187.9                 |
| And the route's markup | 132.7, 7.6 ms                      | 184.1, 39.5 ms                      | 181.9                 |

The server made 2 requests to TMDB in each of the last two rows' runs, against
several thousand.

- **Not asking the API is the large effect, and it is latency.** A visitor waits
  7.6 ms instead of 84.8 ms. Whatever the API takes is gone from every request but
  one in five minutes.
- **On CPU, the route adds a little to the list**: 1.72 times instead of 1.54.
  The list was most of what the route's component built.
- **The last column is not a mistake.** With a slow API and the server saturated,
  the list alone gives more requests per second than the route does. With the data
  there from the start, everything is in the shell, and the streaming renderer
  goes over a full shell more than once (it serializes it, copies every block out
  of it to sign it, and annotates it again for the flush that says it is done). A
  list that arrives as a chunk is gone over once. That is the cost §13.3's profile
  showed, and it is the library's to fix, not the cache's.

A profile of the server answering stored routes says where a request goes now:

| Share of CPU | What                                                                    |
| ------------ | ----------------------------------------------------------------------- |
| about 24%    | Change detection: the application's shell, and the route's code running |
| about 11%    | `ChunkRenderer.extract()`, on the shell's own blocks                    |
| about 7%     | Garbage collection                                                      |
| about 7%     | Annotating and serializing the shell                                    |
| about 5%     | Starting the application                                                |
| about 3%     | Creating the route's component                                          |
| about 2%     | Writing the stored markup into the shell                                |

Not creating the route's component at all (the first way, §5) would save the 3%
and part of the 24%. It is not where the time is.

### 15.5 The line this cannot cross

One more row, for scale. `PAGE_CACHE` in `server.node.ts` keeps the whole response
by URL and sends it without Angular. It is not this cache: it knows nothing about
what a page may show to whom.

| Kept                                | 8 connections  |
| ----------------------------------- | -------------- |
| Nothing                             | 114.8 req/s    |
| The route's data and markup (§15.2) | 190.0 req/s    |
| The whole response, Angular not run | 14 843.7 req/s |

The last number is probably the load generator's limit, not the server's.

Between the second row and the third is the cost of starting Angular for a
request and letting it render and serialize what is not stored: about 5 ms here.
Storing regions and routes makes that smaller. It cannot make it go away, because
the application still starts. So:

- A page with nothing of a visitor's own does not need this. It needs a page
  cache, and a route that says `ssrCache` has already said what such a cache needs
  to know.
- A page with something of a visitor's own is what this is for: the stored parts
  are not rendered, the rest is. Its ceiling is the start of the application plus
  the holes.
- The step that would move that ceiling is §11's: send the stored shell as text
  before Angular has done anything, and start the application only for the holes.
  That changes the first byte from 6 ms to none. It does not change how many
  requests a process can answer, unless the holes can be rendered without the
  whole application around them.

### 15.6 Is the response still right?

- **The same document.** A response from a stored route is canonically the same as
  one rendered from the same data (`canonical.mjs`, which now also renames blocks),
  including a route stored around a list that was itself a hit.
- **In Chrome**, production build: 20 list items enter and none is removed, a click
  on the first navigates within the page, the console is empty, and the server made
  no request to TMDB.
- **Not done:** Angular's dev mode, as in §13.4.

### 15.7 What it does not do

- **Everything in a response's transfer state is kept under its URL.** A route
  marked `ssrCache` must not depend on who is asking, and neither may anything
  else on its page that writes transfer state. Nothing checks that (§11.8).
- **An age is the only rule.** Of §14.4's four, the simplest. No checking in the
  background, no version, no way to drop a URL.
- **No `vary`.** The key is the path and the query.
- **One outlet.** A route in a nested outlet would be kept under the same URL as
  its parent.
- **Per process**, 500 routes, first in first out.
- **The component still runs** on a hit. It has to be able to, with its data
  there at once and without a DOM (§12.3).

## 16. A route reused while what it resolved is equal

The idea this started from (§1), at the level of a route. A routed component has no
inputs. What it is given is what its route resolves. If everything it shows comes
through resolvers, the resolved values are its inputs, and it is pure in the plain
sense: the same values, the same markup, so do not render it again. No age. The
data is asked for every time, and what is saved is the render.

Built in the movie browser. Not committed.

### 16.1 What a resolver gives that nothing else does

The values exist before the component does. So the outlet, the one place where a
whole route can be skipped, can decide by value. The three keys so far:

| Key                                 | Known                                    | On a hit, the API is | Can be stale      | Written by       |
| ----------------------------------- | ---------------------------------------- | -------------------- | ----------------- | ---------------- |
| From the data, on a component (§13) | When the data arrives, inside its block  | Asked                | No                | Hand, per region |
| The URL and an age (§15)            | Before anything                          | Not asked            | For up to the age | The route        |
| What the route resolved (this)      | When the resolvers finish, at the outlet | Asked                | No                | Nobody           |

The last column is the point. Nobody writes a key. The route says what it needs,
and equality of what came back is the key.

### 16.2 What was built

- **A resolver** for a category list's first page
  ([`movie-list.resolver.ts`](../../apps/demos/movies/src/app/pages/movie-list-page/movie-list.resolver.ts)).
  It asks the state service the page asks, so the page finds the answer there and
  makes no request of its own. It is off unless a server turns it on
  (`LIST_RESOLVER=on`), because a resolver changes how a page loads (§16.3).
- **`routeMarkup: 'values'`** in `provideSsrCache()`. The outlet's key is the
  route's path, its parameters and the text of every value its resolvers returned,
  hashed. A route none of whose resolvers returned anything is not kept: its data
  comes from somewhere this cannot see.
- **A hit** is §15's: the component runs with a renderer that builds nothing, and
  the stored markup goes into the shell.

It goes together with §15's kept data (`SSR_CACHE=values+age`). The resolver's
request is then answered from the transfer state kept under the URL, the values
are equal, and the route is reused. When the age is over the API is asked again,
and if it answers the same, the markup is still reused. By URL alone, a route that
got too old was rendered again whether anything had changed or not.

### 16.3 What it costs and gains

The popular list, one process. Time to the first and the last byte for one visitor
at a time, with TMDB taking 70 ms:

| The list's first page is fetched by | Kept                                  | First byte | Last byte |
| ----------------------------------- | ------------------------------------- | ---------- | --------- |
| The page                            | Nothing                               | 6.3 ms     | 81.5 ms   |
| A resolver                          | Nothing                               | 79.4 ms    | 82.1 ms   |
| A resolver                          | The route, while its values are equal | 80.5 ms    | 82.2 ms   |
| A resolver                          | That, and its data by URL (§15)       | 6.4 ms     | 8.1 ms    |
| The page                            | The route by URL and age (§15)        | 7.6 ms     | 9.7 ms    |

Requests per second with TMDB answering at once, so that all of it is CPU:

| The list's first page is fetched by | Kept                                  | 8 connections | 32 connections |
| ----------------------------------- | ------------------------------------- | ------------- | -------------- |
| The page                            | Nothing                               | 111.3         | 114.8          |
| A resolver                          | Nothing                               | 108.7         | 115.1          |
| A resolver                          | The route, while its values are equal | 180.5, 1.62 x | 196.1, 1.71 x  |
| A resolver                          | That, and its data by URL             | 177.0, 1.59 x | 201.4, 1.75 x  |
| The page                            | The route by URL and age (§15)        | 183.1, 1.65 x | 192.3, 1.68 x  |

- **Equal values save the render, all of it that a stored route can save.** 1.6 to
  1.7 times, the same as by URL, without ever serving something stale, and with a
  request to the API in every one of them.
- **They do not save the wait.** The API is still asked, so a visitor still waits
  for it: 82 ms either way.
- **A resolver gives up the streamed first byte.** 6 ms becomes 79 ms: the router
  waits for the data, the shell waits for the router, and the page arrives whole.
  That is the price of having the values at the outlet, and it is paid whether
  anything is stored or not.
- **With the data kept as well, the price is paid once per age.** The resolver is
  answered from memory, so nothing waits: 8 ms. That is the combination to use:
  equality decides whether to render, the age only decides how often to ask.

### 16.4 What it showed

- **The values have to be the ones that arrived.** The movie browser adds image
  fields to the movie objects it gets from the API, in place. Those are the objects
  transfer state serializes at the end. So data kept by URL is not what the API
  sent, and a route resolved from it has another key than one resolved from a fresh
  response: one extra render, each time kept data is first used (the two misses
  among 6552 above). The key was right both times. What was kept was not what
  arrived. A real version keeps a response as it came.
- **Equality has a cost of its own**: the values are turned into text and hashed on
  every request. For 20 movies it does not show in the numbers above.
- **This is the promise in a form that can be held to.** "This route's component
  takes its data from the route and nowhere else" can be enforced: give the
  component an injector in which `HttpClient` throws on the server (§11.5). Here
  the page still reads a state service, which the resolver has filled. That is
  equal by construction in this application and enforced by nothing.

Checked as before: a reused response is canonically the same as a rendered one, and
in Chrome it hydrates with 20 items kept, the click working and an empty console.

### 16.5 What it does not do

- Only category lists have a resolver, and only for their first page.
- The key is a 53-bit hash. Nothing compares the values themselves on a hit.
- Everything in §15.7 but the age.

## 17. Sources in Angular

Paths in [angular/angular](https://github.com/angular/angular); the functions named
above are in these files.

- [`packages/core/src/hydration/annotate.ts`](https://github.com/angular/angular/blob/main/packages/core/src/hydration/annotate.ts):
  `annotateForHydration`, `serializeLView`, `serializeLContainer`,
  `SerializedViewCollection`, `tViewSsrId`.
- [`packages/core/src/hydration/views.ts`](https://github.com/angular/angular/blob/main/packages/core/src/hydration/views.ts):
  `locateDehydratedViewsInContainer`, `findMatchingDehydratedView`.
- [`packages/core/src/hydration/utils.ts`](https://github.com/angular/angular/blob/main/packages/core/src/hydration/utils.ts):
  `retrieveHydrationInfoImpl`, which reads `ngh` and looks the entry up.
- [`packages/core/src/render3/instructions/render.ts`](https://github.com/angular/angular/blob/main/packages/core/src/render3/instructions/render.ts):
  `renderView`, `renderComponent`, `renderChildComponents`.
- [`packages/core/src/render3/instructions/template.ts`](https://github.com/angular/angular/blob/main/packages/core/src/render3/instructions/template.ts):
  `locateOrCreateContainerAnchorImpl`, where the browser takes a template's id from
  the hydration data.
- [`packages/platform-server/src/utils.ts`](https://github.com/angular/angular/blob/main/packages/platform-server/src/utils.ts):
  `renderInternal`, `prepareForHydration`, `insertEventRecordScript`.
- [`packages/platform-browser/src/dom/shared_styles_host.ts`](https://github.com/angular/angular/blob/main/packages/platform-browser/src/dom/shared_styles_host.ts):
  `SharedStylesHost`.
- In this repository: [`chunk-renderer.ts`](../../packages/core/src/server/chunk-renderer.ts),
  [`defer-blocks.ts`](../../packages/core/src/server/defer-blocks.ts) and
  [`streaming-angular-renderer.ts`](../../packages/core/src/server/streaming-angular-renderer.ts).
