Deno speaks web `Request` and `Response` natively, so it needs no adapter
package: `createStreamingHandler()` from the core is the whole server. Vite with
ngp builds the browser app and one server bundle, and Deno runs that bundle with
`Deno.serve()`. The template is read with `Deno.readTextFile()`, and static
files are served by `serveDir` from `@std/http`.

The repository's `apps/examples/deno` is this setup, and every block below is
taken from it; its server is
[`src/server.ts`](../../../../../apps/examples/deno/src/server.ts).

## Before you start

<!-- include ../_shared/before-you-start.md -->

## 1. Install

```bash
npm install @push-based/ngstream-core@next
npx jsr add @std/http
```

<!-- include ../_shared/not-released.md app=deno task=build -->

`@std/http` comes from JSR. pnpm (10.9 and later) and Yarn take a `jsr:`
version directly instead: `pnpm add @std/http@jsr:^1.1.4`.

## 2. The browser config

<!-- include ../_shared/browser-config.md -->

## 3. The server config

<!-- include ../_shared/server-config.md -->

## 4. A page that streams

<!-- include ../_shared/stream-something.md -->

## 5. The server

```ts title="src/server.ts"
import { createStreamingHandler } from '@push-based/ngstream-core/server';
import { serveDir } from '@std/http/file-server';
import { App } from './app/app';
import { config } from './app/app.config.server';

// The bundle is dist/server/server.js: the template sits next to it, the browser build beside it.
const template = await Deno.readTextFile(`${import.meta.dirname}/index.server.html`);
const clientDir = `${import.meta.dirname}/../client`;

const render = createStreamingHandler({
  rootComponent: App,
  config,
  allowedHosts: ['localhost'],
  loadTemplate: async () => new Response(template),
});

/**
 * Static files from the browser build; every other request is a page, rendered as a stream.
 * `/index.html` is the template, so it's rendered too, never served as a file. A missing
 * file under `/assets/` (an old hashed chunk after a deploy) stays a 404.
 */
Deno.serve(async (request) => {
  const { pathname } = new URL(request.url);
  if (pathname !== '/index.html') {
    const file = await serveDir(request, { fsRoot: clientDir, showIndex: false, quiet: true });
    if (file.status !== 404 || pathname.startsWith('/assets/')) {
      return file;
    }
  }
  return render(request);
});
```

`serveDir` answers every request for a file in `dist/client`. Anything it
doesn't find is a page, and goes to the handler. `showIndex: false` and the
`/index.html` check matter: without them, `/` and `/index.html` would be
answered with `dist/client/index.html`, the template with nothing rendered
into it. A missing file under `/assets/` keeps its `404`, so a browser asking
for an old chunk after a deploy gets an error, not a page.

The template is `index.server.html`, which ngp writes next to the server
bundle: the built `index.html` with the event dispatch contract already in it,
so the handler needs no `eventDispatchContract`. It is read once, at startup,
and every request gets a fresh `Response` of it.

`allowedHosts` must list every hostname the server answers for: Angular's SSR
host guard rejects any other `host` header, and the server answers `403`.

`Deno.serve()` listens on port 8000, Deno's default. To take the port from the
environment, pass `{ port: Number(Deno.env.get('PORT') ?? 8000) }` as its first
argument, and run Deno with `--allow-env`.

Paths in the server are relative to `import.meta.dirname`, the bundle's
folder, not to the working directory. Deno's `--allow-read` path is resolved
against the working directory, though, so it has to point at `dist` from
wherever the server is started.

## 6. Vite

```ts title="vite.config.ts"
import { ngp } from '@push-based/vite-plugin-ngp';
import { defineConfig } from 'vite';

export default defineConfig({
  optimizeDeps: { entries: ['index.html'] },
  environments: {
    ssr: {
      // Every dependency bundled: Deno runs it with no node_modules and no import map.
      resolve: { noExternal: true },
      // The bundle is Deno's main module, so `import.meta.main` would be true in every module in it,
      // and `@std/http/file-server` would start its own file server on the working directory.
      define: { 'import.meta.main': 'false' },
      build: { copyPublicDir: false },
    },
  },
  plugins: [ngp({ ssr: { entry: 'src/server.ts' } })],
});
```

ngp's `ssr` option builds the browser app into `dist/client` and
`src/server.ts` into `dist/server/server.js`, with a few chunks beside it in
`dist/server/assets/`. Every dependency is bundled, Angular, `@std/http` and
the core included, so Deno needs neither `node_modules` nor a `deno.json` to
run it; ship the whole `dist/server` folder.

