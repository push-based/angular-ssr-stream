```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-cloudflare@next
```

The adapter for Cloudflare Workers. The app also needs the browser providers of
[`@push-based/ngstream-core`](core.md). For the whole setup, see
[Cloudflare Workers](../getting-started/cloudflare-workers.md).

| API                                                 | Description                          | Where it goes                    |
| --------------------------------------------------- | ------------------------------------ | -------------------------------- |
| [`createStreamingWorker()`](#createstreamingworker) | Answers requests with streamed pages | The default export of the Worker |
| [`StreamingWorkerEnv`](#streamingworkerenv)         | The bindings it needs                | A type, for a Worker of your own |

## `createStreamingWorker()`

```ts title="Signature"
function createStreamingWorker(options: StreamingAppOptions): {
  fetch(request: Request, env: StreamingWorkerEnv): Promise<Response>;
};
```

### Options

| Option                  | Type                | Default  | Description                                                                                                                                  |
| ----------------------- | ------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `rootComponent`         | `Type<unknown>`     | Required | The app's root component                                                                                                                     |
| `config`                | `ApplicationConfig` | Required | The app's server config, with `provideServerRendering()` in it                                                                               |
| `allowedHosts`          | `readonly string[]` | Required | Every hostname the Worker answers for                                                                                                        |
| `eventDispatchContract` | `string`            | None     | Angular's script that keeps the clicks made before the page hydrates. [How to pass it](../api/create-streaming-handler.md#keep-early-clicks) |

### Usage

```ts title="src/worker.ts"
import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { createStreamingWorker } from '@push-based/ngstream-cloudflare';
import { App } from './app/app';
import { config } from './app/app.config.server';

export default createStreamingWorker({
  rootComponent: App,
  config,
  eventDispatchContract,
  allowedHosts: ['localhost', 'my-app.example.workers.dev'],
}) satisfies ExportedHandler<Env>;
```

It reads the template through a binding that has to be named `ASSETS`. Set `html_handling` to
`"none"`, or Cloudflare answers `/` with the unrendered template:

```jsonc title="wrangler.jsonc"
"assets": {
  "binding": "ASSETS",
  "html_handling": "none",
},
```

### Good to know

- **Files are served before the Worker runs.** Every other request reaches it, and becomes a
  page.
- **In `vite dev`, the binding is Vite's dev server**, so the template is the one Vite
  transforms.
- **It is the core's [`createStreamingHandler()`](../api/create-streaming-handler.md)**, with
  the template fetched as `/index.html` from `ASSETS`. Use that one for a Worker that does
  more than pages.

## `StreamingWorkerEnv`

```ts
interface StreamingWorkerEnv {
  ASSETS: AssetsBinding;
}

/** The part of the Workers ASSETS binding the handler uses. */
interface AssetsBinding {
  fetch(input: URL | string): Promise<Response>;
}
```

The bindings the handler needs from the Worker's `env`. The binding must be
named `ASSETS`.
