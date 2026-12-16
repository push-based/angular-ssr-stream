import { RxState } from '@rx-angular/state';
import { toDictionary } from '@rx-angular/cdk/transformations';
import { inject, Service } from '@angular/core';
import { filter, map } from 'rxjs';
import { optimizedFetch } from '../shared/cdk/optimized-fetch';
import { AppInitializer } from '../shared/cdk/app-initializer';
import { rxActions } from '@rx-angular/state/actions';
import { withLoadingEmission } from '../shared/cdk/loading/withLoadingEmissions';
import { accumulateKeyedContext } from '../shared/cdk/loading/merge-keyed-context';
import {
  CategoryResponse,
  MovieResource,
  MovieResponse,
} from '../data-access/api/resources/movie.resource';
import { WithContext } from '../shared/cdk/loading/context.interface';
import { pluck } from '../shared/cdk/get';
import { TMDBMovieModel } from '../data-access/api/model/movie.model';
import { ImageTag } from '../shared/cdk/image/image-tag.interface';

export type Movie = TMDBMovieModel & ImageTag;

export interface MovieModel {
  movies: WithContext<Record<string, MovieResponse>>;
  categoryMovies: WithContext<Record<string, CategoryResponse>>;
}

interface Actions {
  fetchMovie: string;
  fetchCategoryMovies: string;
}

@Service()
export class MovieState extends RxState<MovieModel> implements AppInitializer {
  private readonly movieResource = inject(MovieResource);
  private readonly actions = rxActions<Actions>();

  fetchMovie = this.actions.fetchMovie;
  fetchCategoryMovies = this.actions.fetchCategoryMovies;

  categoryMoviesByIdCtx = (id: string) =>
    this.select(
      filter(({ categoryMovies }) => !!categoryMovies),
      map(({ categoryMovies: { value, loading } }) => ({
        loading,
        value: pluck(value, id),
      })),
    );

  movieByIdCtx = (id: string) =>
    this.select(
      filter(({ movies }) => !!movies),
      map(({ movies: { value, loading } }) => ({
        loading,
        value: pluck(value, id),
      })),
    );

  constructor() {
    super();

    this.connect(
      'movies',
      this.actions.fetchMovie$.pipe(
        optimizedFetch(
          (id) => id,
          (id) => {
            return this.movieResource.getMovie(id).pipe(
              map((result) => ({ value: toDictionary([result], 'id') })),
              withLoadingEmission(),
            );
          },
        ),
        accumulateKeyedContext<MovieResponse>({ value: {}, loading: false }),
      ),
    );

    this.connect(
      'categoryMovies',
      this.actions.fetchCategoryMovies$.pipe(
        map((category) => ({
          category,
        })),
        optimizedFetch(
          ({ category }) => category,
          ({ category }) =>
            this.movieResource.getMovieCategory(category).pipe(
              map((paginatedResult) => ({
                value: { [category]: paginatedResult },
              })),
              withLoadingEmission(),
            ),
        ),
        accumulateKeyedContext<CategoryResponse>(),
      ),
    );
  }

  // prefetch categories / movie
  initialize(options: unknown): void {
    const opts = options as { category: string } | { movieId: string };
    if ('category' in opts && opts.category) {
      this.fetchCategoryMovies(opts.category);
    }
    if ('movieId' in opts && opts.movieId) {
      this.fetchMovie(opts.movieId);
    }
  }
}
