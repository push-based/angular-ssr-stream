import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map, startWith, switchMap } from 'rxjs';
import type { ReportsResponse, TrailResponse } from '../demo-backend';

/**
 * One trail. Its data comes from two requests of different speed, and the
 * slower one fills a `@defer` block nested in the page's own: what a fragment
 * has to carry for a page like this is two blocks, one inside the other, and
 * the responses both were rendered from.
 *
 * The component follows the route's `id`, so the link to the next trail keeps
 * it: the router reuses the route, and no fragment is fetched.
 */
@Component({
  selector: 'demo-trail',
  imports: [RouterLink],
  styleUrl: './trail.css',
  template: `
    @defer (on immediate; hydrate when trail() !== undefined) {
      @let loaded = trail();
      @if (loaded === undefined) {
        <div class="placeholder">
          <span class="loader" aria-hidden="true"></span>
          <p>The browser is fetching this trail and will render it itself.</p>
        </div>
      } @else if (loaded === null) {
        <header class="intro">
          <h1 class="text-hero-title">No such trail</h1>
          <p class="text-lead"><a routerLink="/">Back to the trails</a></p>
        </header>
      } @else {
        <header class="intro">
          <p class="text-subtitle eyebrow">{{ loaded.trail.region }}</p>
          <h1 class="text-hero-title">{{ loaded.trail.name }}</h1>
          <p class="text-lead">{{ loaded.trail.description }}</p>
        </header>

        <section class="part" aria-labelledby="facts-title">
          <div class="part-head">
            <h2 id="facts-title" class="text-section-title">The walk</h2>
            <span [class]="'tag tag--' + loaded.answeredBy">
              data from the {{ loaded.answeredBy }}
            </span>
          </div>
          <dl class="facts">
            <div class="box">
              <dt>Length</dt>
              <dd>{{ loaded.trail.km }} km</dd>
            </div>
            <div class="box">
              <dt>Ascent</dt>
              <dd>{{ loaded.trail.ascentM }} m</dd>
            </div>
            <div class="box">
              <dt>Grade</dt>
              <dd>{{ loaded.trail.grade }}</dd>
            </div>
          </dl>
          <!-- A listener, to see that the page is live: server markup alone does nothing. -->
          <p class="save">
            <button
              class="pb-btn pb-btn-primary"
              type="button"
              [attr.aria-pressed]="saved()"
              (click)="toggleSaved()"
            >
              {{ saved() ? 'Saved' : 'Save this trail' }}
            </button>
            <span>{{ savedCount() }} saved in this visit</span>
          </p>
        </section>

        <section class="part" aria-labelledby="reports-title">
          <!-- The whole section, the tag included: all of it depends on the slower response. -->
          @defer (on immediate; hydrate when reports()) {
            <div class="part-head">
              <h2 id="reports-title" class="text-section-title">Trail reports</h2>
              @if (reports(); as list) {
                <span [class]="'tag tag--' + list.answeredBy">
                  data from the {{ list.answeredBy }}
                </span>
              }
            </div>
            @if (reports(); as list) {
              <ul class="reports">
                @for (report of list.reports; track report.author) {
                  <li class="box">
                    <p>{{ report.text }}</p>
                    <p class="byline">{{ report.author }}, {{ report.days }} days ago</p>
                  </li>
                }
              </ul>
            } @else {
              <div class="placeholder">
                <span class="loader" aria-hidden="true"></span>
                <p>The browser is fetching the reports and will render them itself.</p>
              </div>
            }
          }
        </section>

        <nav class="onward" aria-label="More trails">
          <a class="pb-btn pb-btn-ghost" routerLink="/">All trails</a>
          <a class="pb-btn pb-btn-ghost" [routerLink]="['/trail', loaded.next.id]">
            Next: {{ loaded.next.name }}
          </a>
        </nav>
      }
    }
  `,
})
export class TrailPage {
  private readonly http = inject(HttpClient);
  private readonly id$ = inject(ActivatedRoute).paramMap.pipe(
    map((params) => params.get('id') ?? ''),
  );
  private readonly id = toSignal(this.id$, { initialValue: '' });

  /** Undefined while it loads, null for an id there is no trail for. */
  protected readonly trail = toSignal(
    this.id$.pipe(
      switchMap((id) =>
        this.http.get<TrailResponse | null>(`/api/trails/${id}`).pipe(startWith(undefined)),
      ),
    ),
  );
  protected readonly reports = toSignal(
    this.id$.pipe(
      switchMap((id) =>
        this.http.get<ReportsResponse | null>(`/api/trails/${id}/reports`).pipe(startWith(null)),
      ),
    ),
  );

  private readonly savedIds = signal<ReadonlySet<string>>(new Set());
  protected readonly saved = computed(() => this.savedIds().has(this.id()));
  protected readonly savedCount = computed(() => this.savedIds().size);

  protected toggleSaved(): void {
    const next = new Set(this.savedIds());
    if (!next.delete(this.id())) {
      next.add(this.id());
    }
    this.savedIds.set(next);
  }
}
