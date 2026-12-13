import { RxState } from '@rx-angular/state';
import { selectSlice } from '@rx-angular/state/selections';
import { TMDBMovieModel } from '../../data-access/api/model/movie.model';
import { inject, Service } from '@angular/core';
import { infiniteScroll } from '../../shared/cdk/infinite-scroll/infiniteScroll';
import { rxActions } from '@rx-angular/state/actions';
import { RouterState } from '../../shared/router/router.state';
import { combineLatestWith, map, switchMap, withLatestFrom } from 'rxjs';
import {
  DETAIL_POSTER_SIZES,
  DETAIL_POSTER_SRCSET,
  POSTER_GRID_SIZES,
  POSTER_GRID_SRCSET,
  W300H450,
} from '../../data-access/images/image-sizes';
import { formatDate } from '../../shared/cdk/format/format';
import { ImageTag } from '../../shared/cdk/image/image-tag.interface';
import { addImageTag } from '../../shared/cdk/image/image-tag.transform';
import { getIdentifierOfTypeAndLayoutUtil } from '../../shared/router/get-identifier-of-type-and-layout.util';
import { TMDBPersonModel } from '../../data-access/api/model/person.model';
import { PersonState } from '../../state/person.state';
import { WithContext } from '../../shared/cdk/loading/context.interface';
import { MoviesSortValue } from '../../data-access/api/sort/sort.data';
import { DiscoverResource } from '../../data-access/api/resources/discover.resource';

import { Movie } from '../../state/movie.state';

/** The facts in the hero's meta line. Each is empty when TMDB has no value. */
export interface PersonMeta {
  /** e.g. "Acting". */
  department: string;
  /** e.g. "Born 18 December 1963". */
  born: string;
  /** e.g. "Died 4 April 2023"; empty for living people. */
  died: string;
  /** e.g. "Shawnee, Oklahoma, USA". */
  birthplace: string;
}

export type MoviePerson = TMDBPersonModel & ImageTag & { meta: PersonMeta };
export type Actions = {
  paginate: void;
  toggleSorting: boolean;
  sortBy: MoviesSortValue;
};

export interface PersonDetailPageAdapterState {
  loading: boolean;
  person: MoviePerson;
  recommendations: TMDBMovieModel[];
  showSorting: boolean;
  activeSorting: string;
}

function toPersonMeta(person: TMDBPersonModel): PersonMeta {
  const born = formatDate(person.birthday);
  const died = formatDate(person.deathday);

  return {
    department: person.known_for_department ?? '',
    born: born && `Born ${born}`,
    died: died && `Died ${died}`,
    birthplace: person.place_of_birth ?? '',
  };
}

function transformToPersonDetail(_res: TMDBPersonModel): MoviePerson {
  const res = _res as MoviePerson;
  res.meta = toPersonMeta(res);

  return addImageTag(res, {
    pathProp: 'profile_path',
    dims: W300H450,
    sizes: DETAIL_POSTER_SIZES,
    srcset: DETAIL_POSTER_SRCSET,
  });
}

function transformToMovieModel(_res: TMDBMovieModel): Movie {
  return addImageTag(_res, {
    pathProp: 'poster_path',
    dims: W300H450,
    sizes: POSTER_GRID_SIZES,
    srcset: POSTER_GRID_SRCSET,
  });
}

@Service()
export class PersonDetailAdapter extends RxState<PersonDetailPageAdapterState> {
  private readonly routerState = inject(RouterState);
  private readonly personState = inject(PersonState);
  private readonly discoverResource = inject(DiscoverResource);
  private readonly actions = rxActions<Actions>();
  readonly paginate = this.actions.paginate;
  readonly toggleSorting = this.actions.toggleSorting;
  readonly sortBy = this.actions.sortBy;
  readonly routerPersonId$ = this.routerState.select(
    getIdentifierOfTypeAndLayoutUtil('person', 'detail'),
  );
  readonly sortingModel$ = this.select(selectSlice(['showSorting', 'activeSorting']));
  readonly routedPersonCtx$ = this.routerPersonId$.pipe(
    switchMap(this.personState.personByIdCtx),
    map((ctx: WithContext<TMDBPersonModel>): WithContext<MoviePerson> => {
      if (ctx.value) {
        (ctx as unknown as { value: unknown }).value = transformToPersonDetail(ctx.value);
      }
      return ctx as unknown as WithContext<MoviePerson>;
    }),
  );

  readonly movieRecommendationsById$ = this.routerPersonId$.pipe(
    combineLatestWith(this.routerState.select('sortBy')),
    switchMap(([with_cast, sort_by]) => {
      return infiniteScroll(
        (options) =>
          this.discoverResource.getDiscoverMovies({
            with_cast,
            ...options,
            sort_by,
          }),
        this.actions.paginate$,
        this.discoverResource.getDiscoverMovies({ with_cast, page: 1, sort_by }),
      );
    }),
    map((v) => ({ ...v, results: v.results?.map(transformToMovieModel) })),
  );

  readonly sortingEvent$ = this.actions.sortBy$.pipe(
    withLatestFrom(this.routerPersonId$),
    switchMap(([{ value }, with_cast]) => {
      return infiniteScroll(
        (options) =>
          this.discoverResource.getDiscoverMovies({
            with_cast,
            ...options,
            sort_by: value,
          }),
        this.actions.paginate$,
        this.discoverResource.getDiscoverMovies({
          with_cast,
          page: 1,
          sort_by: value,
        }),
      );
    }),
    map((v) => ({ ...v, results: v.results?.map(transformToMovieModel) })),
  );

  constructor() {
    super();

    this.connect('showSorting', this.actions.toggleSorting$);
    this.connect(this.actions.sortBy$, (_, sortBy) => ({
      showSorting: false,
      activeSorting: sortBy.name,
    }));

    this.hold(this.routerPersonId$, this.personState.fetchPerson);
  }
}
