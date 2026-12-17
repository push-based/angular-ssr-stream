This is the setup `apps/examples/fastify` in the repository uses: Angular
compiled by ngp through Vite, the server bundle run by Node as a Fastify app,
an API route next to the pages, the browser build served by `@fastify/static`,
and every other `GET` rendered as a streamed page by the `angularStream`
plugin. The plugin is built on the [Node adapter](node.md), and dev mode uses
its Vite plugin.

## Before you start

<!-- include ../_shared/before-you-start.md -->

## 1. Install

```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-node@next @push-based/ngstream-fastify@next
npm install fastify @fastify/static @fastify/compress
npm install -D @types/node
```

<!-- include ../_shared/not-released.md app=fastify task=dev -->

The Node adapter is for `vite dev`, through its Vite plugin.

## 2. The browser config

<!-- include ../_shared/browser-config.md -->

## 3. The server config

<!-- include ../_shared/server-config.md -->

## 4. A page that streams

<!-- include ../_shared/stream-something.md -->

## 5. The server

```ts title="src/server.ts"
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import fastifyCompress from '@fastify/compress';
import fastifyStatic from '@fastify/static';
import { angularStream } from '@push-based/ngstream-fastify';
import Fastify from 'fastify';
import { App } from './app/app';
import { config } from './app/app.config.server';

const app = Fastify({ logger: true });

// Before the routes it compresses. `flushOnIdle` sends each chunk of a page
// as it comes, instead of the whole page at the end.
app.register(fastifyCompress, { flushOnIdle: true });

// The API, in a plugin so that its routes are added once @fastify/compress has loaded.
app.register(
  async (api) => {
    api.get('/health', async () => ({ status: 'ok' }));
    // Any other URL under /api is a 404, not a page.
    api.get('/*', (_request, reply) => reply.callNotFound());
  },
  { prefix: '/api' },
);

if (import.meta.env.PROD) {
  // The browser build, one route per file; `vite dev` serves these itself.
  // Not `wildcard: true`, the default: its `GET /*` would clash with the pages'.
  app.register(fastifyStatic, {
    root: fileURLToPath(new URL('../client/', import.meta.url)),
    wildcard: false,
    // `index.html` is the template, not a page: `/` is rendered.
    globIgnore: ['**/*.html'],
  });
  // A hashed file that no longer exists (an old chunk after a deploy) is a 404,
  // not a page. Each real file's own route is more specific, so it still wins.
  app.get('/assets/*', (_request, reply) => reply.callNotFound());
}

// Every other `GET` and `HEAD` is a page.
app.register(angularStream, {
  rootComponent: App,
  config,
  eventDispatchContract,
  allowedHosts: ['localhost', 'my-app.example.com'],
  template: new URL('./index.server.html', import.meta.url),
});

/**
 * `vite dev` calls this for each page request, with the dev template on `req`
 * and `req.url` rewritten to `/index.html`; Fastify routes the URL the browser
 * asked for.
 */
export default function handle(
  req: IncomingMessage & { originalUrl?: string },
  res: ServerResponse,
  next: (error?: unknown) => void,
): void {
  req.url = req.originalUrl ?? req.url;
  app.ready().then(() => app.routing(req, res), next);
}

