<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="press-kit/logo/ngstream-logo-on-dark.svg" />
    <img src="press-kit/logo/ngstream-logo.svg" alt="NgStream" width="500" />
  </picture>
</h1>

The performance toolkit for Angular SSR. Angular's server renders a page whole and
sends it whole; this works on the parts of a page, at three moments of a visit:

- **Out-of-order streaming**, for the first load. The page goes out at once, its
  slow parts follow in the same response as each is ready, and the browser starts hydrating while it is
  still arriving.
- **Platform router** (experimental), for the next click. The server
  renders the component the router is about to show, alone, and the browser
  hydrates it.
- **Server render cache** (experimental), for the next visitor. A component the
  server has rendered is kept, and written into the next response that has the
  same key.

The repo holds the packages, their docs, and the apps that use them:

- **[The docs](https://push-based.github.io/ngstream/)** explain
  each of the three, how to set it up on your server, how to run it in
  production, and the API.
- **[The demo](https://ngstream-demo.chris-holder.workers.dev/)** shows
  it happening, which a static page cannot: a widget streamed into an open
  page and timed, a walkthrough with a log of each step, and every flush of a
  response as it arrives.
- **[The platform router demo](https://ngstream-fragments-demo.chris-holder.workers.dev/)**
  logs what each navigation fetched, with a switch that turns fragments off.
- **[The movie browser](https://ngstream-movies.chris-holder.workers.dev/)** is
  a real app, on the TMDB API, that streams its first load and navigates by
  fragment.

It works with the Angular CLI: an app made by `ng new --ssr` keeps
`@angular/ssr` and its server routes, and the routes it renders on the server
stream. Beyond that, this repo compiles Angular with [ngp][ngp] through Vite,
and streams from any server that speaks web `Request` and `Response`:
Cloudflare Workers, Node and its frameworks (Express, Fastify, NestJS, Koa),
Hono, Deno, Bun, Fastly Compute, Vercel, Netlify, AWS Lambda, Azure Functions,
and the hosts Nitro deploys to. The demos run as Cloudflare Workers: the server bundle runs
directly in workerd, static assets are served by Cloudflare's `ASSETS` binding,
and every navigation falls through to the rendering Worker.

## Stack

| Concern   | Choice                                                                   |
| --------- | ------------------------------------------------------------------------ |
| Framework | Angular 22 (standalone, zoneless, signal-based APIs)                     |
| Compiler  | [`@push-based/vite-plugin-ngp`][ngp] — Angular's Rust/TS preprocessor    |
| Toolchain | [Vite+][vite-plus] (`vp`): Vite 8, Oxlint, Oxfmt, library packing        |
| Workspace | [Nx][nx] (task graph, cache, `affected`, release) over pnpm workspaces   |
| SSR       | Streamed, with hydration starting before the response ends; see below    |
| Host      | The apps: Cloudflare Workers via [`@cloudflare/vite-plugin`][cfvite]     |
| State     | [`@rx-angular/state`](https://www.rx-angular.io/)                        |
| Icons     | [`@push-based/ngx-fast-svg`](https://github.com/push-based/ngx-fast-svg) |
| Data      | TMDB REST API (v3 + v4)                                                  |

[ngp]: https://github.com/push-based/vite-plugin-ngp
[cfvite]: https://developers.cloudflare.com/workers/vite-plugin/
[vite-plus]: https://viteplus.dev/guide/
[nx]: https://nx.dev/

## Layout

An Nx workspace over pnpm workspaces. Apps are private, and grouped by what
they are for: the demos in `apps/demos/` deploy as Workers, the examples in
`apps/examples/` show one runtime each. An app's project name keeps that kind
(`demo-movies`, `example-node`). Everything under `packages/` is published to
npm under `@push-based/`:

| Path                            | What                                                                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/demos/movies`             | The TMDB movie browser. The `ngstream-movies` Worker.                                                                                               |
| `apps/demos/streaming`          | Streamed hydration, step by step, with no external API. The `ngstream-demo` Worker.                                                                 |
| `apps/demos/platform-router`    | The platform router: one page's component rendered on the server per navigation. [Live](https://ngstream-fragments-demo.chris-holder.workers.dev/). |
| `apps/demos/ssr-cache`          | Server render cache: a page with two parts that are kept and one that is the visitor's own, and the server's counts. Not deployed.                  |
| `apps/docs`                     | The documentation site: Angular, prerendered by ngp, published to GitHub Pages.                                                                     |
| `packages/core`                 | `@push-based/ngstream-core`: the streaming renderer, its inline runtime and the client.                                                             |
| `packages/adapters/cloudflare`  | `@push-based/ngstream-cloudflare`: `createStreamingWorker()`, over the Workers `ASSETS` binding.                                                    |
| `packages/adapters/node`        | `@push-based/ngstream-node`: `node:http`, Connect and Express, with a Vite plugin for dev.                                                          |
| `packages/adapters/fastify`     | `@push-based/ngstream-fastify`: a Fastify plugin, and the route handler it is built on.                                                             |
| `packages/adapters/nestjs`      | `@push-based/ngstream-nestjs`: a Nest module, on `platform-express` or `platform-fastify`.                                                          |
| `packages/adapters/aws-lambda`  | `@push-based/ngstream-aws-lambda`: a response-streaming handler for a Lambda Function URL.                                                          |
| `packages/adapters/nitro`       | `@push-based/ngstream-nitro`: an h3 handler and a Vite plugin, for every Nitro preset.                                                              |
| `packages/adapters/angular-cli` | `@push-based/ngstream-angular-cli`: `withStreaming()`, for `@angular/ssr` in Angular CLI apps.                                                      |
| `packages/platform-router`      | `@push-based/ngstream-platform-router`: the platform router, experimental: an outlet, a routes helper, a server handler and a Vite plugin.          |
| `packages/ssr-cache`            | `@push-based/ngstream-ssr-cache`: the server render cache, experimental: a directive for a component, a server provider and a store.                |
| `apps/examples/*`               | One small app per runtime, all rendering `libs/stream-example`. Built in CI, not deployed.                                                          |
| `apps/examples/angular-cli`     | An app made by `ng new --ssr`, built by `ng build`, with `@angular/ssr` streaming. Built in CI.                                                     |
| `apps/examples/platform-router` | The app the platform router's docs show: `ng new --ssr`, with no adapter. Built in CI.                                                              |
| `compat`                        | An Angular CLI app and the script that checks the packages against one Angular version, for CI.                                                     |
| `libs/stream-example`           | `@ngstream/stream-example`: the page every example renders, a shell and one slow widget.                                                            |
| `libs/design-system`            | `@ngstream/design-system`: the PushBased design system the demo and the docs share. Private.                                                        |
| `press-kit`                     | The logo in every form: symbol, lockups, favicons and the social preview, with how to use them.                                                     |
| `nx.json`                       | Task defaults, cache inputs and outputs, and the release group.                                                                                     |
| `vite.config.ts`                | Workspace-wide lint (module boundaries included) and format settings.                                                                               |

The core is runtime-agnostic: it speaks web `Request`, `Response` and streams,
and nothing else. A runtime adapter only says how to fetch `index.html` and what
the server entry looks like; `packages/adapters/cloudflare` is a single call to
the core's `createStreamingHandler()`. A runtime that already hands the server
a web `Request` (Hono, Deno, Bun, Fastly, Vercel, Netlify, Azure Functions)
needs no adapter at all: its docs page is a recipe around the core. The
packages are for the ones that don't (Node and its frameworks, AWS Lambda) and
for Nitro. Each runtime's docs page is listed under
[Installation](https://push-based.github.io/ngstream/docs/getting-started/installation).

An app needs two things:

```ts
// src/app/app.config.ts
import { provideStreamHydration, streamHttpInterceptor } from '@push-based/ngstream-core';

providers: [
  provideHttpClient(withInterceptors([streamHttpInterceptor /* , ... */])),
  provideClientHydration(/* ... */),
  provideStreamHydration(), // after provideClientHydration()
];

// src/worker.ts
import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { createStreamingWorker } from '@push-based/ngstream-cloudflare';

export default createStreamingWorker({
  rootComponent: App,
  config, // the server ApplicationConfig
  eventDispatchContract, // for withEventReplay()
  allowedHosts: ['localhost', 'my-app.example.workers.dev'],
}) satisfies ExportedHandler<Env>;
```

Inside this repo, the apps import the packages' TypeScript source (each
package's `exports` points at `src/`) and ngp compiles it with the app, so
`dev` never waits on a package build. Published packages are built with
`vp pack` to ESM and `.d.ts`; `publishConfig` swaps `exports` over to `dist/`
when pnpm packs them. The packages carry no Angular decorators, so they need no
partial compilation and work in any Angular build. `packages/platform-router`
and `packages/ssr-cache` are the exceptions: `<platform-router-outlet />` and `*ssrCache`
are directives, so their builds run Angular's
compiler (`ngc`, in partial mode) before `vp pack`.

**Module boundaries.** Each `package.json` carries Nx tags, and
`nx/enforce-module-boundaries` (run by Oxlint in `vp check`) holds them:
packages never import an app or a private lib, the core (`runtime:agnostic`)
never imports an adapter, and an adapter imports only the core, except where
it is built on another one (Fastify and NestJS on the Node adapter, NestJS on
the Fastify one). `libs/` holds
code shared by the apps that is never published.

## Requirements

ngp ships an unofficial build of Angular's preprocessor, which constrains the
toolchain more than a normal Angular app:

- **macOS or Linux (glibc), x64 or arm64.** Elsewhere — Alpine included — set
  `engine: 'wasm'` in the `ngp()` options. Windows is untested outside WSL 2.
- **Node 26.**
- **pnpm.** `packageManager` in `package.json` names the version; Vite+ and
  Corepack both pick it up.
- **Every `@angular/*` package pinned to exactly `22.3.0-rc.0`.** ngp imports
  private APIs from `@angular/compiler-cli`, so no other version works. pnpm
  warns about, but accepts, the Angular libraries' peer ranges, which never
  match a prerelease.

## Getting started

```bash
pnpm install
pnpm dev            # the movie browser
pnpm dev:demo       # the demo
pnpm dev:platform-router  # the platform router demo
pnpm dev:ssr-cache  # the server render cache demo
pnpm dev:docs       # the docs
```

The dev server runs each Worker in workerd, so SSR behaves as it does in
production. Run one app at a time: both start workerd's inspector on port 9232,
and the second fails silently. The native install scripts pnpm blocks by
default (`esbuild`, `workerd`, `@parcel/watcher`, `fsevents`, `nx`) are allowed
under `allowBuilds` in `pnpm-workspace.yaml`.

At the root:

| Script                     | What it does                                                           |
| -------------------------- | ---------------------------------------------------------------------- |
| `pnpm dev`                 | `nx run demo-movies:dev`                                               |
| `pnpm dev:demo`            | `nx run demo-streaming:dev`                                            |
| `pnpm dev:platform-router` | `nx run demo-platform-router:dev`                                      |
| `pnpm dev:ssr-cache`       | `nx run demo-ssr-cache:dev`                                            |
| `pnpm dev:docs`            | `nx run docs:dev`                                                      |
| `pnpm build`               | `nx run-many -t build`: every app and package, with Nx's task cache    |
| `pnpm ready`               | `vp check` (format, lint, type-aware lint, boundaries), then the build |

Nx infers each project's targets from its `package.json` scripts, so run them
as `pnpm nx <target> <project>` (`pnpm nx build demo-movies`), or across the
workspace with `pnpm nx run-many -t <target>` and `pnpm nx affected -t <target>`.

In each app:

| Target       | What it does                                         |
| ------------ | ---------------------------------------------------- |
| `dev`        | `vp dev`: Vite dev server, Worker in workerd         |
| `build`      | Client bundle to `dist/client`, Worker to `dist/ssr` |
| `preview`    | Builds, then serves the output in workerd            |
| `deploy`     | Builds, then `wrangler deploy`                       |
| `cf-typegen` | Regenerates `worker-configuration.d.ts`              |

In each package:

| Target      | What it does                                  |
| ----------- | --------------------------------------------- |
| `build`     | `vp pack`: ESM and `.d.ts` to `dist/`         |
| `typecheck` | `tsc --noEmit` against the strict base config |

### TMDB credentials

`apps/demos/movies/src/environments/environment.ts` ships with a working read-only
TMDB key. To use your own, copy `environment.local.example.ts` to
`environment.local.ts` (gitignored) and fill in `tmdbApiKey` and
`tmdbApiReadAccessKey`.

## Continuous deployment

`.github/workflows/ci.yml` runs `vp check` on every pull request and every
push to `main`, then builds and type checks the projects the change affects
(`nx affected`). On pushes to `main` it deploys the affected apps; a change to
a package counts as a change to every app that uses it. What counts is what a
target reads, its `inputs` in `nx.json`: a package's README or changelog builds
and deploys nothing. The Angular compatibility matrix (`compat.yml`) has its own
`paths`: the packages it installs, and `compat/`. `vp check` fails on
formatting, lint and boundary errors; each app build also runs ngp's type check
and the bundle budgets, so a type error or an oversized bundle fails CI before
anything ships.

Two repository secrets are required for the deploy steps:

| Secret                  | Where it comes from                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | Cloudflare dashboard → My Profile → API Tokens, using the **Edit Cloudflare Workers** template |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare dashboard → Workers & Pages → Account ID                                            |

Until they are set, pull requests still build; only the deploy steps fail.

Deploying by hand is `pnpm nx deploy demo-movies` (or `demo-streaming`). Either way
`wrangler` reads the config that `vp build` generated (`dist/ssr/wrangler.json`,
reached through the app's `.wrangler/deploy/config.json`) rather than the app's
`wrangler.jsonc`, whose `main` points at TypeScript source.

### The docs

`.github/workflows/docs.yml` builds the docs with `DOCS_BASE=/ngstream/`,
prerenders them and publishes `apps/docs/dist/client` to GitHub Pages on every
push to `main` that touches them, the design system or the press kit. The
repository's Pages source must be set to "GitHub Actions". Pull requests build
them through `nx affected` like any other project, so a broken link in the
Markdown fails CI.

## Releasing the packages

`nx release` versions everything under `packages/` as one group: core and
adapters share a version, because they share the wire format. Versions and
changelogs come from conventional commits; tags are `v<version>`.

`.github/workflows/release.yml` runs it by hand (Actions → Release → Run
workflow), with `dry-run` on by default. It builds the packages, bumps the
versions, writes the changelogs, commits, tags, creates the GitHub release and
publishes to npm on the `next` dist-tag with provenance. The first run needs
`first-release`. It requires an `NPM_TOKEN` secret with publish rights on the
`@push-based` scope.

The packages use private Angular APIs (`ɵ`-prefixed), so their Angular peer
range is what `compat/` proves: an Angular CLI app, built and run against the
latest patch of every supported minor and the lowest patch of each, zoneless
and with Zone.js, by `.github/workflows/compat.yml`. A new Angular minor gets
a row in that matrix first, and joins the peer ranges once it passes.

## How the pieces fit

The two Worker apps are wired the same way; paths below are relative to an app.

**`index.html` is the template, not the page.** `wrangler.jsonc` sets
`assets.html_handling: "none"`, so the asset server matches only exact file
paths. `/assets/*` and `/favicon.ico` are served directly; every navigation
falls through to the Worker.

**`src/worker.ts`** is `createStreamingWorker()` from
`@push-based/ngstream-cloudflare`, a thin layer over the core's
`createStreamingHandler()`. It applies Angular's host guard
(`allowedHosts` must list every hostname the Worker answers for), fetches
`/index.html` through the `ASSETS` binding and streams the route into it. In dev
that binding is backed by the Vite dev server, so the template already carries
Vite's transforms. If the streaming renderer fails before its first byte, the
Worker falls back to a buffered `renderApplication`.

**`packages/core/src/server/`** is the renderer: it sends a hydratable
shell as soon as the route's structure exists and streams the rest. See
[Streamed hydration](#streamed-hydration).

The docs app is wired differently: it is static. ngp's `ssr` option builds its
`src/main.server.ts` (a `render(url, document)` over `renderApplication`) next
to the browser bundle, and `scripts/prerender.ts` calls it once per route after
`vp build`. See [`apps/docs/README.md`](apps/docs/README.md).

**`src/app/app.config.server.ts`** is the server config handed to the Worker. In
the movie browser it also swaps in a Workers-safe SVG strategy: the default one
touches `window` and fetches over HTTP, so icons are instead inlined into the
server bundle from `public/assets/svg-icons/*.svg?raw` and the real `<svg>`
lands in the SSR HTML.

**`vite.config.ts`** is just `ngp()` and `cloudflare()`, wrapped in Vite+'s
`lazyPlugins` so `vp check` doesn't load them. The Cloudflare plugin owns the
`ssr` environment and runs it in workerd, so ngp's own `ssr` option stays off.
ngp still compiles the Worker with its server compiler and links Angular
libraries in that environment's dependency pre-bundle. `optimizeDeps.entries`
points dependency discovery at `index.html` only.

**The demo's data** comes from `DemoBackend`, an `HttpBackend` that answers
`/api/steps/*` inside the app after the delay the URL asks for. Requests still
go through `HttpClient`, its interceptors and the transfer cache, so they stream
exactly as calls to a real API would.

## Streamed hydration

A page request is answered in pieces: the shell as soon as the route's
structure exists, then a chunk per `@defer` block as its data arrives. The
browser hydrates each piece as it lands, and nothing is fetched twice.

The docs cover it for users:
[the introduction](https://push-based.github.io/ngstream/docs/getting-started/introduction),
[how streaming works](https://push-based.github.io/ngstream/docs/streaming/overview),
[how to make something stream](https://push-based.github.io/ngstream/docs/guides/making-something-stream),
[troubleshooting](https://push-based.github.io/ngstream/docs/guides/debugging),
and, under "Out-of-order streaming", a real response taken apart flush by flush and the wire
format. Their source is Markdown under
[`apps/docs/src/content/`](apps/docs/src/content/).

### Verifying a change to the packages

`curl` shows only the server half; hydration needs a browser. After changing
`packages/core/`, check both Worker apps:

1. **Use the dev server (`pnpm dev` or `pnpm dev:demo`), not a production
   build.** Angular only checks that hydrated nodes match in dev mode. There, a
   claimed node has `node.__ngDebugHydrationInfo__.status === 'hydrated'`, and
   `ngDevMode.hydratedNodes` gives a running total.
2. **Request every page at least twice on the same server process.** Angular's
   server-side `hydrate when` only throws NG0600 once a block's dependencies are
   cached in the isolate, which is from the second request on. A single request
   after a restart or an HMR update passes when it should not.
3. **Check that `window.__ngs` exists.** If it does not, the Worker fell back to
   the buffered render; look for the `[ssr]` log line.
4. **Separate the steps to see the ordering.** TMDB answers in about 70 ms
   locally, so every chunk usually lands before anything interesting can
   happen. To see a block hydrate after its chunk arrives, delay TMDB's answers
   with a temporary wrapper around `globalThis.fetch` in the Worker entry, a
   different delay per URL, and restart the dev server to remove it. Not in an
   interceptor: there a delay lands on the wrong side of Angular's transfer
   cache, and the chunks carry either every response at once or none.
5. **Do not run the dev server and `preview` at the same time.** Both start
   workerd's inspector on port 9232, and the second one fails silently.

Changes that touch Angular's internals also go through `compat/`; see
`AGENTS.md`.

### Where things live

All under `packages/core/src/`. The Cloudflare entry, `createStreamingWorker()`,
is `packages/adapters/cloudflare/src/index.ts`: the handler, with the template read from
`ASSETS`.

`client/` runs in the browser, `server/` on the server, and `shared/` is what
both import. `angular/` is what the package knows about Angular that Angular
does not document: the layout of its view arrays, the shape of its hydration
data, tokens it does not export. Start there when an Angular release breaks
something. The inline runtime has its own copy of a few of those names, because
it is a string.

| File                                   | Role                                                                          |
| -------------------------------------- | ----------------------------------------------------------------------------- |
| `server/handler.ts`                    | `createStreamingHandler()`: host guard, template, stream, buffered fallback   |
| `server/streaming-angular-renderer.ts` | The response: shell, then a flush per finished request                        |
| `server/chunk-renderer.ts`             | Re-annotates the app each flush and cuts out the blocks that changed          |
| `server/block-tree.ts`                 | Which `@defer` blocks there are, and which can be replaced on their own       |
| `server/defer-blocks.ts`               | Renders `hydrate` blocks on the server between change detection passes        |
| `server/inline-runtime.ts`             | The inline script in the shell that applies chunks                            |
| `client/provide-stream-hydration.ts`   | `provideStreamHydration()`: what it puts in Angular's place                   |
| `client/stream-hydration-client.ts`    | Keeps Angular's hydration data, block registry, HTTP and event replay in step |
| `client/stream-http-interceptor.ts`    | Holds a request back until the server's answer has arrived on the stream      |
| `shared/stream-protocol.ts`            | The wire format                                                               |
| `shared/followed-pending-tasks.ts`     | Angular's `PendingTasks` during a streamed render: followed, not waited for   |
| `angular/views.ts`                     | Where things are in Angular's view arrays                                     |
| `angular/hydration-data.ts`            | The hydration data Angular writes: its keys, attributes and comments          |
| `angular/template-ids.ts`              | Names templates the same in every server process                              |

### Caveats and limitations

See [Caveats and limitations](https://push-based.github.io/ngstream/docs/reference/limitations)
in the docs.

## Analytics

The Cloudflare Web Analytics beacon in `apps/demos/movies/index.html` is commented out: the token
it carried belongs to a different property. Create a Web Analytics site for this
app, swap in its token, and uncomment.
