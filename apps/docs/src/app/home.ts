import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Runtimes } from './figures/runtimes';
import { HomeMoments } from './home-moments';
import { DEMO } from './links';

/**
 * The home page: the pitch, and nothing else. It says what the project is, a
 * toolkit for fast server-rendered Angular apps, and how it gets there: it works
 * on the parts of a page where Angular works on the whole, at three moments. Each
 * of the three is a card that leads into its area of the docs. Then come the
 * servers and platforms it runs on, each leading to its setup.
 *
 * Code, numbers, limits and further drawings belong in the areas, not here. Nor are the areas'
 * tabs on this page: a reader who is not sold yet has nothing to look up.
 */
@Component({
  selector: 'docs-home',
  template: `
    <header class="home-hero">
      <p class="text-subtitle eyebrow">
        Out-of-order streaming, fragments and a server render cache for Angular
      </p>
      <h1 class="text-hero-title">The performance toolkit for Angular SSR</h1>
      <p class="text-lead lede">
        NgStream is built to make a server-rendered Angular app as fast as possible: on the first
        load, on the next click and for the next visitor. Angular works in whole pages; the toolkit
        works in parts.
      </p>
      <p class="home-actions">
        <a class="pb-btn pb-btn-lg pb-btn-primary" routerLink="/docs/getting-started/introduction"
          >Get started</a
        >
        <a class="pb-btn pb-btn-lg pb-btn-ghost" [href]="demo">Open the live demo</a>
      </p>
      <docs-home-moments />
    </header>

    <section class="home-section" aria-labelledby="home-runtimes">
      <h2 class="text-section-title" id="home-runtimes">It runs where your app runs</h2>
      <p class="home-text">
        With the Angular CLI, on Node and its frameworks, at the edge and on serverless platforms.
        Each has one page with the whole setup.
      </p>
      <docs-runtimes flat />
    </section>
  `,
  host: { class: 'home' },
  imports: [HomeMoments, RouterLink, Runtimes],
})
export class Home {
  protected readonly demo = DEMO;
}
