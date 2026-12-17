import { DOCUMENT, NgOptimizedImage } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SsrCache } from '@push-based/ngstream-ssr-cache';
// `?no-inline`: Vite would inline an asset this small as a data: URI, which NgOptimizedImage rejects.
import logo from '@ngstream/press-kit/symbol/ngstream-symbol.svg?no-inline';
import { CacheStats } from './cache-stats';
import type { Season, TrailsResponse } from './demo-backend';
import { SeasonNotes } from './season-notes';
import { TrailList } from './trail-list';

/**
 * One page with both kinds of part on it: a greeting that is the visitor's own,
 * and two parts that are the same for everyone who looks at a season. One of
 * those is in the shell, the other arrives in a chunk, when its data does.
 */
@Component({
  selector: 'app-root',
  imports: [NgOptimizedImage, SsrCache, SeasonNotes, TrailList, CacheStats],
  template: `
    <header class="top">
      <div class="top-inner">
        <a class="brand text-card-title" href="/">
          <!-- Decorative: the name is the text next to it. -->
          <img [ngSrc]="logo" alt="" width="32" height="32" priority />
          NgStream <span>server render cache</span>
        </a>
        <nav class="top-nav text-link-mono" aria-label="Season">
          <a [href]="link('summer')" [attr.aria-current]="current('summer')">Summer</a>
          <a [href]="link('winter')" [attr.aria-current]="current('winter')">Winter</a>
        </nav>
      </div>
    </header>
    <main class="layout">
      <div class="intro">
        <p class="eyebrow text-subtitle">Experimental</p>
        <h1 class="text-h1">Rendered once, for everyone</h1>
        <p class="text-lead">
          Load this page again. The two parts marked as kept are written from the server's memory,
          and only the one that greets you is rendered for you.
        </p>
      </div>

      <section class="part" aria-labelledby="own">
        <div class="part-head">
          <h2 class="text-h3" id="own">Hello, {{ visitor }}</h2>
          <span class="tag tag--own">rendered for you</span>
        </div>
        <form class="choice" method="get">
          <input type="hidden" name="season" [value]="season" />
          <label>
            Your name
            <input name="name" autocomplete="off" maxlength="40" />
          </label>
          <button class="pb-btn pb-btn-primary" type="submit">Load the page as someone else</button>
        </form>
      </section>

      <section class="part" aria-labelledby="notes">
        <div class="part-head">
          <h2 class="text-h3" id="notes">Notes</h2>
          <span class="tag tag--shared">kept, in the shell</span>
        </div>
        <demo-season-notes *ssrCache="season" [season]="season" />
      </section>

      <section class="part" aria-labelledby="trails">
        <div class="part-head">
          <h2 class="text-h3" id="trails">Trails</h2>
          <span class="tag tag--shared">kept, in a chunk</span>
        </div>
        <div>
          @defer (on immediate; hydrate when trails()) {
            @if (trails() === undefined) {
              <p class="placeholder">Waiting for the API…</p>
            }
            <demo-trail-list *ssrCache="trails()?.version" [trails]="trails()?.trails ?? []" />
          }
        </div>
      </section>

      <section class="part" aria-labelledby="stats">
        <h2 class="text-h3" id="stats">Since this server started</h2>
        <demo-cache-stats />
      </section>
    </main>
    <footer class="bottom">
      <div class="bottom-inner">
        <p>A server render cache for Angular, on Cloudflare Workers.</p>
        <nav aria-label="Elsewhere">
          <a href="https://github.com/push-based/ngstream">Source on GitHub</a>
          <a href="https://push-based.io/">PushBased</a>
        </nav>
      </div>
    </footer>
  `,
})
export class App {
  protected readonly logo = logo;

  private readonly query = new URLSearchParams(inject(DOCUMENT).location.search);
  /** The visitor's own, so it is in no key and in no part that is kept. */
  protected readonly visitor = this.query.get('name')?.trim() || 'visitor';
  protected readonly season: Season = this.query.get('season') === 'winter' ? 'winter' : 'summer';
  protected readonly trails = toSignal(
    inject(HttpClient).get<TrailsResponse>(`/api/trails?season=${this.season}`),
  );

  protected link(season: Season): string {
    return `/?${new URLSearchParams({ season, name: this.visitor })}`;
  }

  protected current(season: Season): 'page' | null {
    return season === this.season ? 'page' : null;
  }
}
