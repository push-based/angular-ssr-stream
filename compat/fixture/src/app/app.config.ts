import { HttpBackend, provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import type { ApplicationConfig } from '@angular/core';
import {
  provideClientHydration,
  withEventReplay,
  withIncrementalHydration,
} from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideStreamHydration, streamHttpInterceptor } from '@push-based/ngstream-core';
import { routes } from './app.routes';
import { FakeBackend } from './backend';
import { changeDetection } from './change-detection';
import { navigationRoutes } from './navigation';

export const appConfig: ApplicationConfig = {
  providers: [
    changeDetection,
    provideRouter(navigationRoutes(routes), withComponentInputBinding()),
    provideHttpClient(withFetch(), withInterceptors([streamHttpInterceptor])),
    { provide: HttpBackend, useExisting: FakeBackend },
    // On by default from Angular 22; 19 to 21 need it spelled out.
    provideClientHydration(withEventReplay(), withIncrementalHydration()),
    provideStreamHydration(),
  ],
};
