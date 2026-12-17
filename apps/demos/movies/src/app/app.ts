import { Component } from '@angular/core';
import { PlatformRouterOutlet } from '@push-based/ngstream-platform-router';
import { AppShellComponent } from './app-shell/app-shell.component';

@Component({
  selector: 'app-root',
  template: `
    <app-shell>
      <platform-router-outlet />
    </app-shell>
  `,
  imports: [PlatformRouterOutlet, AppShellComponent],
})
export class App {}
