import { Component, afterNextRender, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Outlet, injectLastNavigation, outlet } from './navigation';

@Component({
  selector: 'app-root',
  imports: [Outlet],
  template: outlet,
})
export class App {
  /** What the outlet's outputs said: true for a page created, false for one destroyed. */
  protected readonly pages: boolean[] = [];

  constructor() {
    const router = inject(Router);
    const lastNavigation = injectLastNavigation();
    // For the browser check. Not a link: the checks on the stream need the
    // widget's button to be the page's only listener.
    afterNextRender(() =>
      Object.assign(globalThis, {
        navigate: async (url: string) => {
          await router.navigateByUrl(url);
          return lastNavigation();
        },
        outletEvents: () => this.pages.splice(0),
      }),
    );
  }
}
