```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-nitro@next unstorage
npm install -D nitro@3.0.261103-rc
```

The adapter for Nitro 3 with its Vite plugin. The app also needs the browser providers of
[`@push-based/ngstream-core`](core.md). For the whole setup, see
[Nitro](../getting-started/nitro.md).

| API                                                   | Import from                       | Description                          | Where it goes                          |
| ----------------------------------------------------- | --------------------------------- | ------------------------------------ | -------------------------------------- |
| [`defineStreamingHandler()`](#definestreaminghandler) | `@push-based/ngstream-nitro`      | Answers requests with streamed pages | The default export of the server entry |
| [`streamingTemplate()`](#streamingtemplate)           | `@push-based/ngstream-nitro/vite` | Gives the handler your `index.html`  | `vite.config.ts`, next to `nitro()`    |

You need both: without the plugin, every page is a `404`.

Nitro 3 is a release candidate. Nitro numbers its release candidates by date
(`3.0.261103-rc`), and no version range can follow them, so the package asks for exactly the
one it was checked with, and moves with each new one. `unstorage` 2, which Nitro's storage
needs, is still a beta.

## `defineStreamingHandler()`

```ts title="Signature"
function defineStreamingHandler(
  options: StreamingAppOptions,
): (event: H3Event) => Promise<Response>;
```

### Options

| Option                  | Type                | Default  | Description                                                                                                                                  |
| ----------------------- | ------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `rootComponent`         | `Type<unknown>`     | Required | The app's root component                                                                                                                     |
| `config`                | `ApplicationConfig` | Required | The app's server config, with `provideServerRendering()` in it                                                                               |
| `allowedHosts`          | `readonly string[]` | Required | Every hostname the server answers for                                                                                                        |
| `eventDispatchContract` | `string`            | None     | Angular's script that keeps the clicks made before the page hydrates. [How to pass it](../api/create-streaming-handler.md#keep-early-clicks) |

### Usage

Export it from the file that Nitro's `serverEntry` names:

```ts title="src/server.ts"
import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { defineStreamingHandler } from '@push-based/ngstream-nitro';
import { App } from './app/app';
import { config } from './app/app.config.server';

export default defineStreamingHandler({
  rootComponent: App,
  config,
  eventDispatchContract,
  allowedHosts: ['localhost', 'my-app.vercel.app'],
});
```

### Good to know

- **It gets every request that Nitro does not answer** with a static file or a route of its
  own, and renders each one as a page.
- **The template is `index.html` in the server assets `assets:ngstream`**, read with `useKV()`
  from `nitro/kv`. That is why the app needs `unstorage`.
- **It is the core's [`createStreamingHandler()`](../api/create-streaming-handler.md)**, given
  the event's web `Request` (`event.req`).

## `streamingTemplate()`

```ts title="Signature"
function streamingTemplate(): Plugin;
```

### Usage

```ts title="vite.config.ts"
import { streamingTemplate } from '@push-based/ngstream-nitro/vite';
import { ngp } from '@push-based/vite-plugin-ngp';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    ngp({ entries: ['src/main.ts', 'src/server.ts'] }),
    streamingTemplate(),
    nitro({ serverEntry: './src/server.ts', compatibilityDate: '2026-11-01' }),
  ],
});
```

### What it does

- It registers `<buildDir>/ngstream` (`node_modules/.nitro/ngstream`
  by default) as the server-assets directory `ngstream`.
- In `vite build` it takes the built `index.html` out of the client build, so
  that it is not in the static output for Nitro or a CDN to serve, and writes it
  to that directory. Nitro then bundles it into the server, whatever the preset.
  The build fails when the client build has no top-level `index.html`, rather
  than answering every page with `404` later. A template left there by
  `vite dev` is removed first, so it can't end up in a production bundle.
- In `vite dev` it writes the `index.html` Vite serves there, with Vite's dev
  transforms, and again whenever `index.html` changes.
- It makes `index.html` the client build's input, unless the config names one,
  and sets Nitro's `renderer` to `false`, unless the config sets it: otherwise
  Nitro would take `index.html` as its own renderer's template.

The plugin also carries a Nitro module (its `nitro` field), which is how it
reaches Nitro's options; it only works with Nitro's Vite plugin.
