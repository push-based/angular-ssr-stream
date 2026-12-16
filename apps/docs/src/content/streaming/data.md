A streamed page is made of requests that finish at different times, so most of
what can go wrong with one is in how its data is loaded. The short version: use
`HttpClient` or `httpResource()`, give every request a timeout, and give every
block an error state.

| Data from                                                       | Holds the shell back | Streams its block | The browser                  |
| --------------------------------------------------------------- | -------------------- | ----------------- | ---------------------------- |
| `HttpClient`, `httpResource()`                                  | No                   | Yes               | Uses the server's answer     |
| `resource()`, `rxResource()`, `PendingTasks`                    | No                   | Yes               | Loads it again               |
| A `fetch()` or an SDK, [told to the renderer](#stream-any-data) | No                   | Yes               | Uses the server's answer     |
| A plain `fetch()` or a timer, with Zone.js                      | Yes                  | No                | Loads it again               |
| A plain `fetch()` or a client library, zoneless                 | No                   | No                | Loads it, the server did not |
| A route's guard or resolver                                     | Yes                  | No                | As above, by how it loads    |

## When a request fails

Catch the error where the request is made, and give the block an error state of
its own. A `toSignal()` whose observable errors throws when it's read, which
breaks the template; a value for each outcome doesn't:

```ts title="page.ts"
type Result = { ok: true; widget: WidgetData } | { ok: false };

export class Page {
  readonly result = toSignal(
    inject(HttpClient)
      .get<WidgetData>('/api/widget')
      .pipe(
        timeout(10_000),
        map((widget): Result => ({ ok: true, widget })),
        catchError(() => of<Result>({ ok: false })),
      ),
  );
}
```

```angular-html title="page.html"
<section>
  @defer (on immediate; hydrate when result()) {
    <div>
      @if (result(); as result) {
        @if (result.ok) {
          <app-widget [data]="result.widget" />
        } @else {
          <p>The widget couldn't be loaded.</p>
        }
      } @else {
        <p>Loading…</p>
      }
    </div>
  }
</section>
```

- **On the server**, a failed request ends like any other: the block is
  rendered with the error state and streamed.
- **In the browser**, the same request isn't answered from the stream. Angular's
  transfer cache only keeps successful responses, so once the server's attempt
  is over, the browser makes the request itself, and the block shows what that
  returns: the widget if it succeeds this time, the error state if not. There
  is no hydration error either way.
- **A request that never answers** keeps the response open until the runtime or
  a proxy gives up, and the page never finishes loading. `timeout()` ends it, so
  the block streams its error state and the stream can close. The same goes for
  a resource that never settles, or a pending task that is never removed.

## Data from outside `HttpClient`

The renderer follows two things: the requests `streamHttpInterceptor` sees,
which are the ones `HttpClient` makes, and the tasks the application holds in
Angular's [`PendingTasks`](https://angular.dev/api/core/PendingTasks), which
is how Angular is told that the server should wait for something. Neither
holds the shell back, and each one that finishes sends the blocks it changed.
So other data depends on how Angular sees it:

- **A `resource()` or an `rxResource()` with a loader of its own** holds a
  pending task while it loads, so its block streams when the loader has
  settled. The browser has nothing to match that loader by, so it runs it
  again. Use `httpResource()`, or the helper below, to hand the browser the
  server's value.
- **`PendingTasks.run()`, `PendingTasks.add()` and `pendingUntilEvent()`** are
  followed the same way. In Angular's own render they hold the whole page
  back. Here the shell goes out, and the blocks that changed follow when the
  task ends.
- **With Zone.js, a `fetch()` or a timer** keeps the app from being stable, and
  holds the shell back, inside a resource's loader too. The page goes out in
  one piece once it is done: complete, but not streamed.
- **Zoneless, a `fetch()` or a client library's promise** that nothing above
  knows about isn't waited for at all. The block goes out with its loading
  state, and the browser loads the data itself.

What the shell does wait for is the route: its guards and resolvers, and its
lazy components. Data a page must not go out without belongs in a resolver.

### Stream any data

To stream data and hand the result to the browser, tell the renderer about it
with [`SERVER_REQUEST_TRACKER`](../reference/core.md#server_request_tracker),
and pass the result through `TransferState`, which every chunk carries:

```ts title="streamed.ts"
import { NgZone, type Signal, TransferState, inject, makeStateKey, signal } from '@angular/core';
import {
  SERVER_REQUEST_TRACKER,
  STREAM_HYDRATION_CLIENT,
} from '@push-based/angular-ssr-stream-core';
import { firstValueFrom } from 'rxjs';

/**
 * Loads data the way streamHttpInterceptor loads a request: followed on the
 * server, and taken from the stream in the browser. Call it in an injection
 * context, with a key unique to the data.
 */
export function streamed<T>(key: string, load: () => Promise<T>): Signal<T | undefined> {
  const state = inject(TransferState);
  const stateKey = makeStateKey<T>(key);
  const tracker = inject(SERVER_REQUEST_TRACKER, { optional: true });
  const value = signal<T | undefined>(undefined);

  if (tracker !== null) {
    // The server: the renderer waits for it, then streams the block and the state.
    const done = tracker.track(key);
    inject(NgZone)
      .runOutsideAngular(load)
      .then((data) => {
        state.set(stateKey, data);
        value.set(data);
      })
      .finally(done);
  } else {
    // The browser: wait while the server is still loading it, then read the state.
    const released = inject(STREAM_HYDRATION_CLIENT).released(key);
    const read = (): Promise<T> =>
      state.hasKey(stateKey) ? Promise.resolve(state.get(stateKey, null as T)) : load();
    (released ? firstValueFrom(released).then(read) : read()).then((data) => value.set(data));
  }
  return value.asReadonly();
}
```

```ts title="page.ts"
export class Page {
  readonly widget = streamed('widget', () => sdk.widgets.get('front-page'));
}
```

The block is written [like any other](../guides/making-something-stream.md#the-least-code). The renderer sends it when `load()` has
settled, with the result in the chunk's transfer state, and the browser reads it
from there instead of calling `load()` again. Without a server, on a client-side
navigation, `load()` runs in the browser as usual. A failure is yours to catch
inside `load()`, as above. Running `load()` outside the Angular zone keeps it
from holding the shell back with Zone.js. This was checked zoneless, in a dev
build, loading the page twice: the block streamed, hydrated, and the browser
didn't call `load()`.

## Responses that arrive at once

In the browser, a response that came with the page is answered from memory. On
a streamed page it still arrives later than its request, since the request is
held until its chunk lands. On a
[fragment navigation](../fragments/overview.md) it does not: the response is
there in the same turn the request is made. Code that sets a loading state after
it subscribes, or that merges updates into state it read before the request, can
then lose the value. Set the loading state before the request, and merge updates
one after the other, with a `scan()` for instance, and the timing stops
mattering.
