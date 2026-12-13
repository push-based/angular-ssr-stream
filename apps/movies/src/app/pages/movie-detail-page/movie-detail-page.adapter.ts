import { inject, Service } from '@angular/core';
import { map, Observable, switchMap } from 'rxjs';
import { RouterState } from '../../shared/router/router.state';
import { Movie, MovieState } from '../../state/movie.state';
import { getIdentifierOfTypeAndLayoutUtil } from '../../shared/router/get-identifier-of-type-and-layout.util';
import { MovieResource } from '../../data-access/api/resources/movie.resource';

import { rxActions } from '@rx-angular/state/actions';
import { infiniteScroll } from '../../shared/cdk/infinite-scroll/infiniteScroll';

import { WithContext } from '../../shared/cdk/loading/context.interface';
import { withLoadingEmission } from '../../shared/cdk/loading/withLoadingEmissions';
import { TMDBMovieModel } from '../../data-access/api/model/movie.model';
import { addVideoTag } from '../../shared/cdk/video/video-tag.transform';
import { addImageTag } from '../../shared/cdk/image/image-tag.transform';
import {
  CAST_PHOTO_SIZES,
  CAST_PHOTO_SRCSET,
  DETAIL_POSTER_SIZES,
  DETAIL_POSTER_SRCSET,
  POSTER_GRID_SIZES,
  POSTER_GRID_SRCSET,
  W154H205,
  W185H278,
  W300H450,
} from '../../data-access/images/image-sizes';
import { addLinkTag } from '../../shared/cdk/link/a-tag.transform';
import { TMDBMovieCastModel } from '../../data-access/api/model/movie-credits.model';
import { TMDBMovieDetailsModel } from '../../data-access/api/model/movie-details.model';
import { LinkTag } from '../../shared/cdk/link/a-tag.interface';
import { ImageTag } from '../../shared/cdk/image/image-tag.interface';
import { VideoTag } from '../../shared/cdk/video/video.interface';
import { rxEffects } from '@rx-angular/state/effects';
import { formatRating, formatRuntime, formatYear } from '../../shared/cdk/format/format';

type Actions = { paginateRecommendations: void };

/**
 * How many cast members the cast row shows: the top-billed ones, in TMDB's
 * billing order. Long ensembles list 70+ people, most of them uncredited
 * extras nobody scrolls to.
 */
const TOP_BILLED_CAST = 20;

@Service()
export class MovieDetailAdapter {
  private readonly movieState = inject(MovieState);
  private readonly routerState = inject(RouterState);
  private readonly movieResource = inject(MovieResource);

  private readonly actions = rxActions<Actions>();
  readonly paginateRecommendations = this.actions.paginateRecommendations;

  readonly routerMovieId$: Observable<string> = this.routerState.select(
    getIdentifierOfTypeAndLayoutUtil('movie', 'detail'),
  );

  readonly routedMovieCtx$ = this.routerMovieId$.pipe(
    switchMap(this.movieState.movieByIdCtx),
    map((ctx) => {
      if (ctx.value) {
        (ctx as unknown as { value: unknown }).value = transformToMovieDetail(ctx.value);
      }
      return ctx as unknown as WithContext<MovieDetail>;
    }),
  );

  readonly movieCastById$: Observable<WithContext<MovieCast[]>> = this.routerMovieId$.pipe(
    switchMap((id) =>
      this.movieResource
        .getCredits(id)
        .pipe(
          map(({ cast }) => ({ value: cast.slice(0, TOP_BILLED_CAST).map(transformToCastList) })),
        ),
    ),
    withLoadingEmission(),
  );

  readonly infiniteScrollRecommendations$ = this.routerMovieId$.pipe(
    switchMap((id) =>
      infiniteScroll(
        (incrementedParams) => this.movieResource.getMoviesRecommendations(id, incrementedParams),
        this.actions.paginateRecommendations$,
        this.movieResource.getMoviesRecommendations(id, { page: 1 }),
      ),
    ),
    map((v) => ({ ...v, results: v?.results?.map(transformToMovieModel) })),
  );

  constructor() {
    rxEffects(({ register }) => {
      register(this.routerMovieId$, this.movieState.fetchMovie);
    });
  }
}

/** The facts in the hero's meta line. Each is empty when TMDB has no value. */
export interface MovieMeta {
  /** Average vote out of 10, to one decimal. */
  rating: string;
  year: string;
  /** e.g. "2h 19m". */
  runtime: string;
  /** The first spoken language, in English, e.g. "English". */
  language: string;
}

export type MovieDetail = TMDBMovieDetailsModel &
  LinkTag &
  ImageTag &
  VideoTag & { meta: MovieMeta };

export type MovieCast = TMDBMovieCastModel & ImageTag;

function toMovieMeta(movie: TMDBMovieDetailsModel): MovieMeta {
  return {
    rating: formatRating(movie.vote_average, movie.vote_count),
    year: formatYear(movie.release_date),
    runtime: formatRuntime(movie.runtime),
    language: movie.spoken_languages?.[0]?.english_name ?? '',
  };
}

export function transformToMovieDetail(_res: TMDBMovieModel): MovieDetail {
  const res = _res as unknown as MovieDetail;
  res.meta = toMovieMeta(res);

  addVideoTag(res, {
    pathPropFn: (r) => (r?.videos?.results && r?.videos?.results[0]?.key + '') || '',
  });
  addImageTag(res, {
    pathProp: 'poster_path',
    dims: W300H450,
    sizes: DETAIL_POSTER_SIZES,
    srcset: DETAIL_POSTER_SRCSET,
  });
  addLinkTag(res, 'imdb_id', {});
  return res as MovieDetail;
}

export function transformToCastList(_res: TMDBMovieCastModel): MovieCast {
  const res = _res as unknown as MovieCast;
  addImageTag(res, {
    pathProp: 'profile_path',
    dims: W185H278,
    sizes: CAST_PHOTO_SIZES,
    srcset: CAST_PHOTO_SRCSET,
  });
  return res;
}

export function transformToMovieModel(_res: TMDBMovieModel): Movie {
  return addImageTag(_res as Movie, {
    pathProp: 'poster_path',
    dims: W154H205,
    sizes: POSTER_GRID_SIZES,
    srcset: POSTER_GRID_SRCSET,
  });
}
