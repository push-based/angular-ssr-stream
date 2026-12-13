// The browser's entry. It does not know about the cache: SSR_CACHE is not
// provided here, so `*ssrCache` only renders what it wraps.
import '@angular/compiler';
import {
  bootstrapApplication,
  provideClientHydration,
  withEventReplay,
} from '@angular/platform-browser';
import { App } from './app.mjs';

bootstrapApplication(App, { providers: [provideClientHydration(withEventReplay())] }).then(
  async (applicationRef) => {
    await applicationRef.whenStable();
    window.__hydrated = true;
  },
  (error) => {
    console.error(error);
    window.__hydrated = false;
  },
);
