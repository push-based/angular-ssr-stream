import { Location } from '@angular/common';
import { Component, computed, effect, inject, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { PersonDetailAdapter } from './person-detail-page.adapter';
import { SORT_VALUES } from '../../data-access/api/sort/sort.data';
import { map, merge } from 'rxjs';
import { DetailHeroComponent } from '../../ui/pattern/detail-hero/detail-hero.component';
import { MovieListComponent } from '../../ui/pattern/movie-list/movie-list.component';
import { FastSvgComponent } from '@push-based/ngx-fast-svg';
import { Movie } from '../../state/movie.state';
import { PageTitle } from '../../shared/router/page-title';

/**
 * Biographies longer than this many characters start clamped to a few lines
 * behind a "Read more" toggle; shorter ones show in full with no toggle.
 */
const LONG_BIOGRAPHY_LENGTH = 600;

@Component({
  imports: [DetailHeroComponent, MovieListComponent, FastSvgComponent],
  selector: 'ct-person',
  templateUrl: './person-detail-page.component.html',
  styleUrl: './person-detail-page.component.scss',
})
export default class PersonDetailPageComponent {
  private readonly adapter = inject(PersonDetailAdapter);
  private readonly location = inject(Location);
  private readonly pageTitle = inject(PageTitle);
  sortOptions = SORT_VALUES;
  readonly personCtx = toSignal(this.adapter.routedPersonCtx$, {
    initialValue: null,
  });

  /** Whether the biography is long enough to need the "Read more" toggle. */
  readonly biographyIsLong = computed(
    () => (this.personCtx()?.value?.biography?.length ?? 0) > LONG_BIOGRAPHY_LENGTH,
  );

  /** Collapses again whenever another person loads into the page. */
  readonly biographyExpanded = linkedSignal({
    source: () => this.personCtx()?.value?.id,
    computation: () => false,
  });

  readonly biographyClamped = computed(() => this.biographyIsLong() && !this.biographyExpanded());

  readonly sortingModel = toSignal(this.adapter.sortingModel$, {
    initialValue: {
      activeSorting: this.sortOptions[0].name,
      showSorting: false,
    },
  });

  readonly sortBy = this.adapter.sortBy;
  readonly toggleSorting = this.adapter.toggleSorting;
  readonly infiniteScrollRecommendations = toSignal(
    merge(this.adapter.movieRecommendationsById$, this.adapter.sortingEvent$).pipe(
      map((ctx) => ({
        results: ctx.results ?? [],
        loading: ctx.loading,
      })),
    ),
    {
      initialValue: {
        results: [] as Movie[],
        loading: true,
      },
    },
  );

  constructor() {
    effect(() => {
      const name = this.personCtx()?.value?.name;
      if (name) {
        this.pageTitle.set(name);
      }
    });

    this.adapter.set({
      activeSorting: this.sortOptions[0].name,
      showSorting: false,
    });
  }

  paginate(): void {
    this.adapter.paginate();
  }

  back() {
    this.location.back();
  }
}
