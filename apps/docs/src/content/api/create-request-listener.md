```ts
import { createRequestListener } from '@push-based/ngstream-nestjs';
```

```ts title="Signature"
function createRequestListener(app: INestApplication): NodeHandler;
```

## Parameters

| Parameter | Type               | Description                            |
| --------- | ------------------ | -------------------------------------- |
| `app`     | `INestApplication` | The Nest app, on Express or on Fastify |

## Returns

A function that takes `(req, res, next?)` and gives each request to the Nest app. The dev
server calls it.

## Usage

### Export it from the server entry

```ts title="src/server.ts"
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createRequestListener } from '@push-based/ngstream-nestjs';
import { AppModule } from './app.module';

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.setGlobalPrefix('api');

export default createRequestListener(app);

if (import.meta.env.PROD) {
  await app.listen(3000);
}
```

In production, `app.listen()` starts the server and the export is not used. In `vite dev`
it is the other way round: Vite is the server, and
[`angularStreamNest()`](angular-stream-nest.md) calls the export.

## Good to know

- **The first request starts the app.** It calls `app.init()`, and on Fastify `ready()`.
- **Nest sees the URL the browser asked for.** Vite rewrites a page's URL to `/index.html`,
  and this puts it back.
- **On Fastify, `next` is only called when the app fails to start.** Fastify answers
  everything else itself, a `404` included.

## See also

- [NestJS](../getting-started/nestjs.md), for the complete setup
