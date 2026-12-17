```bash
npm install @push-based/ngstream-core@next
```

The core is what streams. Every setup uses it, with
[an adapter](../getting-started/installation.md#install) or on its own. It does not know
about any runtime: the server half takes a web `Request` and returns a `Response`.

## In the browser and on the server

From `@push-based/ngstream-core`:

| API                                                              | Description                                          | Where it goes                                    |
| ---------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------ |
| [`provideStreamHydration()`](../api/provide-stream-hydration.md) | Lets a page hydrate while the rest of it is arriving | The app config, after `provideClientHydration()` |
| [`streamHttpInterceptor`](../api/stream-http-interceptor.md)     | Connects `HttpClient` to the stream                  | `provideHttpClient(withInterceptors([…]))`       |
| [`SERVER_REQUEST_TRACKER`](#server_request_tracker)              | Streams data that does not come through `HttpClient` | `inject()`, in a helper of your own              |
| [`STREAM_HYDRATION_CLIENT`](#stream_hydration_client)            | The browser's side of the same                       | `inject()`, in a helper of your own              |

## On the server

From `@push-based/ngstream-core/server`:

| API                                                              | Description                                      | Where it goes         |
| ---------------------------------------------------------------- | ------------------------------------------------ | --------------------- |
| [`createStreamingHandler()`](../api/create-streaming-handler.md) | Answers page requests with a streamed page       | The server entry      |
| [`renderStreamingAngular()`](../api/render-streaming-angular.md) | Renders one page as a stream                     | A handler of your own |
| [`createBufferedRender()`](#createbufferedrender)                | Renders one page whole, for when streaming fails | A handler of your own |

Most apps call an adapter's function in place of `createStreamingHandler()`. It takes the
same options.

## For data of your own

[Stream any data](../streaming/data.md#stream-any-data) has a complete helper that uses
these two.

### `SERVER_REQUEST_TRACKER`

```ts
interface ServerRequestTracker {
  /** Marks one request as started; the returned function marks it finished. */
  track(key: string): () => void;
  /** Marks a task as started; the returned function marks it finished. */
  trackTask(): () => void;
}

const SERVER_REQUEST_TRACKER: InjectionToken<ServerRequestTracker>;
```

Provided by the streaming renderer only, on the server platform. Angular's own
tracking of HTTP requests and of pending tasks is off during a streamed
render, so that `whenStable()` means "the route and its `@defer` blocks are
in place" rather than "every request has answered", and the renderer waits on
this tracker instead.

- **`track(key)`** is for a request. The browser is told the key, and holds
  back its own request with that key until the server's has been answered.
  `streamHttpInterceptor` calls it for every `HttpClient` request.
- **`trackTask()`** is for work the browser cannot match to anything. The
  renderer waits for it and sends the blocks that changed, and the browser is
  not told. Angular's `PendingTasks` calls it during a streamed render, so an
  application rarely does.

### `STREAM_HYDRATION_CLIENT`

```ts
const STREAM_HYDRATION_CLIENT: InjectionToken<StreamHydrationClient>;
```

The application's one `StreamHydrationClient`, provided in root. Its
`released(key)` is an observable that emits when the server's request with that key is
answered, and `null` when the server is not making one.

`join(views, pending)` is for code that brings server-rendered markup into the page
after the page's own stream, and then chunks for it: it takes the hydration views of
that markup and the requests its server is still making, and returns a `JoinedStream`
to hand each chunk to, or `null` in an app without `provideStreamHydration()`. Blocks
of a joined stream are not hydrated before their chunk has arrived. `leave()` ends one
whose markup has gone.
[`@push-based/ngstream-platform-router`](platform-router.md) uses it for a fragment
that comes in parts. Treat it as unstable.

## Lower level

### `createBufferedRender()`

```ts
function createBufferedRender(
  options: StreamingAppOptions,
): (url: string, document: string) => Promise<string>;
```

Angular's `renderApplication`, with incremental hydration switched off: the
fallback for a streaming render that fails before it commits. `@defer` blocks
are left for the client to render from the transfer state this render fills.
See [When something goes wrong](../concepts/internals.md#when-something-goes-wrong).

### Building blocks of the renderer

```ts
function nameTemplates(appRef: ApplicationRef): void;

const MANUAL_DEFER_BLOCKS: Provider;

class ServerDeferBlocks {
  constructor(appRef: ApplicationRef);
  render(): Promise<void>;
}

function whenRendered(appRef: ApplicationRef): Promise<void>;

class RequestTracker implements ServerRequestTracker {
  readonly idle: boolean;
  pending(): string[];
  nextCompletion(): Promise<void>;
}

class ChunkRenderer {
  constructor(appRef: ApplicationRef, doc: Document);
  begin(pending: string[]): StreamInit;
  flush(pending: string[], done: boolean): StreamFlush | null;
}

interface StreamFlush {
  chunk: StreamChunk;
  /** Markup for each block in the chunk, by the block's id. */
  markup: Map<string, string>;
}
```

Pieces of the renderer, for code that renders Angular for hydration on the
server itself. A page does not need them: `createStreamingHandler()` and
`renderStreamingAngular()` use them all.

- `nameTemplates()` gives the templates of the application's views ids that
  are the same in every server process, before Angular serializes them. See
  [Template names](../concepts/internals.md#template-names).
- `MANUAL_DEFER_BLOCKS` is a provider that stops `@defer` blocks from rendering
  by themselves on the server, and `ServerDeferBlocks.render()` then renders
  every block with a `hydrate` trigger that has appeared since its last call,
  between change detection passes. That is how the renderer avoids NG0600 from
  a `hydrate when` block.

- `RequestTracker` is what the renderer provides as `SERVER_REQUEST_TRACKER`:
  it knows which requests are out, and `nextCompletion()` resolves when one of
  them has been answered. `whenRendered()` resolves when the application has
  rendered what it can without them.
- `ChunkRenderer` produces the chunks: `begin()` after the first render, then
  `flush()` each time a request was answered, which returns the `@defer` blocks
  that changed since, as a `StreamFlush`.

They read Angular's internals and are exported for
[`@push-based/ngstream-platform-router`](platform-router.md), which renders a
fragment in parts with them. Treat them as unstable.

### Wire format

`StreamChunk`, `StreamBlock`, `StreamInit`, `StreamRuntime`, `NGH` and
`streamRequestKey()` describe what travels in a chunk; `SerializedView` and
`SerializedDeferBlock` the hydration data in it; `StreamSwap` and
`StreamLogEntry` what the inline runtime records, and `StreamSink` the app's
side of it, attached once Angular starts. See
[Wire format and internals](../concepts/internals.md#the-wire-format).
