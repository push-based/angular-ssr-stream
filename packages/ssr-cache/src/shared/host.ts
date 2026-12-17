import { InjectionToken, type TemplateRef, type ViewContainerRef } from '@angular/core';

/** What `*ssrCache` hands the server's side: where it is, and what it is on. */
export interface SsrCacheRegion {
  readonly templateRef: TemplateRef<unknown>;
  readonly viewContainer: ViewContainerRef;
  /** The key as it is now. */
  key(): string | false | null | undefined;
}

/** The server's side of `*ssrCache`. */
export interface SsrCacheHost {
  /** Creates the region's view, with the markup kept under `key` if there is any. */
  render(key: string, region: SsrCacheRegion): void;
}

/**
 * Null in the browser, and on a server without `provideSsrCache()`. There,
 * `*ssrCache` only renders what it is on.
 */
export const SSR_CACHE = new InjectionToken<SsrCacheHost | null>('SSR_CACHE', {
  factory: () => null,
});
