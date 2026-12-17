```ts
import { streamHttpInterceptor } from '@push-based/ngstream-core';
```

```ts title="Signature"
const streamHttpInterceptor: HttpInterceptorFn;
```

## Usage

### Register it

Add it to `provideHttpClient()`, together with
[`provideStreamHydration()`](provide-stream-hydration.md):

```ts title="src/app/app.config.ts"
provideHttpClient(withInterceptors([streamHttpInterceptor])),
```

### Load data as usual

Nothing changes where you make requests. `HttpClient` and `httpResource()` both go
through it:

<!-- code ../../../../examples/node/src/app/product-page.ts -->

## What it does

- **On the server**, it tells the renderer about each request. When one finishes, the
  renderer sends the `@defer` blocks that changed.
- **In the browser**, it holds back a request the server is already making. When the
  answer arrives on the stream, the request is answered from it, so the API is asked
  once.

## Good to know

- **It sees `HttpClient` only.** For a `fetch()` or an SDK, see
  [Data from outside `HttpClient`](../streaming/data.md#data-from-outside-httpclient).
- **A failed request is made again** in the browser: Angular only hands over successful
  answers.
- **The order of interceptors is yours.** One that adds a header or a token can come
  before it or after it.

## See also

- [Data and failures](../streaming/data.md): timeouts, error states and other data
