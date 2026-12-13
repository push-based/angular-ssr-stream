import { ApplicationConfig } from '@angular/core';
import { provideFastSVG } from '@push-based/ngx-fast-svg';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { tmdbContentTypeInterceptor } from './data-access/api/tmdbContentTypeInterceptor';
import { tmdbReadAccessInterceptor } from './auth/tmdb-http-interceptor.feature';
import { provideTmdbImageLoader } from './data-access/images/image-loader';
import { provideRouter, TitleStrategy, withViewTransitions } from '@angular/router';
import { fragmentRoutes } from '@angular-ssr-stream/fragments';
import { PageTitleStrategy } from './shared/router/page-title';
import { ROUTES } from './routes';
import { provideStreamHydration, streamHttpInterceptor } from '@push-based/angular-ssr-stream-core';
import {
  provideClientHydration,
  withEventReplay,
  withHttpTransferCacheOptions,
} from '@angular/platform-browser';

export const appConfig: ApplicationConfig = {
  providers: [
    provideHttpClient(
      withInterceptors([
        streamHttpInterceptor,
        tmdbContentTypeInterceptor,
        tmdbReadAccessInterceptor,
      ]),
    ),
    provideTmdbImageLoader(),
    provideFastSVG({ url: (name: string) => `assets/svg-icons/${name}.svg` }),
    // Every route, under one that fetches the next page's markup from the
    // server before the router shows it; `<fragment-outlet />` hydrates it.
    // Cross-fades between pages; the animation is in `ui/token/_view-transitions.scss`.
    // The first navigation only hydrates the server-rendered page, so it isn't animated.
    provideRouter(fragmentRoutes(ROUTES), withViewTransitions({ skipInitialTransition: true })),
    // Tab titles: "Fight Club · angular-ssr-stream movie browser" (see
    // `shared/router/page-title.ts`).
    { provide: TitleStrategy, useClass: PageTitleStrategy },
    provideClientHydration(
      withEventReplay(),
      // Every TMDB request carries the read access token, and Angular leaves
      // authenticated requests out of the transfer cache unless told
      // otherwise. The token ships in the client bundle anyway, and without
      // the cache the client would refetch what the server just rendered.
      withHttpTransferCacheOptions({ includeRequestsWithAuthHeaders: true }),
    ),
    // After `provideClientHydration()`: it replaces a provider from there.
    provideStreamHydration(),
  ],
};
