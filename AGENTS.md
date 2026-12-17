You are an expert in TypeScript, Angular, and scalable web application development. You write functional, maintainable, performant, and accessible code following Angular and TypeScript best practices.

## TypeScript Best Practices

- Use strict type checking
- Prefer type inference when the type is obvious
- Avoid the `any` type; use `unknown` when type is uncertain

## Angular Best Practices

- Always use standalone components over NgModules
- Must NOT set `standalone: true` inside Angular decorators. It's the default in Angular v20+.
- Do NOT set `changeDetection: ChangeDetectionStrategy.OnPush` explicitly. `OnPush` is the default in Angular v22+.
- Use signals for state management
- Implement lazy loading for feature routes
- Do NOT use the `@HostBinding` and `@HostListener` decorators. Put host bindings inside the `host` object of the `@Component` or `@Directive` decorator instead
- Use `NgOptimizedImage` for all static images.
  - `NgOptimizedImage` does not work for inline base64 images.

## Accessibility Requirements

- It MUST pass all AXE checks.
- It MUST follow all WCAG AA minimums, including focus management, color contrast, and ARIA attributes.

### Components

- Keep components small and focused on a single responsibility
- Use `input()` and `output()` functions instead of decorators
- Use `model()` for two-way bound properties with `[(prop)]` syntax instead of pairing `input()` with `output()`
- Use `computed()` for derived state
- Use `linkedSignal()` for state derived from multiple reactive sources that must stay synchronized
- Prefer inline templates for small components
- Prefer Signal Forms (`@angular/forms/signals`) for new forms. They are stable in Angular v22+ and provide signal-based state, type-safe field access, and schema-based validation
- When not using Signal Forms, prefer Reactive forms instead of Template-driven ones
- Do NOT use `ngClass`, use `class` bindings instead
- Do NOT use `ngStyle`, use `style` bindings instead
- When using external templates/styles, use paths relative to the component TS file.

## State Management

- Use signals for local component state
- Use `computed()` for derived state
- Keep state transformations pure and predictable
- Do NOT use `mutate` on signals, use `update` or `set` instead

## Templates

- Keep templates simple and avoid complex logic
- Use native control flow (`@if`, `@for`, `@switch`) instead of `*ngIf`, `*ngFor`, `*ngSwitch`
- Use the async pipe to handle observables
- Do not assume globals like (`new Date()`) are available.

## Services

- Design services around a single responsibility
- Use the `providedIn: 'root'` option for singleton services
- Prefer the `@Service` decorator over `@Injectable({providedIn: 'root'})` for new singleton services (Angular v22+)
- Use the `inject()` function instead of constructor injection

## This project

Streamed SSR for Angular 22, as an Nx workspace over pnpm, published as
`@push-based/ngstream-*` packages. Read `README.md` for how the pieces fit
together; the short version:

