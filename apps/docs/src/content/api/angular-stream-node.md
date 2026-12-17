```ts
import { angularStreamNode } from '@push-based/ngstream-node/vite';
```

```ts title="Signature"
function angularStreamNode(options?: AngularStreamNodeOptions): Plugin;

interface AngularStreamNodeOptions {
  entry?: string;
  template?: string;
  routes?: readonly string[] | ((pathname: string, req: IncomingMessage) => boolean);
}
```

## Options

| Option     | Type                                            | Default           | Description                                                                                               |
| ---------- | ----------------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------- |
| `entry`    | `string`                                        | `'src/server.ts'` | The server entry, relative to Vite's root                                                                 |
| `template` | `string`                                        | `'index.html'`    | The template, relative to Vite's root                                                                     |
| `routes`   | `readonly string[]` or `(path, req) => boolean` | None              | Requests other than pages that the server entry answers, such as an API. [How it matches](#an-api-in-dev) |

## Usage

### Add it to the Vite config

```ts title="vite.config.ts"
import { angularStreamNode } from '@push-based/ngstream-node/vite';
import { ngp } from '@push-based/vite-plugin-ngp';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    angularStreamNode({ entry: 'src/server.ts' }),
    ngp({ ssr: { entry: 'src/server.ts' } }),
  ],
});
```

It has to come before ngp, which would answer the pages itself. The dev server does not
start if it comes after.

### What the server entry exports

The plugin calls the default export of the server entry with `(req, res, next)`. What
[`createNodeHandler()`](create-node-handler.md) returns is such a function, and so is an
Express app. Start the server only in production, since in dev Vite is the server:

```ts title="src/server.ts"
export default handler;

if (import.meta.env.PROD) {
  createServer(handler).listen(3000);
}
```

Other frameworks need a small function around the app. See
[What the server entry default-exports](../reference/node.md#what-the-server-entry-default-exports).

### An API in dev

Only pages reach the server entry: `GET` and `HEAD` requests that ask for HTML. Name the
paths of your API and it answers in dev too:

```ts title="vite.config.ts"
angularStreamNode({ entry: 'src/server.ts', routes: ['/api'] });
```

`'/api'` matches `/api` and `/api/hello`, but not `/api.json` or `/apis`. A prefix starts
with `/`, and `'/'` alone is not allowed, since it would take Vite's own requests.

For anything else, pass a function. It gets the path, without the query and not decoded:

```ts title="vite.config.ts"
angularStreamNode({
  routes: (path) => path.startsWith('/api/') || path === '/health',
});
```

## Good to know

- **In a build it does nothing.** It is for `vite dev` only.
- **The handler's `template` and `staticDir` are not read in dev.** The page is rendered into
  your `index.html` as Vite transforms it, and Vite serves the files.
- **A request in `routes` goes to the server entry first**, whatever its method, with its URL
  as the browser sent it. It comes after Vite's CORS and host check, and before
  `server.proxy`, `base` and `public/`, so a route hides a file or proxied path of the same
  name.
- **A request your server passes on with `next` goes to Vite.** A page request gets a `404`
  instead, as it would in production.

## See also

- [Node](../getting-started/node.md), for the complete setup
- [`angularStreamNest()`](angular-stream-nest.md), the one for NestJS
