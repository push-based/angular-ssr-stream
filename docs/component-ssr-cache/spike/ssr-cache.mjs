// The directive, as the browser and the server both load it. In the browser
// nothing provides SSR_CACHE, and it is `<ng-container *ngTemplateOutlet>`
// with one template: it renders what it wraps, once.
import { Directive, InjectionToken, TemplateRef, ViewContainerRef, inject } from '@angular/core';

/** The server's side of the directive. Provided by `provideSsrCache()` only. */
export const SSR_CACHE = new InjectionToken('SSR_CACHE');

/**
 * `<app-card *ssrCache="key" [item]="item" />`: on the server, what the
 * template renders is stored under `key` and written out again, without
 * rendering it, the next time a request renders this place with that key.
 *
 * The key is read once. A cached region is a snapshot of its first render.
 */
export class SsrCache {
  templateRef = inject(TemplateRef);
  viewContainer = inject(ViewContainerRef);
  cache = inject(SSR_CACHE, { optional: true });
  entered = false;

  set ssrCache(key) {
    if (this.entered) {
      return;
    }
    this.entered = true;
    if (this.cache === null) {
      this.viewContainer.createEmbeddedView(this.templateRef);
    } else {
      this.cache.enter(String(key), this);
    }
  }

  ngOnDestroy() {
    this.cache?.leave(this);
  }
}
Directive({ selector: '[ssrCache]', inputs: ['ssrCache'] })(SsrCache);