- **Layout**: `apps/demos/movies` (the TMDB movie browser) and
  `apps/demos/streaming` (streamed hydration shown step by step, with an
  in-process fake API) are private apps, each deployed as a Cloudflare Worker.
  `packages/core` (`@push-based/ngstream-core`: the renderer, inline
  runtime and client, runtime-agnostic) and the runtime adapters are published to npm:
  `packages/adapters/cloudflare` (`createStreamingWorker()`), `packages/adapters/node`
  (`node:http`, Connect, Express, and a Vite dev plugin), `packages/adapters/fastify`,
  `packages/adapters/nestjs` (on Express or Fastify), `packages/adapters/aws-lambda`,
  `packages/adapters/nitro` and `packages/adapters/angular-cli` (`withStreaming()` for
  `@angular/ssr`'s engine, for Angular CLI apps), each
  `@push-based/ngstream-<name>`. Runtimes that
  speak `Request`/`Response` natively (Hono, Deno, Bun, Fastly, Vercel,
  Netlify, Azure Functions, a Service Worker) have a docs recipe and an
  example, but no package. `apps/docs` is the documentation site (prerendered,
  GitHub Pages), `libs/design-system` (`@ngstream/design-system`,
  private) the design system the demo and the docs share, and `press-kit`
  (`@ngstream/press-kit`, private) the logo.
- **Where an app goes**: `apps/demos/<name>` when it shows a feature to people who
  visit it (deployed when it has a `deploy` script), `apps/examples/<runtime>` when it shows how to set up one runtime;
  the docs site is `apps/docs`. The folder says the kind, so the name in it does
  not repeat it. The project name (`name` in `package.json`) keeps it, because
  Nx and pnpm need it unique: `demo-<name>`, `example-<runtime>`
  (`pnpm nx build example-node`). A Worker's `name` in `wrangler.jsonc` is its
  public URL; do not change it to match.
- **Platform router (experimental)**: `packages/platform-router`
  (`@push-based/ngstream-platform-router`) renders the routed component alone on a
  client-side navigation and hydrates it: `platformRoutes()`, `<platform-router-outlet />`
  and `createPlatformRouterHandler()`. `renderOn` chooses between that and a
  render in the browser: a value or a rule (a function asked at each
  navigation), on a `routerLink`, in a route's `data`, on the outlet, in
  `platformRoutes()` and in `providePlatformRouter()`, asked in that order.
  `transferResources()` around a route's `resources` sends their values with
  the server's HTML, and to the server when asked (`toServer`). With
  `loadOn: 'server'` the browser never runs the function: it asks the server
  for the values (a request to the fragment's URL with `x-fragment-only: resources`,
  answered by `loadRouteResources()` without a render).
  `fetchFragmentFromPage`, as the `FRAGMENT_LOADER`, cuts a fragment out of a
  prerendered page's own file, so no server renders for a click.
  `apps/demos/movies` uses it, and
  `apps/demos/platform-router` (`pnpm dev:platform-router`, deployed by CI like the other
  demos) shows it with an in-process fake API.
  Both build with `platformRouterBuild()` in their `vite.config.ts`, which gives the
  browser bundle and the Worker one build id; a server of another build
  answers a fragment request with `204`. A fragment is what is sent, one
  page's HTML with what hydration needs; the feature is the platform router. In an
  app with `provideStreamHydration()` and `streamHttpInterceptor` a fragment comes
  in parts (`application/x-ndjson`, a line of JSON each: the component first,
  then a `FragmentChunk` per flush), rendered with core's `RequestTracker` and
  `ChunkRenderer` and applied through `StreamHydrationClient.join()`; without
  them, and for a request that does not accept that type, it is whole. It supports Angular from 21.2.13 on:
  before that, `createApplication()` cannot be given a server platform. The
  compat matrix checks a navigation with it, to a page whose fragment comes in
  two parts, and one with `<router-outlet />` on 19 and 20. What was measured and what does not work yet is in
  `docs/partial-html-updates/fragment-navigation.md`; keep that record and the
  docs true when the package changes: the guides in
  `apps/docs/src/content/platform-router/`, a page per API in `content/api/`, and
  their overview in `reference/platform-router.md`. The guides show
  `apps/examples/platform-router`, an `ng new --ssr` app without an adapter: the pages
  take its files in with `<!-- code … -->`, so change the app, not a copy.
- **Server render cache (experimental)**: `packages/ssr-cache`
  (`@push-based/ngstream-ssr-cache`) keeps the HTML of a component marked with
  `*ssrCache="key"` and writes it into the next response with that key:
  `SsrCache`, and `provideSsrCache()` and `SsrCacheStore` in `/server`. The
  component is still created and run, with a renderer that builds nothing, so
  it saves rendering and not data. The core knows nothing of keys: the package
  fills the slot that its renderer provides as `READY_MARKUP`
  (`packages/core/src/server/ready-markup.ts`), and only while a page streams.
  What must not break: a part is kept only from a response that finished, its
  `ngh` and `ngb` numbers are renumbered for the response it goes into, and a
  part that cannot be kept is rendered as if the cache were not there.
  `checkRate` renders anyway and compares, always in development, so nothing is
  reused there: test reuse in a production build. The compat matrix does, with
  `/cached` and `/leak` in its fixture. `apps/demos/ssr-cache`
  (`pnpm dev:ssr-cache`) shows it, and is not deployed: it has no `deploy`
  script. The docs are the four pages in `apps/docs/src/content/caching/` and
  `reference/ssr-cache.md`. The prototype before it, in
  `docs/component-ssr-cache/`, also had caches for a whole route, which are
  not in the package; its measured numbers change only with that record.
- **`packages/` or `libs/`**: `packages/` is what we publish, `libs/` is private
  code the apps share, and a lib never depends on a package. What connects the
  core to one runtime is a runtime adapter and goes in `packages/adapters/`;
  everything else we publish sits directly in `packages/`. A lib moves to
  `packages/` when we decide to publish it. In a package with code for both
  sides, `src/client/` runs in the browser, `src/server/` on the server, and
  `src/shared/` holds only what both import. The core also has
  `src/angular/`, for what it knows about Angular's internals (slots in its view
  arrays, hydration data keys, tokens it does not export), whichever side uses
  it: put a new assumption of that kind there, not next to the code that needs
  it. `client/` and `server/` never import each other.
