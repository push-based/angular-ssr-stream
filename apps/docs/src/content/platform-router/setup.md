The platform router goes into any Angular app that is rendered on a server. You do
not have to stream your pages, and you need none of this project's adapters.

## What you need

- **Angular 21.2.13 or later, or 22.**
- **An app that a server renders and the browser hydrates**, as `ng new --ssr`
  makes one, with `provideClientHydration()` in its config.
- **A server that runs when a page is clicked.** It renders the fragments. An app
  that is prerendered can go without: the fragment for a prerendered page is
  taken from its file. [Use prerendered pages](prerendering.md) is the setup for
  that.

How the first page gets to the browser makes no difference:

| The first page is…                                                             | Then                                                                                                                               |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Rendered by Angular, with `@angular/ssr`                                       | Nothing to add. Follow the steps below                                                                                             |
| Prerendered                                                                    | The same, where a server answers the requests for fragments. Without one, [use the pages themselves](prerendering.md)              |
| Streamed by NgStream, through [an adapter](../getting-started/installation.md) | The same. With `provideStreamHydration()` and `streamHttpInterceptor` in the config, fragments [arrive in parts](streaming.md) too |

Then install the package:

```bash
npm install @push-based/ngstream-platform-router@next
```

<!-- include ../_shared/not-released.md app=platform-router task=dev -->

## What goes where

Four files change. Your pages, their templates and the list of routes stay as
they are:

| File                                         | What you add                                                      | Where it runs           |
| -------------------------------------------- | ----------------------------------------------------------------- | ----------------------- |
| `src/app/app.config.ts`                      | [`platformRoutes()`](routes.md) around the routes                 | The browser, the server |
| `src/app/app.ts`                             | [`<platform-router-outlet />`](outlet.md) as the outermost outlet | The browser, the server |
| `src/worker.ts`, `src/server.ts` or the like | `createPlatformRouterHandler()` in front of the page handler      | The server              |
| `vite.config.ts`                             | `platformRouterBuild()`, with Vite only                           | The build               |

The first two make the browser ask for a fragment and use it. The third answers.
The last keeps a tab that was open during a deployment from using a fragment it
does not fit.

## 1. Wrap the routes

`platformRoutes()` puts every route under one that fetches the fragment. URLs,
guards and outlets stay what they were:

```ts title="src/app/app.config.ts"
import { provideHttpClient } from '@angular/common/http';
import type { ApplicationConfig } from '@angular/core';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { platformRoutes } from '@push-based/ngstream-platform-router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideHttpClient(),
    provideRouter(platformRoutes(routes)), // was: provideRouter(routes)
    provideClientHydration(withEventReplay()),
  ],
};
```

Do not add `withEnabledBlockingInitialNavigation()` to the router: a fragment
cannot be rendered with it.
[Define routes](routes.md) has what this does to guards and resolvers.

## 2. Change the root outlet

`<platform-router-outlet />` takes the place of the app's outermost `<router-outlet />`:

```diff title="src/app/app.ts"
-import { RouterOutlet } from '@angular/router';
+import { PlatformRouterOutlet } from '@push-based/ngstream-platform-router';

 @Component({
   selector: 'app-root',
-  imports: [RouterOutlet],
+  imports: [PlatformRouterOutlet],
   template: `
     <app-header />
-    <main><router-outlet /></main>
+    <main><platform-router-outlet /></main>
   `,
 })
 export class App {}
```

