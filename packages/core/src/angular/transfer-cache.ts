import { ɵwithHttpTransferCache } from '@angular/common/http';
import type { InjectionToken } from '@angular/core';

/** What Angular's HTTP transfer cache goes by; it sets `isCacheActive` to false once the app is stable. */
export interface TransferCacheOptions {
  isCacheActive: boolean;
}

/**
 * The token Angular keeps its transfer cache's options under. It is not
 * exported, so it is read off the providers that install the cache; they are
 * not run.
 */
export const TRANSFER_CACHE_OPTIONS = (
  ɵwithHttpTransferCache({}) as Array<{ provide?: unknown }>
)[0]?.provide as InjectionToken<TransferCacheOptions> | undefined;
