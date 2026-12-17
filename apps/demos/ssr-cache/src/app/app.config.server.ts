import { type ApplicationConfig, mergeApplicationConfig } from '@angular/core';
import { provideServerRendering } from '@angular/platform-server';
import { SsrCacheStore, provideSsrCache } from '@push-based/ngstream-ssr-cache/server';
import { appConfig } from './app.config';

/** Made here only so that `/stats` can read it; `provideSsrCache()` makes one itself. */
export const store = new SsrCacheStore();

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(),
    // `checkRate: 0` so that `pnpm dev:ssr-cache` reuses parts as well. By
    // default, development renders each one again and compares the two.
    provideSsrCache({ store, checkRate: 0 }),
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