- **Runtime examples**: each adapter has one `apps/examples/<runtime>` (private,
  not deployed) that renders the same page, `libs/stream-example`
  (`@ngstream/stream-example`): a shell sent at once and one widget whose
  in-process fake API answers 2 s later. An example holds only `index.html`,
  `src/main.ts`, `src/app/app.config*.ts` and its server entry;
  `apps/examples/cloudflare` is the reference to copy. It streams when the
  shell arrives at once and the widget's `<template data-ngs>` chunk about 2 s
  later (`curl -N`); anything else means something buffered. `apps/examples/node` is
  the exception: its page is the one the setup pages show, taken from its files.
- **Toolchain**: Nx runs the tasks (`pnpm nx <target> <project>`,
  `run-many`, `affected`); targets are inferred from each `package.json`'s
  scripts, which call Vite+ (`vp`). Angular is compiled by
  `@push-based/vite-plugin-ngp`, except in `apps/examples/angular-cli` and
  `apps/examples/platform-router`, apps made by `ng new --ssr` and built by
  `ng build` (their `package.json` scripts call `ng`). Nowhere else is there an `angular.json`; `@nx/angular`
  does not apply here. At the root: `pnpm dev` /
  `dev:demo` / `build` / `ready`. Run `vp check` before committing; it formats
  with Oxfmt (not Prettier), lints with Oxlint and enforces module boundaries.
  Import from `vite-plus`, not `vite`. Use pnpm, never npm.
- **Packages**: in this repo the apps import the packages' TypeScript source,
  and ngp compiles it with each app; `vp pack` builds `dist/` only for
  publishing. Packages must not import from an app, the core must not import
  an adapter or any runtime-specific API (only web `Request`, `Response` and
  streams), and an adapter imports only the core, or another adapter it is
  built on (Fastify and NestJS on Node, NestJS on Fastify). The Nx tags in each
  `package.json` enforce this. Take what a package needs as options, the way
  `createStreamingHandler()` takes the root component, config and
  `loadTemplate`. Packages carry no Angular decorators (they are not compiled
  by Angular when published): provide services through an `InjectionToken`
  with a factory, as `STREAM_HYDRATION_CLIENT` does. `packages/platform-router`
  (for `<platform-router-outlet />` and `renderOn`) and `packages/ssr-cache` (for
  `*ssrCache`) are the exceptions: their builds run `ngc` in partial
  mode into `out-tsc/`, and `vp pack` bundles that.
- **New runtime adapter**: a new `packages/adapters/<runtime>` named
  `@push-based/ngstream-<runtime>`, tagged `type:package` and
  `runtime:<runtime>`, depending on the core with `workspace:*`, wrapping
  `createStreamingHandler()`. Add its tag to the boundary rules in
  `vite.config.ts`. Everything under `packages/` is released together. Make a
  package only when a runtime doesn't speak `Request`/`Response` or needs
  shared plumbing; otherwise a docs recipe and an `apps/examples/<runtime>` are
  enough. Every adapter's example answers a missing `/assets/*` with `404` and
  renders `/index.html` as a page; keep new ones the same.
- **Releases**: `nx release`, one fixed group, versions from conventional
  commits, run by `.github/workflows/release.yml`. Commit messages are
  therefore conventional (`feat(core): …`, `fix(cloudflare): …`).
- **SSR**: streamed by `packages/core/src/server/`; the browser hydrates the
  shell while the response is still open. `createStreamingHandler()` falls back
  to a buffered `renderApplication` if streaming fails before its first byte.
  Outside `apps/examples/angular-cli` and `apps/examples/platform-router`,
  `@angular/ssr` is **not** used, so
  `AngularAppEngine`, `serverRoutes`, per-route render modes and SSR status
  codes are unavailable there. With the Angular CLI, `withStreaming()`
  (`packages/adapters/angular-cli`) leaves `@angular/ssr` in charge and only streams its
  `RenderMode.Server` routes; the renderer it calls has to be exported from
  the app's `main.server.ts`, whose bundle has its own copy of Angular.
