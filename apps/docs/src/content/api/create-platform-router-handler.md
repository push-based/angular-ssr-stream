```ts
import { createPlatformRouterHandler } from '@push-based/ngstream-platform-router/server';
```

```ts title="Signature"
function createPlatformRouterHandler(
  options: PlatformRouterHandlerOptions,
): (request: Request) => Promise<Response> | null;

interface PlatformRouterHandlerOptions {
  config: ApplicationConfig;
  allowedHosts: readonly string[];
  timeoutMs?: number;
  maxRequestBytes?: number;
  stream?: boolean;
}
```

## Options

| Option            | Type                | Default  | Description                                                                                                                                                 |
| ----------------- | ------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config`          | `ApplicationConfig` | Required | The app's server config, the one its pages are rendered with                                                                                                |
| `allowedHosts`    | `readonly string[]` | Required | Hostnames the app is served from. Requests for any other host are refused                                                                                   |
| `timeoutMs`       | `number`            | `10_000` | How long one render may take, in milliseconds, before it is given up                                                                                        |
| `maxRequestBytes` | `number`            | `65_536` | How much a browser may send with a request, in bytes: the values of route resources with [`toServer`](../platform-router/data.md#send-values-to-the-server) |
| `stream`          | `boolean`           | `true`   | Whether a fragment may be sent in parts. With `false` it is always whole                                                                                    |

## Returns

A function that takes a request and returns:

- **`null`**, at once, when the request is not for a fragment. Pass it on to what
  renders your pages.
- **A promise of a `Response`** when it is, which is for every URL under `/_fragment`.

A request with the header `x-fragment-only: resources` is answered with the values
of the route resources that
[load on the server only](../platform-router/data.md#load-on-the-server-only), and
no HTML. The statuses are the same, except that it is never a `204`: values are
sent to a tab of any build.

| Status | When                                                                           |
| ------ | ------------------------------------------------------------------------------ |
| `200`  | There is a fragment, with `Cache-Control: no-store`                            |
| `204`  | The browser runs another build than this server                                |
| `403`  | The host is not in `allowedHosts`                                              |
| `404`  | The URL leads to no component, or a guard refused it                           |
| `400`  | A `POST` whose body is not JSON                                                |
| `405`  | The method is neither `GET` nor `POST`                                         |
| `413`  | A `POST` with more than `maxRequestBytes`. The browser asks again with a `GET` |
| `500`  | The render failed or took too long. The error is in the server's log           |

For anything but a `200`, the browser renders the page itself. When it asked for
values, the resources that asked are in error.

A `200` is one of two:

| `Content-Type`         | When                                                                                  | The body                                  |
| ---------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------- |
| `application/json`     | The fragment is whole                                                                 | One JSON value                            |
| `application/x-ndjson` | It comes in parts: the request accepts this type, and the render was waiting for data | A line of JSON for each part, as rendered |

A fragment comes in parts only in an app with `provideStreamHydration()` and
`streamHttpInterceptor`; see
[Pages that arrive in parts](../platform-router/streaming.md).

## Usage

### With Express, as `ng new --ssr` sets it up

Create the handler once, next to Angular's engine:

<!-- code ../../../../examples/platform-router/src/server.ts region=create -->

Then answer fragments before pages. The two functions that convert the request and
the response come from `@angular/ssr/node`:

<!-- code ../../../../examples/platform-router/src/server.ts region=answer -->

### With a server that speaks `Request` and `Response`

Nothing to convert, so it is one line:

```ts title="src/worker.ts"
const fragments = createPlatformRouterHandler({ config, allowedHosts });

export default {
  fetch: (request, env) => fragments(request) ?? pages.fetch(request, env),
} satisfies ExportedHandler<Env>;
```

`pages` is whatever renders your pages.

### Always send whole fragments

```ts
const fragments = createPlatformRouterHandler({ config, allowedHosts, stream: false });
```

The server then waits for every request before it answers, also in an app that
streams its pages.

## Good to know

- **It comes first.** If the page handler gets the request, it answers with a whole
  page, and the browser renders the next one itself.
- **It does not provide `REQUEST`.** If your app reads cookies or headers while it
  renders, use [`renderFragment()`](render-fragment.md#pass-the-request-to-the-app).
- **One URL has two answers.** A fragment and the values of route resources are
  asked for at the same URL, and differ by a request header. Both are sent with
  `Cache-Control: no-store` and `Vary: accept, x-fragment-only, x-fragment-build`. A cache
  in front of the server that stores them anyway has to keep them apart.
- **Every navigation is a render.** Count it when you size your server. A request
  for values runs the router and the loaders, and renders nothing.
- **`timeoutMs` is for the whole render.** If it runs out after the first part
  was sent, the response ends there and the browser fetches what is missing.
- **Parts need a response that is not held back.** A proxy or compression that
  buffers makes them arrive together; see
  [Streaming through proxies](../guides/streaming-through-proxies.md).

## See also

- [Setting it up](../platform-router/setup.md#3-answer-fragment-requests), for Express,
  Cloudflare Workers and Node
- [Pages that arrive in parts](../platform-router/streaming.md)
- [`platformRouterBuild()`](platform-router-build.md), which is behind the `204`
- [`loadRouteResources()`](load-route-resources.md), which answers a request for
  values