Outlets inside a page stay `<router-outlet />`. `(activate)` and the other
outputs keep working, and so does `withComponentInputBinding()`. Named outlets and
`[routerOutletData]` do not: see [what it supports](outlet.md#what-it-supports).

## 3. Answer fragment requests

The browser asks for a page's fragment at `/_fragment` followed by the page's
URL. `createPlatformRouterHandler()` answers those and returns `null` for anything
else, so it goes in front of the page handler. `config` is the server config the
pages are rendered with, and `allowedHosts` the same list.

### With Angular's own server

`ng new --ssr` writes an Express server. Add a middleware before the one that
renders pages. The two conversions are Angular's own:

```ts title="src/server.ts"
import { createWebRequestFromNodeRequest, writeResponseToNodeResponse } from '@angular/ssr/node';
import { createPlatformRouterHandler } from '@push-based/ngstream-platform-router/server';
import { config } from './app/app.config.server';
```

<!-- code ../../../../examples/platform-router/src/server.ts region=create -->

<!-- code ../../../../examples/platform-router/src/server.ts region=answer -->

`app.config.server.ts` has to export `config`, as the one `ng new --ssr` writes does.
[The whole file](example.md#the-server) is in the example.

### On Cloudflare Workers

Here the pages are streamed by this project's Cloudflare adapter. The fragment
handler does not know about it: anything that answers page requests can stand in
`pages`.

```ts title="src/worker.ts"
import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { createStreamingWorker } from '@push-based/ngstream-cloudflare';
import { createPlatformRouterHandler } from '@push-based/ngstream-platform-router/server';
import { App } from './app/app';
import { config } from './app/app.config.server';

const allowedHosts = ['localhost', 'my-app.example.workers.dev'];
const pages = createStreamingWorker({
  rootComponent: App,
  config,
  eventDispatchContract,
  allowedHosts,
});
const fragments = createPlatformRouterHandler({ config, allowedHosts });

export default {
  fetch: (request, env) => fragments(request) ?? pages.fetch(request, env),
} satisfies ExportedHandler<Env>;
```

Any other server that takes a web `Request` and returns a `Response` does the
same. It has not been tried there yet.

### On Node

Here the pages are streamed by this project's Node adapter. Its two conversions
turn a Node request into a web one and write the response back. This
is a `node:http` listener, and Express and Connect take it as a middleware:

```ts title="src/server.ts"
import type { IncomingMessage, ServerResponse } from 'node:http';
import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import {
  FRAGMENT_PREFIX,
  createPlatformRouterHandler,
} from '@push-based/ngstream-platform-router/server';
import { createNodeHandler, sendWebResponse, toWebRequest } from '@push-based/ngstream-node';
import { App } from './app/app';
import { config } from './app/app.config.server';

const allowedHosts = ['localhost', 'my-app.example.com'];
const pages = createNodeHandler({
  rootComponent: App,
  config,
  eventDispatchContract,
  allowedHosts,
  template: new URL('./index.server.html', import.meta.url),
  staticDir: new URL('../client/', import.meta.url),
});
const fragments = createPlatformRouterHandler({ config, allowedHosts });

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
  next?: (error?: unknown) => void,
) {
  // Only a fragment request is converted: converting a POST would use up its body.
  if (!req.url?.startsWith(FRAGMENT_PREFIX)) {
    return pages(req, res, next);
  }
  try {
    const fragment = await fragments(toWebRequest(req, res));
    return fragment === null ? pages(req, res, next) : sendWebResponse(res, fragment);
  } catch {
    // toWebRequest() throws for a Host header that is not a host.
    res.writeHead(400).end();
  }
}
```

## 4. Give the build an id

A tab that was open before a deployment still runs the old components, and HTML
rendered from the new ones is not theirs to hydrate. With Vite, a plugin puts
the same id in the browser bundle and the server bundle of one build:

```ts title="vite.config.ts"
import { platformRouterBuild } from '@push-based/ngstream-platform-router/vite';

export default defineConfig({
  plugins: [
    // … the plugins your runtime's setup has
    platformRouterBuild(),
  ],
});
```

The browser sends its id with each request. A server of another build answers
that it has no fragment, and the tab renders its pages itself until it is
reloaded. If your two bundles are built by two processes, set the environment
variable `PLATFORM_ROUTER_BUILD` to the same value for both, a commit hash for
instance.

The Angular CLI has no such plugin. Nothing is compared there, so an old tab
hydrates the new build's HTML: after a deployment that changes components, that
can break the page until it is reloaded.

## Check that it works

Ask for a fragment:

```bash
curl -s http://localhost:3000/_fragment/some/page | head -c 300
```

It answers with JSON whose `markup` starts with the page's component, not with
`<html>`. Then click a link in the browser. The network panel shows one request
to `/_fragment/…` and none to your API, and `inject(PLATFORM_ROUTER).last()` says
`source: 'fragment'`.

If it says `client`, its `reason` says why: see
[When the browser renders instead](limits.md#when-the-browser-renders-instead).

## Where to go next

- [A complete example](example.md): every file of a small app that does all of this.
- [Define routes](routes.md): which ones get a fragment, and how guards,
  resolvers and data work when a route runs on both sides.
- [Show pages with the outlet](outlet.md): nested outlets, and what it does
  differently from `<router-outlet />`.
- [Navigate between pages](navigation.md): choose who renders a page, link by
  link, and show that one is loading.
- [Stream a page that waits for data](streaming.md): the page at once, and each
  part when its data is there.

> [!NOTE]
> The Worker setup was checked in a browser with the two demos, the Angular CLI
> one by the compatibility matrix, and the Node one with the platform router's demo
> served from `node:http`.
