import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PlatformRouterOutlet, RenderOnLink } from '@push-based/ngstream-platform-router';
import { NavigationLog } from './navigation-log';

@Component({
  selector: 'app-root',
  imports: [NavigationLog, PlatformRouterOutlet, RenderOnLink, RouterLink],
  template: `
    <header>
      <a routerLink="/">Trails</a>
      <a routerLink="/packing-list" renderOn="browser">Packing list</a>
    </header>
    <main [attr.aria-busy]="navigating()">
      <platform-router-outlet />
    </main>
    <app-navigation-log />
  `,
})
export class App {
  private readonly router = inject(Router);

  protected readonly navigating = computed(() => this.router.currentNavigation() !== null);
}
