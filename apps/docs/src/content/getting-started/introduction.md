NgStream is a toolkit for making server-rendered Angular apps fast.
Angular can render a page on the server and hydrate it in the browser, but it
does so once, for the first page a visitor opens, and it sends that page whole.
The toolkit works on the parts of a page instead, at three moments:

| When                 | Angular on its own                                                       | With these packages                                                                                                           | Where it stands                                            |
| -------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **The first load**   | The server waits for every request the page makes, then sends the page   | [Out-of-order streaming](#out-of-order-streaming): the page goes out at once, and each slow part follows in the same response | Works on Angular 19.2 to 22, checked in CI. No release yet |
| **The next click**   | The browser loads the page's code, asks for its data and builds the page | [Platform router](#platform-router): the server renders the new page alone, and the browser hydrates it                       | Experimental. Angular 21.2 and 22                          |
| **The next visitor** | The server renders the same page again, from nothing                     | [Server render cache](#server-render-cache): the parts that are the same for everyone are kept and reused                     | Experimental: one component at a time, in memory           |

Each one works without the next. Streaming is where to start, and the other two
are built on its renderer.

## Out-of-order streaming

A page is as slow as its slowest request when it is sent whole. Streamed, the
server sends everything that does not wait for data, keeps the response open,
and adds each slow part when its data is there, whatever its place on the page:
a fast part does not wait for a slow one above it. The browser hydrates the first
piece while the rest is still on its way.

A slow part is a `@defer` block with a `hydrate` trigger, which Angular already
has:

```angular-html
<section>
  @defer (on immediate; hydrate when reviews()) {
    <div>
      @if (reviews(); as list) {
        <app-reviews [reviews]="list" />
      } @else {
        <p>Loading the reviews…</p>
      }
    </div>
  }
</section>
```

[How streaming works](../streaming/overview.md) steps through one page load,
and [the streaming demo](https://ngstream-demo.chris-holder.workers.dev/)
does it live.

## Platform router

After the first load, an Angular app leaves the server behind: the browser
renders every page from then on. With the platform router, a click on a link
asks the server for the one component the router is about to show. It comes back
as HTML with its data and what hydration needs, and Angular hydrates it in place.
The header, the menu and everything else around the outlet stay as they are.
In an app that streams, the new page
[arrives in parts](../platform-router/streaming.md) as well: at once, with each
slow part following when its data is there.

It takes three changes: the routes, the root outlet, and the server entry.

```ts
provideRouter(platformRoutes(routes));
```

[What it does](../platform-router/overview.md) says what that saves and what it
costs, and
[the platform router demo](https://ngstream-fragments-demo.chris-holder.workers.dev/)
logs what each navigation did.

## Server render cache

Most of a page is the same for every visitor, and a server renders all of it
for each of them. The server render cache keeps a part the server has rendered, with what
the browser needs to hydrate it, and writes it out again for the next request.
The browser cannot tell the difference.

You say which component, and give it a key that says what it shows:

```angular-html
<movie-list *ssrCache="listKey()" [movies]="movies()" />
```

[What it is for](../caching/overview.md) has the idea, the numbers, and when
something else is the better cache.

## What you can look at

- **[The streaming demo](https://ngstream-demo.chris-holder.workers.dev/)**:
  one slow widget, timed as it arrives and as it hydrates, then a walkthrough
  with a log and every flush of a real response.
- **[The platform router demo](https://ngstream-fragments-demo.chris-holder.workers.dev/)**:
  three pages, a log of every navigation, and a switch that turns fragments off.
- **[Angular Movies](https://ngstream-movies.chris-holder.workers.dev/)**:
  a real app on the TMDB API that streams its first load and navigates by
  fragment.

## The packages

Two packages hold the features:

| Package                                                                   | What it is                                                                                                             |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [`@push-based/ngstream-core`](../reference/core.md)                       | Out-of-order streaming: the renderer, its inline runtime and the client. Speaks web `Request`, `Response` and streams. |
| [`@push-based/ngstream-platform-router`](../reference/platform-router.md) | The platform router: `platformRoutes()`, `<platform-router-outlet />` and `createPlatformRouterHandler()`.             |

The rest are adapters, for servers that need more than a web `Request` and
`Response`:

| Package                                                           | Where it runs                                                              |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [`@push-based/ngstream-angular-cli`](../reference/angular-cli.md) | An Angular CLI app, with `@angular/ssr` still in charge: `withStreaming()` |
| [`@push-based/ngstream-node`](../reference/node.md)               | Node, Express, Connect and Koa: `createNodeHandler()`                      |
| [`@push-based/ngstream-fastify`](../reference/fastify.md)         | Fastify: the `angularStream` plugin                                        |
| [`@push-based/ngstream-nestjs`](../reference/nestjs.md)           | NestJS, on Express or Fastify: `AngularStreamModule`                       |
| [`@push-based/ngstream-cloudflare`](../reference/cloudflare.md)   | Cloudflare Workers: `createStreamingWorker()`                              |
| [`@push-based/ngstream-aws-lambda`](../reference/aws-lambda.md)   | AWS Lambda, behind a streaming Function URL: `createStreamingLambda()`     |
| [`@push-based/ngstream-nitro`](../reference/nitro.md)             | Nitro: `defineStreamingHandler()`                                          |

Hono, Deno, Bun, Fastly Compute, Vercel, Netlify and Azure Functions hand the
server a web `Request` themselves, so there the core is all it takes.

## Where to go next

1. [Installation](installation.md): what the packages need, and which of them
   your server takes.
2. Your runtime's page, from [the table there](installation.md#install): the
   whole setup for a page that streams.
3. [Making something stream](../guides/making-something-stream.md): the template
   side of it.
4. [Setting up the platform router](../platform-router/setup.md), with streaming or without.
5. [Going to production](../guides/production.md), before any of it goes live.