> [!WARNING]
> Keep the `import.meta.main` line. `@std/http/file-server` is also a CLI and
> starts a file server on the current directory when it is the main module.
> Bundled, it is part of the main module, so without the `define` the bundle
> starts a second server, on port 8000, that serves the working directory.

### Types

`vite build` runs on Node, and type-checks `src/server.ts` there, where `Deno`
doesn't exist. Declare the part of it the server uses:

```ts title="deno.d.ts"
declare namespace Deno {
  function readTextFile(path: string | URL): Promise<string>;
  function serve(handler: (request: Request) => Response | Promise<Response>): unknown;
}
```

and add `deno.d.ts` to `include` in `tsconfig.app.json`. Deno itself has the
full declarations (`deno types`).

## 7. Build and run

```bash
vite build
deno run --allow-net --allow-read=dist dist/server/server.js
```

The server listens on port 8000. It needs to read `dist` and to listen, and no
other permission.

## 8. Check that it streams

<!-- include ../_shared/check-it-streams.md url=http://localhost:8000/ -->

## 9. Develop

There is no dev server that renders in Deno: `vite dev` renders on Node. Rebuild
on every change instead, and let Deno restart on every new build:

```bash
vite build --watch
deno run --watch=dist/ --allow-net --allow-read=dist dist/server/server.js
```

`--watch=dist/` restarts on the template and the browser build too, not only on
the server bundle's own modules. There is no hot module replacement, and the
build is a production build, so Angular's dev-mode hydration checks are off.

## Deno Deploy

> [!WARNING]
> Deno Deploy shuts down in April 2027; see
> [the notice in Deno's docs](https://docs.deno.com/deploy/). What follows is
> for the current Deno Deploy and its `deno deploy` command.

Deno Deploy runs the same Deno, with full file system access to the files of
the deployment, so the server above runs there unchanged:
`Deno.readTextFile()` reads the template and `serveDir` reads `dist/client`.
Nothing has to be imported into the bundle. Only two things change:

- **`allowedHosts`** lists the hostname Deploy gives the app, and any custom
  domain, next to `localhost`.
- **The deployment has to contain `dist`.** Build it with Node first: ngp
  needs Node, and Deploy's builder runs JavaScript with Deno. Then upload the
  output.

`deno deploy` uploads the current directory but skips everything
`.gitignore` lists, and `dist` usually is. Name it in `include`, as a
directory, not a glob; a glob such as `dist/**` does not override
`.gitignore`:

```jsonc title="deno.json"
{
  "deploy": {
    "org": "my-org",
    "app": "my-app",
    "include": ["dist"],
    "runtime": {
      "type": "dynamic",
      "entrypoint": "dist/server/server.js",
    },
  },
}
```

```bash
vite build
deno deploy --prod
```

With `include`, only `dist` is uploaded: every dependency is in the bundle,
so the deployment needs no `package.json` and no install step. `org` and `app`
are filled in by `deno deploy` the first time it runs.

Deno Deploy runs Deno 2.5, which compresses a response when the browser
accepts it. That doesn't hold the stream back: each chunk is flushed through the
encoder as it's written, and the shell still arrives at once.

> [!NOTE]
> The repository checks this setup on Deno 2.5 locally, and checks the
> `include` rule with the `deno deploy` command's own file list. It has not
> been run against a real Deno Deploy app, so check the result with
> `curl -N https://<your app>/` after the first deploy.

## Supabase Edge Functions

Supabase Edge Functions run on Deno too, but they are built for APIs, not
pages, and in practice they can't serve this app:

- **HTML is rewritten to plain text.** On the shared `supabase.co` domain, a
  `GET` that returns `text/html` is
  [served as `text/plain`](https://supabase.com/docs/guides/functions/limits).
  Only a custom domain, a paid add-on, serves HTML.
- **There is no static hosting.** The browser build has to live somewhere else,
  such as a public Storage bucket or a CDN, with Vite's `base` pointing there.
  The template can ship with the function through `static_files` in
  `supabase/config.toml`, and is read with `Deno.readTextFile()` as above.
- **The app lives under a path.** A function answers at
  `/functions/v1/<name>/`, so `<base href>` and every route sit under that
  prefix.
- **Functions ask for a JWT by default.** A public page needs
  `verify_jwt = false` for the function in `supabase/config.toml`.
- **The limits are tight for rendering.** Each worker gets
  [2 s of CPU time](https://supabase.com/docs/guides/functions/limits), and
  the bundle has to stay under 20 MB when the CLI bundles it, 5 MB when
  Supabase does.

Each of these has a workaround, but together they make Supabase a poor host
for a server-rendered app. Serve the pages from Deno Deploy or any host that
runs Deno, and call your Supabase functions from there. This section has not
been checked against Supabase.
