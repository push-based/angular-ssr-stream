Fragment navigation goes on top of an app whose pages already stream. If yours
do not yet, start with [Installation](../getting-started/installation.md).

```bash
npm install @push-based/angular-ssr-stream-fragments@next
```

## 1. Wrap the routes

`fragmentRoutes()` puts every route under one that fetches the fragment. URLs,
guards and outlets stay what they were:

```ts title="src/app/app.config.ts"
import { fragmentRoutes } from '@push-based/angular-ssr-stream-fragments';

export const appConfig: ApplicationConfig = {
  providers: [
    provideHttpClient(withInterceptors([streamHttpInterceptor])),
    provideRouter(fragmentRoutes(routes)),
    provideClientHydration(withEventReplay()),
    provideStreamHydration(),
  ],
};
```

## 2. Change the root outlet

`<fragment-outlet />` takes the place of the app's outermost `<router-outlet />`.
Outlets inside a page stay as they are:

```ts title="src/app/app.ts"
import { FragmentOutlet } from '@push-based/angular-ssr-stream-fragments';

@Component({
  selector: 'app-root',
  imports: [FragmentOutlet],
  template: `
    <app-header />
    <main><fragment-outlet /></main>
  `,
})
export class App {}
```

## 3. Answer fragment requests

The browser asks for a page's fragment at `/_fragment` followed by the page's
URL. `createFragmentHandler()` answers those and returns `null` for anything
else, so it goes in front of the page handler. `config` is the server config the
pages are rendered with, and `allowedHosts` the same list.

### On Cloudflare Workers

```ts title="src/worker.ts"
import { createFragmentHandler } from '@push-based/angular-ssr-stream-fragments/server';

const allowedHosts = ['localhost', 'my-app.example.workers.dev'];
const pages = createStreamingWorker({
  rootComponent: App,
  config,
  eventDispatchContract,
  allowedHosts,
});
const fragments = createFragmentHandler({ config, allowedHosts });

export default {
  fetch: (request, env) => fragments(request) ?? pages.fetch(request, env),
} satisfies ExportedHandler<Env>;
```

Any other server that takes a web `Request` and returns a `Response` does the
same. It has not been tried there yet.

### On Node

The Node adapter's own conversions turn a Node request into a web one and write
the response back. This is a `node:http` listener, and Express and Connect take
it as a middleware:

```ts title="src/server.ts"
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  FRAGMENT_PREFIX,
  createFragmentHandler,
} from '@push-based/angular-ssr-stream-fragments/server';
import {
  createNodeHandler,
  sendWebResponse,
  toWebRequest,
} from '@push-based/angular-ssr-stream-node';

const pages = createNodeHandler({
  rootComponent: App,
  config,
  eventDispatchContract,
  allowedHosts,
  template: new URL('./index.server.html', import.meta.url),
  staticDir: new URL('../client/', import.meta.url),
});
const fragments = createFragmentHandler({ config, allowedHosts });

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

### With the Angular CLI

A middleware before the one that renders pages:

```ts title="src/server.ts"
import { createWebRequestFromNodeRequest, writeResponseToNodeResponse } from '@angular/ssr/node';
import { createFragmentHandler } from '@push-based/angular-ssr-stream-fragments/server';
import { config } from './app/app.config.server';

const fragments = createFragmentHandler({ config, allowedHosts: ['localhost'] });

app.use((req, res, next) => {
  const fragment = fragments(createWebRequestFromNodeRequest(req));
  if (fragment === null) {
    next();
  } else {
    fragment.then((response) => writeResponseToNodeResponse(response, res)).catch(next);
  }
});
```

The app's `app.config.server.ts` has to export `config`, as the one `ng new --ssr`
writes does.

## 4. Give the build an id

A tab that was open before a deployment still runs the old components, and HTML
rendered from the new ones is not theirs to hydrate. With Vite, a plugin puts
the same id in the browser bundle and the server bundle of one build:

```ts title="vite.config.ts"
import { fragmentsBuild } from '@push-based/angular-ssr-stream-fragments/vite';

plugins: [ngp(), fragmentsBuild()];
```

The browser sends its id with each request. A server of another build answers
that it has no fragment, and the tab renders its pages itself until it is
reloaded. If your two bundles are built by two processes, set the environment
variable `FRAGMENTS_BUILD` to the same value for both, a commit hash for
instance.

The Angular CLI has no such plugin. Nothing is compared there, so an old tab
hydrates the new build's HTML: after a deployment that changes components, that
can break the page until it is reloaded.

## Choose per link

By default every navigation asks for a fragment. `renderOn` on a `routerLink`
says who renders the page that link leads to, the server or the browser:

```ts title="src/app/pages/catalog.ts"
import { RouterLink } from '@angular/router';
import { RenderOnLink } from '@push-based/angular-ssr-stream-fragments';

@Component({
  imports: [RouterLink, RenderOnLink],
  template: `
    <a routerLink="/trail/3" renderOn="server">Larch Saddle</a>
    <a routerLink="/trail/3" renderOn="browser">Larch Saddle</a>
  `,
})
export class Catalog {}
```

To have only some links use fragments, turn the default around:

```ts title="src/app/app.config.ts"
provideRouter(fragmentRoutes(routes, { renderOn: 'browser' }));
```

A navigation started in code says it in its `info`:

```ts
router.navigate(['/trail', 3], { info: renderOn('browser') });
```

`server` is a preference: where there is no fragment to be had, the browser
renders the page. Back and forward follow no link, so they go by the app's
default. The details are in the API of
[`RenderOnLink`](../reference/fragments.md#renderonlink) and
[`renderOn()`](../reference/fragments.md#renderon).

## Check that it works

Ask for a fragment:

```bash
curl -s http://localhost:3000/_fragment/some/page | head -c 300
```

It answers with JSON whose `markup` starts with the page's component, not with
`<html>`. Then click a link in the browser. The network panel shows one request
to `/_fragment/…` and none to your API, and `inject(FRAGMENT_CLIENT).last()` says
`source: 'fragment'`.

If it says `client`, its `reason` says why: see
[When the browser renders instead](limits.md#when-the-browser-renders-instead).

> [!NOTE]
> The Worker setup was checked in a browser with the two demos, the Angular CLI
> one by the compatibility matrix, and the Node one with the fragments demo
> served from `node:http`.
