import {
  Directive,
  type DoCheck,
  TemplateRef,
  ViewContainerRef,
  inject,
  input,
} from '@angular/core';
import { SSR_CACHE, type SsrCacheRegion } from '../shared/host';

/**
 * Keeps what the server rendered for a component, and writes it into the next
 * response that has the same key here:
 *
 * ```html
 * <movie-list *ssrCache="listKey()" [movies]="movies()" />
 * ```
 *
 * The key has to say everything the component's markup depends on. Whatever it
 * leaves out, one visitor is shown as it was for another.
 *
 *  - A string is the key.
 *  - `null` and `undefined` mean it is not known yet, as for a list whose data
 *    has not arrived. Nothing is rendered until it is.
 *  - `false` renders the component and keeps nothing.
 *
 * In the browser, and on a server without `provideSsrCache()`, the component
 * is rendered as soon as there is a key, and nothing else happens.
 */
@Directive({ selector: '[ssrCache]' })
export class SsrCache implements DoCheck, SsrCacheRegion {
  readonly ssrCache = input.required<string | false | null | undefined>();

  readonly templateRef = inject<TemplateRef<unknown>>(TemplateRef);
  readonly viewContainer = inject(ViewContainerRef);
  private readonly cache = inject(SSR_CACHE);
  /** The key the view was made for. Undefined until there is a view. */
  private renderedFor: string | false | undefined;

  key(): string | false | null | undefined {
    return this.ssrCache();
  }

  /** Runs once the inputs are in, which is the earliest there can be a key. */
  ngDoCheck(): void {
    const key = this.ssrCache();
    if (key === null || key === undefined || key === this.renderedFor) {
      return;
    }
    if (this.renderedFor !== undefined) {
      // Bindings take care of a new key, except on the server: markup that was
      // kept does not follow them.
      if (this.cache === null) {
        return;
      }
      this.viewContainer.clear();
    }

    this.renderedFor = key;
    if (this.cache === null || key === false) {
      this.viewContainer.createEmbeddedView(this.templateRef);
    } else {
      this.cache.render(key, this);
    }
  }
}
