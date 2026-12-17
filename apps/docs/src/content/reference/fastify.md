```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-fastify@next fastify
```

The adapter for Fastify 5. The app also needs the browser providers of
[`@push-based/ngstream-core`](core.md). For the whole setup, see
[Fastify](../getting-started/fastify.md).

| API                                                          | Description                                                       | Where it goes                         |
| ------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------- |
| [`angularStream`](../api/angular-stream.md)                  | A plugin that streams a page for every URL no other route answers | `app.register()`, in the server entry |
| [`createFastifyHandler()`](../api/create-fastify-handler.md) | The handler of that route, for a route of your own                | `app.get()`, in the server entry      |
| [`BadRequestError`](#badrequesterror)                        | What a page route throws for a bad `Host` header                  | An error handler of your own          |

In `vite dev`, pages go through the Node adapter's
[`angularStreamNode()`](../api/angular-stream-node.md).

## `@fastify/static`

The plugin doesn't serve the browser build; `@fastify/static` does, with two
options:

```ts
app.register(fastifyStatic, {
  root: fileURLToPath(new URL('../client/', import.meta.url)),
  wildcard: false,
  globIgnore: ['**/*.html'],
});
```

- **`wildcard: false`**: by default, `@fastify/static` registers a `GET /*`
  route of its own, and Fastify refuses to start with two
  (`FST_ERR_DUPLICATED_ROUTE`). Without it, it registers one route per file it
  finds at startup, which wins over the page route.
- **`globIgnore: ['**/*.html']`**: `dist/client/index.html` is the browser
  build's copy of the template. Served as a file, `/` and `/index.html` would
  answer with the unrendered template.

A request for a file that isn't there has no route of its own, and is
rendered as a page, unless something answers it first: the example adds
`app.get('/assets/*', (_request, reply) => reply.callNotFound())`, so an old
script name after a deploy gets a `404`.

## `@fastify/compress`

`@fastify/compress` streams a page only with `flushOnIdle: true`, which
flushes the compressor each time the page pauses, after each burst of chunks. Without it, the compressed
page arrives in one piece once the render is done. Register it before the
plugin; it only applies to routes added after it has loaded.

```ts
app.register(fastifyCompress, { flushOnIdle: true });
```

Or leave pages out with `route: { compress: false }`, and compress them in a
proxy in front. Check either way with `curl --compressed`; see
[Streaming through proxies](../guides/streaming-through-proxies.md#compression-middleware).

## The server entry in dev

In `vite dev`, the Node adapter's
[`angularStreamNode()`](../api/angular-stream-node.md) imports the server entry and
calls its default export as a `node:http` request listener,
`(req, res, next)`, with the dev template left on `req`. A Fastify instance
isn't one; default-export a function that waits for the app and hands the raw
request to Fastify's router:

```ts
export default function handle(
  req: IncomingMessage & { originalUrl?: string },
  res: ServerResponse,
  next: (error?: unknown) => void,
): void {
  req.url = req.originalUrl ?? req.url;
  app.ready().then(() => app.routing(req, res), next);
}

if (import.meta.env.PROD) {
  app.listen({ port: 3000 });
}
```

- `app.ready()` loads the plugins, once; `app.routing(req, res)` is Fastify's
  router, as `app.listen()` would call it. A plugin that fails to load is
  passed to `next`, and Vite shows the error.
- `req.url` is set back to the URL the browser asked for. Vite rewrites page
  requests to `/index.html` before the plugin sees them; the page route would
  still render the right URL, which it takes from `originalUrl`, but Fastify
  would route and log `/index.html`.
- `listen()` only in production: in dev, the Vite server is the one listening.

Page requests reach the default export in dev, `GET`s and `HEAD`s that ask
for HTML, and so does every request the plugin's
[`routes`](../api/angular-stream-node.md#an-api-in-dev) names, such as `routes: ['/api']`. Vite
answers the rest.

## `BadRequestError`

```ts
import { BadRequestError } from '@push-based/ngstream-fastify';
```

The Node adapter's [`BadRequestError`](node.md#badrequesterror), exported
again: what the page route throws for a `Host` it can't build a URL from.
Fastify's default error handler answers it with `400`. In an error handler of
your own, `error instanceof BadRequestError` tells it apart.

## Building on it

The plugin is an ordinary async Fastify plugin, encapsulated: it isn't wrapped
in `fastify-plugin`, adds no decorators, and registers nothing outside its own
context but the route. Anything that hands you the Fastify instance can
register it as above, or mount [`createFastifyHandler()`](../api/create-fastify-handler.md)
on a route of its own. For NestJS on `@nestjs/platform-fastify`, use the
[NestJS module](nestjs.md), which does that.

### Why it does not write to the socket itself

The page goes through `reply.send()`, as a `Readable` made from the `Response`'s body.
Fastify pipes it to the socket, with chunked encoding and no `Content-Length`. With
`reply.hijack()` and a write to `reply.raw`, as the Node adapter's
[`sendWebResponse()`](node.md#sendwebresponse) would do it, Fastify skips the `onSend`
hooks, so pages would silently go uncompressed, and drops the headers other hooks set on
the reply.

The request is made into a web `Request` by the Node adapter's
[`toWebRequest()`](node.md#towebrequest), and the template is read by its
[`createTemplateLoader()`](node.md#createtemplateloader), which takes Vite's in dev. A
`HEAD` request gets the headers, and the render is cancelled.
