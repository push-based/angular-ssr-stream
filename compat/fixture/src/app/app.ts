import { Component, afterNextRender, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Outlet, injectLastNavigation, outlet } from './navigation';

@Component({
  selector: 'app-root',
  imports: [Outlet],
  template: outlet,
})
export class App {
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
      }),
    );
  }
}
