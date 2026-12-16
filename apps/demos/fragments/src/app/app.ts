import { NgOptimizedImage } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { FragmentOutlet } from '@push-based/angular-ssr-stream-fragments';
// `?no-inline`: Vite would inline an asset this small as a data: URI, which NgOptimizedImage rejects.
import logo from '@angular-ssr-stream/press-kit/symbol/angular-ssr-stream-symbol.svg?no-inline';
import { NavigationLogPanel } from './navigation-log';

const REPO = 'https://github.com/push-based/angular-ssr-stream';

/**
 * The shell: the header, the outlet and the log. A fragment holds none of it.
 * Everything here is rendered once, by the page load, and stays while the
 * pages change in the outlet.
 */
@Component({
  selector: 'app-root',
  imports: [NgOptimizedImage, RouterLink, RouterLinkActive, FragmentOutlet, NavigationLogPanel],
  template: `
    <header class="top">
      <div class="top-inner">
        <a class="brand text-card-title" routerLink="/">
          <!-- Decorative: the name is the text next to it. -->
          <img [ngSrc]="logo" alt="" width="32" height="32" priority />
          angular-ssr-stream <span>fragments</span>
        </a>
        <nav class="top-nav text-link-mono" aria-label="Pages">
          <a
            routerLink="/"
            routerLinkActive
            ariaCurrentWhenActive="page"
            [routerLinkActiveOptions]="{ exact: true }"
            >Trails</a
          >
          <a routerLink="/how" routerLinkActive ariaCurrentWhenActive="page">How it works</a>
          <a [href]="repo">Source</a>
        </nav>
      </div>
      <!-- The old page stays up while a fragment is on its way; this says so. -->
      <div class="progress" [class.progress--busy]="navigating()" aria-hidden="true"></div>
    </header>
    <div class="layout">
      <main [attr.aria-busy]="navigating()">
        <fragment-outlet />
      </main>
      <!-- Focusable: the log scrolls once it is taller than the window. -->
      <aside class="log" tabindex="0" aria-label="Navigation log">
        <demo-navigation-log />
      </aside>
    </div>
    <footer class="bottom">
      <div class="bottom-inner">
        <p>Fragment navigation for Angular, a spike on Cloudflare Workers.</p>
        <nav aria-label="Elsewhere">
          <a [href]="repo">Source on GitHub</a>
          <a href="https://push-based.io/">PushBased</a>
        </nav>
      </div>
    </footer>
  `,
})
export class App {
  protected readonly repo = REPO;
  protected readonly logo = logo;

  private readonly router = inject(Router);
  protected readonly navigating = computed(() => this.router.currentNavigation() !== null);
}
