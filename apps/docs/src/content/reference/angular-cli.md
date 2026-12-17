```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-angular-cli@next
```

The adapter for apps that the Angular CLI builds and `@angular/ssr` serves. The app also
needs the browser providers of [`@push-based/ngstream-core`](core.md), and `@angular/ssr` and
`@angular/router` of the same version as the rest of Angular. For the whole setup, see
[Angular CLI](../getting-started/angular-cli.md).

| API                                         | Import from                                 | Description                                  | Where it goes                     |
| ------------------------------------------- | ------------------------------------------- | -------------------------------------------- | --------------------------------- |
| [`withStreaming()`](#withstreaming)         | `@push-based/ngstream-angular-cli`          | Makes the engine stream the pages it renders | `src/server.ts`                   |
| [`streamingRenderer()`](#streamingrenderer) | `@push-based/ngstream-angular-cli/renderer` | Renders those pages                          | An export of `src/main.server.ts` |

You need both. The CLI builds the two files into separate bundles, each with its own copy of
Angular, so each file needs its own half.

## `withStreaming()`

```ts title="Signature"
function withStreaming<Engine extends AngularEngine>(engine: Engine): Engine;
```

| Parameter | Type                                         | Description                                                           |
| --------- | -------------------------------------------- | --------------------------------------------------------------------- |
| `engine`  | `AngularNodeAppEngine` or `AngularAppEngine` | The engine of your server, from `@angular/ssr/node` or `@angular/ssr` |

It returns the same engine, so nothing else in `server.ts` changes:

```ts title="src/server.ts"
import { AngularNodeAppEngine } from '@angular/ssr/node';
import { withStreaming } from '@push-based/ngstream-angular-cli';

const angularApp = withStreaming(new AngularNodeAppEngine());
```

It throws when it is given anything else, or an engine from an `@angular/ssr` version it does
not support.

### Which pages stream

| Route                                       | What happens                             |
| ------------------------------------------- | ---------------------------------------- |
| `RenderMode.Server`                         | The page is streamed                     |
| `RenderMode.Prerender`, `RenderMode.Client` | As without the adapter                   |
| An app bootstrapped from an NgModule        | Rendered by `@angular/ssr`, not streamed |

The engine still does everything else: the host check, matching the request to a server
route, redirects and locales.

### What a streamed page keeps

- **The request.** `REQUEST`, `REQUEST_CONTEXT`, `RESPONSE_INIT` and, for a localized build,
  `LOCALE_ID` can be injected.
- **The route's `status` and `headers`.** They are read once the first part of the page is
  ready, so changes the app made to `RESPONSE_INIT` until then count.
- **Redirects.** When the router ends up at another URL, the answer is a redirect, with the
  route's status if that is a `3xx` and `302` otherwise.
- **Critical CSS**, inlined into the first part of the page.

`Cache-Control: no-store` and `X-Accel-Buffering: no` are added, and `Content-Language` for a
localized build.

### Good to know

- **When streaming fails before the first byte**, the error is logged and `@angular/ssr`
  renders the page as it would without the adapter.
- **When no navigation succeeds**, there is no response (`null`), so the next middleware
  runs.
- **A request that is aborted stops the render.**
- **It uses internals of `@angular/ssr`**: `getAngularServerAppForRequest()` on the engine and
  `handleRendering()` on the server app. Like the core, it supports a checked range of Angular
  versions only.

## `streamingRenderer()`

You do not call it. Export it, and `withStreaming()` finds it:

```ts title="src/main.server.ts"
export { streamingRenderer } from '@push-based/ngstream-angular-cli/renderer';
```

When the export is missing, the server logs a warning once, and no page is streamed.

It cannot be imported in `server.ts` instead. The app runs on the copy of Angular in
`main.server.ts`'s bundle, and rendering it with the other copy fails with `NG0201`, because
neither copy knows the tokens of the other.

```ts title="Signature"
function streamingRenderer(route: StreamingRouteRender): Promise<Response | null>;

/** One server-rendered route, as withStreaming() hands it over. */
interface StreamingRouteRender {
  /** main.server.ts's default export. */
  bootstrap: StreamingBootstrap;
  /** index.server.html, after @angular/ssr's HTML transforms. */
  document: string;
  request: Request;
  /** The URL to render: the request's, without a trailing index.html. */
  url: URL;
  requestContext?: unknown;
  /** Status and headers from the server route; the app may change them. */
  responseInit: ResponseInit & { headers: Headers };
  locale?: string;
  /** @angular/ssr's critical CSS inlining, applied to the shell. */
  transformDocument?: (document: string) => string | Promise<string>;
}
```
