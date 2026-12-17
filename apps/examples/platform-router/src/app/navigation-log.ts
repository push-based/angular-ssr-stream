import { Component, inject } from '@angular/core';
import { PLATFORM_ROUTER } from '@push-based/ngstream-platform-router';

/** Says which platform rendered the page on the screen. */
@Component({
  selector: 'app-navigation-log',
  template: `
    <footer>
      @if (last(); as navigation) {
        @if (navigation.source === 'fragment') {
          The server rendered {{ navigation.url }}.
        } @else if (navigation.reason !== 'first navigation') {
          The browser rendered {{ navigation.url }}: {{ navigation.reason }}.
        }
      }
    </footer>
  `,
})
export class NavigationLog {
  protected readonly last = inject(PLATFORM_ROUTER).last;
}