if (import.meta.env.PROD) {
  const port = Number(process.env['PORT'] ?? 3000);
  app.listen({ port }).catch((error: unknown) => {
    app.log.error(error);
    process.exit(1);
  });
}
```

The file is built to `dist/server/server.js`, so both URLs are relative to
that: the template is `dist/server/index.server.html`, and the static root is
the browser build in `dist/client`.

The plugin registers one route, `GET` and `HEAD` on `/*`. Fastify picks the
most specific route for a URL whatever order they were registered in, so
`/api/health` and every file of the browser build are answered by their own
routes, and everything else is rendered as a page. `/api/*` and `/assets/*`
call `reply.callNotFound()`, so a mistyped API URL or an old script name after
a deploy gets Fastify's `404` rather than a page. A `POST` or a `PUT` to a
path no route has gets the same `404`.

`@fastify/static` needs `wildcard: false`. With its default, it registers a
`GET /*` route of its own, and Fastify refuses to start with two. Without the
wildcard it registers a route per file it finds at startup. `globIgnore`
leaves out `index.html`, which is the browser build's copy of the template and
would otherwise be served as `/index.html` and `/`, unrendered.

<!-- include ../_shared/allowed-hosts.md -->

<!-- include ../_shared/event-replay.md -->

Behind a proxy that rewrites the host, see
[`trustProxy`](../api/angular-stream.md#behind-a-proxy).

`@fastify/compress` has to be registered before the plugin, and needs
`flushOnIdle: true`; see [Compression](#10-compression).

## 6. Vite

```ts title="vite.config.ts"
import { angularStreamNode } from '@push-based/ngstream-node/vite';
import { ngp } from '@push-based/vite-plugin-ngp';
import { defineConfig } from 'vite';

export default defineConfig({
  optimizeDeps: { entries: ['index.html'] },
  plugins: [
    angularStreamNode({ entry: 'src/server.ts', routes: ['/api'] }),
    ngp({ ssr: { entry: 'src/server.ts' } }),
  ],
});
```

ngp's `ssr` option builds the browser app into `dist/client` and the server
entry into `dist/server`, next to `index.server.html`: the built `index.html`
plus the event dispatch contract.

`angularStreamNode()`, from the Node adapter, is for `vite dev`. It calls your
server entry's default export with each page request, and with `index.html`,
as the dev server transforms it, left on the request. `routes: ['/api']` sends
it every request under `/api` as well, whatever its method and `Accept`
header, before Vite sees it; it matches `/api` and `/api/health`, not
`/api.json`. List it before ngp, or the dev server refuses to start. In a
build it does nothing.

The default export is what makes this work with Fastify. The plugin calls it
as a `node:http` request listener, `(req, res, next)`, and a Fastify instance
isn't one. `handle()` in `src/server.ts` waits for the app to be ready, then
hands the raw request to Fastify's router with `app.routing(req, res)`; the
page route passes that same raw request on to the template loader, which finds
the dev template on it. It restores `req.url` first: Vite has rewritten it to
`/index.html` by then, and Fastify would route and log that instead.
`import.meta.env.PROD` is `false` in dev, so the module doesn't listen on a
port of its own, and `@fastify/static` isn't registered: Vite serves the
browser files.

## 7. Develop

```bash
vite dev   # http://localhost:5173
```

The dev server serves the sources, and every page is rendered by your Fastify
app and streamed, compressed by `@fastify/compress` as in production. The API
under `/api` is answered by the same app.

Vite answers everything else: the plugin hands the app the requests `routes`
names, and pages, a `GET` or `HEAD` that asks for HTML (`Accept: text/html`).
An API outside `/api` needs its own prefix in `routes`. To check a page with
`curl` in dev, send the header a browser sends:

```bash
curl -sN -H 'Accept: text/html' http://localhost:5173/
```

## 8. Build and run

```json title="package.json"
{
  "scripts": {
    "dev": "vite dev",
    "build": "vite build",
    "start": "node dist/server/server.js"
  }
}
```

```bash
vite build                      # client to dist/client, server to dist/server
node dist/server/server.js      # http://localhost:3000, or $PORT
```

`dist/server/server.js` still imports the packages Vite left out of the
bundle, Fastify and its plugins among them, so run it where the app's
`node_modules` are, or install the production dependencies next to `dist/` in
your image. Angular is bundled.

`app.listen({ port })` listens on `localhost` only, which is Fastify's
default. In a container, or anywhere the server must be reached from another
machine, listen on every interface with `app.listen({ port, host: '0.0.0.0' })`.

## 9. Check that it streams

Before you put anything in front of the server:

<!-- include ../_shared/check-it-streams.md url=http://localhost:3000/ -->

## 10. Compression

`@fastify/compress` compresses a page in an `onSend` hook, and by default
holds the compressed output until the page is complete. With
`app.register(fastifyCompress)` alone, the page arrives in one piece when the
last block is done. Run the check with `--compressed` to see it:

```bash
curl -sN --compressed -o /dev/null --trace-time --trace-ascii - http://localhost:3000/ | grep 'Recv data'
```

`flushOnIdle: true` flushes the compressor whenever the page pauses, which is
after each burst of chunks (chunks written in the same tick go out together),
without resetting the compression state. With it, the same request streams,
for gzip, Brotli, deflate and zstd alike: the shell at once, each chunk when
its data is there.

Register `@fastify/compress` before the plugin: it hooks into each route as it
is added, and doesn't touch routes added before it has loaded. A route added
with `app.get()` at the top level is added at once, before any plugin has
loaded, which is why the example's API is a plugin too.

To leave pages out of compression instead, and let a proxy in front compress
them, pass the route option `@fastify/compress` reads:

```ts
app.register(angularStream, {
  // ...
  route: { compress: false },
});
```

Scripts, styles and API responses are still compressed.

## 11. Behind a proxy

A proxy or a CDN can hold the response back until it is complete, and the page
then arrives all at once. The plugin sends `X-Accel-Buffering: no` for Nginx;
for the rest, read
[Streaming through proxies](../guides/streaming-through-proxies.md).

If you set Fastify's `handlerTimeout`, it limits the whole streamed response,
not just the time to the shell: when it runs out mid-page, Fastify cuts the
connection. Give the page route a longer one with
`route: { handlerTimeout: 30_000 }`.
