```ts
import { createFastifyHandler } from '@push-based/ngstream-fastify';
```

```ts title="Signature"
function createFastifyHandler(options: FastifyHandlerOptions): FastifyHandler;

interface FastifyHandlerOptions {
  rootComponent: Type<unknown>;
  config: ApplicationConfig;
  allowedHosts: readonly string[];
  template: string | URL;
  trustProxy?: boolean;
  eventDispatchContract?: string;
}

type FastifyHandler = (request: FastifyRequest, reply: FastifyReply) => Promise<FastifyReply>;
```

## Options

The same as [`angularStream`](angular-stream.md#options), without `route`: you write the
route yourself.

## Returns

A Fastify route handler. It renders the URL of the request, whatever route it is on, and
sends the page with `reply.send()`.

It rejects with a [`BadRequestError`](../reference/fastify.md#badrequesterror) when the
`Host` header is more than a host and a port. Fastify answers that with `400`.

## Usage

### Decide which requests are pages

```ts title="src/server.ts"
const render = createFastifyHandler({
  rootComponent: App,
  config,
  eventDispatchContract,
  allowedHosts: ['localhost'],
  template: new URL('./index.server.html', import.meta.url),
});

app.get('/*', async (request, reply) => {
  if (request.url.startsWith('/admin/')) {
    return reply.callNotFound();
  }
  return render(request, reply);
});
```

## Good to know

- **Use the plugin when you can.** [`angularStream`](angular-stream.md) is this handler on
  `GET` and `HEAD` `/*`.
- **The reply stays Fastify's.** Hooks, headers, logging and errors work as they do
  [with the plugin](angular-stream.md#good-to-know).
- **NestJS on Fastify uses it** for its pages. See
  [On Fastify](../reference/nestjs.md#on-fastify).

## See also

- [Fastify](../getting-started/fastify.md), for the complete setup
