# Rendering a fragment on the server

> **Research, 2026-12-13.** Nothing in `packages/` does this. The question: can Angular render **one piece of a page** on the server (a widget, or the page of a route) without rendering the whole document and cutting the piece out, and can the browser hydrate that piece inside an application that is already running? This record covers the server half and the hydration of the result. The platform side of swapping HTML in is in this folder's [README](./README.md); how other frameworks ship and activate fragments is in [prior-art.md](./prior-art.md); what a region of a server render consists of is in [docs/component-ssr-cache](../component-ssr-cache/README.md). Statements about Angular come from the installed 22.3.0-rc.0 bundles (`fesm2022`, cited as `file:line`) and from a spike in [`spike/`](./spike), whose output is quoted here. Statements about Angular's history and about other frameworks link to the source that owns them, pinned to the commit read on the date above. Sections 9 and 10 are my analysis and are marked as such.

> **Built since.** `packages/fragments` implements what this record found possible, in `apps/demos/movies` and in a demo of its own: see [fragment-navigation.md](./fragment-navigation.md). `nameTemplates()` (§4.3) is now in `packages/core`.

## Summary

**Short answer.** Angular can already render one component as a fragment, with hydration data, without rendering a page around it. It takes public API plus one private function, and the output is byte for byte what a whole render gives for that component. The browser hydrates it as a component of the running application. Three things are in the way of making this a feature: template ids that differ per server process, the router's outlet, and the cost of the server's DOM. Only the last one would need a new DOM, and none of them needs a change to Angular's compiler.

1. **"Whole" is three different things**, and they come apart (§1): the whole _document_, the whole _component tree_ above the piece, and the whole _DOM implementation_. Only the first is baked into `renderApplication`. The second is a property of dependency injection. The third is domino.
2. **The document is not needed.** A component created with `createComponent({ hostElement })` on an element in an empty document, annotated with `ɵannotateForHydration` and serialized with `outerHTML`, gives the same markup and hydration data as a document that contains only that component (§3). `renderApplication` adds five things around that, all of them about the document and none about the component (§2).
3. **A platform and an application per fragment are cheap**: under 0.1 ms together, against 0.7 ms to render a widget of 20 cards (§3.3). Sharing one application between requests saves almost nothing and brings concurrency problems.
4. **The browser hydrates such a fragment inside the running application** (§4). In headless Chrome with Angular in dev mode: 19 components and 224 nodes hydrated, all 112 server elements kept, a click handled, nothing on the console. It works as a second root, as a component attached to the application, and as a view inserted into a `ViewContainerRef`. The hydration data goes into a `TransferState` on a child injector, which is public API.
5. **A fragment from another server process does not hydrate** unless template ids are made stable (§4.3). Angular names templates `t0`, `t1`, … from a counter in the process; the browser keeps the first name it sees. Dev mode throws; production would silently discard the fragment's `@if` and `@for` content. Naming every template from its component's id and slot before annotation fixes it: tested across two processes. This also answers an open question of the SSR cache record.
6. **A routed page can be rendered without its layouts' DOM, with its layouts' providers** (§5). The real route tree runs, layout components are constructed, but a `RendererFactory2` gives everything outside the page a renderer that builds nothing. The page's markup is byte-equal to the whole render's, and injection from a layout component still works. Dropping the layout components instead is a little faster and loses whatever they provide. No other framework renders the middle of a tree with its ancestors' context without running the ancestors.
7. **Domino is most of the cost of a fragment that is mostly markup, and Angular uses little of it** (§6). A page with hydration and event replay calls 40 distinct DOM members; one of every template feature brings it to 81. A 400-line DOM written for the spike produced byte-equal output for the widget in about a third of the time (12.9 ms to 4.4 ms for 200 cards). It lacks an HTML parser, property reflection and everything domino's escaping fixes of 2026 are about.
8. **A string renderer is not reachable from outside Angular** (§6.4). The compiled template creates a skeleton first and fills in text, `@if` and `@for` content in a later pass, so output is not produced in document order. Every DOM-less server renderer in other frameworks has either a second compile target or a virtual tree whose values are complete when a node is visited.
9. **The Angular team wants DOM emulation to be optional and has no work in progress on it** (§7). The RFC was shelved in 2024-08, the streamed-SSR roadmap card was removed in 2026-02, and the one PR on fragment hydration was an unreviewed one-day draft that still rendered a whole document.

## 1. Three meanings of "the whole thing"

The starting observation was that the renderer, server rendering, hydration and the router each work on a whole document. Taking them apart showed three separate dependencies. Each has its own cost and its own way out.

| "Whole"                | What it is                                                       | Who depends on it                                                                                                           | Way out                                                                           |
| ---------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **Document**           | `<html>`, `<head>`, `<body>`, the page's `index.html`            | `renderApplication` and the few functions it calls at the end (§2)                                                          | Do not call it. Its parts are callable one by one (§3)                            |
| **Component tree**     | The root component, layouts and outlets above the piece          | Dependency injection: a child can inject what a parent component provides. The router: an outlet lives in its parent's view | Run the parents without building their DOM, or declare the piece independent (§5) |
| **DOM implementation** | domino: a parser, a full node tree, CSS, selectors, a serializer | `DomRenderer`, the hydration annotator, `SharedStylesHost`                                                                  | A smaller tree with the members Angular uses (§6)                                 |

The first is plumbing. The second is a design decision about what a fragment may rely on. The third is an optimization that helps whole pages as much as fragments.

## 2. Where Angular's server render depends on a document

