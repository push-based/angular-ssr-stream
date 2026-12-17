import { type EnvironmentProviders, InjectionToken, makeEnvironmentProviders } from '@angular/core';
import type { RenderOnChoice } from './render-on';

export interface PlatformRouterOptions {
  /**
   * Who renders the next page when nothing more specific says: not the
   * navigation, the route, the outlet or `platformRoutes()`. Default:
   * `server`, a fragment for every navigation.
   */
  renderOn?: RenderOnChoice;
}

/** What `providePlatformRouter()` was given; nothing, without it. */
export const PLATFORM_ROUTER_OPTIONS = new InjectionToken<PlatformRouterOptions>(
  'PLATFORM_ROUTER_OPTIONS',
  { providedIn: 'root', factory: () => ({}) },
);

/**
 * Configures the platform router for the app:
 *
 * ```ts
 * providers: [
 *   provideRouter(platformRoutes(routes)),
 *   providePlatformRouter({ renderOn: serverUntilLoaded }),
 * ]
 * ```
 *
 * The platform router works without it, with the defaults.
 */
export function providePlatformRouter(options: PlatformRouterOptions = {}): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: PLATFORM_ROUTER_OPTIONS, useValue: options }]);
}
