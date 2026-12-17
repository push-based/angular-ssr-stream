```ts
import { createNodeHandler } from '@push-based/ngstream-node';
```

```ts title="Signature"
function createNodeHandler(options: NodeHandlerOptions): NodeHandler;

interface NodeHandlerOptions {
  rootComponent: Type<unknown>;
  config: ApplicationConfig;
  allowedHosts: readonly string[];
  template: string | URL;
  staticDir?: string | URL;
  trustProxy?: boolean;
  eventDispatchContract?: string;
}

type NodeHandler = (
  req: NodeRequest,
  res: ServerResponse,
  next?: (error?: unknown) => void,
) => void;
```

## Options

| Option                  | Type                | Default  | Description                                                                                                                           |
| ----------------------- | ------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `rootComponent`         | `Type<unknown>`     | Required | The app's root component                                                                                                              |
| `config`                | `ApplicationConfig` | Required | The app's server config, with `provideServerRendering()` in it                                                                        |
| `allowedHosts`          | `readonly string[]` | Required | Every hostname the server answers for                                                                                                 |
| `template`              | `string \| URL`     | Required | The built HTML the page is rendered into: a path or a `file:` URL. Read on the first request, then kept                               |
| `staticDir`             | `string \| URL`     | None     | The browser build, to serve its files from                                                                                            |
| `trustProxy`            | `boolean`           | `false`  | Take the protocol and host from `X-Forwarded-Proto` and `X-Forwarded-Host`. [When to set it](#behind-a-proxy)                         |
| `eventDispatchContract` | `string`            | None     | Angular's script that keeps the clicks made before the page hydrates. [How to pass it](create-streaming-handler.md#keep-early-clicks) |

## Returns

A function that takes Node's `req` and `res`. It is a `node:http` request listener, and
Express and Connect middleware.

| Status | When                                                                                        |
| ------ | ------------------------------------------------------------------------------------------- |
| `200`  | The page, streamed, or a file from `staticDir`                                              |
| `304`  | A file from `staticDir` that the browser already has                                        |
| `400`  | The `Host` header is more than a host and a port                                            |
| `403`  | The host is not in `allowedHosts`                                                           |
| `404`  | A file under `assets/` in `staticDir` that does not exist, such as a script of an old build |
| `500`  | The render failed before anything was sent, and there is no `next` to give the error to     |

## Usage

### With `node:http`

```ts title="src/server.ts"
import { createServer } from 'node:http';
import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { createNodeHandler } from '@push-based/ngstream-node';
import { App } from './app/app';
import { config } from './app/app.config.server';

const handler = createNodeHandler({
  rootComponent: App,
  config,
  eventDispatchContract,
  allowedHosts: ['localhost', 'my-app.example.com'],
  template: new URL('./index.server.html', import.meta.url),
  staticDir: new URL('../client/', import.meta.url),
});

export default handler;

if (import.meta.env.PROD) {
  createServer(handler).listen(3000);
}
```

With ngp's `ssr` option the template is `dist/server/index.server.html`. A URL relative to
`import.meta.url` finds it wherever the server is started from.

### With Express

Add it last. It answers every `GET` and `HEAD` that reaches it, so an API has to come
first:

```ts title="src/server.ts"
const app = express();

app.use('/api', api);
app.use(handler);
```

Other methods are passed on to `next()`, so a `POST` route after the handler still works.

### Behind a proxy

A proxy that ends TLS sends the request on with another protocol, and often another host.
Let the handler read the ones the browser used:

```ts
createNodeHandler({
  ...options,
  trustProxy: true,
});
```

Set it only behind a proxy that sets both headers, since anyone can send them. Without it,
the URL is built from the `Host` header and the socket.

## Good to know

- **As a `node:http` listener it renders every method as a page.** Only with `next`, in
  Express or Connect, are the others passed on.
- **Files come before pages.** With `staticDir`, a file in it is served from disk.
  `.html` files are not: `/` and `/index.html` are rendered. Without `staticDir`, every
  request is a page.
- **Pages are sent with `X-Accel-Buffering: no`**, so Nginx passes each part on.
- **A client that goes away stops the render**, and the app is destroyed.
- **Errors go to `next`** when there is one. Without it they are logged. An error after the
  page has started cuts the connection, so the browser does not take half a page for a
  whole one.

## See also

- [Node](../getting-started/node.md), [Express](../getting-started/express.md) and
  [Koa](../getting-started/koa.md), for complete setups
- [`angularStreamNode()`](angular-stream-node.md), which runs the same server entry in dev
- [The pieces it is made of](../reference/node.md#for-adapters-of-your-own), for another Node
  framework
