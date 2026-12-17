```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-node@next
```

The adapter for Node, and for Express, Koa and other frameworks on top of it. The app also
needs the browser providers of [`@push-based/ngstream-core`](core.md). For the whole setup,
see [Node](../getting-started/node.md).

| API                                                    | Import from                      | Description                                                | Where it goes                |
| ------------------------------------------------------ | -------------------------------- | ---------------------------------------------------------- | ---------------------------- |
| [`createNodeHandler()`](../api/create-node-handler.md) | `@push-based/ngstream-node`      | Answers requests with streamed pages, and serves the files | The server entry             |
| [`angularStreamNode()`](../api/angular-stream-node.md) | `@push-based/ngstream-node/vite` | Streams pages in `vite dev`, through the same server entry | `vite.config.ts`, before ngp |

Most apps need only these two.

## What the server entry default-exports

[`angularStreamNode()`](../api/angular-stream-node.md) calls the server entry's default
export as a `node:http` request listener, `(req, res, next)`, with the dev
template on `req`. Whatever the framework, the default export is a function of
that shape that hands `req` and `res` to the app, and the app renders pages
with a loader from `createTemplateLoader()`, given that same `req`. With
Express or Connect, that is the app itself:

```ts
const app = express();
app.use('/api', api);
app.use(handler); // createNodeHandler(), or your own handle()

export default app;

if (import.meta.env.PROD) {
  app.listen(3000);
}
```

