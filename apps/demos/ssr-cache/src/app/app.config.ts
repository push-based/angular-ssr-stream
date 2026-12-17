import { HttpBackend, provideHttpClient, withInterceptors } from '@angular/common/http';
import type { ApplicationConfig } from '@angular/core';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideStreamHydration, streamHttpInterceptor } from '@push-based/ngstream-core';
import { DemoBackend } from './demo-backend';

/** Nothing about the cache in here: in the browser there is nothing to set up. */
export const appConfig: ApplicationConfig = {
  providers: [
    provideHttpClient(withInterceptors([streamHttpInterceptor])),
    // After `provideHttpClient()`: answers every request in-process, with a
    // delay. See `DemoBackend`.
    { provide: HttpBackend, useExisting: DemoBackend },
    provideClientHydration(withEventReplay()),
    // After `provideClientHydration()`: it replaces a provider from there.
    provideStreamHydration(),
  ],
};
