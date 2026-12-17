```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-nestjs@next
```

The adapter for NestJS 12, on `@nestjs/platform-express` or `@nestjs/platform-fastify`. The
app also needs the browser providers of [`@push-based/ngstream-core`](core.md). For the whole
setup, see [NestJS](../getting-started/nestjs.md).

| API                                                            | Import from                        | Description                                          | Where it goes                          |
| -------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------- | -------------------------------------- |
| [`AngularStreamModule`](../api/angular-stream-module.md)       | `@push-based/ngstream-nestjs`      | Streams a page for every URL no controller answers   | `imports` of the app module            |
| [`createRequestListener()`](../api/create-request-listener.md) | `@push-based/ngstream-nestjs`      | Makes the Nest app something the dev server can call | The default export of the server entry |
| [`angularStreamNest()`](../api/angular-stream-nest.md)         | `@push-based/ngstream-nestjs/vite` | Runs the Nest app in `vite dev`, the API included    | `vite.config.ts`, before ngp           |
| [`ANGULAR_STREAM_OPTIONS`](#angular_stream_options)            | `@push-based/ngstream-nestjs`      | The module's options, to inject                      | A constructor                          |

On Fastify, install `@push-based/ngstream-fastify` too. It is an optional peer, loaded only
there, so an Express app installs nothing from Fastify.

## `ANGULAR_STREAM_OPTIONS`

```ts
const ANGULAR_STREAM_OPTIONS: string | symbol;
```

The injection token the module's options are provided under, whether they came
from `forRoot()` or `forRootAsync()`:

```ts
constructor(@Inject(ANGULAR_STREAM_OPTIONS) options: AngularStreamModuleOptions) {}
```

## On Fastify

On `@nestjs/platform-fastify`, the render route is a Fastify route, `GET` and
`HEAD` on `/*`, which Fastify picks only when no more specific route matches
the URL. A controller's route, or one another module adds, wins whichever
order they were added in. The module adds the route from a plugin that
Fastify loads when the app starts, after every plugin registered before it,
so `@fastify/compress` applies to pages even when its registration wasn't
awaited. The plugin isn't encapsulated, so the route has Nest's own 404 and
error handlers.

It does what [the module does on Express](../api/angular-stream-module.md#what-it-answers), with Fastify's means:

- Under the global prefix, and for a missing file under `/assets/` without
  `staticDir`, the route calls `reply.callNotFound()`, which is Nest's `404`.
  With `staticDir`, the static handler answers it, with `Not found` in plain text.
- A method other than `GET` and `HEAD` has no route, and gets Nest's `404`.
- A file in `staticDir` is written to the socket by the Node adapter's static
  handler, and the reply is hijacked: `onSend` hooks (so
  `@fastify/compress`) don't run for it, and headers set with
  `reply.header()` aren't sent with it. Register `@fastify/static` with
  `wildcard: false` and `globIgnore: ['**/*.html']` instead to compress the
  files; see
  [Static files](../getting-started/nestjs.md#static-files).
- A page is rendered by the Fastify adapter's
  [`createFastifyHandler()`](../api/create-fastify-handler.md): the status and
  headers go on the reply, and the body through `reply.send()` as a stream, so
  `onSend` hooks see it and Fastify logs the request as usual.

Middleware added with `app.use()` and Fastify `onRequest` hooks run for
pages; guards, interceptors and pipes don't, as on Express.

## Static files

Three ways to serve the browser build, `dist/client`:

- **`staticDir`**: served by the render route, after the controllers.
  Paths ending in `.html` are left to the renderer, so `/` and `/index.html`
  both render. This is the one to use unless something else serves the files.
- **`app.useStaticAssets(dir, { index: false })`**: Express's static
  middleware, registered when it is called, before every route. Leave
  `staticDir` out. Without `index: false`, `/` gets the browser build's
  unrendered `index.html`; `/index.html` gets it either way.
- **`ServeStaticModule`** from `@nestjs/serve-static`: by default it answers
  every `GET` that isn't a file with `index.html`, so nothing is rendered. Turn
  that off with `exclude: ['/{*any}']` and pass
  `serveStaticOptions: { index: false }`. Where it is imported doesn't matter:
  its middleware always comes before the render route. Express only: on
  Fastify it always adds a `GET *` route, and the app fails to start with
  `FST_ERR_DUPLICATED_ROUTE`.

In each case a missing file under `/assets/` is a `404`.

On Fastify, `staticDir` works the same, but files from it skip
`@fastify/compress` (see [On Fastify](#on-fastify)). The alternative is
`@fastify/static`, registered with `wildcard: false`, since its default
`GET /*` route makes the app fail to start (`FST_ERR_DUPLICATED_ROUTE`), and
`globIgnore: ['**/*.html']`, so that `/` and `/index.html` render. Nest's
`app.useStaticAssets()` registers the same plugin, though its options type
lacks `globIgnore`.

## Decorators

The package is published without decorators: the module is a
`ConfigurableModuleBuilder` class, and its one provider a factory. It works
whatever compiles the app's own decorators. The app's controllers and
services need `experimentalDecorators` and `emitDecoratorMetadata`, which
Vite's transform reads from the tsconfig; see
[TypeScript](../getting-started/nestjs.md#7-typescript).

## Other platforms

On an HTTP adapter other than Express and Fastify, the module throws when the
app initializes:

```text
[ngstream] AngularStreamModule renders pages on @nestjs/platform-express or @nestjs/platform-fastify; this application runs on '<type>'.
```

An application context (`NestFactory.createApplicationContext()`) has no HTTP
adapter, and the module does nothing there.
