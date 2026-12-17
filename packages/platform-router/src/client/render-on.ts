import { Directive, type DoCheck, inject, input } from '@angular/core';
import { type ActivatedRouteSnapshot, RouterLink } from '@angular/router';

/**
 * Who renders the page a navigation leads to: the server, as a fragment the
 * browser hydrates, or the browser, as in an app without fragments.
 *
 * `server` is a preference. Where there is no fragment to be had, the browser
 * renders the page all the same.
 */
export type RenderOn = 'server' | 'browser';

/** What a rule is told about the navigation it decides for. */
export interface RenderOnNavigation {
  /** The URL navigated to: path and query, as the router has it. */
  readonly url: string;
  /** The route the navigation leads to: the last one in the primary outlet. */
  readonly route: ActivatedRouteSnapshot;
  /**
   * Whether the browser had the code of every lazy route on the way before
   * this navigation: what `loadComponent` and `loadChildren` bring. True for a
   * navigation that needs none.
   */
  readonly loaded: boolean;
}

/**
 * Decides who renders a page when the navigation to it starts. It runs in an
 * injection context, so it can `inject()`. Answering `null` or `undefined`
 * leaves the choice to the next in line.
 */
export type RenderOnRule = (navigation: RenderOnNavigation) => RenderOn | null | undefined;

/** What `renderOn` takes, wherever it is said: an answer, or a rule that gives one. */
export type RenderOnChoice = RenderOn | RenderOnRule;

/** Who made the choice a navigation went by, from the most specific to the least. */
export type RenderOnSource = 'navigation' | 'route' | 'outlet' | 'routes' | 'app' | 'default';

/** Under a symbol, so it is in nobody's way in a navigation's `info` or a route's `data`. */
const RENDER_ON = Symbol('renderOn');

/**
 * Says who renders a page, in a navigation's `info` or in a route's `data`:
 *
 * ```ts
 * router.navigate(['/trail', 3], { info: renderOn('browser') });
 *
 * { path: 'packing-list', component: PackingList, data: renderOn('browser') }
 * ```
 *
 * Spread it to have `info` or `data` of your own next to it:
 * `{ ...renderOn('browser'), from: 'menu' }`.
 */
export function renderOn(where: RenderOnChoice): Record<symbol, RenderOnChoice> {
  return { [RENDER_ON]: where };
}

/** What a navigation's `info` or a route's `data` says about who renders, if it says anything. */
export function renderOnOf(source: unknown): RenderOnChoice | undefined {
  return isObject(source)
    ? (source as Record<symbol, RenderOnChoice | undefined>)[RENDER_ON]
    : undefined;
}

/**
 * A rule: the server renders a page for as long as the browser does not have
 * its code, and the browser from then on.
 *
 * The first visit to a lazy route then shows the server's HTML while the code
 * loads. Later ones cost no request and no render on the server.
 *
 * ```ts
 * providePlatformRouter({ renderOn: serverUntilLoaded })
 * ```
 */
export const serverUntilLoaded: RenderOnRule = (navigation) =>
  navigation.loaded ? 'browser' : 'server';

/**
 * Says for one link who renders the page it leads to, whatever the route, the
 * outlet and the app say:
 *
 * ```html
 * <a routerLink="/trail/3" renderOn="browser">Larch Saddle</a>
 * ```
 *
 * It goes on a `routerLink`, which stays what it was: the choice travels in
 * the `info` the router hands from the link to the navigation. `null` and
 * `undefined` leave it to the others.
 */
@Directive({ selector: '[routerLink][renderOn]' })
export class RenderOnLink implements DoCheck {
  readonly renderOn = input.required<RenderOnChoice | null | undefined>();

  private readonly link = inject(RouterLink);
  /** The link's `info` without the choice in it: what the app bound, if it did. */
  private own: unknown;
  /** The `info` put on the link here, and the choice it was made for. */
  private given: { info: unknown; where: RenderOnChoice | null | undefined } | null = null;

  /** Runs once both directives have their inputs, so a bound `[info]` is in by now. */
  ngDoCheck(): void {
    const where = this.renderOn();
    const current = this.link.info;
    const ours = this.given !== null && this.given.info === current;
    if (ours && this.given?.where === where) {
      return;
    }
    if (!ours) {
      this.own = current;
    }

    let info = this.own;
    if (where !== null && where !== undefined) {
      if (info === null || info === undefined || isObject(info)) {
        info = { ...info, ...renderOn(where) };
      } else {
        console.warn(`[platform-router] renderOn is ignored on a link whose info is not an object`);
      }
    }
    this.link.info = info;
    this.given = { info, where };
  }
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}
