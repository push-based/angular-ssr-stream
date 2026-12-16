import { Component, computed, input } from '@angular/core';

/** TMDB's `vote_average` is out of 10. */
const range = 10;
const numStars = 5;

/** How a single star is drawn. */
const FULL = 1;
const HALF = 0;
const EMPTY = -1;

@Component({
  selector: 'ui-star-rating',
  template: `
    <span class="tooltip">
      {{ tooltipText() }}
    </span>
    <div class="stars">
      @for (fill of stars(); track $index) {
        <span
          class="star"
          [class]="{
            'star-half': fill === HALF,
            'star-empty': fill === EMPTY,
          }"
          >★</span
        >
      }
    </div>
    @if (showRating()) {
      <div class="rating-value">{{ displayedRating() }}</div>
    }
  `,
  styleUrls: ['star-rating.component.scss', '../../component/tooltip/_tooltip.scss'],
})
/**
 * Shows a TMDB rating (0–10) as five stars, with the exact value in a tooltip.
 */
export class StarRatingComponent {
  protected readonly HALF = HALF;
  protected readonly EMPTY = EMPTY;

  /** The rating out of 10. A missing or `NaN` rating shows as 0. */
  readonly rating = input.required<number>();

  /** Also print the numeric rating next to the stars. */
  readonly showRating = input(false);

  protected readonly displayedRating = computed(() => this.rating() || 0);

  protected readonly tooltipText = computed(() => `${this.displayedRating()} average rating`);

  /**
   * One entry per star: `FULL`, `HALF` or `EMPTY`. The rating is scaled to
   * five stars and a remainder above .5 adds a half star.
   */
  protected readonly stars = computed(() => {
    const scaledRating = this.displayedRating() / (range / numStars);
    const full = Math.floor(scaledRating);
    const half = scaledRating % 1 > 0.5 ? 1 : 0;
    const empty = numStars - full - half;
    return [
      ...Array.from({ length: full }, () => FULL),
      ...Array.from({ length: half }, () => HALF),
      ...Array.from({ length: empty }, () => EMPTY),
    ];
  });
}
