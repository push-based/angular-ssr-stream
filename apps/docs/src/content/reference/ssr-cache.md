```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-ssr-cache@next
```

Two entry points: `@push-based/ngstream-ssr-cache` for components, and
`@push-based/ngstream-ssr-cache/server` for the server's config. It depends on
[`@push-based/ngstream-core`](core.md), whose renderer the page has to come from,
and supports the same versions of Angular.

> [!WARNING]
> Experimental: this API may change. [What it is for](../caching/overview.md)
> explains the feature, [Setting it up](../caching/setup.md) has the setup, and
> [Keys and limits](../caching/limits.md) what a key has to say.

## Components

### `SsrCache`

```angular-html
<movie-list *ssrCache="key" [movies]="movies()" />
```

The directive behind `*ssrCache`. `key` is a
`string | false | null | undefined`:

- **A string**: the component is written as it was kept under it, or rendered and
  kept.
- **`null` or `undefined`**: not known yet. Nothing is rendered until it is.
- **`false`**: rendered, and not kept.

When the key changes during a server render, the component is created again for the
new one. In the browser a new key does nothing: the component's inputs have the
change.

Without `provideSsrCache()`, which is always so in the browser, it renders the
component as soon as there is a key.

### `SSR_CACHE`

The token through which `*ssrCache` finds the server's side. `null` unless
`provideSsrCache()` is in the config and the page is being streamed.

## Server

### `provideSsrCache()`

```ts
function provideSsrCache(options?: SsrCacheOptions): EnvironmentProviders;

interface SsrCacheOptions {
  /** Where rendered parts are kept. Default: a store of its own, with room for 500. */
  store?: SsrCacheStore;
  /**
   * How often a part that could be reused is rendered anyway and compared with
   * what was kept, from 0 to 1. Default: 1 in development, 0 in production.
   */
  checkRate?: number;
}
```

For the server's config only. Call it once, where the config is made: the store
belongs to that call.

### `SsrCacheStore`

```ts
class SsrCacheStore {
  constructor(options?: { maxEntries?: number });
  stats(): SsrCacheStats;
  clear(): void;
}

interface SsrCacheStats {
  /** Parts written from the store instead of being rendered. */
  reused: number;
  /** Parts rendered, because the store had none or to check the one it had. */
  rendered: number;
  /** Parts rendered although the store had them, to compare the two. */
  checked: number;
  /** Of those, how many were not the same. */
  different: number;
  /** Parts in the store now. */
  entries: number;
}
```

What has been rendered, in memory. `maxEntries` is 500 unless you say otherwise.
`clear()` forgets every part, and the counts stay.
