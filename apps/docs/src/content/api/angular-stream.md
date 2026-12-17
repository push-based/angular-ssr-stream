```ts
import { angularStream } from '@push-based/ngstream-fastify';
```

```ts title="Signature"
const angularStream: FastifyPluginAsync<AngularStreamOptions>;

interface AngularStreamOptions {
  rootComponent: Type<unknown>;
  config: ApplicationConfig;
  allowedHosts: readonly string[];
  template: string | URL;
  trustProxy?: boolean;
  eventDispatchContract?: string;
  route?: RouteShorthandOptions;
}
```

## Options

| Option                  | Type                    | Default  | Description                                                                                                                           |
| ----------------------- | ----------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `rootComponent`         | `Type<unknown>`         | Required | The app's root component                                                                                                              |
| `config`                | `ApplicationConfig`     | Required | The app's server config, with `provideServerRendering()` in it                                                                        |
| `allowedHosts`          | `readonly string[]`     | Required | Every hostname the server answers for                                                                                                 |
| `template`              | `string \| URL`         | Required | The built HTML the page is rendered into: a path or a `file:` URL. Read on the first request, then kept                               |
| `trustProxy`            | `boolean`               | `false`  | Take the protocol and host from `X-Forwarded-Proto` and `X-Forwarded-Host`. [When to set it](#behind-a-proxy)                         |
| `eventDispatchContract` | `string`                | None     | Angular's script that keeps the clicks made before the page hydrates. [How to pass it](create-streaming-handler.md#keep-early-clicks) |
| `route`                 | `RouteShorthandOptions` | None     | Options for the page route, as `fastify.get(path, options, handler)` takes them. [What they are for](#options-for-the-page-route)     |

## What it adds

One route: `GET` and `HEAD` on `/*`, under the `prefix` the plugin is registered with.
Fastify picks the most specific route for a URL, so this one renders only what no other
route answers.

| Status | When                                                                                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `200`  | The page, streamed                                                                                                                                                        |
| `400`  | The `Host` header is more than a host and a port. The route throws a [`BadRequestError`](../reference/fastify.md#badrequesterror), and Fastify's error handler answers it |
| `403`  | The host is not in `allowedHosts`                                                                                                                                         |
| `404`  | Another method than `GET` and `HEAD`. It is Fastify's own `404`                                                                                                           |
| `500`  | The render failed before anything was sent. It comes from Fastify's error handler, or yours                                                                               |

## Usage

### Register it

```ts title="src/server.ts"
import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { angularStream } from '@push-based/ngstream-fastify';
import Fastify from 'fastify';
import { App } from './app/app';
import { config } from './app/app.config.server';

const app = Fastify({ logger: true });

app.register(angularStream, {
  rootComponent: App,
  config,
  eventDispatchContract,
  allowedHosts: ['localhost', 'my-app.example.com'],
  template: new URL('./index.server.html', import.meta.url),
});
```

With ngp's `ssr` option the template is `dist/server/index.server.html`. A URL relative to
`import.meta.url` finds it wherever the server is started from.

### Next to an API

Register the API before or after it. The order does not matter, since its routes are more
specific:

```ts title="src/server.ts"
app.get('/api/health', async () => ({ status: 'ok' }));
```

The files of the browser build are routes too. See
[With `@fastify/static`](../reference/fastify.md#fastifystatic).

### Options for the page route

`route` takes what any Fastify route takes, apart from `method`, `url` and `handler`:

```ts
// Leave pages out of @fastify/compress.
route: { compress: false },
// Give pages longer than the server's handlerTimeout.
route: { handlerTimeout: 30_000 },
// Log pages at another level, or add hooks for pages only.
route: { logLevel: 'warn', onRequest: [checkSession] },
```

Fastify measures `handlerTimeout` to the end of the page, not to its first part, and cuts
the connection when it runs out. Give pages longer than their slowest block takes.

### Behind a proxy

```ts
app.register(angularStream, { ...options, trustProxy: true });
```

Set it only behind a proxy that sets both headers, since anyone can send them. Without it,
the URL is built from the `Host` header and the socket. It is not Fastify's own
`trustProxy`, which does not change the URL a page is rendered for. Set both.

## Good to know

- **Hooks work as on any route.** Headers set with `reply.header()` in `onRequest` or
  `preHandler` are sent with the page, and `onSend` hooks get the page as a stream.
- **A hook can undo the streaming.** An `onSend` hook that reads the stream to the end, to
  rewrite or hash the page, holds all of it until the render is done.
- **Compression needs an option**: `flushOnIdle`. See
  [With `@fastify/compress`](../reference/fastify.md#fastifycompress).
- **`request completed` is logged after the last part** of the page, with the time it took.
- **A render that fails part-way cuts the connection**, so the browser does not take half a
  page for a whole one.
- **A client that goes away stops the render**, before the first part too, and the app is
  destroyed.
- **Pages are sent with `X-Accel-Buffering: no`**, so Nginx passes each part on.

## See also

- [Fastify](../getting-started/fastify.md), for the complete setup
- [`createFastifyHandler()`](create-fastify-handler.md), for a page route of your own
