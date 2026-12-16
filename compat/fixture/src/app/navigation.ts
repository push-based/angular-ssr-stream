// What differs between an app with fragment navigation and one without.
// `@push-based/angular-ssr-stream-fragments` needs Angular 21; for older
// versions run.mjs puts the plain router in this file's place.
import { inject } from '@angular/core';
import { FRAGMENT_CLIENT } from '@push-based/angular-ssr-stream-fragments';

export {
  FragmentOutlet as Outlet,
  fragmentRoutes as navigationRoutes,
} from '@push-based/angular-ssr-stream-fragments';

export const outlet = '<fragment-outlet />';

/** A function that says what became of the latest navigation. */
export const injectLastNavigation = () => inject(FRAGMENT_CLIENT).last;
