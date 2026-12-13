# Web fragments, from its authors: notes on Ryan Carniato's stream (2025-10-24)

> **Research, 2026-12-13.** Notes on the web fragments chapter (1:24:08–3:50:35)
> of [Ryan Carniato's live stream "Web Fragments: Micro-Frontends Done
> Right?"](https://www.youtube.com/live/sneufVyPfiY), in which Igor Minar
> (Cloudflare, the project's author) and Natalia Venditto (Microsoft, a
> contributor) present and demo [web-fragments](https://github.com/web-fragments/web-fragments),
> with Tanner Linsley (TanStack) until 3:03:20. The full, checked transcript is
> [web-fragments-stream-transcript.md](./web-fragments-stream-transcript.md);
> every timestamp below links to that moment in the video. What the speakers
> said is reported as said; where it can be checked, it was checked against the
> web-fragments source at [`66c4a2d`](https://github.com/web-fragments/web-fragments/tree/66c4a2de3e47b30fff41af16eabfacac04cc358c)
> (2026-12-12, the commit [prior-art.md](./prior-art.md#cloudflare-web-fragments)
> read) and at the `web-fragments@0.8.0` tag [`f43a826`](https://github.com/web-fragments/web-fragments/tree/f43a82629645ae10afcbc2f3dfe4d4274d913754)
> (2025-10-13, the release current on the day of the stream). The last section
> is my analysis and is marked as such.

## Summary

- **What it is, in its authors' words.** Micro-frontends plus virtualization:
  each fragment is an independently built and deployed SSR app, and in the
  browser it believes it owns the page. CSS and DOM are isolated by a
  (declarative) shadow root; JavaScript runs in a hidden same-origin iframe
  whose DOM APIs are monkey-patched to act on that shadow root. Igor's analogy
  is Docker: "microservices became micro-frontends, and we kind of didn't
  figure out how to do virtualization" ([1:50:00](https://www.youtube.com/watch?v=sneufVyPfiY&t=6600s)).
- **Its purpose is migration, not composition for its own sake.** The driving
  case is replacing dash.cloudflare.com, an eight-year-old React SPA, a piece at
  a time ([1:42:40](https://www.youtube.com/watch?v=sneufVyPfiY&t=6160s),
  [2:37:43](https://www.youtube.com/watch?v=sneufVyPfiY&t=9463s)). Igor on
  making an existing React or Angular SPA render on the server: "Yeah, forget
  it" ([1:44:08](https://www.youtube.com/watch?v=sneufVyPfiY&t=6248s)).
- **Shared:** origin, DOM, `location` and history, cookies and storage. **Not
  shared:** JavaScript realms and framework state. The advice is to share as
  little client state as possible, so each fragment can still be developed and
  tested alone ([2:06:58](https://www.youtube.com/watch?v=sneufVyPfiY&t=7618s),
  [2:08:30](https://www.youtube.com/watch?v=sneufVyPfiY&t=7710s)).
- **Server half: a gateway.** A middleware in front of the legacy app routes by
  URL pattern to each fragment's endpoint, and on a hard navigation "pierces"
  the fragment's streamed HTML into the shell response, so it renders and is
  interactive before the client-side shell exists ("inside out",
  [2:00:44](https://www.youtube.com/watch?v=sneufVyPfiY&t=7244s),
  [2:03:09](https://www.youtube.com/watch?v=sneufVyPfiY&t=7389s)).
- **Client half on soft navigation:** `fetch` the fragment's HTML and stream it
  into the shadow root through Dylan Piercey's `writable-dom`, keeping every
  script inert in the page and running a copy in the iframe
  ([2:59:06](https://www.youtube.com/watch?v=sneufVyPfiY&t=10746s),
  [3:08:04](https://www.youtube.com/watch?v=sneufVyPfiY&t=11284s)). "Anything in
  web fragments is fully streaming enabled"
  ([3:09:04](https://www.youtube.com/watch?v=sneufVyPfiY&t=11344s)).
- **Out-of-order streaming across fragments was an idea, not code:** multiplex
  several fragments' streams over one response, park late chunks in a
  `<template>` and move them into place on the client
  ([3:19:23](https://www.youtube.com/watch?v=sneufVyPfiY&t=11963s)–[3:24:41](https://www.youtube.com/watch?v=sneufVyPfiY&t=12281s)).
  The source still has none of it.
- **What they want from the platform:** a `moveBefore()` that does not
  re-evaluate stylesheets, scoped custom element registries, something like
  ShadowRealm so reframing is not load-bearing monkey-patching, and
  `writable-dom` as a native API ([2:41:40](https://www.youtube.com/watch?v=sneufVyPfiY&t=9700s),
  [3:33:07](https://www.youtube.com/watch?v=sneufVyPfiY&t=12787s)–[3:35:43](https://www.youtube.com/watch?v=sneufVyPfiY&t=12943s)).
  The last one has since arrived in another form: see the analysis below.

## 1. Who and why

- Igor started web fragments in 2021, before joining Cloudflare; research blog
  posts around 2022 "got almost zero response"; it became his full-time work in
  summer 2024 when Cloudflare started using it
  ([1:29:55](https://www.youtube.com/watch?v=sneufVyPfiY&t=5395s),
  [1:38:59](https://www.youtube.com/watch?v=sneufVyPfiY&t=5939s),
  [2:37:43](https://www.youtube.com/watch?v=sneufVyPfiY&t=9463s)).
- It is open source and "totally vendor agnostic" on purpose, so Cloudflare does
  not end up "on a tech island"
  ([1:28:27](https://www.youtube.com/watch?v=sneufVyPfiY&t=5307s),
  [1:39:40](https://www.youtube.com/watch?v=sneufVyPfiY&t=5980s)). Cloudflare
  ran Remix, moved to React Router 7, and uses Qwik experimentally
  ([1:32:24](https://www.youtube.com/watch?v=sneufVyPfiY&t=5544s)).
- Natalia's case: an enterprise platform with over a thousand localized sites
  and a component library rebranded per vertical, and Module Federation's need
  for "very, very good governance"
  ([1:33:21](https://www.youtube.com/watch?v=sneufVyPfiY&t=5601s),
  [1:35:10](https://www.youtube.com/watch?v=sneufVyPfiY&t=5710s)).
- Igor frames it as correcting the SPA turn he helped start with Miško and
  AngularJS: keep client interactivity, get the server back
  ([1:40:48](https://www.youtube.com/watch?v=sneufVyPfiY&t=6048s)). Big-bang
  rewrites of mission-critical apps "no longer are possible"
  ([1:42:40](https://www.youtube.com/watch?v=sneufVyPfiY&t=6160s)). The scale
  that motivates it: Google Cloud Console, "two and a half thousand 30-day
  actives, contributors" ([1:52:44](https://www.youtube.com/watch?v=sneufVyPfiY&t=6764s)).
- Ryan's frame: web components, islands and micro-frontends all isolate parts
  of a page, from least to most isolating in that order
  ([1:44:23](https://www.youtube.com/watch?v=sneufVyPfiY&t=6263s)). At eBay,
  Marko had to build its own server-first solution because Module Federation was
  client-side and its server part was not freely available
  ([1:24:03](https://www.youtube.com/watch?v=sneufVyPfiY&t=5043s)).

## 2. The demos

- **E-commerce migration demo** ([1:55:24](https://www.youtube.com/watch?v=sneufVyPfiY&t=6924s)):
  a client-rendered React SPA shell (now behind Express, because the gateway is
  middleware) with the catalog rebuilt as vanilla Nuxt and the cart as Qwik, on
  different hosts (shell on Azure, fragments on Cloudflare). Three routers run at
  once: the shell's and one per fragment, all on the same `location`
  ([2:08:30](https://www.youtube.com/watch?v=sneufVyPfiY&t=7710s)). Code: Natalia's
  [anfibiacreativa/web-fragments-react-migration-path @ 656d66c](https://github.com/anfibiacreativa/web-fragments-react-migration-path/tree/656d66c7c2b44787d22028fc090789046a44afd2),
  shared at [3:44:13](https://www.youtube.com/watch?v=sneufVyPfiY&t=13453s).
- **Adding a fragment** ([2:16:32](https://www.youtube.com/watch?v=sneufVyPfiY&t=8192s)–[2:20:26](https://www.youtube.com/watch?v=sneufVyPfiY&t=8426s)):
  a `<web-fragment>` element with an id and `src` in the host template, plus a
  gateway registration with the three parts Igor calls crucial: id, route
  patterns, endpoint. The added fragment is a button whose modal covers the
  whole viewport, which an iframe cannot do
  ([2:15:10](https://www.youtube.com/watch?v=sneufVyPfiY&t=8110s)).
- **DevTools tour of the illusion** ([2:22:51](https://www.youtube.com/watch?v=sneufVyPfiY&t=8571s)–[2:34:12](https://www.youtube.com/watch?v=sneufVyPfiY&t=9252s)):
  `<web-fragment>` → shadow root → `<web-fragment-host>` → shadow root →
  `wf-html`, `wf-body`… (prefixed because a document can hold one `<html>`),
  yet `tagName` says `HTML` and `querySelectorAll('html')` finds it. A
  `window.__NUXT__` assignment in the page's script is not visible in the main
  window, only in the fragment's hidden iframe context. `document.body` in the
  iframe returns the fragment's root element; `appendChild` lands in the shadow
  root. Event capture and bubbling behave as when standalone
  ([2:30:54](https://www.youtube.com/watch?v=sneufVyPfiY&t=9054s)).
- **Cloudflare dashboard in production** ([2:37:43](https://www.youtube.com/watch?v=sneufVyPfiY&t=9463s)–[2:42:07](https://www.youtube.com/watch?v=sneufVyPfiY&t=9727s)):
  the user-preferences page is a fragment. On reload it shows before the SPA has
  started, held in place by temporary stylesheets, then is moved into the SPA's
  tree with its state (selection, typed input) captured and restored around the
  move.
- **Two whole SPAs in one window** ([2:43:29](https://www.youtube.com/watch?v=sneufVyPfiY&t=9809s)–[2:47:19](https://www.youtube.com/watch?v=sneufVyPfiY&t=10039s),
  [3:36:50](https://www.youtube.com/watch?v=sneufVyPfiY&t=13010s)): the
  300-route Zero Trust dashboard, stripped of its chrome, nested in the main
  dashboard; and the main dashboard nested in itself, as the first step to
  replacing its shell with a new server-rendered one. The two race to render on
  reload; whether to let apps order that is open
  ([2:44:25](https://www.youtube.com/watch?v=sneufVyPfiY&t=9865s)). Ryan compares
  it to React's SuspenseList ([2:45:35](https://www.youtube.com/watch?v=sneufVyPfiY&t=9935s)).
- **Overhead**: Ryan's Solid Sierpinski-triangle demo, built to saturate the CPU,
  running as a fragment
  ([web-fragments/solid-sierpinski-triangle-fragment @ f2224f8](https://github.com/web-fragments/solid-sierpinski-triangle-fragment/tree/f2224f8cb8bc5a419e2138fb80eeb237d6f9b478)),
  showed nothing statistically significant in the profiler ([2:52:45](https://www.youtube.com/watch?v=sneufVyPfiY&t=10365s)–[2:54:17](https://www.youtube.com/watch?v=sneufVyPfiY&t=10457s)).
  Measured on stage, not published.

## 3. Mechanisms, and what the source says

| Claim on the stream                                                                                                                                                                                    | Where                                                                                                                                                                                             | What the source shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| On a hard navigation the gateway makes every script in the pierced fragment inert, storing its original type in an attribute                                                                           | [3:03:24](https://www.youtube.com/watch?v=sneufVyPfiY&t=11004s)                                                                                                                                   | **Matches.** `neutralizeScriptAndLinkTags()` sets `type="inert"` and `data-script-type`, and renames script preloads to `rel="inert-…"`, with `HTMLRewriter` ([web.ts L807-L832](https://github.com/web-fragments/web-fragments/blob/66c4a2de3e47b30fff41af16eabfacac04cc358c/packages/web-fragments/src/gateway/middleware/web.ts#L807-L832))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Client-side, a script is first executed empty, then given its `src`, so it sits in the DOM "already executed"                                                                                          | [2:55:27](https://www.youtube.com/watch?v=sneufVyPfiY&t=10527s)–[2:57:06](https://www.youtube.com/watch?v=sneufVyPfiY&t=10626s)                                                                   | **Not what the code does**, at 0.8.0 or now. A script is inserted with `type="inert"`, its type is restored after insertion, and a clone runs in the iframe ([0.8.0 script-execution.ts L19-L32](https://github.com/web-fragments/web-fragments/blob/f43a82629645ae10afcbc2f3dfe4d4274d913754/packages/web-fragments/src/elements/reframed/script-execution.ts#L19-L32); now [L378-L412](https://github.com/web-fragments/web-fragments/blob/66c4a2de3e47b30fff41af16eabfacac04cc358c/packages/web-fragments/src/elements/reframed/script-execution.ts#L378-L412) and [L513-L530](https://github.com/web-fragments/web-fragments/blob/66c4a2de3e47b30fff41af16eabfacac04cc358c/packages/web-fragments/src/elements/reframed/script-execution.ts#L513-L530)). Re-running is prevented by a `WeakSet`, `alreadyExecutedScriptsAndLinks`. Which spec rule keeps the restored script from running in the page was not checked |
| The iframe is requested at the fragment's URL; the gateway tells it apart by `Sec-Fetch-Dest: iframe` and answers with minimal HTML, so the iframe's `location` matches the page and it is same-origin | [3:05:41](https://www.youtube.com/watch?v=sneufVyPfiY&t=11141s)–[3:07:21](https://www.youtube.com/watch?v=sneufVyPfiY&t=11241s)                                                                   | **Matches.** `requestType === 'iframe'` returns `<!doctype html><title>Web Fragments: reframed</title>` with `Vary: sec-fetch-dest` and a one-hour cache ([web.ts L81-L105](https://github.com/web-fragments/web-fragments/blob/66c4a2de3e47b30fff41af16eabfacac04cc358c/packages/web-fragments/src/gateway/middleware/web.ts#L81-L105); [request-type.ts L1-L11](https://github.com/web-fragments/web-fragments/blob/66c4a2de3e47b30fff41af16eabfacac04cc358c/packages/web-fragments/src/gateway/request-type.ts#L1-L11))                                                                                                                                                                                                                                                                                                                                                                                                |
| `window.location` cannot be patched, so the two locations are kept in sync by replaying history operations both ways                                                                                   | [2:36:26](https://www.youtube.com/watch?v=sneufVyPfiY&t=9386s)                                                                                                                                    | **Matches.** History methods are intercepted and replayed in the main window; `popstate` listeners are forwarded ([main-patches.ts L196-L212](https://github.com/web-fragments/web-fragments/blob/66c4a2de3e47b30fff41af16eabfacac04cc358c/packages/web-fragments/src/elements/reframed/main-patches.ts#L196-L212))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `document.currentScript` is patched to return the inert script in the page                                                                                                                             | [3:12:58](https://www.youtube.com/watch?v=sneufVyPfiY&t=11578s), [3:13:11](https://www.youtube.com/watch?v=sneufVyPfiY&t=11591s)                                                                  | **Patched** ([iframe-patches.ts L305](https://github.com/web-fragments/web-fragments/blob/66c4a2de3e47b30fff41af16eabfacac04cc358c/packages/web-fragments/src/elements/reframed/iframe-patches.ts#L305), [L333](https://github.com/web-fragments/web-fragments/blob/66c4a2de3e47b30fff41af16eabfacac04cc358c/packages/web-fragments/src/elements/reframed/iframe-patches.ts#L333)); which element it returns was not checked                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Since 0.8, released "a few weeks ago", each fragment can have its own CSP, covering script execution only; the host's CSP covers the shared DOM (images, fonts)                                        | [3:17:37](https://www.youtube.com/watch?v=sneufVyPfiY&t=11857s)                                                                                                                                   | **Matches.** 0.8.0 (2025-10-13, eleven days before the stream) added `FragmentConfig#iframeHeaders` for this, with the same caveat in its changelog ([CHANGELOG L43-L61](https://github.com/web-fragments/web-fragments/blob/66c4a2de3e47b30fff41af16eabfacac04cc358c/packages/web-fragments/CHANGELOG.md#L43-L61), [#230](https://github.com/web-fragments/web-fragments/pull/230))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| The soft-navigation path streams through `writable-dom`, and rewrites stream through `HTMLRewriter`                                                                                                    | [2:59:06](https://www.youtube.com/watch?v=sneufVyPfiY&t=10746s), [3:09:04](https://www.youtube.com/watch?v=sneufVyPfiY&t=11344s)                                                                  | **Matches.** Dependencies `writable-dom ^1.0.7` and `htmlrewriter` (aliased to `wf-htmlrewriter`) in the package's `package.json`; `reframed()` streams the body through `writable-dom` (as [prior-art.md](./prior-art.md#cloudflare-web-fragments) records)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Pre-piercing styles position a pierced fragment before the shell has rendered                                                                                                                          | [2:19:04](https://www.youtube.com/watch?v=sneufVyPfiY&t=8344s)                                                                                                                                    | **Matches, renamed.** The gateway option is now `piercingStyles`; `prePiercingStyles` logs a deprecation warning ([fragment-gateway.ts L17-L25](https://github.com/web-fragments/web-fragments/blob/66c4a2de3e47b30fff41af16eabfacac04cc358c/packages/web-fragments/src/gateway/fragment-gateway.ts#L17-L25))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| State between fragments is shared over `BroadcastChannel`, "implemented in userland", with a library PR open "for a while"; signals-based shared state is the next step                                | [2:04:30](https://www.youtube.com/watch?v=sneufVyPfiY&t=7470s)–[2:05:31](https://www.youtube.com/watch?v=sneufVyPfiY&t=7531s), [2:11:31](https://www.youtube.com/watch?v=sneufVyPfiY&t=7891s)     | **No state API in the library.** [#96](https://github.com/web-fragments/web-fragments/pull/96) "feat: draft broadcast channel API", opened 2025-01-03, was closed unmerged on 2026-12-09. No signals PR found. Igor's Angular-signals-across-two-fragments demo with Paweł Kozłowski ([2:11:31](https://www.youtube.com/watch?v=sneufVyPfiY&t=7891s)) was not found                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 1.0 by the end of the year; WebSockets a must-have for 1.0; out-of-order streaming maybe                                                                                                               | [3:28:00](https://www.youtube.com/watch?v=sneufVyPfiY&t=12480s), [3:31:44](https://www.youtube.com/watch?v=sneufVyPfiY&t=12704s), [3:33:07](https://www.youtube.com/watch?v=sneufVyPfiY&t=12787s) | **Not shipped.** The latest release is still 0.8.2 (2025-11-06), and nothing in the source multiplexes streams                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## 4. Things said that this research had not recorded

- **`moveBefore()` is "not good enough" yet**: stylesheets get re-evaluated on
  the move and cause a flash of unstyled content, so web fragments still works
  around it ([2:41:40](https://www.youtube.com/watch?v=sneufVyPfiY&t=9700s)).
  Not checked against a browser or a bug report; [README §5.4](./README.md#54-movebefore)
  only records what `moveBefore()` preserves.
- **Declarative shadow DOM made the server half possible.** It had been Baseline
  for about a month when they needed it ([3:10:38](https://www.youtube.com/watch?v=sneufVyPfiY&t=11438s)).
  Ryan: Marko's equivalent at eBay was blocked because declarative shadow DOM
  could not be streamed then ([3:10:06](https://www.youtube.com/watch?v=sneufVyPfiY&t=11406s)).
- **Shared HTTP cache, separate instances.** The same app loaded twice
  downloads its JavaScript once; a framework shared across fragments should be
  an external with one URL so it is downloaded once, but it is still
  instantiated once per fragment, on purpose
  ([2:49:25](https://www.youtube.com/watch?v=sneufVyPfiY&t=10165s)).
- **Hard and soft navigation take different paths**: inlined in the shell
  response versus fetched and streamed into a container
  ([2:59:06](https://www.youtube.com/watch?v=sneufVyPfiY&t=10746s)). Fragments in
  development get a stand-in shell from a request header, so they render where
  they will in production ([2:50:59](https://www.youtube.com/watch?v=sneufVyPfiY&t=10259s)).
- **Auth** rides on the shared origin's cookies, set by the host or another app
  ([3:16:47](https://www.youtube.com/watch?v=sneufVyPfiY&t=11807s)). Storage is
  shared for the same reason ([3:18:47](https://www.youtube.com/watch?v=sneufVyPfiY&t=11927s)).
  Accessibility: the custom elements are unknown elements, so the tree is the
  fragment's own markup in its real place
  ([3:14:05](https://www.youtube.com/watch?v=sneufVyPfiY&t=11645s)).
- **No middleware in other languages planned**: put a Node.js or Workers proxy
  in front of any backend ([3:39:02](https://www.youtube.com/watch?v=sneufVyPfiY&t=13142s)).
- **Platform wishes**: scoped custom element registries, because the registry
  is global and same-named elements in two fragments collide; ShadowRealm, so
  reframing does not depend on monkey-patching that a future API could break,
  as `async`/`await` broke Zone.js ([3:33:07](https://www.youtube.com/watch?v=sneufVyPfiY&t=12787s),
  [3:34:16](https://www.youtube.com/watch?v=sneufVyPfiY&t=12856s)).

## 5. What this means for Angular fragments

> **This section is my analysis**, not something the speakers or the sources
> state.

- **Web fragments is the far end of the "own root" model** in
  [prior-art.md](./prior-art.md) (lesson 1): its own app, its own JavaScript
  realm, nothing shared but the DOM and the URL. It answers a different question
  from ours. It composes separately built and deployed apps, any framework,
  and pays with a realm, a framework instance and a router per fragment. Angular
  fragments as planned here are pieces of one Angular application, where a
  shared injector and one router are the point. An Angular app could still be a
  web fragment, as Igor's demo with Paweł Kozłowski suggests; that tests
  Angular's hydration inside reframing, not our design.
- **The inert-script handling is the same problem this library has.** Anything
  that streams server HTML into a live page has to stop the page from running
  the fragment's scripts, or run them somewhere else. Web fragments marks them
  inert and runs clones in another realm. A same-realm Angular fragment needs
  the opposite: its scripts should not exist as tags at all, or run once in the
  page.
- **Igor's out-of-order idea is what `<template for>` now standardizes.** His
  sketch (flush what each fragment has, leave a marker, send late chunks
  wrapped so they don't render, move them into place on the client, all over one
  response) is the pattern this library already uses for `@defer` blocks, and
  the one the platform has since adopted as `<template for>` with
  `<?marker>` placeholders ([README §1.2](./README.md#12-patching-template-for-and-processing-instruction-markers),
  [§7.1](./README.md#71-template-for-and-markers-the-swap-this-library-already-does-by-hand)).
  A gateway built today would not need a custom format; it could emit those
  markers.
- **The `writable-dom` wish has an answer.** The streaming methods on elements
  ([README §1.3](./README.md#13-streaming-html-into-an-element)) are that native
  API. Web fragments' soft-navigation path (fetch, stream into a container,
  intercept scripts) is the same path [README §7.2](./README.md#72-streaming-methods-the-client-side-navigation-path)
  sketches for an Angular soft navigation.
- **"Share as little state as possible" is the same conclusion** as
  prior-art.md's lesson 4, from people running it in production: shared client
  state couples fragments and makes them impossible to develop or test alone.
- **Piercing before the shell exists is an ordering question** this design
  has too: a fragment that arrives before its slot is rendered. Web fragments
  holds it with temporary stylesheets and moves it with state captured and
  restored. Ours would park it the way `<template for>` parks a patch whose
  marker has not been parsed yet.

## Not verified / open

- On-stage numbers (Google Cloud Console contributors, Cloudflare's "20% of the
  internet", the Zero Trust dashboard's 300 routes, the profiler comparison)
  are as said; none were checked.
- The `moveBefore()` stylesheet re-evaluation Igor describes was not
  reproduced or found in a bug tracker.
- The Angular signals demo with Paweł Kozłowski and the "auth" sample promised
  at [3:44:00](https://www.youtube.com/watch?v=sneufVyPfiY&t=13440s) were not
  found.
- Speaker attributions marked `?` in the transcript are inferred; the claims
  quoted above come from paragraphs whose speaker is not in doubt, except the
  replies at 3:18:47 and 3:28:00, given to Igor with a `?`.
- Not read: [anfibiacreativa/web-fragments-migration-demo @ b6a2d8d](https://github.com/anfibiacreativa/web-fragments-migration-demo/tree/b6a2d8d18462cc48b738244c4211929c00b2b040),
  described as "decoupling and migrating enterprise Angular and React
  monolithic apps, to micro-frontends with web-fragments". It is the nearest
  thing found to an Angular app inside web fragments, and the next thing to
  read if that question comes up.
- The rest of the stream (RSC performance at 0:05:00, Tanner Linsley on
  isomorphic-first at 0:57:00, and the later topics) is not transcribed.
