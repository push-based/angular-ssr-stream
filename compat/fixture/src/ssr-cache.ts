import { SsrCacheStore, provideSsrCache } from '@push-based/ngstream-ssr-cache/server';

const store = new SsrCacheStore();

// The renderer and the server entry can each have a copy of this module, so
// the stores are found through a global.
const stores = ((globalThis as { ssrCacheStores?: SsrCacheStore[] }).ssrCacheStores ??= []);
stores.push(store);

/** Reuses in development too, where Angular checks every node it hydrates. */
export const ssrCache = provideSsrCache({
  store,
  checkRate: Number(process.env['SSR_CACHE_CHECK_RATE'] ?? 0),
});
