# Partial HTML updates on the web platform

> **Research, 2026-12-13.** Nothing in `packages/` does this. This is a reading of
> the platform proposals for fetching new HTML and patching part of the live
> document without a full navigation, collected before designing "Angular
> fragments". Every claim links to the source that owns it: the spec, the
> explainer, the WHATWG/WICG thread, the vendor status page or bug, MDN or the
> authors' own posts. Versions and dates are as those sources gave them on the
> date above. Section 7 is my analysis and is marked as such.

## Summary

The proposal you saw is real and much further along than "a proposal". It is
**Declarative Partial Updates**, incubated in
[WICG/declarative-partial-updates](https://github.com/WICG/declarative-partial-updates)
and led by Noam Rosenthal (Google); Philip Jägenstedt (Google) wrote the
`<template for>` and processing-instruction spec PRs. It is a family of pieces,
not one feature. Two of them have
left incubation:

- **Out-of-order patching with `<template for>`** is in the HTML Standard. The
  spec PR [whatwg/html#11818](https://github.com/whatwg/html/pull/11818) merged
  on 2026-08-20. Placeholders are processing instructions (`<?marker name="x">`,
  `<?start name="x">…<?end>`), a syntax that
  [whatwg/html#12118](https://github.com/whatwg/html/pull/12118) added on
  2026-06-25. It shipped in **Chrome 150** (stable 2026-06-30), landed in
  **Firefox Nightly on 2026-12-11**, and has WebKit's support position but no
  WebKit implementation yet.
- **Streaming HTML into an element** (`streamHTMLUnsafe()`, `streamAppendHTML()`
  and ten more, plus positional `appendHTML()`-style setters and a `runScripts`
  option) is in the HTML Standard via
  [whatwg/html#12758](https://github.com/whatwg/html/pull/12758), merged on
  2026-11-05. That closed [whatwg/html#2142](https://github.com/whatwg/html/issues/2142),
  the "stream content into an element" request open since 2016. It shipped in
  **Chrome 157** (stable 2026-11-03). Mozilla is positive and has an assigned
  bug; WebKit has not taken a position.

The parts that matter most for "fetch a fragment and swap it in on click" are
earlier:

- **Fragment includes** (`<template for="x" src="/part.fragment">`) are a
  WHATWG stage 1 proposal ([whatwg/html#13195](https://github.com/whatwg/html/issues/13195),
  2026-11-04), prototyped in Chrome behind
  `chrome://flags/#enable-experimental-web-platform-features`. No other engine
  has a position.
- **Navigation-triggered partial updates** exist only as explainers: route
  matching in CSS (one pseudo-class of it shipped in Chrome 156), and
  "progressive shells", where a normal link navigation between pages that share
  a shell streams the new page's `<template for>` patches into the live
  document instead of replacing it.
- **Hydration is out of scope for all of it.** The platform will put the HTML in
  the right place, while streaming. Making a framework adopt that HTML is still
  the framework's job.

The htmx-style idea of a link or form that targets an element (Alex Petros and
Carson Gross's "Triptych") has two WHATWG threads for its smaller pieces
(PUT/DELETE forms, button actions). The partial-replacement piece is an
unpublished draft that builds on `<template for>` and the streaming methods
rather than competing with them.

**What to read first:** the [Chrome docs page](https://developer.chrome.com/docs/web-platform/declarative-partial-updates)
for the shipped syntax and its limits, then the
[patching explainer](https://github.com/WICG/declarative-partial-updates/blob/main/patching-explainer.md),
then the [fragment include explainer](https://github.com/WICG/declarative-partial-updates/blob/main/fragment-include-explainer.md)
and the [progressive shell explainer](https://github.com/WICG/declarative-partial-updates/blob/main/progressive-shell-explainer.md).
The full reading list is at the end.

One thing to watch for while reading: the repo's own
[README](https://github.com/WICG/declarative-partial-updates/blob/main/README.md)
still says `<template patchfor>` and `patchsrc`, and the
[May 2026 Chrome blog post](https://developer.chrome.com/blog/declarative-partial-updates)
says `patchsrc`. Both are out of date. The spec says `<template for>`, and the
current fragment-include explainer says `src`.

---

## 1. Declarative Partial Updates

### 1.1 What it is and who runs it

The [README](https://github.com/WICG/declarative-partial-updates/blob/main/README.md)
frames the problem as "composable, same-document fragments": parts of an app
that update on their own, load on demand from the URL, show fallback UI and
transition smoothly, which today only frameworks provide. It names three parts,
"The first two stand on their own, and the last one uses the first two":

1. Patching (out-of-order streaming)
2. Route matching
3. Declarative same-document navigations

Since then the repo has grown more explainers than that list: dynamic markup
(the streaming methods), fragment include, progressive shells, hide-while-loading,
two MutationObserver additions, DOM preservation and snap-to-activate. The repo
was last pushed on 2026-11-20 (`gh repo view`).

People, from the sources: Chrome's status entries list `nrosenthal@chromium.org`
and `foolip@chromium.org` as owners
([chromestatus 5111042975465472](https://chromestatus.com/feature/5111042975465472));
Philip Jägenstedt (`foolip`) authored the spec PRs
([#11818](https://github.com/whatwg/html/pull/11818), [#12118](https://github.com/whatwg/html/pull/12118));
the route-matching explainer lists Noam Rosenthal and David Baron
([route-matching explainer](https://github.com/WICG/declarative-partial-updates/blob/main/route-matching-explainer.md));
the progressive-shell explainer adds Vladimir Levin, Rob Flack, Bramus Van Damme,
Barry Pollard, Nick Coury and Chris Harrelson
([progressive-shell explainer](https://github.com/WICG/declarative-partial-updates/blob/main/progressive-shell-explainer.md)).
The Chrome developer post is by Barry Pollard and Noam Rosenthal
([blog, 2026-05-19](https://developer.chrome.com/blog/declarative-partial-updates)).

Discussion lives in the [WICG repo's issues](https://github.com/WICG/declarative-partial-updates/issues)
and, once a piece is past incubation, in WHATWG issues listed per piece below.

### 1.2 Patching: `<template for>` and processing-instruction markers

**Problem it solves.** HTML streams in document order, and streaming stops after
the initial parse. Frameworks stream out of order by injecting inline scripts
that move nodes ("React streams content out of order by injecting inline
`<script>` tags that modify the already parsed DOM",
[patching explainer](https://github.com/WICG/declarative-partial-updates/blob/main/patching-explainer.md#motivation)).
This makes that move declarative and script-free.

**Syntax (as specified).** A range to replace:

```html
<section><?start name="gallery">Loading...<?end></section>

<template for="gallery"> Actual gallery content </template>
```

A single insertion point:

```html
<ul>
  <li>first item</li>
  <?marker name="list">
  <li>last item</li>
</ul>

<template for="list">
  <li>middle item</li>
</template>
```

Both from the [patching explainer](https://github.com/WICG/declarative-partial-updates/blob/main/patching-explainer.md#proposed-markup).
The HTML Standard defines it as: "The `for` content attribute identifies the
`ProcessingInstruction` that marks the location at which to insert content
(`<?marker>`) or the start of the range to replace (`<?start>`)"
([HTML, `template` element](https://html.spec.whatwg.org/multipage/scripting.html#attr-template-for)).
The tokenizer ends a processing instruction at `>` or `?>`, so `<?marker name="x">`
and `<?marker name="x"?>` both parse; `<?xml …>` and `<?xml-stylesheet …>` are
excluded and still become bogus comments
([HTML parsing, processing instruction states](https://html.spec.whatwg.org/multipage/parsing.html#processing-instruction-open-state)).
The spec's own example uses the `?>` form: `<select id=countries><?marker name="country-options"?></select>`.
The IDL reflection is `HTMLTemplateElement.htmlFor`
([HTML IDL](https://html.spec.whatwg.org/multipage/scripting.html#htmltemplateelement)),
which is the feature-detection hook. `ProcessingInstruction` gains an element-like
attribute API (`getAttribute`, `setAttribute`, …) from
[whatwg/dom#1454](https://github.com/whatwg/dom/pull/1454) (merged 2026-06-25).

**Rules worth knowing** (explainer and spec):

- Repeated patches to one name are allowed and can be interleaved with patches
  to other names; a patch that ends with a new `<?marker name="x">` leaves a
  point for the next one. This is how a list streams in several steps
  ([explainer, interleaved patching](https://github.com/WICG/declarative-partial-updates/blob/main/patching-explainer.md#interleaved-patching)).
- `<?end>` closes the nearest open `<?start>`, so ranges nest but cannot overlap.
  `<?end>` is optional; without it the range runs to the end of the parent.
- Scope: a `<template for>` only finds markers under its own parent, except that
  a template that is a direct child of `<body>` can patch the whole document,
  including `<head>` ("This is to support patching head with a template inside
  body", [HTML parsing](https://html.spec.whatwg.org/multipage/parsing.html)).
  The patch must be in the same tree scope (shadow root) as its target.
- When the target is found the old content is removed; the markers stay until
  the template closes, then they are dropped. Firefox's implementation commit
  describes the same: it "drops the markers when the template element is
  popped" ([mozilla-firefox commit a1db581385fe](https://github.com/mozilla-firefox/firefox/commit/a1db581385fe)).
- A `<template for>` that finds no target is inserted as an ordinary inert
  template, so the error is visible in the DOM.
- Patching through `innerHTML` or `setHTML()` happens "in place" inside the
  intermediate fragment and cannot reach existing DOM; through
  `streamHTMLUnsafe()` and friends there is no intermediate fragment, so
  patches do replace existing content
  ([Chrome docs, restrictions](https://developer.chrome.com/docs/web-platform/declarative-partial-updates)).
- Moving a marker after its patch has started streaming sends the rest of the
  content to the old place (same source). Custom elements named `template` via
  `is` do not patch (spec, "prepare content patching").

**Why processing instructions.** An earlier design (`contentname` on the target
plus `contentmethod="replace-children"` etc. on the template) could only replace
a whole element or all its children, and could not patch `<title>` without
repeating its tag
([explainer, alternatives](https://github.com/WICG/declarative-partial-updates/blob/main/patching-explainer.md#contentmethod-attribute)).
Processing instructions mark an arbitrary range without adding an element, which
works in `<head>` and in `<table>`/`<select>` contexts
([Chrome docs](https://developer.chrome.com/docs/web-platform/declarative-partial-updates)).
Anne van Kesteren (WebKit), 2026-05-14: "Colleagues and I are quite happy with
how this turned out, in particular the revival of processing instructions to
solve the long-standing marker issue for HTML syntax"
([WebKit/standards-positions#628](https://github.com/WebKit/standards-positions/issues/628)).

**Stage and history.**

| Date       | Event                                                                                                                                                                                                                                                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2025-07-11 | Chrome status entry created; Intent to Prototype linked from it ([chromestatus](https://chromestatus.com/feature/5111042975465472))                                                                                                                                                                                        |
| 2025-08-07 | WHATWG proposal [whatwg/html#11542](https://github.com/whatwg/html/issues/11542) opened (reached stage 3)                                                                                                                                                                                                                  |
| 2025-08    | W3C TAG early review [w3ctag/design-reviews#1134](https://github.com/w3ctag/design-reviews/issues/1134), resolved "satisfied"                                                                                                                                                                                              |
| 2026-03-09 | Spec PR rewritten from `contentmethod` to `<template for>` with `<?marker>`/`<?start>`/`<?end>` ([comment on #11818](https://github.com/whatwg/html/pull/11818))                                                                                                                                                           |
| 2026-05-19 | Developer trial from Chrome 148 behind the experimental flag ([Chrome blog](https://developer.chrome.com/blog/declarative-partial-updates))                                                                                                                                                                                |
| 2026-05-21 | WebKit position: **support** ([WebKit/standards-positions#628](https://github.com/WebKit/standards-positions/issues/628))                                                                                                                                                                                                  |
| 2026-06-23 | Mozilla position: **positive** ([mozilla/standards-positions#1369](https://github.com/mozilla/standards-positions/issues/1369)); Henri Sivonen notes he dislikes insert-before-marker complexity but finds it justified                                                                                                    |
| 2026-06-25 | PI parsing merged ([whatwg/html#12118](https://github.com/whatwg/html/pull/12118), [whatwg/dom#1454](https://github.com/whatwg/dom/pull/1454))                                                                                                                                                                             |
| 2026-06-30 | **Chrome 150 stable** with `<template for>` and PI parsing on by default ([Chrome 150 beta post, 2026-06-03](https://developer.chrome.com/blog/chrome-150-beta); [chromestatus 6534495085920256](https://chromestatus.com/feature/6534495085920256); dates from [chromiumdash](https://chromiumdash.appspot.com/schedule)) |
| 2026-08-20 | `<template for>` merged into HTML ([whatwg/html#11818](https://github.com/whatwg/html/pull/11818))                                                                                                                                                                                                                         |
| 2026-09-04 | Interop 2027 focus-area proposal [web-platform-tests/interop#1366](https://github.com/web-platform-tests/interop/issues/1366) (open)                                                                                                                                                                                       |
| 2026-12-11 | Firefox implementation landed in mozilla-central ([bug 2053472](https://bugzilla.mozilla.org/show_bug.cgi?id=2053472), RESOLVED FIXED)                                                                                                                                                                                     |

**Engines today.**

- **Chrome/Edge:** shipped in 150. MDN's compat data lists `template.for`,
  `HTMLTemplateElement.htmlFor` and the `ProcessingInstruction` attribute methods
  at Chrome 150, and nothing for Firefox or Safari
  ([BCD `html/elements/template.json`](https://github.com/mdn/browser-compat-data/blob/main/html/elements/template.json),
  [BCD `api/ProcessingInstruction.json`](https://github.com/mdn/browser-compat-data/blob/main/api/ProcessingInstruction.json)).
- **Firefox:** in Nightly since 2026-12-11. I could not confirm the release it
  will ship in (the bug's target field says "160 Branch", its PI-attribute
  dependency [bug 2101031](https://bugzilla.mozilla.org/show_bug.cgi?id=2101031)
  says "164 Branch") or whether a pref gates it; the implementing commit does not
  touch a prefs file.
- **Safari:** position "support"; the implementation is tracked in
  [WebKit bug 324175](https://bugs.webkit.org/show_bug.cgi?id=324175) (NEW, last
  changed 2026-10-06). The original [bug 318869](https://bugs.webkit.org/show_bug.cgi?id=318869)
  was closed after only the tests landed.
- **Elsewhere:** in browsers without support, `<?start …>` parses as a comment
  and the `<template for>` stays an inert template. Google publishes a
  [`template-for-polyfill`](https://github.com/GoogleChromeLabs/template-for-polyfill)
  with documented limitations, since script cannot hook the parser
  ([Chrome docs, polyfill](https://developer.chrome.com/docs/web-platform/declarative-partial-updates)).
- **MDN:** documented on the [`<template>` page](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/template#for),
  with an "out-of-order patching" section (page modified 2026-12-03). Its
  attribute summary says `<?start id="...">`; the spec attribute is `name`.

**How to try it:** Chrome 150 or later, nothing to enable. Tests:
[wpt.fyi, template-for](https://wpt.fyi/results/html/dom/partial-updates/tentative?label=master&label=experimental&aligned&q=template-for).
A demo server: [GoogleChromeLabs/web-perf-demos, photo album](https://github.com/GoogleChromeLabs/web-perf-demos/blob/main/patching-demos/photo-album-server.js).

**Open questions relevant to out-of-order streaming** (all open on 2026-12-13
unless noted):

- What happens when a response ends before a streamed `<template for>` closes
  ([WICG #104](https://github.com/WICG/declarative-partial-updates/issues/104)).
- Form state, focus and selection inside a range that a patch replaces
  ([WICG #103](https://github.com/WICG/declarative-partial-updates/issues/103)).
- A switch to turn patching off in the parsing APIs
  ([WICG #117](https://github.com/WICG/declarative-partial-updates/issues/117)),
  and patching under a sanitizer ([WICG #95](https://github.com/WICG/declarative-partial-updates/issues/95),
  [#119](https://github.com/WICG/declarative-partial-updates/issues/119)).
- Patching inside a declarative shadow root that failed to attach
  ([whatwg/html#13075](https://github.com/whatwg/html/issues/13075)).
- Lifecycle signals: a `MutationObserver` option that reports
  `activeTemplateStatus` (`"start"`, `"update"`, `"end"`, `"abort"`) for
  parser-consumed `<template for>`
  ([explainer](https://github.com/WICG/declarative-partial-updates/blob/main/template-mutation-observer-explainer.md),
  [whatwg/html#13008](https://github.com/whatwg/html/issues/13008), spec PR
  [#13181](https://github.com/whatwg/html/pull/13181); Chrome "In development"
  behind the experimental flag, [chromestatus 5132879771336704](https://chromestatus.com/feature/5132879771336704)),
  and `element.isParsing` plus a parser-aligned `MutationObserver`
  ([explainer](https://github.com/WICG/declarative-partial-updates/blob/main/parse-end-mutation-observer-explainer.md),
  [whatwg/html#13198](https://github.com/whatwg/html/issues/13198) stage 1,
  [#13294](https://github.com/whatwg/html/pull/13294)). Today the only way to
  learn that a patch arrived is to watch the DOM or put a script after it.

### 1.3 Streaming HTML into an element

**Problem it solves.** Every way to insert markup from script (`innerHTML`,
`insertAdjacentHTML`, `setHTML`, …) is synchronous and takes a whole string, so a
client-side navigation cannot render a response as it arrives. The
[dynamic markup explainer](https://github.com/WICG/declarative-partial-updates/blob/main/dynamic-markup-revamped-explainer.md)
replaces the pile with one scheme: one method per insertion point, safe and
unsafe variants, and a streaming variant of each that returns a `WritableStream`.

**Syntax.** On `Element` and `ShadowRoot`: `setHTML()`, `setHTMLUnsafe()`,
`appendHTML()`, `prependHTML()` (+ `Unsafe`), and `streamHTML()`,
`streamHTMLUnsafe()`, `streamAppendHTML()`, `streamPrependHTML()` (+ `Unsafe`).
On child nodes: `beforeHTML()`, `afterHTML()`, `replaceWithHTML()` and their
`stream…` forms ([explainer, resulting API](https://github.com/WICG/declarative-partial-updates/blob/main/dynamic-markup-revamped-explainer.md#resulting-api)).
Options: `sanitizer` (safe variants always sanitize; default config `"default"`)
and, on unsafe variants only, `runScripts` (default `false`). From the Chrome
docs:

```js
const response = await fetch('/api/content.html');
response.textStream().pipeTo(contentElement.streamHTMLUnsafe());
```

`textStream()` on `Request`/`Response`/`Blob` shipped in Chrome 151
([chromestatus 5146752165478400](https://chromestatus.com/feature/5146752165478400);
Mozilla positive, [mozilla/standards-positions#1419](https://github.com/mozilla/standards-positions/issues/1419)).

**Behaviour that matters here** (from [whatwg/html#12758](https://github.com/whatwg/html/pull/12758)
and the [Chrome docs](https://developer.chrome.com/docs/web-platform/declarative-partial-updates)):

- The stream feeds a fragment parser that inserts as chunks arrive. With
  `runScripts: true`, parser-blocking, `defer`, `async` and module scripts
  "follow normal HTML parser pausing and execution order"; `defer` scripts run
  when the stream closes.
- `<template for>` inside streamed markup patches markers that are descendants
  of the element being streamed into ("`streamHTMLUnsafe` works more like the
  main parser in many ways, including processing `<template for>` instructions").
  The explainer's example streams patches into `container.streamAppendHTMLUnsafe()`
  ([patching explainer](https://github.com/WICG/declarative-partial-updates/blob/main/patching-explainer.md#interaction-with-script-initiated-patching)).
- If the reference node moves away while streaming, the stream errors with
  `HierarchyRequestError`.
- Trusted Types integrate by blessing a parser-options object
  (`createParserOptions`) instead of a string, since a stream has no whole
  string to check ([whatwg/html#12583](https://github.com/whatwg/html/pull/12583),
  merged 2026-10-07). Sanitizing now happens while parsing
  ([whatwg/html#12756](https://github.com/whatwg/html/pull/12756), merged
  2026-10-13).

**Stage and history.** [whatwg/html#2142](https://github.com/whatwg/html/issues/2142)
(Jake Archibald, 2016-12-07) reached stage 2 on 2025-11-27 with the scope
"adding `streamHTMLUnsafe()` and adding the `runScripts` option". The broader
[whatwg/html#11669](https://github.com/whatwg/html/issues/11669) ("Coherent story
for HTML-setting methods") moved to stage 3 on 2026-10-01 and closed on
2026-12-02. The methods merged in [whatwg/html#12758](https://github.com/whatwg/html/pull/12758)
on 2026-11-05.

**Engines.**

- **Chrome:** shipped in **157** (stable 2026-11-03), all twelve stream methods
  and the positional setters, per chromestatus's milestone list
  ([chromestatus 5054329641893888](https://chromestatus.com/feature/5054329641893888))
  and MDN's compat data ([BCD `api/Element.json`](https://github.com/mdn/browser-compat-data/blob/main/api/Element.json)).
  Note the dates moved: the [Intent to Ship](https://groups.google.com/a/chromium.org/d/msgid/blink-dev/6a58fb78.ad00fef9.6eea1.0188.GAE%40google.com)
  (2026-07-16) targeted 152, and the [Chrome 154 beta post](https://developer.chrome.com/blog/chrome-154-beta)
  (2026-09-02) listed it, but chromestatus and BCD now say 157.
  `runScripts` has its own entry ([chromestatus 5157829096898560](https://chromestatus.com/feature/5157829096898560)).
- **Firefox:** position **positive** ([mozilla/standards-positions#1370](https://github.com/mozilla/standards-positions/issues/1370),
  closed 2026-08-05; Simon Pieters: "The streaming APIs solve a long-standing
  demand from web developers"). [Bug 2043150](https://bugzilla.mozilla.org/show_bug.cgi?id=2043150)
  is ASSIGNED.
- **Safari:** no position yet ([WebKit/standards-positions#629](https://github.com/WebKit/standards-positions/issues/629),
  open); [WebKit bug 315741](https://bugs.webkit.org/show_bug.cgi?id=315741) is NEW.
- **Polyfill:** [`html-setters-polyfill`](https://github.com/GoogleChromeLabs/html-setters-polyfill),
  which "does not stream, and instead buffers and applies when complete"
  ([Chrome docs](https://developer.chrome.com/docs/web-platform/declarative-partial-updates)).
- Interop 2027 proposal: [web-platform-tests/interop#1471](https://github.com/web-platform-tests/interop/issues/1471) (open).

### 1.4 Fragment include: `<template for src>`

**Problem it solves.** A shell that renders at once while independent regions
load from their own URLs, without a framework: "Buildless DRY HTML", "Split
Caching", "Async Subsections", "Composition"
([fragment include explainer](https://github.com/WICG/declarative-partial-updates/blob/main/fragment-include-explainer.md#benefits)).
It reuses patching: the fetch can start anywhere, the content lands at a marker.

**Syntax (explainer, 2026-11):**

```html
<main>
  <section>
    <?start name="feed">
    <p>Loading feed...</p>
    <?end>
  </section>
</main>

<!-- Sanitized by default -->
<template for="feed" src="/partials/feed.fragment"></template>

<!-- Inherits the ambient parser context as-is (scripts allowed in the main document, subject to CSP) -->
<template for="chart" src="/widgets/chart.fragment" sanitizer="unsafe"></template>
```

Details that would shape an Angular design:

- Responses must be `Content-Type: text/fragment`; `text/html` is rejected so
  that an SPA fallback or login page is never spliced in. Requests carry a new
  destination, `Sec-Fetch-Dest: fragment`, and CSP gets `fragment-src` (falling
  back to `script-src`). CORS mode always, like module scripts.
- Default sanitizing is `removeUnsafe()`, which strips `<script>`, `<iframe>`,
  `<object>`, `<embed>`, `<base>`, `on*` attributes and `javascript:` URLs, and
  keeps styles and nested `<template for>`. Nested includes cannot target
  markers outside their own fragment.
- Content streams into the target as it arrives (unless `integrity` forces
  buffering). The Chrome demo also uses a `buffered` attribute
  ([examples/fragment/index.html](https://github.com/WICG/declarative-partial-updates/blob/main/examples/fragment/index.html));
  that attribute is not in the explainer, so treat it as unsettled.
- Failures before streaming leave the placeholder; failures mid-stream keep what
  arrived. Both report `activeTemplateStatus: "abort"` through the proposed
  MutationObserver option.
- Companion: `hidden="while-loading"` hides a container while its patch and its
  subresources load ([partial render blocking explainer](https://github.com/WICG/declarative-partial-updates/blob/main/partial-render-blocking-explainer.md)),
  and `<link rel="expect" href="#…" blocking="render">` can hold first paint for
  a critical include.
- Open questions in the explainer: whether pending includes delay
  `DOMContentLoaded` or only `load`, and whether `<meta http-equiv>` survives
  the default sanitizer.

**Stage.** WHATWG stage 1, "needs implementer interest"
([whatwg/html#13195](https://github.com/whatwg/html/issues/13195), opened
2026-11-04). Chrome status "Declarative fragments", Intent to Prototype only
([chromestatus 5188900898340864](https://chromestatus.com/feature/5188900898340864),
entry created 2026-07-16). No Mozilla or WebKit position issue found
(searched both repos on 2026-12-13). Tentative tests exist
([wpt `html/dom/partial-updates/tentative/fragment`](https://github.com/web-platform-tests/wpt/tree/master/html/dom/partial-updates/tentative/fragment)).

**How to try it:** Chrome with `chrome://flags/#enable-experimental-web-platform-features`;
the explainer warns that "`text/fragment` enforcement, `sanitizer`, and
`hidden="while-loading"` … may differ in current Canary builds"
([explainer, try it out](https://github.com/WICG/declarative-partial-updates/blob/main/fragment-include-explainer.md#try-it-out)).

### 1.5 Navigation-triggered partial updates

This is the "Next.js prefetch and swap" part, and it is the least mature.

**Route matching** ([explainer](https://github.com/WICG/declarative-partial-updates/blob/main/route-matching-explainer.md),
spec draft [CSS Navigation Level 1](https://drafts.csswg.org/css-navigation-1/)).
Named URL patterns declared in HTML, used from CSS to style pending navigations
and pick view transitions:

```html
<script type="locationmap">
  { "home": "/", "about": "/about" }
</script>
<style>
  @navigation (to: about) and (phase: loading) {
    a:link-to(about) {
      color: gray;
    }
  }
</style>
```

Its stated non-goal is "Replacing client-side routers for data fetching,
component instantiation, or DOM updates". Status: Chrome "Declarative route
matching" Intent to Prototype ([chromestatus 4771962874363904](https://chromestatus.com/feature/4771962874363904));
the HTML half is [whatwg/html#13251](https://github.com/whatwg/html/issues/13251)
(opened 2026-11-12); TAG review "satisfied" ([w3ctag/design-reviews#1253](https://github.com/w3ctag/design-reviews/issues/1253));
Mozilla and WebKit position issues open without a position
([mozilla#1440](https://github.com/mozilla/standards-positions/issues/1440),
[WebKit#702](https://github.com/WebKit/standards-positions/issues/702)). One piece
shipped: the `:navigation-source` pseudo-class (the explainer calls it
`:nav-source`), enabled by default in Chrome 156
([chromestatus 6327898878377984](https://chromestatus.com/feature/6327898878377984)).

**Progressive shells** ([explainer](https://github.com/WICG/declarative-partial-updates/blob/main/progressive-shell-explainer.md)).
The closest platform proposal to what the user described. A page declares a
shell for a URL pattern and marks where the shell ends:

```html
<meta name="shell" content="app-shell; revision=my-shell-v1; pattern=/item/:id; upgrade=always" />
…
<main><?marker name="main"></main>
<?shellboundary name="app-shell">
<template for="main">Item 123foo content</template>
```

With `upgrade=always`, a normal link navigation between two pages of the same
shell keeps the current document alive, "skips the redundant shell markup up to
`<?shellboundary>`, updates the URL in place, and streams the new content
directly into the existing page", keeping input, focus and scroll. The browser
sends `Sec-Active-Shell` so the server can omit the shell bytes. On a revision
mismatch or a non-200 response it falls back to a normal navigation. A cached
shell can also paint instantly on a cold navigation. Status: explainer only. I
found no chromestatus entry, WHATWG issue or vendor position for it.

**Also in the repo:** `contentrevision` (skip a patch whose content has not
changed) in the patching explainer, a `preserve` attribute so an `<iframe>` or
video inside a replaced range survives
([preserve explainer](https://github.com/WICG/declarative-partial-updates/blob/main/preserve-explainer.md),
"Initial draft"), and a revived `<view>` idea for single-file view switching
([WICG #120](https://github.com/WICG/declarative-partial-updates/issues/120)).
None has a spec or a prototype that I found.

---

## 2. Streaming and fragment parsing APIs

Section 1.3 covers the new streaming methods and [whatwg/html#2142](https://github.com/whatwg/html/issues/2142).
The APIs underneath them:

| API                                                      | What it does                                                         | Status                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Element.setHTMLUnsafe()`, `Document.parseHTMLUnsafe()`  | Parse a string, including declarative shadow DOM, no sanitizing      | [In HTML](https://html.spec.whatwg.org/multipage/dynamic-markup-insertion.html#html-parsing-methods). Chrome 124, Firefox 123 (`parseHTMLUnsafe` 128), Safari 26 ([chromestatus 6560361081995264](https://chromestatus.com/feature/6560361081995264), [BCD](https://github.com/mdn/browser-compat-data/blob/main/api/Element.json)) |
| `Element.setHTML()`, `Document.parseHTML()`, `Sanitizer` | Same, through the Sanitizer; always removes script-executing content | Sanitizer upstreamed into HTML ([whatwg/html#12395](https://github.com/whatwg/html/pull/12395), merged 2026-05-27). Chrome 146, Firefox 148, no Safari ([chromestatus 5814067399491584](https://chromestatus.com/feature/5814067399491584), [BCD](https://github.com/mdn/browser-compat-data/blob/main/api/Sanitizer.json))         |
| `stream*HTML*()`, positional `*HTML*()` setters          | Streaming and positional variants                                    | In HTML since 2026-11-05; Chrome 157 only (section 1.3)                                                                                                                                                                                                                                                                             |
| `Range.createContextualFragment()`                       | The only old API that runs scripts; preloads images before insertion | Kept as a quirk ([whatwg/html#12010](https://github.com/whatwg/html/issues/12010)); `runScripts` is its replacement                                                                                                                                                                                                                 |

Two facts from the threads that matter for a framework:

- `innerHTML`/`setHTMLUnsafe()` never run scripts; `runScripts: true` on the
  unsafe setters and stream methods is new
  ([dynamic markup explainer](https://github.com/WICG/declarative-partial-updates/blob/main/dynamic-markup-revamped-explainer.md#runscripts)).
- Parsing with a sanitizer creates elements in an inert document; without one,
  elements are created in the target document
  ([whatwg/html#12010 discussion](https://github.com/whatwg/html/issues/12010),
  [whatwg/html#12758](https://github.com/whatwg/html/pull/12758)), so custom
  elements upgrade as they are inserted.

---

## 3. Client-side includes

- **[whatwg/html#2791](https://github.com/whatwg/html/issues/2791)**, "Client side
  include feature for HTML" (Takayoshi Kochi, 2017-06-27; 281 comments; labels
  `addition/proposal`, `needs implementer interest`). The long-running request.
  Simon Pieters, 2025-05-05: "I think #2142 may be a necessary primitive for this
  feature." Noam Rosenthal, 2026-11-04: "This is actively worked on as a proposal
  in #13195." That proposal is section 1.4.
- **whatwg/html#331 is not an include proposal.** It is "Remove `<iframe
  seamless>`" ([whatwg/html#331](https://github.com/whatwg/html/issues/331),
  closed 2016-01-22). Seamless iframes were an earlier way to make embedded
  content flow with the page, and their removal is part of the history, but the
  include thread is #2791.
- **HTML Imports** (`<link rel="import">`) and **HTML Modules**
  ([whatwg/html#4505](https://github.com/whatwg/html/pull/4505),
  [WICG/webcomponents#645](https://github.com/WICG/webcomponents/issues/645)) are
  the earlier attempts. The fragment-include explainer's account: Imports were
  removed; Modules stalled on how scripts inside an imported HTML file join the
  module graph, and would load an inert tree into JS after the full download
  rather than stream into place
  ([explainer, relationship to HTML Modules](https://github.com/WICG/declarative-partial-updates/blob/main/fragment-include-explainer.md#relationship-to-html-modules-and-html-imports)).
- The README's position: `<template for src>` "puts HTML streaming at the
  forefront rather than HTML includes", and an include is "a streaming 'patch'
  with an inline fallback"
  ([README, HTML include](https://github.com/WICG/declarative-partial-updates/blob/main/README.md#html-include)).

---

## 4. htmx-style declarative targets: Triptych

**What it is.** Three proposals by Alexander Petros and Carson Gross, with a
polyfill ([alexpetros/triptych](https://github.com/alexpetros/triptych),
[triptychproject.org](https://triptychproject.org/)), and a paper
([ACM DOI 10.1145/3720553.3746684](https://dl.acm.org/doi/10.1145/3720553.3746684)):

1. **PUT, PATCH and DELETE in forms.** Issue
   [whatwg/html#3577](https://github.com/whatwg/html/issues/3577) (2018, open,
   `needs implementer interest`); spec PRs [whatwg/html#11347](https://github.com/whatwg/html/pull/11347)
   (2025-05-30, open) and [whatwg/fetch#1785](https://github.com/whatwg/fetch/pull/1785).
   The PR was last discussed on 2026-10-29, noting it came up again at TPAC 2026.
2. **Button actions:** `<button action="/users/354" method="DELETE">` without a
   form. [whatwg/html#12330](https://github.com/whatwg/html/issues/12330)
   (2026-04-03, open, `needs implementer interest`). The proposal was revised on
   2026-07-12; the Django Steering Council posted support on 2026-07-16.
3. **Partial page replacement:** a `target` on links, forms and buttons that
   takes a CSS selector, for example
   `<form action="/users/354" method="PUT" target="#user-info">`
   ([polyfill README](https://github.com/alexpetros/triptych#examples)). The
   proposal page says it "is still being drafted and is not officially launched"
   (last updated 2026-06-12) and links no WHATWG issue
   ([proposal page](https://triptychproject.org/proposals/partial-page-replacement)).
   It describes Chrome's `<template for>` as complementary: that covers where
   content goes, and Triptych would add a way for the client to initiate the
   request. The site's status (updated 2026-08-27) says they are "planning the
   Chromium implementation".

**Engine positions:** none on any of the three that I found.

**How the Declarative Partial Updates authors see it:** "the HTMX approach feels
more like a development-time concept that the web platform does not need to be
opinionated about"
([README, element-to-element](https://github.com/WICG/declarative-partial-updates/blob/main/README.md#element-to-element)).
The two efforts now point at each other: Triptych's draft builds on the streaming
methods, and a Chrome engineer's htmx-style demo on the streaming methods is
linked from [triptych#13](https://github.com/alexpetros/triptych/issues/13).

---

## 5. Adjacent pieces for "preload, then swap"

### 5.1 Speculation Rules

`<script type="speculationrules">` asks the browser to prefetch or prerender
whole documents for likely navigations. Prefetch is in HTML
([whatwg/html#11426](https://github.com/whatwg/html/pull/11426), merged
2025-09-10; [HTML, speculative loading](https://html.spec.whatwg.org/multipage/speculative-loading.html));
prerender is in the WICG [Prerendering Revamped](https://wicg.github.io/nav-speculation/prerendering.html)
spec, and HTML says "prerender" is "optionally converted to prefetch". A prefetch
starts a "referrer-initiated navigational prefetch": its result is used to serve
a navigation, not handed to `fetch()`.

- **Chrome:** same-origin prerendering since 105 and `<script type="speculationrules">`
  since 109, with many follow-ups since
  ([chromestatus 5355965538893824](https://chromestatus.com/feature/5355965538893824),
  [BCD](https://github.com/mdn/browser-compat-data/blob/main/html/elements/script.json)).
  **`prerender_until_script`**, which fetches, parses and loads subresources but
  pauses all script until activation, ran as an origin trial in Chrome 144–150;
  chromestatus has no ship milestone ([chromestatus 6324676351623168](https://chromestatus.com/feature/6324676351623168),
  flag `prerender-until-script`,
  [explainer](https://github.com/WICG/nav-speculation/blob/main/prerender-until-script.md)).
- **Firefox:** "Initial support includes prefetch of URL list only", in
  preview builds ([BCD `html/elements/script.json`](https://github.com/mdn/browser-compat-data/blob/main/html/elements/script.json));
  Mozilla's position issue is labelled `position: neutral`, `concerns: complexity`
  ([mozilla/standards-positions#620](https://github.com/mozilla/standards-positions/issues/620)).
- **Safari:** BCD lists `speculationrules` in Safari 27.3, which is in beta; I
  could not confirm whether that includes prerender.
- No partial or fragment variant of speculation rules exists that I found. The
  progressive-shell explainer lists speculation rules as one way to pre-warm a
  shell cache (section 1.5).

### 5.2 Navigation API and precommit handlers

`navigation.addEventListener("navigate", e => e.intercept({ handler }))` turns a
navigation into a same-document one under script control. `precommitHandler`
defers the URL commit until it resolves and can redirect it, which is the hook for
"fetch the next fragment, then commit"
([HTML PR #11580](https://github.com/whatwg/html/pull/11580), merged 2025-08-21;
[explainer](https://github.com/WICG/navigation-api#precommit-handlers)).
`NavigationPrecommitController.addHandler()` followed
([whatwg/html#11984](https://github.com/whatwg/html/pull/11984), merged 2025-12-11).

- Navigation API: Chrome 102, Firefox 147, Safari 26.2.
- `precommitHandler`: Chrome 141, Firefox 147; BCD lists
  `NavigationPrecommitController` for Safari 27.3 (beta) but not the
  `intercept()` option, so Safari support is unclear
  ([BCD `api/NavigateEvent.json`](https://github.com/mdn/browser-compat-data/blob/main/api/NavigateEvent.json)).

### 5.3 View Transitions

- Same-document `document.startViewTransition()`: Chrome 111, Firefox 144,
  Safari 18 ([BCD](https://github.com/mdn/browser-compat-data/blob/main/api/Document.json)).
- Cross-document `@view-transition { navigation: auto; }`: Chrome 126, Safari
  18.2, Firefox 162 (released 2026-12-08)
  ([BCD](https://github.com/mdn/browser-compat-data/blob/main/css/at-rules/view-transition.json)).
- **Element-scoped** `element.startViewTransition()`: Chrome 147 only; several
  transitions can run at once on separate elements
  ([chromestatus 5109852273377280](https://chromestatus.com/feature/5109852273377280),
  [explainer](https://github.com/WICG/view-transitions/blob/main/scoped-transitions.md)).
  This is the one that fits swapping a single fragment.
- Render blocking on an element id, `<link rel="expect" href="#id" blocking="render">`:
  Chrome 124, WebKit support
  ([chromestatus 5113053598711808](https://chromestatus.com/feature/5113053598711808),
  [WebKit/standards-positions#245](https://github.com/WebKit/standards-positions/issues/245)).

### 5.4 `moveBefore()`

A state-preserving move: iframes stay loaded, focus stays, animations continue
([chromestatus 5135990159835136](https://chromestatus.com/feature/5135990159835136)).
In DOM via [whatwg/dom#1307](https://github.com/whatwg/dom/pull/1307) (merged
2025-03-07). Chrome 133, Firefox 144, no Safari version in BCD, although WebKit's
position is support ([WebKit/standards-positions#375](https://github.com/WebKit/standards-positions/issues/375);
Mozilla positive, [#1053](https://github.com/mozilla/standards-positions/issues/1053)).
Open follow-ups: moving `<style>`/`<link>` keeps their sheet
([whatwg/html#13350](https://github.com/whatwg/html/issues/13350)), and using
moves in the parser's adoption agency algorithm
([whatwg/html#13274](https://github.com/whatwg/html/issues/13274)).

### 5.5 Declarative Shadow DOM

`<template shadowrootmode="open">` (Chrome 111, Firefox 123, Safari 16.4,
[BCD](https://github.com/mdn/browser-compat-data/blob/main/html/elements/template.json))
matters in two ways. A `<template>` cannot be both: "`for`/`src` and
`shadowrootmode` are mutually exclusive on the same `<template>` element, and
compose via nesting"
([fragment include explainer](https://github.com/WICG/declarative-partial-updates/blob/main/fragment-include-explainer.md#activation-and-targeting)).
And a patch must be in the same tree scope as its markers, so patches for
content inside a shadow root have to be inside that shadow root
([patching explainer](https://github.com/WICG/declarative-partial-updates/blob/main/patching-explainer.md#proposed-markup);
a separate PR for markers on shadow roots, [whatwg/dom#1456](https://github.com/whatwg/dom/pull/1456),
was closed without merging).

### 5.6 Portals (historical)

`<portal>` showed another page as an inset and then activated it as the
top-level page with a transition. Chrome ran an origin trial in 84–86
([chromestatus 4828882419056640](https://chromestatus.com/feature/4828882419056640));
Mozilla's position was `defer` ([mozilla/standards-positions#157](https://github.com/mozilla/standards-positions/issues/157)).
The repo now says: "The Portals proposal is not currently being actively pursued.
Many of the capabilities that Portals would have enabled are being explored in
other proposals", naming navigation speculation, View Transitions and Fenced
Frames ([WICG/portals README](https://github.com/WICG/portals)). The chromestatus
entry still reads "In developer trial (Behind a flag)"; I did not check whether
the code is still in Chromium. Portals swapped whole documents, which is the
opposite of a fragment.

---

## 6. Prior art in frameworks (from their own docs)

- **Next.js App Router.** `<Link>` prefetches "when the link is hovered or enters
  the viewport". Static routes are prefetched in full; dynamic routes are skipped
  or prefetched up to the first `loading.tsx` boundary. Later navigations fetch
  "the RSC Payload for Server Components and JS bundle for Client Components",
  stored in memory "keyed by route segments", and a sibling navigation "reuses
  the parent layout and only fetches the updated leaf page". With
  `partialPrefetching` (requires Cache Components), a link prefetches one
  per-route "App Shell" and the rest streams in behind `<Suspense>` after the
  click ([Linking and navigating](https://nextjs.org/docs/app/getting-started/linking-and-navigating),
  updated 2026-11-17; [Prefetching](https://nextjs.org/docs/app/guides/prefetching),
  updated 2026-12-03). The payload is RSC, not HTML.
- **Turbo Frames and Streams.** A `<turbo-frame id="message_1">` navigation
  extracts the matching frame from a full HTML response and replaces only it;
  `src` loads a frame by itself, `loading="lazy"` defers it, `target="_top"`
  escapes it, `data-turbo-action="advance"` updates the URL
  ([Frames](https://turbo.hotwired.dev/handbook/frames)). Streams are
  `<turbo-stream action="append" target="id"><template>…</template></turbo-stream>`
  with actions append, prepend, before, after, replace, update, remove, refresh
  and a morph method, delivered as `text/vnd.turbo-stream.html` responses or over
  WebSocket/SSE ([Streams](https://turbo.hotwired.dev/handbook/streams)). Turbo
  Streams are the userland twin of `<template for>`.
- **htmx.** `hx-target` picks an element, `hx-swap` says how: `innerHTML`,
  `outerHTML`, `textContent`, `beforebegin`, `afterbegin`, `beforeend`,
  `afterend`, `delete`, `none` ([hx-swap](https://htmx.org/attributes/hx-swap/)).
- **Astro server islands.** `<Avatar server:defer />` is "split off into its own
  special route which the script fetches at run time", by GET with encrypted
  props in the query (POST if too long), with `slot="fallback"` content shown
  meanwhile, and cacheable with `Cache-Control` when fetched by GET
  ([Server islands](https://docs.astro.build/en/guides/server-islands/)). This is
  the model `<template for src>` would make native.
- **In depth:** [prior-art.md](./prior-art.md) records how Astro, Nuxt, Fresh, Qwik, Marko, Lit, Turbo, htmx, micro-frontend composers, the React frameworks and the Angular ecosystem (including `@analogjs/astro-angular`'s per-island Angular hydration) render, ship, insert and hydrate a fragment.

---

## 7. What this means for Angular fragments

> **This section is my analysis**, not something any source states. Claims about
> this library come from [How it works](../../apps/docs/src/content/concepts/walkthrough.md)
> and [docs/out-of-order-streaming](../out-of-order-streaming/README.md); claims
> about Angular's hydration data come from
> [docs/component-ssr-cache](../component-ssr-cache/README.md) §3. Nothing here
> was tried in a browser.

The goal splits into four jobs: **fetch** a server-rendered piece, **swap** it
into the live page, **stream** it while it arrives, and **hydrate** it on its own.
The platform now does the middle two well, does the first in a way Angular
cannot use as is, and does not touch the fourth.

### 7.1 `<template for>` and markers: the swap this library already does by hand

This library's streamed chunk is a `<template data-ngs="d0">` followed by an
inline script that removes the block's current nodes, moves the template's
content in, and pushes state to the app (`__ngs.push`). `<template for="d0">`
with `<?start name="d0">…<?end>` around the placeholder does the DOM half natively
in Chrome 150+, Firefox Nightly, and nothing else yet.

What it gives:

- No script for the move, and the move happens in the parser, so there is no
  window where the content is parsed but not yet placed.
- It works anywhere: in `<head>`, inside `<table>` or `<select>`, around
  arbitrary sibling ranges rather than one element.

What it does not give, and what to test before relying on it:

- **It tells nobody.** The app still needs a signal and the block's data (transfer
  state, hydration data, replayed event types). A classic inline script placed
  right after the `</template>` still runs after the patch, so the current
  `__ngs.push` can stay as the notification. The proposed
  `activeTemplateStatus` MutationObserver records would replace it, but they are
  not specified yet.
- **Markers are real nodes until the patch closes.** In Chrome 150+ the shell
  contains `ProcessingInstruction` nodes (nodeType 7) where blocks wait; in other
  browsers the same bytes are `Comment` nodes. The shell hydrates before blocks
  arrive. Whether Angular's hydration walk tolerates a node type it has never
  seen, at the positions where it expects a dehydrated `@defer` block, is the
  first thing to check. After the patch closes the markers are gone, so the
  hydrated block itself should see the DOM it was serialized with.
- **It needs a fallback for at least a year.** Feature-detect with
  `'htmlFor' in HTMLTemplateElement.prototype` and keep the script swap for the
  rest; an un-patched `<template for>` stays inert in the DOM, which is exactly
  what the current script swap expects to find. Sending both on the wire is
  possible because the script can check whether the template was consumed.
- **Placement rule:** the chunks are appended before `</body>`, as direct
  children of `<body>`, which is the one place from which a patch can reach any
  marker. That already matches.

### 7.2 Streaming methods: the client-side navigation path

For "click, fetch the next route's fragment, swap it in while it streams", the
shipped primitive is:

```js
const res = await fetch(url, { headers: { Accept: 'text/html' } });
await res.textStream().pipeTo(document.body.streamAppendHTMLUnsafe({ runScripts: true }));
```

where the response is the same chunk format the first load uses: a
`<template for="outlet">…</template>` for the route outlet (and any `@defer`
blocks inside it), each followed by its `__ngs.push` script. With
`runScripts: true` those scripts run in order as the stream is parsed, like in
the main document. Patches find markers in `<body>`'s subtree, which includes the
`<?start name="outlet">…<?end>` the shell would put around `<router-outlet>`'s
content. One wire format would then serve both first load and navigation.

Limits: Chrome 157 only; the polyfill buffers the whole response, so elsewhere
this is "swap at the end", not streaming; and a stream errors if the node it
inserts before is moved, which an Angular router could do mid-stream.

### 7.3 Fragment includes: the declarative fetch, but not for Angular as is

`<template for="x" src="/x.fragment">` is the declarative version of "fetch a
piece of HTML and put it at a marker", and it streams. For Angular it has two
blockers by design: the default sanitizer removes every `<script>`, which is
where transfer state and hydration data live, and `sanitizer="unsafe"` only
helps in an unsafe context such as the main document parser. The response must be
`text/fragment`, which a server can do. It is also flag-only and stage 1, so
syntax can still change. Worth following; not worth building on.

### 7.4 Preloading

Speculation Rules prefetch and prerender whole documents for navigations;
nothing I found lets a prefetched response be used by `fetch()`, and there is no
fragment variant. To preload a fragment, the app fetches it itself (or uses
`<link rel="prefetch">` and the HTTP cache) and holds the response until the
click. The Navigation API's `precommitHandler` is the place to wait for that
fragment so the URL commits only when the content is ready; it is in HTML and in
Chrome and Firefox. Route-matching CSS (`:navigation-source` already in Chrome 156) can show pending state without script. `prerender_until_script` is
interesting for the opposite strategy, prerendering the whole next document with
Angular's scripts held back, but it is a whole-document tool and has no ship
date.

If **progressive shells** ever ship, they would make a plain `<a href>` behave
like the snippet in 7.2 with no client code: same document kept, shell bytes
skipped, `<template for>` patches streamed in. Angular would still have to
notice and hydrate the new content, in a page whose JS state survived the
navigation.

### 7.5 Swapping without losing state, and transitions

- `moveBefore()` (Chrome 133, Firefox 144) can move an already hydrated island
  from the old range into the new one without reloading it, for things that
  should survive a route change (a player, a chat iframe). The platform's own
  answers, `preserve` and `contentrevision`, are drafts.
- `element.startViewTransition()` (Chrome 147) can animate the outlet alone, and
  several fragments at once; `document.startViewTransition()` is the portable
  fallback.

### 7.6 Hydrating in isolation: nothing in the platform

None of these proposals knows about components, injectors or hydration, and the
README says the design should leave room for frameworks rather than replace them.
What the platform hands Angular is DOM in the right place at the right time. The
fragment still has to arrive with everything [docs/component-ssr-cache](../component-ssr-cache/README.md)
§3 lists as belonging to a region of a server render: `ngh` numbers and the
serialized views they index, `@defer` block ids, template ids that are only valid
in the process that produced them, event-replay types, component styles and
transfer state. A fragment rendered by a separate request is a separate render,
so those numbers start from zero and must either be namespaced or merged into
the running app's view of them. That is the same repair problem the SSR cache
spike solved for stored regions, and the same one `HydrationStream.extract()`
solves for streamed `@defer` blocks. Whether a fragment hydrates as a view inside
the running application or as a separately bootstrapped root sharing an
environment injector is an Angular question; no platform feature makes either
easier.

Both were since run in a browser, together with rendering the fragment on the
server without its page and the template ids that differ per process:
[fragment-rendering.md](./fragment-rendering.md). What was then
built from it, a router-level library tried in the movies app and a demo, is in
[fragment-navigation.md](./fragment-navigation.md).

### 7.7 In one table

| Platform piece                               | Fetch            | Swap                    | Stream               | Hydrate in isolation | Where it is today                         |
| -------------------------------------------- | ---------------- | ----------------------- | -------------------- | -------------------- | ----------------------------------------- |
| `<template for>` + `<?start>`/`<?end>`       | no               | yes, native             | yes, in the document | no                   | HTML; Chrome 150, Firefox Nightly         |
| `streamAppendHTMLUnsafe({ runScripts })`     | no (use `fetch`) | yes, with patches       | yes                  | no                   | HTML; Chrome 157                          |
| `<template for src>`                         | yes              | yes                     | yes                  | no, strips scripts   | stage 1; Chrome flag                      |
| Progressive shells                           | yes, on `<a>`    | yes                     | yes                  | no                   | explainer only                            |
| Route matching (`@navigation`, `:link-to()`) | no               | no                      | no                   | no                   | CSS draft; one pseudo-class in Chrome 156 |
| Navigation API `precommitHandler`            | no               | controls commit timing  | no                   | no                   | HTML; Chrome 141, Firefox 147             |
| Speculation Rules                            | whole documents  | no                      | no                   | no                   | Chrome; partial elsewhere                 |
| `moveBefore()`                               | no               | keeps state across swap | no                   | keeps hydrated nodes | DOM; Chrome 133, Firefox 144              |
| Element-scoped View Transitions              | no               | animates it             | no                   | no                   | Chrome 147                                |
| Triptych `target`                            | yes, on click    | yes                     | not specified        | no                   | unpublished draft                         |

---

## Could not confirm

- Which Firefox release ships `<template for>`, and whether a pref gates it in
  Nightly.
- Why Chrome's streaming methods moved from 152/154 to 157; I only have the
  three sources disagreeing in sequence.
- Whether Safari 27.3's speculation rules include prerender, and whether it
  supports the `precommitHandler` option.
- Whether Portals code is still in Chromium.
- Any vendor position on fragment includes, progressive shells, or Triptych's
  `target`.
- The `buffered` attribute in the fragment-include demo; it is not in the
  explainer.

## Reading list

In reading order.

1. [Chrome docs: Declarative partial updates](https://developer.chrome.com/docs/web-platform/declarative-partial-updates)
   (updated 2026-09-08). The shipped syntax for both APIs, their restrictions and
   the polyfills, in one page.
2. [Patching explainer](https://github.com/WICG/declarative-partial-updates/blob/main/patching-explainer.md).
   Why markers are processing instructions, the rules for ranges and nesting,
   and the rejected alternatives.
3. [HTML Standard: `template` `for` attribute](https://html.spec.whatwg.org/multipage/scripting.html#attr-template-for)
   and [processing instruction parsing](https://html.spec.whatwg.org/multipage/parsing.html#processing-instruction-open-state).
   The normative behaviour, including scope and failure cases.
4. [whatwg/html#11818](https://github.com/whatwg/html/pull/11818). How the design
   changed from `contentmethod` to markers, and the error-handling debate.
5. [Dynamic markup explainer](https://github.com/WICG/declarative-partial-updates/blob/main/dynamic-markup-revamped-explainer.md)
   and [whatwg/html#12758](https://github.com/whatwg/html/pull/12758). The
   streaming methods, `runScripts`, and how scripts behave in a stream.
6. [whatwg/html#2142](https://github.com/whatwg/html/issues/2142). Ten years of
   the "stream into an element" request, for the problems people hit.
7. [Fragment include explainer](https://github.com/WICG/declarative-partial-updates/blob/main/fragment-include-explainer.md)
   and [whatwg/html#13195](https://github.com/whatwg/html/issues/13195). The
   include design, its sanitizing and MIME rules, and why earlier includes failed.
8. [Progressive shell explainer](https://github.com/WICG/declarative-partial-updates/blob/main/progressive-shell-explainer.md).
   The platform's version of "navigate by streaming into the existing page".
9. [Template MutationObserver explainer](https://github.com/WICG/declarative-partial-updates/blob/main/template-mutation-observer-explainer.md)
   and [parse-end MutationObserver explainer](https://github.com/WICG/declarative-partial-updates/blob/main/parse-end-mutation-observer-explainer.md).
   How a framework might learn that a patch started, finished or failed.
10. [Hide while loading explainer](https://github.com/WICG/declarative-partial-updates/blob/main/partial-render-blocking-explainer.md).
    The Suspense-like reveal the platform is considering.
11. [Route matching explainer](https://github.com/WICG/declarative-partial-updates/blob/main/route-matching-explainer.md)
    and [CSS Navigation Level 1](https://drafts.csswg.org/css-navigation-1/).
    Pending UI and transitions from CSS.
12. [WICG repo README](https://github.com/WICG/declarative-partial-updates/blob/main/README.md).
    The overall framing and alternatives (iframes, htmx-style targets, `<slot>`);
    read past the outdated attribute names.
13. [Mozilla #1369](https://github.com/mozilla/standards-positions/issues/1369),
    [Mozilla #1370](https://github.com/mozilla/standards-positions/issues/1370),
    [WebKit #628](https://github.com/WebKit/standards-positions/issues/628),
    [WebKit #629](https://github.com/WebKit/standards-positions/issues/629).
    What the other engines said, briefly.
14. [Open WICG issues](https://github.com/WICG/declarative-partial-updates/issues),
    especially [#104](https://github.com/WICG/declarative-partial-updates/issues/104),
    [#103](https://github.com/WICG/declarative-partial-updates/issues/103) and
    [#117](https://github.com/WICG/declarative-partial-updates/issues/117). The
    edges a streaming framework will hit.
15. [Navigation API precommit handlers](https://github.com/WICG/navigation-api#precommit-handlers).
    The commit-timing hook for a fetched swap.
16. [prerender_until_script explainer](https://github.com/WICG/nav-speculation/blob/main/prerender-until-script.md).
    The newest whole-document preloading option.
17. [Triptych](https://triptychproject.org/) and
    [whatwg/html#12330](https://github.com/whatwg/html/issues/12330). The
    htmx-style counterpart and how it plans to sit on top of `<template for>`.
18. [whatwg/html#2791](https://github.com/whatwg/html/issues/2791). The include
    thread's history, for context only; it now points at #13195.
19. [WICG/portals README](https://github.com/WICG/portals). Why the whole-document
    approach was set aside.
20. Framework docs for comparison: [Next.js prefetching](https://nextjs.org/docs/app/guides/prefetching),
    [Turbo Streams](https://turbo.hotwired.dev/handbook/streams),
    [Astro server islands](https://docs.astro.build/en/guides/server-islands/).
21. [Web fragments on Ryan Carniato's stream](./web-fragments-stream.md)
    (2025-10-24) and its [transcript](./web-fragments-stream-transcript.md).
    Micro-frontends that stream into the live page, from the people running
    them on Cloudflare's dashboard, and what they want from the platform.