On its own, the plugin sends the app page requests only, so in dev an API
route on the same app isn't reached. List the API's prefixes in
[`routes`](../api/angular-stream-node.md#an-api-in-dev), and those requests reach it too.

Koa's is `app.callback()`. Fastify and NestJS build their own request handling
on top of `node:http`: export a function that passes `req` and `res` to the app
once it is ready, rather than the app object, and make sure the raw request
reaches `createTemplateLoader()`. For Fastify, see
[The server entry in dev](fastify.md#the-server-entry-in-dev).

## For adapters of your own

`createNodeHandler()` is made of the functions below, all exported from
`@push-based/ngstream-node`. Use them for a Node framework that cannot take a
`(req, res, next)` function.

| API                                               | Description                                       |
| ------------------------------------------------- | ------------------------------------------------- |
| [`toWebRequest()`](#towebrequest)                 | Makes a web `Request` from Node's `req`           |
| [`BadRequestError`](#badrequesterror)             | What it throws when there is no URL to be made    |
| [`sendWebResponse()`](#sendwebresponse)           | Writes a web `Response` to Node's `res`, streamed |
| [`createTemplateLoader()`](#createtemplateloader) | Reads the template, and takes Vite's in dev       |
| [`createStaticHandler()`](#createstatichandler)   | Serves the files of the browser build             |

### `toWebRequest()`

```ts
function toWebRequest(
  req: NodeRequest,
  res?: ServerResponse,
  options?: ToWebRequestOptions,
): Request;

interface ToWebRequestOptions {
  /** Take the protocol and host from X-Forwarded-Proto and X-Forwarded-Host. Default: false. */
  trustProxy?: boolean;
}

/** IncomingMessage, with the originalUrl Express and Connect add. */
type NodeRequest = IncomingMessage & { originalUrl?: string };
```

A web `Request` for a Node request. The URL is built from the protocol (the
socket's, or the first `X-Forwarded-Proto` with `trustProxy`), the host (the
`Host` header, or the first `X-Forwarded-Host` with `trustProxy`) and
`originalUrl`, falling back to `url`, so middleware mounted on a path still
renders the full URL. The headers are copied, and a method other than `GET`
and `HEAD` gets the body as a stream.

The host must be a host name or IP address with an optional port, and nothing
else; otherwise `toWebRequest()` throws a
[`BadRequestError`](#badrequesterror). Joined into the URL as it came, a
`Host` of `localhost/admin?` would pass the host guard as `localhost` and pick
the route. A path that starts with more than one slash (`//x`, or `/\x`) is
read as `/x`, as Angular's router reads it; otherwise the URL would name `x`
as its host.

With `res`, the request's `signal` aborts when `res` closes before it has
finished: the client went away.

### `BadRequestError`

```ts
class BadRequestError extends Error {
  readonly status: 400;
  readonly statusCode: 400;
}
```

What `toWebRequest()` throws for a request it can't build a URL from. Answer
it with `400`. `createNodeHandler()` does, or passes it to `next`; Express,
Connect, Koa and Fastify read `status` or `statusCode` from the errors they
are given and answer with it.

### `sendWebResponse()`

```ts
function sendWebResponse(res: ServerResponse, response: Response): Promise<void>;
```

Writes a web `Response` to a Node response: the status, the headers (each
`Set-Cookie` separately), then the body, one `res.write()` per chunk as it
arrives, waiting for `drain` when the socket is full. After each chunk it calls
`res.flush()` when there is one, which is how the `compression` middleware is
told to send what it has. A `HEAD` request gets the headers only.

It resolves once the response has ended or the client has gone away, and
doesn't reject because of the body. When the client goes away, the body is
cancelled; for a streamed render, that stops it. When the body fails before
anything has been sent, the response becomes a plain `500`. When it fails
after the headers are out, the error is logged and the connection is cut
without the closing chunk, so the client sees a broken response and not a
complete one.

### `createTemplateLoader()`

```ts
function createTemplateLoader(file: string | URL): TemplateLoader;

type TemplateLoader = (request: Request, req?: IncomingMessage) => Promise<Response>;
```

Reads `file` the first time it is called and keeps the text in memory; every
call returns a new `Response` with it. A read that fails rejects, and is tried
again on the next call. It fits the core's `loadTemplate`, with the Node
request as the context:

```ts
const render = createStreamingHandler<IncomingMessage>({
  ...app,
  loadTemplate: createTemplateLoader(templateFile),
});

await render(toWebRequest(req, res), req);
```

In `vite dev`, [`angularStreamNode()`](../api/angular-stream-node.md) leaves the dev
server's template on `req`, and the loader returns that instead of reading
`file`, which doesn't exist until a build. Pass the raw `IncomingMessage` for
`req` (Fastify's `request.raw`, Koa's `ctx.req`), or the page fails in dev.

### `createStaticHandler()`

```ts
function createStaticHandler(dir: string | URL): StaticHandler;

type StaticHandler = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;
```

Serves `GET` and `HEAD` requests for files in `dir`, and resolves `false` for
everything else: other methods, folders, paths that leave `dir`, files that
don't exist, and every `.html` file, in any case and percent-encoded or not,
so `/`, `/index.html`, `/INDEX.HTML` and `/index%2Ehtml` reach the renderer.
It reads the path as `toWebRequest()` does, so `//x/favicon.svg` is
`x/favicon.svg`. It sets `Content-Type`, `Content-Length`, `ETag` and
`Last-Modified`, and answers `304` to an `If-None-Match` of `*` or a list that
holds the file's ETag. Files under
`assets/`, which Vite names by their content hash, are cached for a year;
everything else is revalidated. A file under `assets/` that doesn't exist,
such as an old hashed chunk after a deploy, gets a `404` rather than a page,
which would fail to load as a script. A `dir` that doesn't exist serves
nothing.

### Put together

`createNodeHandler()` puts them together like this, and an adapter for another Node
framework can too, from the raw `req` and `res` the framework exposes:

```ts
const render = createStreamingHandler<IncomingMessage>({
  ...app,
  loadTemplate: createTemplateLoader(templateFile),
});

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let request: Request;
  try {
    request = toWebRequest(req, res);
  } catch (error) {
    if (!(error instanceof BadRequestError)) throw error;
    res.statusCode = 400;
    res.end(error.message);
    return;
  }
  const response = await render(request, req); // `req`: the dev template is on it
  res.setHeader('X-Accel-Buffering', 'no');
  await sendWebResponse(res, response);
}
```

Catch what `handle()` rejects with, as `createNodeHandler()` does: a rejected
promise that nothing handles stops the Node process.
