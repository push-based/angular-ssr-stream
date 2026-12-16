import { inject } from '@angular/core';
import type { ResolveFn, Routes } from '@angular/router';
import { FRAGMENT_CLIENT } from './fragment-client';
import type { RenderOn } from './render-on';

/** Under a symbol, so it is in nobody's way in the routes' `data`. */
const FRAGMENT = Symbol('fragment');

export interface FragmentRoutesOptions {
  /**
   * Who renders the next page when the navigation does not say. Default:
   * `server`, a fragment for every navigation. With `browser`, only those
   * that ask for one get it: a link with `renderOn="server"`, or a navigation
   * in code with `info: renderOn('server')`.
   */
  renderOn?: RenderOn;
}

/**
 * The application's routes, with fragment navigation for all of them.
 *
 * ```ts
 * provideRouter(fragmentRoutes(ROUTES))
 * ```
 *
 * They are put under one route that has no path and no component, so URLs and
 * outlets are what they were. Its resolver runs on every navigation, and is
 * where the fragment for the new page is fetched: the router waits for
 * resolvers before it activates anything, so the fragment is there when
 * `<fragment-outlet />` is asked to show the page.
 */
export function fragmentRoutes(routes: Routes, options: FragmentRoutesOptions = {}): Routes {
  const loadFragment: ResolveFn<boolean> = (_route, state) =>
    inject(FRAGMENT_CLIENT).prepare(state, options.renderOn);

  return [
    {
      path: '',
      runGuardsAndResolvers: 'always',
      resolve: { [FRAGMENT]: loadFragment },
      children: routes,
    },
  ];
}
