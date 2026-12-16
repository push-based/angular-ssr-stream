import { Component } from '@angular/core';
import { FragmentOutlet } from '@push-based/angular-ssr-stream-fragments';
import { AppShellComponent } from './app-shell/app-shell.component';

@Component({
  selector: 'app-root',
  template: `
    <app-shell>
      <fragment-outlet />
    </app-shell>
  `,
  imports: [FragmentOutlet, AppShellComponent],
})
export class App {}
