// What differs between an app with the platform router and one without.
// `@push-based/ngstream-platform-router` needs Angular 21; for older
// versions run.mjs puts the plain router in this file's place.
import { inject } from '@angular/core';
import { PLATFORM_ROUTER } from '@push-based/ngstream-platform-router';

export {
  PlatformRouterOutlet as Outlet,
  platformRoutes as navigationRoutes,
} from '@push-based/ngstream-platform-router';

export const outlet =
  '<platform-router-outlet (activate)="pages.push(true)" (deactivate)="pages.push(false)" />';

/** A function that says what became of the latest navigation. */
export const injectLastNavigation = () => inject(PLATFORM_ROUTER).last;
