// @Notice: This information could get fetched from the TMDB API
import { ImageDimensions } from './image-dimensions.interface';
export const W44H66: ImageDimensions = {
  SIZE: '44w',
  WIDTH: 44,
  HEIGHT: 66,
} as const;
export const W92H138: ImageDimensions = {
  SIZE: '92w',
  WIDTH: 92,
  HEIGHT: 138,
} as const;

export const W154H205: ImageDimensions = {
  SIZE: '154w',
  WIDTH: 154,
  HEIGHT: 205,
} as const;
export const W185H278: ImageDimensions = {
  SIZE: '185w',
  WIDTH: 185,
  HEIGHT: 278,
} as const;
export const W300H450: ImageDimensions = {
  SIZE: '300w',
  WIDTH: 300,
  HEIGHT: 450,
} as const;

export const W500H282: ImageDimensions = {
  SIZE: '500w',
  WIDTH: 500,
  HEIGHT: 282,
} as const;

export const W780H1170: ImageDimensions = {
  SIZE: '780w',
  WIDTH: 780,
  HEIGHT: 1170,
} as const;

/**
 * `sizes` for a poster in `ui-grid-list`, matched to the grid's columns:
 * about 13vw per tile beside the desktop side navigation, 22vw on tablets and
 * three columns (31vw) on phones. Keeping this close to the real tile width
 * stops the browser from downloading a bigger poster than it draws.
 *
 * Lazy posters get `sizes="auto"` from `NgOptimizedImage` in front of this,
 * so browsers that support it use the laid-out width instead; this list is
 * what the eager posters and older browsers go by.
 */
export const POSTER_GRID_SIZES = '(min-width: 1298px) 13vw, (min-width: 600px) 22vw, 31vw';

/** TMDB poster widths offered for a poster in `ui-grid-list`. */
export const POSTER_GRID_SRCSET = '154w, 185w, 342w';

/**
 * TMDB backdrop widths offered for a wide still (the list billboard and the
 * detail hero). The image loader turns each into a `/t/p/w{width}` URL.
 */
export const BACKDROP_SRCSET = '300w, 780w, 1280w';

/**
 * How wide a backdrop is drawn: the content column beside the desktop side
 * navigation (25rem), and the full viewport below that.
 */
export const BACKDROP_SIZES = '(min-width: 1298px) calc(100vw - 25rem), 100vw';

/** TMDB poster widths offered for the poster in a detail hero. */
export const DETAIL_POSTER_SRCSET = '154w, 185w, 342w, 500w';

/**
 * `sizes` for the poster in a detail hero, matched to its CSS width
 * (`--hero-poster-width` in `detail-hero.component.scss`): at most 28rem on
 * desktop, 22vw on tablets and an 11rem thumbnail on phones.
 */
export const DETAIL_POSTER_SIZES = '(min-width: 1298px) 280px, (min-width: 601px) 22vw, 110px';

/**
 * A cast member's face in the movie page's cast row. TMDB profile photos are
 * 2:3; the row crops them to a 72px circle.
 */
export const CAST_PHOTO_SIZES = '72px';

/** TMDB profile widths offered for a cast face (`w185` covers 2x screens). */
export const CAST_PHOTO_SRCSET = '185w';
