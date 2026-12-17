```ts
import { renderStreamingAngular } from '@push-based/ngstream-core/server';
```

```ts title="Signature"
function renderStreamingAngular(options: StreamingAngularRenderOptions): Promise<Response>;

type StreamingAngularRenderOptions = {
  document: string;
  url: string;
  platformProviders?: StaticProvider[];
  responseInit?: ResponseInit;
  beforeCommit?: (
    applicationRef: ApplicationRef,
  ) => Response | undefined | Promise<Response | undefined>;
  transformDocument?: (document: string) => string | Promise<string>;
  signal?: AbortSignal;
} & (
  | { rootComponent: Type<unknown>; config: ApplicationConfig }
  | { bootstrap: (context: BootstrapContext) => Promise<ApplicationRef> }
);
```

## Options

| Option              | Type                                        | Default  | Description                                                                           |
| ------------------- | ------------------------------------------- | -------- | ------------------------------------------------------------------------------------- |
| `document`          | `string`                                    | Required | The text of `index.html`                                                              |
| `url`               | `string`                                    | Required | The page's URL, absolute                                                              |
| `rootComponent`     | `Type<unknown>`                             | Required | The app's root component. With `config`, or give `bootstrap` instead                  |
| `config`            | `ApplicationConfig`                         | Required | The app's server config                                                               |
| `bootstrap`         | `(context) => Promise<ApplicationRef>`      |          | What an Angular CLI app's `main.server.ts` exports, in place of the two above         |
| `platformProviders` | `StaticProvider[]`                          | None     | Providers for this render only, such as the request                                   |
| `responseInit`      | `ResponseInit`                              | `200`    | Status and headers. Read when the first part is ready, so the app can still change it |
| `beforeCommit`      | `(applicationRef) => Response \| undefined` | None     | Called before anything is sent. A `Response` it returns is sent instead               |
| `transformDocument` | `(document) => string`                      | None     | Changes the first part's HTML before it is sent                                       |
| `signal`            | `AbortSignal`                               | None     | Stops the render                                                                      |

## Returns

A promise of a `Response`, once the first part of the page is ready. Its body is that
part, and then a piece for each request that finishes.

It rejects when the render fails before that. A failure after it breaks the stream
off.

## Usage

### Pass the request to the app

```ts title="src/pages.ts"
import { REQUEST } from '@angular/core';
import { renderStreamingAngular } from '@push-based/ngstream-core/server';
import { App } from './app/app';
import { config } from './app/app.config.server';

const allowedHosts = ['localhost', 'my-app.example.com'];

export async function renderPage(request: Request, template: string): Promise<Response> {
  // renderStreamingAngular() does not check the host, so check it here.
  if (!allowedHosts.includes(new URL(request.url).hostname)) {
    return new Response('Forbidden.', { status: 403 });
  }
  return renderStreamingAngular({
    document: template,
    url: request.url,
    rootComponent: App,
    config,
    platformProviders: [{ provide: REQUEST, useValue: request }],
    signal: request.signal,
  });
}
```

### Redirect before the page is sent

Once the first part is out, the status cannot change. `beforeCommit` is the last moment
to answer with something else:

```ts
import { Router } from '@angular/router';

beforeCommit: (applicationRef) => {
  const router = applicationRef.injector.get(Router);
  const { pathname, search } = new URL(request.url);
  // Through the router, so that both are written the way Angular writes a URL.
  const requested = router.serializeUrl(router.parseUrl(pathname + search));
  return router.url === requested
    ? undefined
    : new Response(null, { status: 302, headers: { location: router.url } });
},
```

## Good to know

- **[`createStreamingHandler()`](create-streaming-handler.md) does more.** It checks the
  host, loads the template, and renders the page whole when streaming fails. Here those
  are yours.
- **It does not add the script that keeps early clicks.** Pass a `document` that has it,
  such as the `index.server.html` a server build with ngp writes.
- **It sends `Cache-Control: no-store`.** A cached copy of half a page is worse than
  none.
- **With `bootstrap`**, the app's config needs
  [`provideStreamHydration()`](provide-stream-hydration.md). With `rootComponent`, the
  renderer adds what it needs itself.

## See also

- [Request context](../guides/production.md#request-context)
- [`withStreaming()`](../reference/angular-cli.md#withstreaming), which is built on it
