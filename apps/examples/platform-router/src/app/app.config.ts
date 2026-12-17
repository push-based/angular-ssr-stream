import { provideHttpClient } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withRouterResources } from '@angular/router';
import { platformRoutes } from '@push-based/ngstream-platform-router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(platformRoutes(routes), withComponentInputBinding(), withRouterResources()),
    provideHttpClient(),
    provideClientHydration(withEventReplay()),
  ],
};
