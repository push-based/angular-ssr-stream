import { NgOptimizedImage } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StarRatingComponent } from '../star-rating/star-rating.component';
import { ElementVisibilityDirective } from '../../../shared/cdk/element-visibility/element-visibility.directive';
import { FastSvgComponent } from '@push-based/ngx-fast-svg';
import { GridListComponent } from '../../component/grid-list/grid-list.component';
import { Movie } from '../../../state/movie.state';

@Component({
  imports: [
    RouterLink,
    StarRatingComponent,
    ElementVisibilityDirective,
    FastSvgComponent,
    GridListComponent,
    NgOptimizedImage,
  ],
  selector: 'ui-movie-list',
  template: `
    @if (moviesListVisible()) {
      <ui-grid-list>
        <!--
            **🚀 Perf Tip for TBT:**
            Use \`@for\` to keep rendering non-blocking instead of relying on \`ngFor\` or \`rxFor\`.
            Angular's new render loops work with signals as long as the input stays pure.
        -->
        @for (movie of movies(); track movie.id; let idx = $index) {
          <a
            class="ui-grid-list-item"
            [routerLink]="['/detail/movie', movie.id]"
            [attr.data-uf]="'movie-' + idx"
          >
            <!--
              The title is the link text below, so the poster is decorative:
              alt text would make screen readers announce the title twice.

              **🚀 Perf Tip for LCP:**
              Prefer the native HTML attribute loading="lazy" instead of an extra directive.
              This cuts bootstrap and template evaluation cost.
            -->
            <img
              [ngSrc]="movie.imgSrc"
              [ngSrcset]="movie.imgSrcset"
              [sizes]="movie.imgSizes"
              [priority]="idx < numPriority()"
              class="aspectRatio-2-3 gradient"
              [width]="movie.imgWidth"
              [height]="movie.imgHeight"
              alt=""
            />
            <!-- Rating first: titles take one or two lines, so stars under them
                 wouldn't line up across a row. -->
            <div class="movies-list--details">
              <ui-star-rating [rating]="movie.vote_average" />
              <h3 class="movies-list--details-title">
                {{ movie.title }}
              </h3>
            </div>
          </a>
        }
        <!-- If this element is visible in the viewport the paginate event fires -->
        <div (elementVisibility)="onVisible($event)"></div>
      </ui-grid-list>
    } @else {
      <div style="display: flex; align-items: center;">
        <span style="font-size: 1.5rem">No results</span>
        <fast-svg name="sad" />
      </div>
    }
  `,
  styleUrl: './movie-list.component.scss',
})
/**
 * A grid of movie posters with infinite scrolling.
 *
 * When the last row scrolls into view, `paginate` fires and the parent is
 * expected to append the next page to `movies`.
 */
export class MovieListComponent {
  /** The movies to show. An empty list renders the "No results" state. */
  readonly movies = input.required<Movie[]>();

  /**
   * How many posters, from the top, load with `priority` (eager, high fetch
   * priority). Above-the-fold lists keep the default so the first posters
   * count towards LCP; lists further down the page pass `0`.
   */
  readonly withImgPriority = input(2);

  /** Fires when the end of the list becomes visible. */
  readonly paginate = output<void>();

  protected readonly numPriority = computed(() => this.withImgPriority() || 0);

  /** With no movies there is nothing to render and no scroll trigger to observe. */
  protected readonly moviesListVisible = computed(() => this.movies().length > 0);

  protected onVisible(visible: boolean) {
    if (visible) {
      this.paginate.emit();
    }
  }
}
