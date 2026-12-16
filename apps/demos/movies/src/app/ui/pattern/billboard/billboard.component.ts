import { NgOptimizedImage } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TMDBMovieModel } from '../../../data-access/api/model/movie.model';
import { BACKDROP_SIZES, BACKDROP_SRCSET } from '../../../data-access/images/image-sizes';
import { formatRating, formatYear } from '../../../shared/cdk/format/format';

/**
 * The featured movie at the top of a list: a wide backdrop with the title,
 * year, rating and synopsis laid over it, and a link to the detail page.
 *
 * The backdrop is the page's largest image, so it loads with `priority`.
 * The server then renders a preload for it and the browser fetches it at high
 * priority, which keeps it from delaying LCP.
 */
@Component({
  imports: [NgOptimizedImage, RouterLink],
  selector: 'ui-billboard',
  template: `
    @if (imagePath(); as path) {
      <img
        class="billboard-backdrop"
        [ngSrc]="path"
        [ngSrcset]="backdropWidths"
        [sizes]="backdropSizes"
        fill
        priority
        alt=""
      />
    }
    <div class="billboard-copy">
      @if (kicker(); as kicker) {
        <p class="billboard-kicker">{{ kicker }}</p>
      }
      <h2 class="billboard-title" data-uf="billboard-title">{{ movie().title }}</h2>
      <p class="billboard-meta">
        @if (releaseYear(); as year) {
          <span>{{ year }}</span>
        }
        @if (rating(); as rating) {
          <span>
            <span aria-hidden="true">★</span>
            {{ rating }}
            <span class="sr-only">out of 10</span>
          </span>
        }
      </p>
      @if (movie().overview; as overview) {
        <p class="billboard-overview">{{ overview }}</p>
      }
      <a
        class="billboard-cta"
        data-uf="billboard-cta"
        [routerLink]="['/detail/movie', movie().id]"
        [attr.aria-label]="'More info about ' + movie().title"
      >
        More info
      </a>
    </div>
  `,
  styleUrl: './billboard.component.scss',
})
export class BillboardComponent {
  /** The movie to feature. */
  readonly movie = input.required<TMDBMovieModel>();

  /** A short label above the title, e.g. "#1 in Popular". Hidden when empty. */
  readonly kicker = input('');

  protected readonly backdropWidths = BACKDROP_SRCSET;
  protected readonly backdropSizes = BACKDROP_SIZES;

  /**
   * The backdrop is a landscape still. A few movies have none, so fall back
   * to the poster (cropped to fill), and to no image when both are missing.
   */
  protected readonly imagePath = computed(() => {
    const { backdrop_path, poster_path } = this.movie();
    return backdrop_path || poster_path || '';
  });

  protected readonly releaseYear = computed(() => formatYear(this.movie().release_date));

  /** Out of 10, to one decimal; empty for movies nobody has rated yet. */
  protected readonly rating = computed(() => {
    const { vote_average, vote_count } = this.movie();
    return formatRating(vote_average, vote_count);
  });
}
