import { selectSlice } from '@rx-angular/state/selections';
import { Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { MovieListPageAdapter, MovieListPageModel } from './movie-list-page.adapter';
import { MovieListComponent } from '../../ui/pattern/movie-list/movie-list.component';
import { BillboardComponent } from '../../ui/pattern/billboard/billboard.component';
import { PageTitle } from '../../shared/router/page-title';

@Component({
  imports: [MovieListComponent, BillboardComponent],
  selector: 'ct-movies-list',
  templateUrl: './movie-list-page.component.html',
  styleUrl: './movie-list-page.component.scss',
})
export default class MovieListPageComponent {
  private readonly adapter = inject(MovieListPageAdapter);
  private readonly pageTitle = inject(PageTitle);

  readonly movies$ = this.adapter.movies$;
  readonly loading$ = this.adapter.select('loading');
  private readonly route = toSignal(this.adapter.select(selectSlice(['identifier', 'type'])));
  private readonly genres = toSignal(this.adapter.select('genres'));
  /**
   * The page heading and tab title, e.g. "Popular" or "Science Fiction".
   *
   * Categories and searches take it from the URL, so it is in the shell. A
   * genre needs its name from TMDB, so its heading streams in with the genre
   * list.
   */
  readonly heading = computed(() => toHeading(this.route(), this.genres()));
  readonly loading = toSignal(this.loading$, { initialValue: false });

  /**
   * True once the first page has an answer, even an empty one. This is the
   * list's hydrate trigger: on a streamed render the client's copy of that
   * answer arrives together with the markup the server rendered from it, so
   * the block hydrates the moment the two agree.
   */
  readonly listReady = toSignal(this.movies$.pipe(map((movies) => movies !== undefined)), {
    initialValue: false,
  });

  private readonly movies = toSignal(this.movies$.pipe(map((movies) => movies ?? [])), {
    initialValue: [],
  });

  /**
   * Categories and genres open with the top movie as a billboard. Search
   * results don't: a "#1 result" isn't a pick worth featuring.
   */
  readonly featured = computed(() =>
    this.route()?.type === 'search' ? undefined : this.movies()[0],
  );

  /** The grid skips the featured movie so it isn't shown twice. */
  readonly gridMovies = computed(() => {
    const movies = this.movies();
    return this.featured() ? movies.slice(1) : movies;
  });

  readonly featuredKicker = computed(() => `#1 in ${this.heading()}`);

  constructor() {
    effect(() => {
      const heading = this.heading();
      if (heading) {
        this.pageTitle.set(heading);
      }
    });
  }

  paginate() {
    this.adapter.paginate();
  }
}

/**
 * The heading for a list route:
 * - a category, from its identifier: "top_rated" → "Top rated"
 * - a genre, by name, once the genres are there: "Science Fiction"
 * - a search, with the query: Results for "matrix"
 */
function toHeading(
  route: Pick<MovieListPageModel, 'type' | 'identifier'> | undefined,
  genres: MovieListPageModel['genres'] | undefined,
): string {
  if (!route) {
    return '';
  }
  const { identifier, type } = route;

  if (type === 'genre') {
    return genres?.[identifier]?.name ?? '';
  }
  if (type === 'search') {
    return `Results for “${identifier}”`;
  }
  return capitalize(identifier.replace(/[-_]/g, ' '));
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
