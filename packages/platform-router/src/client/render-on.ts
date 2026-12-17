import { Directive, type DoCheck, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Who renders the page a navigation leads to: the server, as a fragment the
 * browser hydrates, or the browser, as in an app without fragments.
 *
 * `server` is a preference. Where there is no fragment to be had, the browser
 * renders the page all the same.
 */
export type RenderOn = 'server' | 'browser';

/** Under a symbol, so it is in nobody's way in a navigation's `info`. */
const RENDER_ON = Symbol('renderOn');

/**
 * `info` for a navigation started in code, the counterpart of `renderOn` on a
 * link:
 *
 * ```ts
 * router.navigate(['/trail', 3], { info: renderOn('browser') });
 * ```
 *
 * Spread it to send `info` of your own along:
 * `{ ...renderOn('browser'), from: 'menu' }`.
 */
export function renderOn(where: RenderOn): object {
  return { [RENDER_ON]: where };
}

/** What a navigation's `info` says about who renders it, if it says anything. */
export function renderOnOf(info: unknown): RenderOn | undefined {
  return isObject(info) ? (info as { [RENDER_ON]?: RenderOn })[RENDER_ON] : undefined;
}

/**
 * Says for one link who renders the page it leads to, whatever the app's
 * default is:
 *
 * ```html
 * <a routerLink="/trail/3" renderOn="browser">Larch Saddle</a>
 * ```
 *
 * It goes on a `routerLink`, which stays what it was: the choice travels in
 * the `info` the router hands from the link to the navigation. `null` and
 * `undefined` leave it to the app's default.
 */
@Directive({ selector: '[routerLink][renderOn]' })
export class RenderOnLink implements DoCheck {
  readonly renderOn = input.required<RenderOn | null | undefined>();

  private readonly link = inject(RouterLink);
  /** The link's `info` without the choice in it: what the app bound, if it did. */
  private own: unknown;
  /** The `info` put on the link here, and the choice it was made for. */
  private given: { info: unknown; where: RenderOn | null | undefined } | null = null;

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
        console.warn(
          `[platform-router] renderOn="${where}" is ignored on a link whose info is not an object`,
        );
      }
    }
    this.link.info = info;
    this.given = { info, where };
  }
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}
