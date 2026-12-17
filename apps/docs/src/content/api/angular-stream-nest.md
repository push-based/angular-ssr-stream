```ts
import { angularStreamNest } from '@push-based/ngstream-nestjs/vite';
```

```ts title="Signature"
function angularStreamNest(options?: AngularStreamNestOptions): Plugin[];

/** The options of angularStreamNode(). */
interface AngularStreamNestOptions {
  entry?: string;
  template?: string;
  routes?: readonly string[] | ((pathname: string, req: IncomingMessage) => boolean);
}
```

## Options

| Option     | Type                                            | Default           | Description                                                                                              |
| ---------- | ----------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------- |
| `entry`    | `string`                                        | `'src/server.ts'` | The server entry, relative to Vite's root                                                                |
| `template` | `string`                                        | `'index.html'`    | The template, relative to Vite's root                                                                    |
| `routes`   | `readonly string[]` or `(path, req) => boolean` | None              | Requests the Nest app gets before Vite sees them. [How it matches](angular-stream-node.md#an-api-in-dev) |

## Usage

### Add it to the Vite config

```ts title="vite.config.ts"
import { angularStreamNest } from '@push-based/ngstream-nestjs/vite';
import { ngp } from '@push-based/vite-plugin-ngp';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    angularStreamNest({ entry: 'src/server.ts' }),
    ngp({ ssr: { entry: 'src/server.ts' } }),
  ],
});
```

It has to come before ngp. Your controllers answer in dev without `routes`: the Nest app gets
every request that Vite has no file or module for.

### Close the old app after an edit

An edit to the server runs the entry again, which makes a new Nest app. Close the old one, so
its `onModuleDestroy` hooks run:

```ts title="src/server.ts"
import.meta.hot?.accept();
import.meta.hot?.dispose(() => app.close());
```

## Good to know

- **In a build it does nothing.** It is for `vite dev` only.
- **A page fetched with `curl` or `fetch()` is rendered too**, though it does not ask for
  HTML.
- **It is [`angularStreamNode()`](angular-stream-node.md) and one more middleware.** Do not
  add both.

## See also

- [NestJS](../getting-started/nestjs.md), for the complete setup
- [`createRequestListener()`](create-request-listener.md), which makes what it calls