- **Streaming**: content that depends on HTTP data belongs in a `@defer` block
  with a `hydrate` trigger, placed directly inside an element; prefer
  `hydrate when <its data is there>`. Read the docs' "How it works" and
  "Making something stream" pages (`apps/docs/src/content/`) before changing
  `packages/core/`, and verify such changes the way the README's "Verifying a
  change to the packages" describes, in both Worker apps. `docs/out-of-order-streaming/` is the
  pre-implementation research, not a description of the current code.
- **Demo**: four pages, and only what needs a live streamed response, which
  the static docs cannot show. `/` (`apps/demos/streaming/src/app/example/`) is
  the real thing with one widget, timed as its HTML arrives and as it hydrates;
  keep it simple. `/walkthrough` and `/inspect` hold everything more involved,
  for seeing the details and for debugging. `/replay` is for event replay: the
  home page drawing's three parts (one in the shell, two streamed), each with a
  button to click before Angular has hydrated it. A streamed part stays server
  HTML for a few seconds there, and `?boot=<ms>` starts Angular late (read in
  `src/main.ts`), so there is time to click. Every box in `apps/demos/streaming`
  states what is happening at that step, and no more: the why, the how, the
  code and the rules are in the docs, which each page links to
  (`src/app/links.ts`). If a change to `packages/` changes what happens, its
  API or its wire format, update the demo's text and the docs with it; the
  hand-written code is in the docs' "Making something stream" and in the
  `response` figure (`apps/docs/src/app/figures/response-player.ts`).
  Quotes in the docs' "Why stream out of order" are verbatim from the linked
  sources; do not reword them.
- **Docs vs demo**: the demo shows (live streams, and what can only be seen in
  one); the docs explain. Their contents follow the features: streaming,
  the platform router and the server render cache are an area each, next to a
  start, the runtimes and going live. An area is a section of `DOCS` in `nav.ts`:
  a tab at the top, whose pages are the whole sidebar while the reader is in it,
  so a feature's background and API are with its guide. A section whose feature is not
  ready has a `status` in `nav.ts`, shown next to its name; change it there when
  that changes. Written explanation goes in `apps/docs/src/content/`, not in the demo
  or the README, and so does anything that needs no request: a code sample, a
  comparison, or a drawing. A drawing that moves is a figure: a component in
  `apps/docs/src/app/figures/`, listed in `names.ts` and placed in a page with
  `<!-- figure <name> -->`. Two have fixed times and made-up content: `race`,
  the same page sent three ways, and `response`, one response stepped through.
  Two are storyboards that do not move (`figures/storyboards.ts`): `navigation`,
  a click rendered by the browser and by a fragment, and `render-cache`, two
  requests with a part kept in between. They show an order, not times.
  Three draw a recording (`figures/analog-recording.ts`) for the Analog
  comparison: `analog-replay`, one page loading through Analog buffered,
  Analog streamed and this library on one clock at recorded speed,
  `analog-steps`, Analog's renderer and this library a moment at a time, and
  `analog-timeline`, a chart of when each part was readable and clickable.
  Their numbers and the page's change together, from a new recording. A
  fourth, `analog-patch`, follows an Angular change from the build to the
  reader in both, read from their source rather than measured.
  A docs page is a Markdown file plus an entry in `src/app/docs/nav.ts`; a
  runtime's setup page is listed under "Runtimes" there, with its `runtime`
  facts (its adapter, if any, and its example app). Read
  `apps/docs/README.md` for the Markdown extras and how links work. The docs
  are static: `vp build` plus `scripts/prerender.ts`, no Worker, so nothing
  there may depend on a request.
  What an app calls has a page of its own in `content/api/`: import, signature,
  an options table, what it answers, usage from simple to advanced, good to know,
  see also. A package's page in `content/reference/` is the overview: a table of its
  APIs and where each goes, then what only an adapter's author needs. An adapter
  with one or two small APIs (Angular CLI, Cloudflare, AWS Lambda, Nitro) has it all on that page.
  When an option changes, change its table.
  The docs' home page is the exception to "the docs explain": it is
  the pitch, and the areas behind it hold everything else. It says what the project is, "the performance toolkit for Angular SSR" (not "the Angular SSR toolkit": Angular's older press kits asked others to say "X for Angular" and not "Angular X"), and the
  three moments it makes fast: the first load (out-of-order streaming, its name wherever the feature is named; "streaming" in running text), the next click (the platform router) and the next
  visitor (server render cache, likewise its name; "caching" stays in the URLs). The README, the introduction, the footer, `page-head.ts` and
  `llms.ts` say the same; change them together. The first screen says it,
  with the two ways on (get started, the live demo), and shows the three next to
  each other, each with a mark of its own, `src/app/home-moments.ts`: crossing
  strands, one strand that answers a click, a component tree with a branch that is reused. The
  first one's parts go through the three states of a streamed part (empty, HTML,
  hydrated) and arrive out of order: top, bottom, middle. In the
  second the old page stays until the new one is there, with no empty state in
  between. In the third a shape on its way down is an input: the branch kept with
  the same one is reused whole, the other is rendered again. The
  marks are symbols: no words in them, the logo's gradient for what the feature
  is about and grey for the rest, played once and again when pointed at. What
  happens in detail is drawn in the areas, where the cards lead. Then come the
  servers and platforms it runs on, with their logos, and that is all: no code,
  numbers, limits or further drawings on it, and not the areas' tabs either. A
  feature's status on its card comes from `nav.ts`.
