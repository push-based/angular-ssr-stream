import { RxState } from '@rx-angular/state';
import { inject, Service } from '@angular/core';
import { map } from 'rxjs';
import { optimizedFetch } from '../shared/cdk/optimized-fetch';
import { rxActions } from '@rx-angular/state/actions';
import { withLoadingEmission } from '../shared/cdk/loading/withLoadingEmissions';
import { accumulateKeyedContext } from '../shared/cdk/loading/merge-keyed-context';
import {
  DiscoverResource,
  TMDBDiscoverResponse,
} from '../data-access/api/resources/discover.resource';
import { AppInitializer } from '../shared/cdk/app-initializer';
import { WithContext } from '../shared/cdk/loading/context.interface';
import { pluck } from '../shared/cdk/get';

export interface State {
  genreMovies: WithContext<Record<string, TMDBDiscoverResponse>>;
  personMovies: WithContext<Record<string, TMDBDiscoverResponse>>;
}

interface Actions {
  fetchDiscoverGenreMovies: string;
  fetchDiscoverCastMovies: string;
}

@Service()
export class DiscoverState extends RxState<State> implements AppInitializer {
  private readonly discoverResource = inject(DiscoverResource);
  private actions = rxActions<Actions>(({ transforms }) =>
    transforms({
      fetchDiscoverGenreMovies: String,
      fetchDiscoverCastMovies: String,
    }),
  );
  readonly fetchDiscoverGenreMovies = this.actions.fetchDiscoverGenreMovies;

  readonly genreMoviesByIdSlice = (id: string) =>
    this.select(
      map(({ genreMovies: { value, loading } }) => ({
        loading,
        value: pluck(value, id),
      })),
    );

  constructor() {
    super();
    this.connect(
      'genreMovies',
      this.actions.fetchDiscoverGenreMovies$.pipe(
        optimizedFetch(
          (genre: string) => genre,
          (with_genres: string) =>
            this.discoverResource.getDiscoverMovies({ with_genres, page: 1 }).pipe(
              map((resp) => ({ value: { [with_genres]: resp } })),
              withLoadingEmission(),
            ),
        ),
        accumulateKeyedContext<TMDBDiscoverResponse>(),
      ),
    );

    this.connect(
      'personMovies',
      this.actions.fetchDiscoverCastMovies$.pipe(
        optimizedFetch(
          (person) => person,
          (with_cast: string) =>
            this.discoverResource.getDiscoverMovies({ with_cast, page: 1 }).pipe(
              map((resp) => ({ value: { [with_cast]: resp } })),
              withLoadingEmission(),
            ),
        ),
        accumulateKeyedContext<TMDBDiscoverResponse>(),
      ),
    );
  }

  initialize(category: unknown): void {
    this.fetchDiscoverGenreMovies(category as string);
  }
}
