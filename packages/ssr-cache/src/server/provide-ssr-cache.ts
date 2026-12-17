import { DOCUMENT } from '@angular/common';
import {
  APP_ID,
  type EnvironmentProviders,
  InjectionToken,
  RendererFactory2,
  type RendererType2,
  TransferState,
  inject,
  isDevMode,
  makeEnvironmentProviders,
} from '@angular/core';
import { ɵDomRendererFactory2 } from '@angular/platform-browser';
import { BEFORE_APP_SERIALIZED } from '@angular/platform-server';
import { READY_MARKUP } from '@push-based/ngstream-core/server';
import { SSR_CACHE } from '../shared/host';
import { ServerSsrCache } from './server-ssr-cache';
import { SsrCacheStore } from './store';

export interface SsrCacheOptions {
  /**
   * Where rendered parts are kept. Default: a store of its own, with room for
   * 500. Pass one to read its `stats()` or to `clear()` it.
   */
  store?: SsrCacheStore;
  /**
   * How often a part that could be reused is rendered anyway and compared with
   * what was kept, from 0 (never) to 1 (always). A difference is logged as an
   * error, and the part is forgotten. Default: 1 in development, so there
   * nothing is reused, and 0 in production.
   */
  checkRate?: number;
}

const SERVER_SSR_CACHE = new InjectionToken<ServerSsrCache | null>('SERVER_SSR_CACHE');

/**
 * Turns `*ssrCache` on. It belongs in the server's config only:
 *
 * ```ts
 * const serverConfig: ApplicationConfig = {
 *   providers: [provideServerRendering(), provideSsrCache()],
 * };
 * ```
 *
 * It works where the streaming renderer does. A buffered render or a fragment
 * renders every part, as without it.
 */
export function provideSsrCache(options: SsrCacheOptions = {}): EnvironmentProviders {
  // One for every request the config is used for.
  const store = options.store ?? new SsrCacheStore();

  return makeEnvironmentProviders([
    {
      provide: SERVER_SSR_CACHE,
      useFactory: () => {
        const slot = inject(READY_MARKUP, { optional: true });
        if (slot === null) {
          return null;
        }
        const cache = new ServerSsrCache(store, options.checkRate ?? (isDevMode() ? 1 : 0));
        slot.source = cache;
        return cache;
      },
    },
    { provide: SSR_CACHE, useExisting: SERVER_SSR_CACHE },
    {
      provide: RendererFactory2,
      useFactory: (): RendererFactory2 => {
        const dom = inject(ɵDomRendererFactory2);
        const cache = inject(SERVER_SSR_CACHE);
        return cache === null
          ? dom
          : {
              createRenderer: (host: Element | null, type: RendererType2 | null) =>
                cache.createRenderer(dom, host, type),
            };
      },
    },
    {
      provide: BEFORE_APP_SERIALIZED,
      multi: true,
      useFactory: () => {
        const cache = inject(SERVER_SSR_CACHE);
        const doc = inject(DOCUMENT);
        const stateId = `${inject(APP_ID)}-state`;
        const transferState = inject(TransferState);
        return () => {
          if (cache === null || !cache.beforeShell()) {
            return;
          }
          // Angular writes transfer state in a callback like this one. When
          // that came first, what it wrote lacks what was just added.
          const written = doc.getElementById(stateId);
          if (written !== null) {
            written.textContent = transferState.toJson();
          }
        };
      },
    },
  ]);
}