- **Styles (demo and docs)**: both use the PushBased design system in
  `libs/design-system/` (read its `README.md`). Use its tokens and the
  `.pb-*` component classes and `.text-*` type styles; never hard-code colours,
  spacing or radii. `apps/demos/streaming/src/styles.css` maps the demo's meaning colours
  (`--server`, `--placeholder`, `--chunk`, `--hydrated`) onto its state scales.
- **Logo**: `press-kit/` is the one copy of the logo, and its `README.md` says
  which file is for what. The demo and the docs import the symbol from it
  (`@ngstream/press-kit/...`), and the docs publish the folder under
  `press-kit/` and show it on the "Press kit" page. Each app's `public/`
  holds copies of `press-kit/favicon/`'s `favicon.ico`, `favicon.svg` and
  `apple-touch-icon.png`. Do not redraw, recolour or inline the logo; add a
  file to the kit instead.
- **Server entry**: each Worker app's `src/worker.ts`, a Workers `fetch` handler. It
  runs in workerd: no `node:fs`, no `window`, no Node globals. Check any new
  server-side dependency against that before reaching for it. The movies
  Worker answers crawlers with `403` before rendering (`src/crawlers.ts`, by
  `User-Agent`) and its `public/robots.txt` disallows everything: a crawl
  costs a render per page. A check that sends a crawler's `User-Agent` gets
  that `403`, not the page.
- **Angular version is pinned to exactly `22.3.0-rc.0`** in every project.
  Do not bump any `@angular/*` package on its own; ngp imports private
  `@angular/compiler-cli` APIs and only works against that exact release.
  The packages themselves support more (19.2.22+, 20.3.21+, 21.2.13+, 22):
  `compat/` is an Angular CLI app outside the workspace that
  `node compat/run.mjs --angular <minor> --mode <zoneless|zone>` installs,
  builds and checks (curl-style timing plus headless Chrome) against one
  version, and `.github/workflows/compat.yml` runs it as a matrix. Change the
  peer ranges only together with that matrix, and run the affected rows
  locally after changing anything in `packages/core` or `packages/adapters/angular-cli`
  that touches Angular's internals.
- **Styles**: component `styleUrl` files go through Vite's Sass pipeline. Inline
  `styles` are plain CSS only, no Sass there.
- **Icons (movies)**: `<fast-svg name="...">`. Adding an icon means dropping the
  file in `apps/demos/movies/public/assets/svg-icons/` _and_ registering it in
  `apps/demos/movies/src/app/renderer/svg-icons.ts`, or it will not render during SSR.

### Source code reference

Source for dependencies may be fetched into `opensrc/` (gitignored) for reading
implementation details rather than types alone:

```bash
npx opensrc <package>           # npm package
npx opensrc <owner>/<repo>      # GitHub repo
```

Anything already in `opensrc/` predates the move to Angular 22 and Vite, so
re-fetch before trusting it.