Line numbers are in the installed bundles: `platform-server.mjs` and `_server-chunk.mjs` of `@angular/platform-server`, `core.mjs`, `_debug_node-chunk.mjs` and `_pending_tasks-chunk.mjs` of `@angular/core`, `_dom_renderer-chunk.mjs` of `@angular/platform-browser`. The same code on `main` is in [`packages/platform-server/src/utils.ts` L95-L263](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/packages/platform-server/src/utils.ts#L95-L263) and [`server.ts` L59-L118](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/packages/platform-server/src/server.ts#L59-L118).

### 2.1 On the server

| Step                  | Where                                                                                                 | What it does with the document                                                                                                                                                                                                                                                                                  | Needed for a fragment?                                                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Create the document   | `_document`, `_server-chunk.mjs:591`; `parseDocument`, `:19`                                          | A string is parsed by domino (`domino.createWindow`). **A `Document` object is used as given**                                                                                                                                                                                                                  | An empty document is enough. Parsing `index.html` with 16 kB of CSS costs 0.03 ms more than an empty one (§3.3) |
| Find the root's host  | `locateHostElement`, `_debug_node-chunk.mjs:5549`; `selectRootElement`, `_dom_renderer-chunk.mjs:603` | `document.querySelector(selector)` when a component is bootstrapped by selector                                                                                                                                                                                                                                 | No. `createComponent` and `ApplicationRef.bootstrap` take a `hostElement`                                       |
| Build nodes           | `DomRendererFactory2`, `_dom_renderer-chunk.mjs:389`                                                  | `doc.createElement`, `createTextNode`, `createComment`, then `appendChild` / `insertBefore` on the nodes. The document is a node factory                                                                                                                                                                        | Yes, some node factory                                                                                          |
| Component styles      | `SharedStylesHost`, `_dom_renderer-chunk.mjs:178`                                                     | Appends `<style ng-app-id="…">` to `doc.head`                                                                                                                                                                                                                                                                   | The styles must reach the browser somehow; the spike reads them out of `head`                                   |
| `<!--nghm-->`         | `appendSsrContentIntegrityMarker`, `platform-server.mjs:73`                                           | First child of `doc.body`. The browser checks for it once per application (`verifySsrContentsIntegrity`, `_debug_node-chunk.mjs:2791`)                                                                                                                                                                          | No. The page the fragment goes into already has it                                                              |
| Hydration annotation  | `annotateForHydration(appRef, doc)`, `core.mjs:2513`                                                  | Walks `appRef._views`, writes an `ngh` attribute on each component host, stores the serialized views in `TransferState` under `__nghData__`. Reads `appRef.injector` and `appRef._views` only. `doc` is used only to create marker comments beside empty text nodes (`insertCorruptedTextNodeMarkers`, `:2813`) | Yes, and it is **per view, not per document**                                                                   |
| Connected check       | `isDisconnectedRNode`, `_debug_node-chunk.mjs:7299`                                                   | `!rNode.isConnected`. A node that is not connected is recorded as absent                                                                                                                                                                                                                                        | The host must sit under something that reports `isConnected` (§3.2)                                             |
| Event replay script   | `insertEventRecordScript`, `platform-server.mjs:88`                                                   | Finds `#ng-event-dispatch-contract` and adds the bootstrap call for `document.body`                                                                                                                                                                                                                             | No. The page has it. The fragment's event types are the return value of `annotateForHydration`                  |
| `ng-server-context`   | `appendServerContextInfo`, `platform-server.mjs:77`                                                   | An attribute on each root component's host                                                                                                                                                                                                                                                                      | No                                                                                                              |
| Transfer state script | `serializeTransferStateFactory`, `_server-chunk.mjs:486`                                              | A `BEFORE_APP_SERIALIZED` callback that appends `<script id="<appId>-state">` to `doc.body`                                                                                                                                                                                                                     | No. `TransferState.toJson()` gives the same content                                                             |
| Serialize             | `PlatformState.renderToString`, `_server-chunk.mjs:97`                                                | domino's `doc.serialize()` for the whole document                                                                                                                                                                                                                                                               | No. `host.outerHTML`                                                                                            |
| Destroy               | `asyncDestroyPlatform`, `platform-server.mjs:132`                                                     | Waits a timer tick, then destroys the platform                                                                                                                                                                                                                                                                  | `platformRef.destroy()` directly                                                                                |

`renderApplication` (`platform-server.mjs:171`) is the function that strings these together, and it is the only place where "a render is a document" is decided. Everything a component needs is in the rows marked yes.

### 2.2 In the browser

| Step                          | Where                                                                      | Document-wide?                                                                                               |
| ----------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Integrity marker              | `verifySsrContentsIntegrity(doc)`, `_debug_node-chunk.mjs:2791`            | Yes, `doc.body`, once per application with hydration                                                         |
| Transfer state                | `retrieveTransferredState(doc, appId)`, `_pending_tasks-chunk.mjs:2906`    | Yes, `doc.getElementById(appId + '-state')`, once per application                                            |
| Hydration data of a component | `retrieveHydrationInfoImpl(rNode, injector)`, `_debug_node-chunk.mjs:2453` | **No.** The host's `ngh` attribute, and `TransferState` from **the injector the component was created with** |
| Template ids                  | `locateOrCreateContainerAnchorImpl`, `_debug_node-chunk.mjs:11256`         | Wider than the document: per template, for the life of the page (§4.3)                                       |
| Matching views                | `findMatchingDehydratedViewImpl`, `_debug_node-chunk.mjs:7949`             | No, per container                                                                                            |
| Styles already there          | `SharedStylesHost`                                                         | Yes, `style[ng-app-id="<appId>"]` in `head`, once per application                                            |

The row in bold is what makes a late fragment possible without touching the running application's state: a component looks its hydration data up through its own injector.

## 3. Experiment: one component without its page

[`spike/fragment-render.mjs`](./spike/fragment-render.mjs) renders the same widget (a list of cards with `@if`, `@for`, listeners and a child component) five ways. The page around it has a header and footer of 2 × 60 links.

- **whole**: the page, the way `renderApplication` does it, and the widget cut out of the string.
- **minimal**: a document that contains only the widget's host, rendered the same way.
- **host**: an empty document. `doc.createElement('app-widget')`, appended to `doc.body`. `createApplication`, `createComponent(Widget, { environmentInjector, hostElement })`, `appRef.attachView`, `appRef.tick()`, `whenStable()`, `ɵannotateForHydration(appRef, doc)`, then `host.outerHTML`, `TransferState.toJson()` and the `<style>` elements of `head`.
- **detached**: the same, but the host is never put in the document.
- **shared**: one platform and one application that live across requests. Each request gets a child `EnvironmentInjector` with its own `TransferState`, creates the component in it, annotates only that view, and destroys it.

### 3.1 Is it the same markup?

```
widget of 20 cards, chrome of 2 x 60 links

way            markup bytes   ngh entries   same as minimal, numbering aside
whole                 27033            12   false
minimal               25505            10   true
host                  25479            10   true
detached              24483             1   false
shared                25479            10   true
shared again          25479            10   true

whole document: 47097 bytes
host: styles 383 bytes, events { regular: Set(2) { 'dblclick', 'click' }, capture: Set(0) {} }
```

`host` and `shared` are the `minimal` render's widget, byte for byte, once the `ng-server-context` attribute is set aside and each `ngh` number is replaced by the entry it points at. `whole` is not expected to match and was not compared further: there the widget belongs to another application, with another `APP_ID` in every scoping attribute and other template numbers. The fragment is 25 kB where the document is 47 kB.

### 3.2 The host must be connected

```
detached, hydration data: [{"t":{"5":"t3"},"c":{"5":[{"i":"t3","r":1,"t":{"2":"t4"},"c":{"2":[{"i":"t4","r":1,"d":[0],"x":20}]}}]}}]
```

Rendered on a host that is in no document, the widget keeps one `ngh` entry instead of ten and loses the `click` listener of its cards. `"d":[0]` is Angular's list of disconnected nodes: the annotator asked `isConnected`, got `false`, and recorded the content as not there. The host has to be under something that answers `true`. In domino that means under the document. §6.3 shows it does not have to be a document.

### 3.3 What it costs

Node 26.15, `ngDevMode` off, 200 renders after 30 to warm up, median milliseconds per render. The machine was busy while these ran (an IDE was indexing), so the medians are the figures to read, and only against each other.

| Way     | 20 cards | 200 cards |
| ------- | -------- | --------- |
| whole   | 2.37     | 14.96     |
| minimal | 1.34     | 13.52     |
| host    | 1.13     | 12.12     |
| shared  | 1.05     | 11.96     |

What a fragment render saves is the work for the rest of the page, no more: half of the render when the widget is small next to its page, a fifth when the widget is the page. Where the `host` render's own time goes (mean ms):

| Phase                                     | 20 cards | 200 cards |
| ----------------------------------------- | -------- | --------- |
| platform                                  | 0.035    | 0.088     |
| application                               | 0.015    | 0.050     |
| render (create, attach, change detection) | 0.725    | 6.367     |
| wait for stable                           | 0.003    | 0.018     |
| annotate                                  | 0.235    | 2.328     |
| serialize (`outerHTML`)                   | 0.186    | 2.279     |
| destroy                                   | 0.079    | 0.839     |

Two things follow. **Starting Angular is not the cost.** [`spike/app-start.mjs`](./spike/app-start.mjs) measures creating and destroying a platform and an application with nothing rendered:

```
500 each, after 50 to warm up; ms, CPU ms
  0.024    0.045  platform only, empty document
  0.053    0.103  platform only, index.html with 16 kB of CSS
  0.036    0.093  application: hydration
  0.030    0.044  application: hydration, HttpClient
  0.036    0.072  application: hydration, HttpClient, router (not navigated)
  0.174    0.339  the same, and navigated into an empty outlet root
```

So `shared` buys 0.1 ms and is not worth what it brings: `whenStable()` is one answer for the whole application, the router holds one URL per application, and the annotator has to be called with an object that only looks like an `ApplicationRef`.

**The DOM is the cost.** Building the nodes, walking them to annotate and writing them out is nearly all of it. §6 takes that up.

One trap for anyone measuring: `whenStable()` after `attachView` waits for Angular's scheduler, which is a timer of about 1.3 ms in which nothing runs. `appRef.tick()` before it removes the wait. `renderApplication`'s `asyncDestroyPlatform` adds another timer.

### 3.4 What the host render does not do

- No `BEFORE_APP_SERIALIZED` callbacks run. Angular's own is the transfer state script, replaced here by `toJson()`. A library that registers one would have to be called by hand.
- No `<!--nghm-->`, no event replay script, no `ng-server-context`. All three belong to the page.
- `ɵannotateForHydration` is private API. The library already imports it ([`chunk-renderer.ts`](../../packages/core/src/server/chunk-renderer.ts)).
- HTTP responses cached in `TransferState` by `HttpClient` are in `toJson()`, but nothing here hands them to the running application's cache in the browser (see "Not verified").

## 4. Hydrating the fragment in a browser

[`spike/serve.mjs`](./spike/serve.mjs) serves a server-rendered host page and a `/fragment` endpoint that answers with JSON: `markup`, `state`, `styles`, `events`, from [`render-fragment.server.mjs`](./spike/render-fragment.server.mjs). [`client.mjs`](./spike/client.mjs) hydrates the page, then fetches a fragment, inserts its markup with `createContextualFragment`, and takes it in one of five ways. [`browser-check.mjs`](./spike/browser-check.mjs) drives headless Chrome over the DevTools protocol. Angular runs in dev mode on both sides, the only mode in which it checks every node it hydrates and counts what it did.

### 4.1 The ways

- **control**: the `ngh` attributes are removed first. This is what no hydration looks like.
- **own-root**: a second application with its own `APP_ID`, as `@analogjs/astro-angular` does ([prior-art.md](./prior-art.md#analogjsastro-angular-angular-components-as-hydrated-astro-islands)). The fragment's state goes into a `<script id="f1-state">`.
- **join**: a component of the running application. A child injector carries the fragment's state:

  ```js
  const injector = createEnvironmentInjector(
    [{ provide: TransferState, useValue: stateFrom(fragment.state) }],
    appRef.injector,
  );
  const ref = createComponent(Widget, {
    environmentInjector: injector,
    hostElement: host,
    bindings,
  });
  appRef.attachView(ref.hostView);
  ```

- **join-outlet**: the same component, but `viewContainerRef.insert(ref.hostView)` into a container of the host page instead of `attachView`.
- **join-merged**: the fragment's `__nghData__` entries appended to the running application's array and the `ngh` attributes in the markup moved up by the offset. This is what the library's [`stream-hydration-client.ts`](../../packages/core/src/client/stream-hydration-client.ts) does for streamed blocks.

### 4.2 Results

| Way         | Server elements kept | Elements after | Hydrated components / nodes | Click on a card | Console |
| ----------- | -------------------- | -------------- | --------------------------- | --------------- | ------- |
| control     | 112 of 112           | 223            | 0 / 0                       | "Like (0)"      | empty   |
| own-root    | 112 of 112           | 112            | 19 / 224                    | "Like (1)"      | empty   |
| join        | 112 of 112           | 112            | 19 / 224                    | "Like (1)"      | empty   |
| join-outlet | 112 of 112           | 112            | 19 / 224                    | "Like (1)"      | empty   |
| join-merged | 112 of 112           | 112            | 19 / 224                    | "Like (1)"      | empty   |

The control shows what failure looks like: Angular renders the component again beside the server's markup (223 elements), and the click lands on a server element nobody listens to. In the other four every element the server sent is the element Angular now owns.

Two items listed as "not tried in a browser" in [prior-art.md](./prior-art.md#not-verified--open) are settled by this: a second root in an already stable application hydrates, and a fragment fetched after startup hydrates **inside the same application**. Merging state is not needed; a child injector does it with public API and leaves the application's own `TransferState` alone. `join` is the one to build on: one application, one DI tree, and the fragment can inject everything the application provides.

### 4.3 Template ids: the one thing that breaks

The sixth run fetches the fragment from a second server process that rendered another page first, as any server that has answered other requests has.

```
"way": "join", "origin": "http://localhost:4321",
"threw": "Error: ASSERTION ERROR: Unexpected value of the `ssrId` for this TView [Expected=> t12 == t0 <=Actual]
    at locateOrCreateContainerAnchorImpl …  at ɵɵconditionalCreate …  at Card_Template"
```

- The server names a template the first time it serializes it, from a counter in the module: `tView.ssrId = 't' + tViewSsrId++` (`getSsrId`, `core.mjs:2477`).
- The browser reads a template's name from the hydration data of the first component that mentions it and keeps it on the template: `if (tNode.tView.ssrId === null) tNode.tView.ssrId = ssrId`, otherwise a dev-mode assertion that they are equal (`_debug_node-chunk.mjs:11256`).
- One response is always consistent. A page from one process and a fragment from another are not. Read from the code, not run: in production there is no assertion, a view whose id is not the template's does not match (`findMatchingDehydratedViewImpl`, `:7949`), and its server markup is removed and rendered again. Nothing is logged.
- The SSR cache record found the same thing for stored regions ([§5.5](../component-ssr-cache/README.md#55-one-process)) and left "can template ids be made the same in every process" open.

This matters more for fragments than for anything Angular does today, because a soft navigation is by definition a second response, and on Workers or any scaled deployment it is rarely the same process. By the same reading, `own-root` is not spared, since the template objects belong to the component and not to the application; that case was not run.

**A fix that works.** `getSsrId` assigns a name only where there is none. [`template-ids.server.mjs`](./spike/template-ids.server.mjs) walks the views that are about to be serialized and names every template first, from two things that are the same in every process: the id of the component that declares it (`ɵcmp.id`, a hash of the component's definition) and the slot it is declared in, nested for templates inside templates. Names come out as `c277177075.4` instead of `t3`. With `STABLE_IDS=1` on both servers:

```
"way": "join", "origin": "http://localhost:4321",
"elementsFromServer": 112, "elementsNow": 112, "keptFromServer": 112,
"angular": { "hydratedComponents": 19, "hydratedNodes": 224, … }, "clickAfterHydration": "Like (1)", "console": []
```

The walk reads Angular's internal view arrays by position (`HEADER_OFFSET = 28`, `CONTAINER_HEADER_OFFSET = 10`, `_pending_tasks-chunk.mjs:1507`), which is version-bound in the same way the library's use of `DEHYDRATED_VIEWS = 6` is. Both the page and the fragment have to be named this way. The clean fix is in Angular (a deterministic `ssrId`), and it is small enough to propose upstream. That is my reading, not something the Angular team has said.

## 5. A routed page without its layouts

A widget takes inputs. A routed page takes its context from the route tree: params, resolved data, route providers, and whatever its layout components provide. [`spike/routed-app.mjs`](./spike/routed-app.mjs) is built to show each: a `Shell` with a nav and an outlet, a `SectionLayout` that has `providers: [LayoutScope]` on the component, a route with `providers: [RouteScope]` and `data`, and a `Detail` page that reads all of them and contains the widget. [`spike/route-fragment.mjs`](./spike/route-fragment.mjs) renders `/section/detail/7` four ways.

- **whole**: the document, and the page cut out.
- **no layouts**: the same route config with `component` removed from every route that has children. They become componentless routes: path, params, guards, resolvers and route `providers` stay, the view goes. The application's root is a component that is only `<router-outlet/>`.
- **parents, no DOM**: the real config and the real root. A `RendererFactory2` provided on the server hands the real renderer to the page component and everything inside it, and a renderer that builds nothing to everything else. The idea is from the SSR cache record ([§12](../component-ssr-cache/README.md#12-switching-the-renderer-instead-of-skipping-the-view)), turned inside out: there the stored region got the empty renderer, here everything but the fragment does.
- **widget**: the page component created directly, as in §3, with a stub `ActivatedRoute`.

```
/section/detail/7: widget of 20 cards, 2 x 60 links above it

way               bytes  ngh entries  constructed (Shell/Layout/Detail)  same as whole
whole             26158           12  1/1/1                              true
no layouts        26153           10  0/0/1                              false
parents, no DOM   26158           10  1/1/1                              true
widget            26174           10  0/0/1                              false

whole            area: catalogue; from the route: route scope; from the layout: layout scope
no layouts       area: catalogue; from the route: route scope; from the layout: missing
parents, no DOM  area: catalogue; from the route: route scope; from the layout: layout scope
widget           area: catalogue; from the route: missing; from the layout: missing

way               mean   median     CPU      (ms per render, 200 renders)
whole             5.31     5.23    7.80
no layouts        2.78     2.74    2.41
parents, no DOM   3.01     2.98    3.54
widget            2.52     2.53    2.01
```

Each timing includes one wait for Angular's scheduler (about 1.3 ms), which a navigation cannot avoid the way §3 did.

What this shows:

- **Everything that hangs on the route survives without the layout components**: `data`, params, resolvers and route-level `providers`. A componentless route still creates its injector.
- **What a layout _component_ provides is lost when the component is not constructed.** `LayoutScope` is `missing` in `no layouts`. This is the rule other frameworks wrote down (§5.1).
- **`parents, no DOM` gives the whole render's page, byte for byte, with every provider**, for 0.24 ms more than dropping the layouts. The layouts' constructors and change detection run; their nodes are never built. What it does not save is whatever the layouts _do_: a layout that fetches data still fetches it.
- Its limits are those of a renderer that builds nothing. A skipped layout that reads `ElementRef.nativeElement` gets an empty object. The factory relies on how Angular asks for renderers (once with no host to create a dynamic component's host, once with the host), which is not a documented contract. The page's host comes out attached to nothing and has to be put under `doc.body` before annotation (§3.2).

### 5.1 What other frameworks do when less than a page is asked for

Read for this record on 2026-12-13; [prior-art.md](./prior-art.md) has the wire formats and is not repeated.

| Strategy                              | Who                                                                                                                                                                                                                                | What runs on the server                                       | What is lost                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full page, the browser cuts           | Fresh partials by default, Turbo Frames, Unpoly by default, Astro `<ClientRouter>`, Livewire                                                                                                                                       | Everything                                                    | Nothing. "a full HTML page is always a valid answer" ([Unpoly](https://github.com/unpoly/unpoly/blob/4d9946ddaa86830254f964f1cb0d4d1e5b2c8441/src/unpoly/pages/optimizing-responses.md?plain=1#L4-L8))                                                                                                                                                                         |
| Skip the outer wrapper                | turbo-rails, pjax, Fresh `f-partial` routes with [`skipAppWrapper` and `skipInheritedLayouts`](https://github.com/denoland/fresh/blob/86d6cdeb331a719cf8b1c85bf5e43c8ffa889b3b/docs/latest/advanced/partials.md?plain=1#L103-L127) | The handler and the view                                      | The `<head>`. turbo-rails went from no layout to a minimal one for that reason ([PR #428](https://github.com/hotwired/turbo-rails/pull/428), [`frame_request.rb`](https://github.com/hotwired/turbo-rails/blob/29b0bc0b89ac48912744e39ebdde61712814bed7/app/controllers/turbo/frames/frame_request.rb#L1-L37)); Unpoly sends `X-Up-Title` and "cannot detect a new deployment" |
| One named block of a template         | Jinja2, Twig, Go, Django, Thymeleaf                                                                                                                                                                                                | The controller and that block                                 | Variables set around the block. Laravel Blade's `->fragment()` renders the whole view and returns the captured part: bytes saved, no work saved ([`View.php`](https://github.com/laravel/framework/blob/a88bd96f84806f635c9838da4237c4e5550d6d53/src/Illuminate/View/View.php#L85-L170))                                                                                       |
| Route segments, decided by the router | Next.js App Router, React Router RSC                                                                                                                                                                                               | From the first changed segment down. Parents are not executed | Parent-to-child data. See below                                                                                                                                                                                                                                                                                                                                                |
| One component in its own app          | Nuxt islands and `.server.vue` pages, Astro server islands                                                                                                                                                                         | A new app with that component at the root                     | The page's context: provide/inject, the page URL                                                                                                                                                                                                                                                                                                                               |

- **Next.js** sends the client's router tree in a `next-router-state-tree` header; the server "uses request headers … to determine where to start rendering" ([`app-render.tsx` L595-L599](https://github.com/vercel/next.js/blob/8d7b6a4c80f626330aa5e47e128296b6db11efc4/packages/next/src/server/app-render/app-render.tsx#L595-L599)) and returns skipped layouts as empty nodes: "it's on the path from the root down to the rendered subtrees, so the client is expected to already have it" ([`walk-tree-with-flight-router-state.tsx` L349-L367](https://github.com/vercel/next.js/blob/8d7b6a4c80f626330aa5e47e128296b6db11efc4/packages/next/src/server/app-render/walk-tree-with-flight-router-state.tsx#L349-L367)).
- The price is in its API: "Layouts cannot pass data to their `children`" ([layout.mdx L367](https://github.com/vercel/next.js/blob/8d7b6a4c80f626330aa5e47e128296b6db11efc4/docs/01-app/03-api-reference/03-file-conventions/layout.mdx?plain=1#L367)), and "be cautious when doing checks in Layouts as these don't re-render on navigation, meaning the user session won't be checked on every route change" ([authentication.mdx L1355-L1361](https://github.com/vercel/next.js/blob/8d7b6a4c80f626330aa5e47e128296b6db11efc4/docs/01-app/02-guides/authentication.mdx?plain=1#L1355-L1361)).
- **React Router** names the routes to run in the URL, `?_routes=id,id` ([`single-fetch.ts` L135-L141](https://github.com/remix-run/react-router/blob/954972db6b9c329b705e49d0f178470383a45cdf/packages/react-router/lib/server-runtime/single-fetch.ts#L135-L141)), and in RSC mode renders a server component only for the routes listed ([`server.rsc.ts` L1630-L1634](https://github.com/remix-run/react-router/blob/954972db6b9c329b705e49d0f178470383a45cdf/packages/react-router/lib/rsc/server.rsc.ts#L1630-L1634)). Middleware still runs for every matched route.
- **Nuxt** switches in its root component: with an island context it renders `<IslandRenderer>` instead of `<AppComponent>` ([`nuxt-root.vue` L8-L16](https://github.com/nuxt/nuxt/blob/769ef2383d1aa97987ed361455a743f1e6f72931/packages/nuxt/src/app/components/nuxt-root.vue#L8-L16)), so `app.vue` and layouts never render: "A `.server.vue` page rendered as an island mounts the SFC directly here, bypassing the `<RouterView>` chain" ([`island-renderer.ts` L38-L42](https://github.com/nuxt/nuxt/blob/769ef2383d1aa97987ed361455a743f1e6f72931/packages/nuxt/src/app/components/island-renderer.ts#L38-L66)). The router still runs, and a server page's URL is checked against the route table ([`router.ts` L401-L413](https://github.com/nuxt/nuxt/blob/769ef2383d1aa97987ed361455a743f1e6f72931/packages/nuxt/src/pages/runtime/plugins/router.ts#L401-L413)). This is the `no layouts` way above.

**No framework found renders the middle of a component tree with its ancestors' context without running the ancestors.** Either the parents run, or the framework forbids parent-to-child data, or the fragment is an isolated app with explicit inputs. `parents, no DOM` is the first of these with the DOM work taken out. It is available to Angular because Angular's components and its DOM meet at one interface, `Renderer2`, which React server components and Vue's string renderer do not have.

## 6. The server's DOM

### 6.1 What Angular asks of it

[`spike/dom-surface.mjs`](./spike/dom-surface.mjs) wraps a domino document in a membrane of proxies and counts every property read, write and call made from outside domino during a render.

| Render                                            | Distinct members used |
| ------------------------------------------------- | --------------------- |
| The widget on a host, hydration and event replay  | 33                    |
| The page, hydration and event replay              | 40                    |
| The page plus one of every other template feature | 81                    |

The page's 40, with call counts for a 45 kB document:

```
Document   createElement() 729, createTextNode() 373, createComment() 125, body 5, head 2,
           querySelector() 1, getElementById() 1, serialize() 1
Element    setAttribute() 1266, appendChild() 895, insertBefore() 331, isConnected 1357, tagName 1220,
           hasAttribute() 92, getAttribute() 81, addEventListener() 81, removeEventListener() 81,
           nodeType 81, parentElement 14, textContent = 7, remove() 6, firstChild 4, nextSibling 2,
           localName 2, querySelector() 1, querySelectorAll() 1, after() 1, getRootNode 1, id = 1
Text       nodeValue = 371, isConnected 373, nextSibling 373, textContent 373
Comment    parentNode 600, isConnected 124
           (not shown: `__ngContext__ =` on every element and comment, which is Angular's own property,
           two probes by the injector on the document, and one `length` of an array)

Lookups:   Element.querySelector("[ngCspNonce]")
           Element.querySelectorAll('style[ng-app-id="ng"],link[ng-app-id="ng"]')
           Document.querySelector("app-root")
           Document.getElementById("ng-event-dispatch-contract")
```

It is a tree builder with attributes and four fixed lookups. The kitchen-sink page (class, style and property bindings, `[innerHTML]`, `ngTemplateOutlet`, projection, `@switch`, `@defer`, window and document listeners, `Title`, `Meta`, `NgOptimizedImage`, `Renderer2` calls) adds what makes a DOM large:

- `innerHTML =`, which needs an HTML parser, and `template.content`.
- Property setters that must show up as attributes: `disabled =`, `value =`, `id =`, `title =`. Angular issue [#71603](https://github.com/angular/angular/issues/71603) (read by title) is this failing in domino: "SSR drops property bindings that domino doesn't reflect, like `[popover]`, `[inert]` or `[max]` on `<meter>`".
- `classList.add()`, and `style` with `setProperty` / `removeProperty` and direct sets.
- `document.defaultView`, `documentElement`, `getElementsByTagName("head")`, `querySelector('meta[name="description"]')`.

User code that touches `nativeElement` or `DOCUMENT` can call anything, which is the reason Angular moved to a browser-like DOM in the first place (§7).

### 6.2 A DOM with only that

[`spike/mini-dom.mjs`](./spike/mini-dom.mjs) is about 400 lines: linked-list nodes, an attribute map, `isConnected`, an `outerHTML` serializer and a matcher for the four selectors. No parser, no events, no CSS, no property reflection. Angular accepts it as `INITIAL_CONFIG.document` because a `Document` object is used as given (accepted since 14.2.0, [PR #47032](https://github.com/angular/angular/commit/2b4d7f6733e10e45e3ca8a448307bbc2834fc4a1)), and because the spike serializes the host itself, domino's `serialize()` is never called. No private flag is needed. [`spike/other-dom.mjs`](./spike/other-dom.mjs):

```
widget of 20 cards
way                    markup bytes   markup equal to domino   state equal
domino                        26005   true                     true
mini                          26005   true                     true
mini, no body                 26005   true                     true
```

Median ms per render, same conditions as §3.3:

| Way                                           | 20 cards | 200 cards |
| --------------------------------------------- | -------- | --------- |
| domino                                        | 1.29     | 12.88     |
| mini                                          | 0.46     | 4.42      |
| mini, no body                                 | 0.42     | 4.29      |
| domino, no hydration                          | 0.88     | 10.27     |
| mini, no hydration                            | 0.27     | 2.48      |
| no DOM at all (components run, nothing built) | 0.14     | 1.12      |

- The last row is what the components cost: under a tenth of the domino render. It agrees with the SSR cache record's measurement on a whole page (10.14 ms against 2.97 ms, [§12.1](../component-ssr-cache/README.md#121-why-the-renderer-is-a-place-to-switch)).
- A tree built for the purpose is about three times faster than domino on this widget, with identical output.
- This is one list-heavy widget on one machine. The mini DOM has not been run against the kitchen-sink page and would fail on it.

### 6.3 A root that is not a document

`mini, no body` puts the host under a plain container node that answers `isConnected` with `true` and has no `<html>`, `<head>` or `<body>`. Output is the same. So the tree a fragment is built in does not have to be a document. What Angular needs from "the document" during a fragment render is a node factory, a place to put styles, and an ancestor that says it is connected.

### 6.4 Why not write strings directly

[`spike/renderer-trace.mjs`](./spike/renderer-trace.mjs) logs the `Renderer2` calls for one card. In the creation pass Angular builds the static skeleton, with text nodes created empty and comment anchors where `@if` and `@for` content will go. In the change detection pass that follows it sets the text (`setValue`) and inserts the control flow's views before their anchors, inside parents that were closed long before. Output is not produced in document order, and the hydration annotator runs after that, over the finished tree.

A renderer that writes strings as the calls arrive would have to hold each view back until its bindings have run and the annotator has seen it. That is a tree again. What other frameworks did:

| Design                                                          | Who                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Needs                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A second compile target that emits string concatenation         | Vue 3 (`@vue/compiler-ssr`: "SSR codegen output is completely different from client-side output", [source](https://github.com/vuejs/core/blob/c38f697f17840716c2ce6cdaba26ed7853b1c1e3/packages/compiler-ssr/src/ssrCodegenTransform.ts#L32-L36)), Svelte (`generate: 'server'`), Solid (`generate: "ssr"`), Marko ("a series of string concatenations … server render requires no DOM representation", [source](https://github.com/marko-js/website/blob/9ffc178092ba3a0fc476514269f793aed080dc1b/docs/explanation/why-is-marko-fast.md?plain=1#L16-L25)) | A compiler project                                                                                                                                                                                                                                                                                                |
| A walk of the framework's own virtual tree                      | React Fizz, Preact, Vue's `renderVNode` fallback                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Props complete when a node is visited                                                                                                                                                                                                                                                                             |
| Template strings replayed as opcodes                            | Lit SSR                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Values passed with the template. Costs: several lifecycle callbacks do not run on the server, and "Only Lit components using shadow DOM is supported" ([lit.dev](https://github.com/lit/lit.dev/blob/697feba856f5fc9284a7f5e2df52a6a690260aab/packages/lit-dev-content/site/docs/v3/ssr/overview.md?plain=1#L39)) |
| An open/close/text interface with a channel for late attributes | Qwik v2 ("backpatching", [PR #7900](https://github.com/QwikDev/qwik/pull/7900))                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Its own nesting checks, since no parser repairs the HTML ([`tag-nesting.ts`](https://github.com/QwikDev/qwik/blob/54b62f2c1b50d91f530a6de851b37d799d9302f4/packages/qwik/src/server/tag-nesting.ts#L1-L14))                                                                                                       |
| A small mutable tree, serialized at the end                     | Ember/Glimmer on simple-dom, Stencil on mock-doc, **Angular on domino**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Nothing from the compiler                                                                                                                                                                                                                                                                                         |

Vue 2.4 measured its own move to the first row: "improves raw SSR render performance by 2~8x depending on how much of the template can be optimized. Note this will have a much smaller impact on requests per second for a real app because raw render performance is only a small portion of the overall time spent in a request." ([release v2.4.0](https://github.com/vuejs/vue/releases/tag/v2.4.0)).

Angular is in the last row and can stay there with a smaller tree. The closest model is **simple-dom**, the DOM Ember's FastBoot renders into:

- Seven node types, sibling pointers as plain writable fields, attributes, and a 135-line serializer whose `serializeChildren(node)` is how a fragment is written ([`serializer/src/index.ts`](https://github.com/ember-fastboot/simple-dom/blob/cddb3a56a5abb6c0b7dfb6c7bbecc04a63375442/packages/@simple-dom/serializer/src/index.ts#L26-L135)). No `innerHTML`, no selectors, no `classList`.
- Raw HTML is a node, not a parse: `insertAdjacentHTML` links in a raw node that the serializer writes out untouched ([`node.ts`](https://github.com/ember-fastboot/simple-dom/blob/cddb3a56a5abb6c0b7dfb6c7bbecc04a63375442/packages/@simple-dom/document/src/node.ts)). That is one answer to `[innerHTML]` without a parser, and a way to splice stored markup in.
- FastBoot renders into the body of an empty simple-dom document and pastes the serialized children of head and body into the `index.html` text ([`result.js`](https://github.com/ember-fastboot/ember-cli-fastboot/blob/2b84d49544373f0de1505f136d058afefc23a554/packages/fastboot/src/result.js)). The page's HTML is never parsed into a DOM.
- Glimmer writes its hydration markers while building, through a builder subclass ([`serialize-builder.ts`](https://github.com/glimmerjs/glimmer-vm/blob/3c206686cea0c2dafad98eb4c3a8dc65cc572318/packages/@glimmer/node/lib/serialize-builder.ts#L32-L142)), where Angular makes a second pass over the tree.

**Qwik made the full move.** It rendered into a domino fork until 2022-08, when [PR #861](https://github.com/QwikDev/qwik/pull/861) "feat: in-order streaming ssr render" replaced the document with an object that has one method and deleted the serializer ([`server/document.ts`](https://github.com/QwikDev/qwik/blob/1eb30fd15512a296bc5e397492ba19cb1fa90d36/packages/qwik/src/server/document.ts#L1-L35)). A container that is not `<html>` was there from that first version (`fragmentTagName`). No stated reason or measurement was found. Qwik could do it because it walks JSX, whose values are complete when a node is visited.

### 6.5 Other general DOMs

- **domino**: "Speed over Compliance. Domino is intended for _building_ pages rather than scraping them"; children are a linked list, turned into an array only when `childNodes` is read ([README](https://github.com/fgnass/domino/blob/06dfa7fe06203984cb22f839586cd353ecf5fa56/README.md)). Its benchmark against jsdom is from Node 0.5.
- **linkedom**: one flat linked list in which an element is a start and an end node; no live collections; "implement features not interesting for Server Side Rendering" is a non-goal ([README](https://github.com/WebReflection/linkedom/blob/6e2ae0ca56adc00f9e6e7d35971f22d676a454ff/README.md)). Its strength as documented is moving and removing ranges in large parsed documents, not `createElement` + `appendChild` + `setAttribute`, which is what a renderer does.
- **happy-dom**: a browser without a GUI; its speed table compares with jsdom only and gives no method ([README](https://github.com/capricorn86/happy-dom/blob/5e100dedb73111a276f75a3daff3a506e2524759/packages/happy-dom/README.md?plain=1#L31-L42)).
- **Stencil mock-doc**: a browser mock with parse5 inside. Its `fullDocument: false` option only chooses what to print; the component still renders inside a whole document ([`serialize-node.ts` L56-L80](https://github.com/stenciljs/core/blob/35281ca4c9fe6aa5341cfe2f6792d0f4e8d00d8a/src/mock-doc/serialize-node.ts#L56-L80)).
- No independent benchmark was found that includes domino together with linkedom or happy-dom, or that measures node creation rather than parsing.
- Two small public repositories run Angular's server render on a happy-dom or jsdom document in tests, with `ɵENABLE_DOM_EMULATION` off ([happy-dom](https://github.com/fwx5618177/minerva-design/blob/c5dd4321cd0e3a181af7adbc6bbfd0e47cc71ec9/packages/angular/src/testing/ssr.ts), [jsdom](https://github.com/kwongtn/rosak_firebase/blob/d28fbb3b8c44fb5ccf5f336817fa4f9258fb09df/src/testing/server-render.ts)). Neither measures anything or checks the hydration data.

## 7. Angular's own history and position

- **parse5, then domino (5.0.0, 2017).** The reason was API parity, not speed: "The DOCUMENT and nativeElement were never typed earlier and were different on the browser(DOM nodes) and the server(Parse5 nodes). With this change, platform-server also exposes a DOCUMENT and nativeElement that is closer to the client." ([commit 2f2d5f3](https://github.com/angular/angular/commit/2f2d5f35bd086abeafceabdd5ff9430221b1917f), [PR #18822](https://github.com/angular/angular/pull/18822)).
- **Server renderers removed, domino forked and bundled (16.0.0, 2023).** The browser's `DomRenderer` has run on domino since [PR #49630](https://github.com/angular/angular/pull/49630). The fork exists because upstream was "mostly no longer maintained" ([PR #49189](https://github.com/angular/angular/pull/49189)); it accepts only "bugfixes that affect SSR within Angular" ([README](https://github.com/angular/domino/blob/15dc0d0d52ab593f7d014f9f33cbd9a8afc1d28c/README.md)). Its 2026 history is about 30 commits, mostly serialization escaping and parser denial-of-service fixes ([commits](https://github.com/angular/domino/commits/15dc0d0d52ab593f7d014f9f33cbd9a8afc1d28c)). That list is the work a replacement serializer takes on.
- **Replacing it was talked about once.** Alan Agius, 2022: "Likely we will replace it with another implementation." ([#45062](https://github.com/angular/angular/issues/45062#issuecomment-1071065888)) and "Linkedom and HappyDom are two projects that I closely follow as these are also valid candidates to replace Domino" ([universal#2766](https://github.com/angular/universal/issues/2766#issuecomment-1209320557)). The jsdom-based engine Clover was dropped in 2023-02: "JSDOM is slow when having a large DOM tree. This approach will not work with … non destructive hydration." ([universal#3016](https://github.com/angular/universal/pull/3016)). Nothing since.
- **The stated direction is optional DOM emulation**, tied to exactly this topic. RFC [#56498](https://github.com/angular/angular/discussions/56498) "DOM Interaction in Angular" (2024-06-18): manual DOM manipulation "prevents Angular from implementing other highly-requested features such as _partial hydration_ and _streaming HTML responses_, as Angular is unable to know when it is safe to consider some part of the DOM complete", and "We would eventually like to move Angular toward a world where DOM emulation is an optional feature that developers explicitly choose to enable". It was put "back into the oven" on 2024-08-21 ([comment](https://github.com/angular/angular/discussions/56498#discussioncomment-10409985)), and its three prototype PRs ([#55158](https://github.com/angular/angular/pull/55158), [#55315](https://github.com/angular/angular/pull/55315), [#56544](https://github.com/angular/angular/pull/56544)) were closed unmerged. The prototype still rendered into domino; it only blocked user code from reaching the nodes.
- **`ɵENABLE_DOM_EMULATION` is a benchmark switch.** Added by [PR #57647](https://github.com/angular/angular/pull/57647) (19.0.0) to run the server render inside a real browser for profiling. It was made private on purpose: "It could be misinterpreted by some users, who might assume that disabling Domino in favor of an alternative DOM emulation is supported." ([review comment](https://github.com/angular/angular/pull/57647#discussion_r1754772225)). Off, it uses `window.document` and `documentElement.outerHTML` ([`platform_state.ts` L39-L56](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/packages/platform-server/src/platform_state.ts#L39-L56)).
- **Angular's own benchmark** (a table of 10000 rows, 1000 renders): `renderApplication` 86.4 ms, of which `bootstrap` 49.3 %, and inside the rest `prepareForHydration` 17.1 % and `renderToString` 10.3 % ([README](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/modules/ssr-benchmarks/README.md)). Node creation is inside `bootstrap` and not shown on its own. The shares for annotating and serializing are of the same order as §3.3's (19 % each for 200 cards).
- **Fragment hydration: one draft.** [PR #67830](https://github.com/angular/angular/pull/67830) was opened as a draft on 2026-03-24, got no review, and was closed by its author on 2026-04-10 without a comment. Its `renderApplicationParts()` was a copy of `renderApplication` that returned `head.innerHTML` and `body.innerHTML` of the same whole-document render. Its `withHydrationBoundary()` scoped the marker check and two `@defer` searches, not hydration itself. Issue [#67785](https://github.com/angular/angular/issues/67785) is open in Backlog; the guidance is that the marker "is an implementation detail … there are no plans to change it at this moment" ([comment](https://github.com/angular/angular/issues/67785#issuecomment-4159748974)). What shipped from the thread is `ApplicationRef.bootstrap` with `hostElement` (22.0.0), which §5 uses.
- **A lighter way to render one component existed and was removed.** Ivy's `renderComponent` went in 14.1.0: "the path towards it being a supported production API was not clear" ([commit 8d2e5e6](https://github.com/angular/angular/commit/8d2e5e6c4f5dd8ff435152f4a3ce94d7197255aa)). `createComponent` and `createApplication` replaced it in 14.2.0, and they are what §3 is built on.
- **Streaming left the roadmap.** The card "Exploration of streamed server-side rendering" was on angular.dev from 2023-11 and was removed on 2026-02-23 ([commit 53c1a1c](https://github.com/angular/angular/commit/53c1a1cee70753fc61fe0f7e115929e653fd5b82)). On islands, from the incremental hydration RFC: "Q: Islands? We're thinking about them." ([#57664](https://github.com/angular/angular/discussions/57664)).
- Every server render path in Angular's own repositories renders a whole document: `@angular/ssr` passes the index document as a string and calls `ɵrenderInternal` ([`ng.ts`](https://github.com/angular/angular-cli/blob/8d2eee895e241c5d0230f5682dc353b1554371a1/packages/angular/ssr/src/utils/ng.ts#L79-L217)), and so do the app shell and prerender builders.

So there is no upstream work to wait for, and nothing upstream that this direction would collide with. The risk is the usual one for this library: private API and internal layouts that can change between versions.

## 8. What is proven, piece by piece

| Piece                       | "Works on a whole document" today because                                                                                             | Shown here                                                                                                                                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Renderer**                | `DomRenderer` creates nodes through the document                                                                                      | It needs a node factory and nothing else. It builds under a root that is not a document (§6.3). It is also the seam for skipping work: a factory can answer per component (§5)                                      |
| **Server rendering**        | `renderApplication` parses a document, bootstraps a root found by selector, and serializes the document                               | A component on a host element, annotated and serialized alone, with the same output (§3). Platform and application per fragment cost under 0.1 ms                                                                   |
| **Hydration, server side**  | `prepareForHydration` is called once for the application and the document                                                             | The annotator works per view. It needs the views, an injector with a `TransferState`, and connected nodes (§2.1, §3.2)                                                                                              |
| **Hydration, browser side** | Marker, state script and event contract are looked up in the document once                                                            | A component finds its data through its own injector, so a late fragment hydrates in the running application with a child injector (§4). Template ids need to be stable across processes (§4.3)                      |
| **Router, server side**     | An outlet creates its component inside its parent's view, so parents come first                                                       | Route-level context survives without layout components; component-level context needs them constructed but not built (§5)                                                                                           |
| **Router, browser side**    | `RouterOutlet.activateWith` calls `location.createComponent(component, …)`, which makes a new host element (`_router-chunk.mjs:1578`) | **Not built.** `viewContainerRef.insert()` of a component hydrated on an existing host works (§4, `join-outlet`), and `RouterOutletContract` is public, so an outlet that takes fetched markup is possible on paper |
| **Server DOM**              | domino is bundled and assumed                                                                                                         | Angular's own use is 40 to 81 members; a purpose-built tree gives the same bytes about three times faster for a simple widget (§6)                                                                                  |

## 9. What this means for Angular fragments (my analysis)

Everything in this section and the next is my reading.

- **The unit is a component on a host element**, not a document and not a `@defer` block. `renderFragment(component, { inputs, url })` returning `{ markup, state, styles, events }` is the whole server contract, and §3 shows it holds. It is the Nuxt island envelope ([prior-art.md](./prior-art.md#nuxt)) arrived at from Angular's side.
- **The fragment joins the running application.** `join` gives one DI tree and one change detection, where Analog's islands and Nuxt's islands each pay for a second app or a split context. Angular can do this because hydration data is looked up by injector.
- **What a fragment may depend on has to be a stated rule**, as it is in Next.js and Nuxt. Angular has a better position than either: route-level providers survive for free, and `parents, no DOM` keeps even component-level providers at a small cost. The honest default is probably `parents, no DOM` for routed fragments (same output as a full render, so a full render stays a valid fallback) and explicit inputs for widgets.
- **Guards and data in layouts** deserve the warning Next.js and SvelteKit give. With `parents, no DOM` they still run, which is safe and is also work that is not saved.
- **The head is outside the fragment.** Styles come back as their own field. Title and meta are route-level in Angular and need a field of their own, the lesson turbo-rails and Unpoly learned.
- **The DOM is a separate project** with a clear payoff and a clear risk. The payoff is roughly a third of the render time on markup-heavy output, for fragments and whole pages alike. The risk is everything outside Angular's own 81 members: user code on `nativeElement`, third-party components, and HTML escaping, where domino took some thirty fixes this year. A fragment render is the safest place to introduce it, because a component can be declared fragment-safe one at a time and a whole-page render on domino stays the fallback.
- **A string renderer is not worth pursuing from outside.** It needs Angular's compiler or a buffering scheme that is a tree in all but name. The team's own RFC points the same way and stalled.
- **Relation to what the library does now.** [`streaming-angular-renderer.ts`](../../packages/core/src/server/streaming-angular-renderer.ts) renders a whole application into a whole document and cuts `@defer` blocks out of it as they resolve, re-annotating the application on each flush. That is "render everything, cut" at block level, and it is right for a first response, where the page is needed anyway. A fragment endpoint is a different entry point that shares the client half: both end in "markup plus hydration data arrives late and is claimed by the running application".

## 10. Options and an order (my analysis)

1. **Fragment endpoint for a component, on today's Angular.** §3's `host` render behind an HTTP handler, §4's `join` in the browser, stable template ids on both. Everything in it has run in a browser. Open design points: how inputs travel and are trusted (Astro encrypts props, Nuxt validates the island path; [prior-art.md](./prior-art.md)), the HTTP transfer cache, and incremental hydration inside a fragment.
2. **Propose deterministic template ids upstream.** Small, self-contained, and useful to anyone who stores or composes server output. Until then, the naming walk.
3. **Routed fragments.** Server: `parents, no DOM`, with `no layouts` as an opt-in for pages that declare they need nothing from layout components. Browser: an outlet (a `RouterOutletContract` implementation) that takes the fetched host instead of creating one. This is the largest unbuilt piece and the next thing to spike.
4. **A purpose-built server tree for fragment renders.** After 1 and 3, because it changes no contract and can be adopted per component. Start from the measured surface (§6.1), take simple-dom's raw-HTML node for `[innerHTML]`, and decide early what user code on `nativeElement` gets.
5. **Not now:** a string renderer; a shared long-lived application for fragments; anything that depends on `ɵENABLE_DOM_EMULATION`.

## Not verified / open

- **Not built:** the browser-side outlet for a routed fragment. `join-outlet` shows the insertion works, not the router integration (navigation state, `ActivatedRoute`, deactivation, reuse).
- **Not tested:** incremental hydration (`@defer (hydrate …)`) inside a joined fragment; event replay for a click that lands on a fragment before it is hydrated (the fragment's `jsaction` attributes are in the markup and its event types are returned, but nothing registers them); the HTTP transfer cache for a fragment's requests; cleanup of dehydrated views a fragment leaves unclaimed; a fragment with i18n blocks; `ViewEncapsulation.ShadowDom`.
- **Production mode with mismatched template ids** was read from the code, not run. Dev mode was run.
- **Stable template ids** were tested with JIT-compiled components in one bundle. That `ɵcmp.id` is the same in an AOT server bundle and the browser bundle is how component views already hydrate, but it was not run here. Two components with equal ids would collide; Angular warns about such ids in dev mode.
- **The mini DOM** covers the widget only. It was not run against the kitchen-sink page, the movies app or any third-party component. Its serializer has had no security review.
- **`parents, no DOM`** was run on one route tree with one layout. Layouts that read `nativeElement`, use host directives with DOM access, or project content were not tried. It relies on the order in which Angular asks for renderers.
- **Timings** are from one machine under load, JIT-compiled components, medians of 200. Ratios held across reruns; absolute values did not.
- **Concurrency** in the `shared` way (two fragment renders at once in one application) was not tested, which is one reason it is not recommended.
- **DOM surface** was measured on the spike's components. A real application was not measured.
- **Qwik:** why it left the DOM and what it gained. PR #861 has no description and the release note is its title.
- **simple-dom:** no speed figure exists. **Stencil:** why it wrote mock-doc is not stated.
- **Vue 3:** no primary figure for the SSR compiler's speedup; 2~8x is Vue 2.4's.
- **Angular:** why domino was chosen over jsdom in 2017; why PR #67830 was closed; the post "Angular and Wiz Are Better Together" could not be fetched; conference talks were not searched. Issues #70873, #70926 and #71603 were read by title only.
- **Next.js:** the client code that builds `next-router-state-tree` was not read. **Nuxt:** the docs say route middleware does not run for islands, the router plugin source runs it for server pages; not run. **Fresh, Livewire:** "renders the full page" rests on the client sending no fragment signal.
- **React** rendering a root that is not a document is handled in Fizz's source ([`ReactFizzConfigDOM.js` L5682-L5795](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/server/ReactFizzConfigDOM.js#L5682-L5795)); the documentation says the root should be the whole document.
- Absence claims ("nothing found", "no work in progress") mean keyword searches of the named repositories returned nothing relevant on 2026-12-13.

## Running the spike

Plain `.mjs` files, JIT-compiled, Angular resolved from the workspace's own `node_modules`. Nothing is built or installed, and nothing in `packages/` or `apps/` is touched.

```sh
cd docs/partial-html-updates/spike
node link-deps.mjs                      # once: symlinks @angular/* and esbuild into ./node_modules

node fragment-render.mjs                # §3   WIDGET=200 RUNS=200 for the larger widget
node app-start.mjs                      # §3.3
node route-fragment.mjs                 # §5
node dom-surface.mjs                    # §6.1 --fragment, --kitchen, --plain
node other-dom.mjs                      # §6.2 WIDGET=200 RUNS=200
node renderer-trace.mjs                 # §6.4

node serve.mjs &                        # §4   http://localhost:4320
PORT=4321 node serve.mjs --decoy &      #      a second process with other template ids
node browser-check.mjs                  #      needs Google Chrome; CHROME=/path to override
# and again with STABLE_IDS=1 on both servers for §4.3
```

| File                                                                                                                                                           | What it is                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [`app.mjs`](./spike/app.mjs)                                                                                                                                   | The widget, the page around it, and a kitchen-sink component with one of every template feature |
| [`fragment-render.mjs`](./spike/fragment-render.mjs)                                                                                                           | §3: five ways to get the widget's markup, compared and timed                                    |
| [`render-fragment.server.mjs`](./spike/render-fragment.server.mjs)                                                                                             | The `host` way as one function                                                                  |
| [`template-ids.server.mjs`](./spike/template-ids.server.mjs)                                                                                                   | §4.3: names templates the same way in every process                                             |
| [`host-app.mjs`](./spike/host-app.mjs), [`client.mjs`](./spike/client.mjs), [`serve.mjs`](./spike/serve.mjs), [`browser-check.mjs`](./spike/browser-check.mjs) | §4: the page, the five ways to take a fragment in, the server, the Chrome harness               |
| [`routed-app.mjs`](./spike/routed-app.mjs), [`route-fragment.mjs`](./spike/route-fragment.mjs)                                                                 | §5: a route tree with route-level and component-level context, rendered four ways               |
| [`dom-surface.mjs`](./spike/dom-surface.mjs)                                                                                                                   | §6.1: counts the DOM members Angular uses                                                       |
| [`mini-dom.mjs`](./spike/mini-dom.mjs), [`other-dom.mjs`](./spike/other-dom.mjs)                                                                               | §6.2: a minimal DOM, and the widget rendered into it, into domino and into nothing              |
| [`renderer-trace.mjs`](./spike/renderer-trace.mjs)                                                                                                             | §6.4: the order of `Renderer2` calls for one card                                               |
| [`app-start.mjs`](./spike/app-start.mjs)                                                                                                                       | §3.3: what a platform and an application cost                                                   |

## Sources

**Angular, installed 22.3.0-rc.0** (`node_modules/@angular/*/fesm2022`): `platform-server.mjs`, `_server-chunk.mjs`, `core.mjs`, `_debug_node-chunk.mjs`, `_pending_tasks-chunk.mjs`, `_dom_renderer-chunk.mjs`, `_router-chunk.mjs`, at the lines cited.

**Angular, GitHub** (`angular/angular` at [5dd2c45](https://github.com/angular/angular/tree/5dd2c450a1caaaadb11ccdb9b323b3f152883375), `angular/angular-cli` at [8d2eee8](https://github.com/angular/angular-cli/tree/8d2eee895e241c5d0230f5682dc353b1554371a1), `angular/domino` at [15dc0d0](https://github.com/angular/domino/tree/15dc0d0d52ab593f7d014f9f33cbd9a8afc1d28c)):

- Server DOM history: [PR #18822](https://github.com/angular/angular/pull/18822), [issue #14638](https://github.com/angular/angular/issues/14638), [PR #49189](https://github.com/angular/angular/pull/49189), [PR #49229](https://github.com/angular/angular/pull/49229), [PR #49630](https://github.com/angular/angular/pull/49630), [issue #45062](https://github.com/angular/angular/issues/45062), [universal#2766](https://github.com/angular/universal/issues/2766), [universal#3016](https://github.com/angular/universal/pull/3016)
- DOM emulation: [RFC #56498](https://github.com/angular/angular/discussions/56498), [PR #55158](https://github.com/angular/angular/pull/55158), [PR #55315](https://github.com/angular/angular/pull/55315), [PR #56544](https://github.com/angular/angular/pull/56544), [PR #57647](https://github.com/angular/angular/pull/57647), [`modules/ssr-benchmarks`](https://github.com/angular/angular/blob/5dd2c450a1caaaadb11ccdb9b323b3f152883375/modules/ssr-benchmarks/README.md), [PR #47032 commit](https://github.com/angular/angular/commit/2b4d7f6733e10e45e3ca8a448307bbc2834fc4a1)
- Fragments, islands, streaming: [PR #67830](https://github.com/angular/angular/pull/67830), [issue #67785](https://github.com/angular/angular/issues/67785), [RFC #57664](https://github.com/angular/angular/discussions/57664), [RFC #50716](https://github.com/angular/angular/discussions/50716), [roadmap change 53c1a1c](https://github.com/angular/angular/commit/53c1a1cee70753fc61fe0f7e115929e653fd5b82), [`renderComponent` removal 8d2e5e6](https://github.com/angular/angular/commit/8d2e5e6c4f5dd8ff435152f4a3ce94d7197255aa)

**Server DOMs:** [simple-dom](https://github.com/ember-fastboot/simple-dom/tree/cddb3a56a5abb6c0b7dfb6c7bbecc04a63375442), [ember-cli-fastboot](https://github.com/ember-fastboot/ember-cli-fastboot/tree/2b84d49544373f0de1505f136d058afefc23a554), [glimmer-vm](https://github.com/glimmerjs/glimmer-vm/tree/3c206686cea0c2dafad98eb4c3a8dc65cc572318), [Stencil mock-doc](https://github.com/stenciljs/core/tree/35281ca4c9fe6aa5341cfe2f6792d0f4e8d00d8a/src/mock-doc), [domino](https://github.com/fgnass/domino/blob/06dfa7fe06203984cb22f839586cd353ecf5fa56/README.md), [dombench](https://github.com/fgnass/dombench/blob/9a34baabf590e018a184c42a68db11d6796b2d2b/README.md), [linkedom](https://github.com/WebReflection/linkedom/blob/6e2ae0ca56adc00f9e6e7d35971f22d676a454ff/README.md), [happy-dom](https://github.com/capricorn86/happy-dom/blob/5e100dedb73111a276f75a3daff3a506e2524759/packages/happy-dom/README.md), [undom](https://github.com/developit/undom/blob/6b9c70bff1b77059253192ec84ffc7939bf7d722/README.md), [Lit ssr-dom-shim](https://github.com/lit/lit/blob/b17fb14470c69a68205c10b69451883da07f4dde/packages/labs/ssr-dom-shim/README.md)

**DOM-less renderers:** [Vue `compiler-ssr`](https://github.com/vuejs/core/tree/c38f697f17840716c2ce6cdaba26ed7853b1c1e3/packages/compiler-ssr), [Vue `server-renderer`](https://github.com/vuejs/core/blob/c38f697f17840716c2ce6cdaba26ed7853b1c1e3/packages/server-renderer/src/render.ts#L162-L233), [Vue 2.4.0 release](https://github.com/vuejs/vue/releases/tag/v2.4.0), [Svelte server renderer](https://github.com/sveltejs/svelte/blob/1850784b291ccca1dd7b45c17c3fb433477e5ed8/packages/svelte/src/internal/server/renderer.js#L108-L115), [Solid `dom-expressions`](https://github.com/ryansolid/dom-expressions/blob/c80c6289b7945505e98b62bcae0a90414bb0770e/packages/babel-plugin-jsx-dom-expressions/README.md?plain=1#L87-L92), [React Fizz](https://github.com/facebook/react/blob/bd1b10d8245dafb4aa78bd459ea546464fd0faa0/packages/react-dom-bindings/src/server/ReactFizzConfigDOM.js#L5682-L5795), [preact-render-to-string](https://github.com/preactjs/preact-render-to-string/blob/8db784e102fc79fe115f2fba37308bca08f41fb1/src/index.js#L352-L363), [Marko](https://github.com/marko-js/website/blob/9ffc178092ba3a0fc476514269f793aed080dc1b/docs/explanation/why-is-marko-fast.md), [Lit SSR](https://github.com/lit/lit/blob/b17fb14470c69a68205c10b69451883da07f4dde/packages/labs/ssr/README.md), [Qwik PR #861](https://github.com/QwikDev/qwik/pull/861), [Qwik v2 `ssr-container.ts`](https://github.com/QwikDev/qwik/blob/54b62f2c1b50d91f530a6de851b37d799d9302f4/packages/qwik/src/server/ssr-container.ts), [Qwik PR #7900](https://github.com/QwikDev/qwik/pull/7900)

**Rendering less than a page:** [Next.js](https://github.com/vercel/next.js/tree/8d7b6a4c80f626330aa5e47e128296b6db11efc4) (`app-render.tsx`, `walk-tree-with-flight-router-state.tsx`, `layout.mdx`, `authentication.mdx`), [React Router](https://github.com/remix-run/react-router/tree/954972db6b9c329b705e49d0f178470383a45cdf) (`single-fetch.ts`, `server.rsc.ts`), [Nuxt](https://github.com/nuxt/nuxt/tree/769ef2383d1aa97987ed361455a743f1e6f72931) (`nuxt-root.vue`, `island-renderer.ts`, `router.ts`), [Fresh](https://github.com/denoland/fresh/tree/86d6cdeb331a719cf8b1c85bf5e43c8ffa889b3b), [turbo-rails](https://github.com/hotwired/turbo-rails/tree/29b0bc0b89ac48912744e39ebdde61712814bed7), [Unpoly](https://github.com/unpoly/unpoly/tree/4d9946ddaa86830254f964f1cb0d4d1e5b2c8441), [Astro](https://github.com/withastro/astro/tree/131575e703d4a4b911e569453babbde7529533a9), [SvelteKit](https://github.com/sveltejs/kit/tree/7fc7ee18c372d10488760a63f760c02a056da574), [Laravel](https://github.com/laravel/framework/tree/a88bd96f84806f635c9838da4237c4e5550d6d53)
