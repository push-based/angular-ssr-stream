```ts
import { AngularStreamModule } from '@push-based/ngstream-nestjs';
```

```ts title="Signature"
class AngularStreamModule {
  static forRoot(options: AngularStreamModuleOptions): DynamicModule;
  static forRootAsync(
    options: ConfigurableModuleAsyncOptions<AngularStreamModuleOptions, 'create'>,
  ): DynamicModule;
}

/** The options of createNodeHandler(). */
type AngularStreamModuleOptions = NodeHandlerOptions;
```

## Options

| Option                  | Type                | Default  | Description                                                                                                                           |
| ----------------------- | ------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `rootComponent`         | `Type<unknown>`     | Required | The app's root component                                                                                                              |
| `config`                | `ApplicationConfig` | Required | The app's server config, with `provideServerRendering()` in it                                                                        |
| `allowedHosts`          | `readonly string[]` | Required | Every hostname the server answers for                                                                                                 |
| `template`              | `string \| URL`     | Required | The built HTML the page is rendered into: a path or a `file:` URL. Read on the first request, then kept                               |
| `staticDir`             | `string \| URL`     | None     | The browser build, to serve its files from. [Other ways to serve them](../reference/nestjs.md#static-files)                           |
| `trustProxy`            | `boolean`           | `false`  | Take the protocol and host from `X-Forwarded-Proto` and `X-Forwarded-Host`. [When to set it](create-node-handler.md#behind-a-proxy)   |
| `eventDispatchContract` | `string`            | None     | Angular's script that keeps the clicks made before the page hydrates. [How to pass it](create-streaming-handler.md#keep-early-clicks) |

`forRootAsync()` takes what
[Nest's async options](https://docs.nestjs.com/fundamentals/dynamic-modules#configurable-module-builder)
always take, and the factory returns the options above:

| Option                       | Description                                  |
| ---------------------------- | -------------------------------------------- |
| `imports`                    | Modules that provide what the factory needs  |
| `inject`                     | What the factory gets as its arguments       |
| `useFactory`                 | Returns the options, or a promise of them    |
| `useClass`, `useExisting`    | A class whose `create()` method returns them |
| `provideInjectionTokensFrom` | Providers that the injected ones need        |

## What it answers

Every `GET` and `HEAD` that nothing else answers. Controllers come first, and so do routes
and middleware that other modules add, such as `GraphQLModule`, whatever the order of your
`imports`. For what is left:

| Request                                                  | Answer                                                    |
| -------------------------------------------------------- | --------------------------------------------------------- |
| Under the global prefix, such as an unknown `/api/…`     | Nest's `404`                                              |
| Another method than `GET` and `HEAD`                     | Nest's `404`                                              |
| `/assets/…`, and the file is in `staticDir`              | The file                                                  |
| `/assets/…`, and there is no such file                   | `404`. It is an old script after a deploy, and not a page |
| Any other file in `staticDir`, unless it ends in `.html` | The file                                                  |
| Everything else                                          | The page, streamed                                        |

The prefix is matched by whole parts of the path: with `setGlobalPrefix('api')`, `/apiary`
is a page.

## Usage

### Import it into the app module

```ts title="src/app.module.ts"
import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { Module } from '@nestjs/common';
import { AngularStreamModule } from '@push-based/ngstream-nestjs';
import { HelloController } from './api/hello.controller';
import { App } from './app/app';
import { config } from './app/app.config.server';

@Module({
  imports: [
    AngularStreamModule.forRoot({
      rootComponent: App,
      config,
      eventDispatchContract,
      allowedHosts: ['localhost', 'my-app.example.com'],
      template: new URL('./index.server.html', import.meta.url),
      staticDir: new URL('../client/', import.meta.url),
    }),
  ],
  controllers: [HelloController],
})
export class AppModule {}
```

### Read the options from a service

```ts title="src/app.module.ts"
AngularStreamModule.forRootAsync({
  imports: [ConfigModule],
  inject: [ConfigService],
  useFactory: (env: ConfigService) => ({
    rootComponent: App,
    config,
    eventDispatchContract,
    allowedHosts: env.getOrThrow<string>('ALLOWED_HOSTS').split(','),
    template: new URL('./index.server.html', import.meta.url),
    staticDir: new URL('../client/', import.meta.url),
  }),
});
```

They are read once, when the module starts.

### Protect pages

A page is not a controller route, so guards, interceptors and pipes do not run for it. An
auth guard registered as `APP_GUARD` protects your controllers, and **every page stays
public**. What has to cover pages goes in `app.use()`:

```ts title="src/server.ts"
app.use(session);
```

Middleware from a module's `configure()` is not enough. With a global prefix,
`forRoutes('*')` covers only what is under the prefix, and `forRoutes(SomeController)` never
covers pages.

## Good to know

- **An error before the page starts goes to your exception filters.** A bad `Host` header is
  a `BadRequestException` (`400`), and a render that fails is a `500`.
- **A host that is not in `allowedHosts` gets a `403`** from the renderer, without an
  exception.
- **An error after the page has started cuts the connection** and is logged
  (`[ssr] streaming render failed after commit`). No filter writes into a page that is half
  sent.
- **Without `staticDir`, a missing `/assets/` file is a `NotFoundException`**, which your
  filters see. With it, the answer is `Not found` in plain text.
- **On Fastify there can be only one `/*` route.** See
  [On Fastify](../reference/nestjs.md#on-fastify) for this and other differences.

## See also

- [NestJS](../getting-started/nestjs.md), for the complete setup
- [`createRequestListener()`](create-request-listener.md), the other half of the server entry
