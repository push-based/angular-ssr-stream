import { Component, input, signal } from '@angular/core';
import type { Trail } from './demo-backend';

/** One trail, with a button, to see that a reused part is hydrated like any other. */
@Component({
  selector: 'demo-trail-card',
  host: { class: 'box' },
  template: `
    <h3 class="text-card-title">{{ trail().name }}</h3>
    <p>{{ trail().region }}, {{ trail().km }} km</p>
    @if (trail().open) {
      <button
        class="pb-btn pb-btn-ghost"
        type="button"
        [attr.aria-pressed]="saved()"
        [attr.aria-label]="'Save ' + trail().name"
        (click)="saved.set(!saved())"
      >
        {{ saved() ? 'Saved' : 'Save' }}
      </button>
    } @else {
      <p>Closed for the season</p>
    }
  `,
})
export class TrailCard {
  readonly trail = input.required<Trail>();
  protected readonly saved = signal(false);
}

/** The list: the same for everyone who looks at a season. It takes all it shows as an input. */
@Component({
  selector: 'demo-trail-list',
  imports: [TrailCard],
  styles: `
    ul {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
      gap: var(--space-4);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
    }
  `,
  template: `
    <ul>
      @for (trail of trails(); track trail.id) {
        <li><demo-trail-card [trail]="trail" /></li>
      }
    </ul>
  `,
})
export class TrailList {
  readonly trails = input.required<readonly Trail[]>();
}
