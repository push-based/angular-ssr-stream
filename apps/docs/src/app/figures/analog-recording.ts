/**
 * One page sent through Analog 3.0.0 and through this library, as recorded on
 * 2026-11-30: a heading with a button under it, and two `@defer` blocks, the
 * recommendations (their API answers after 3 s) above the reviews (1 s). Analog
 * twice: streamed by `renderStream()`, and buffered, as it renders a route
 * with streaming off, for what a reader would get without streaming at all.
 *
 * The `analog-replay`, `analog-steps` and `analog-timeline` figures draw these
 * numbers, and "Analog's streaming SSR, compared"
 * (`content/guides/analog-streaming-ssr.md`) prints them and says how they
 * were captured. Change all of them together, from a new recording, never by
 * hand.
 */

/** The names the lanes go by, in this order everywhere. */
export const RENDERERS = {
  buffered: 'Analog, buffered',
  analog: 'Analog, streamed',
  here: 'angular-ssr-stream',
} as const;

export type Renderer = keyof typeof RENDERERS;

/** When each API answered on the server, in seconds since the request. */
export const REVIEWS_DATA_AT = 1;
export const RECOMMENDATIONS_DATA_AT = 3;

/** What a moment is about, for the figures that need one in particular. */
export type MomentId =
  | 'heading'
  | 'headingClick'
  | 'reviews'
  | 'reviewsClick'
  | 'recommendations'
  | 'recommendationsClick';

/**
 * When something was true in Chrome, in seconds since the navigation started:
 * the median of five loads, to two places.
 */
export interface Moment {
  id: MomentId;
  what: string;
  /** What the reader should take from the row. */
  note: string;
  buffered: number;
  analog: number;
  here: number;
}

export const MOMENTS: readonly Moment[] = [
  {
    id: 'heading',
    what: 'The heading is on screen',
    note: 'Everything outside the blocks.',
    buffered: 3.03,
    analog: 3.02,
    here: 0.02,
  },
  {
    id: 'headingClick',
    what: 'The button under the heading answers a click',
    note: 'Outside the blocks too.',
    buffered: 3.04,
    analog: 3.03,
    here: 0.02,
  },
  {
    id: 'reviews',
    what: 'The reviews can be read',
    note: 'Their API answers after 1 s.',
    buffered: 3.03,
    analog: 3.02,
    here: 1.01,
  },
  {
    id: 'reviewsClick',
    what: 'The reviews answer a click',
    note: 'Their own button.',
    buffered: 3.05,
    analog: 3.04,
    here: 1.02,
  },
  {
    id: 'recommendations',
    what: 'The recommendations can be read',
    note: 'Their API answers after 3 s.',
    buffered: 3.03,
    analog: 3.02,
    here: 3.02,
  },
  {
    id: 'recommendationsClick',
    what: 'The recommendations answer a click',
    note: 'Their own button.',
    buffered: 3.05,
    analog: 3.04,
    here: 3.02,
  },
];

/** One moment, by its id. */
export function moment(id: MomentId): Moment {
  const found = MOMENTS.find((item) => item.id === id);
  if (!found) {
    throw new Error(`No recorded moment "${id}"`);
  }
  return found;
}

/**
 * When Chrome first painted anything, in seconds since the navigation started:
 * the median of five loads. In Analog streamed, the preview's loading states.
 */
export const FIRST_PAINT: Record<Renderer, number> = { buffered: 3.04, analog: 0.02, here: 0.03 };

/** A piece of a response: what one read of it held, and its size in bytes. */
export interface Piece {
  what: string;
  bytes: number;
}

export const PIECES: Record<Renderer, readonly Piece[]> = {
  buffered: [{ what: 'The whole document, after 3.01 s', bytes: 3407 }],
  analog: [
    { what: 'The head, an inline runtime and an empty preview region', bytes: 5282 },
    { what: 'Recommendations, in their loading state', bytes: 411 },
    { what: 'Reviews, in their loading state', bytes: 347 },
    {
      what: 'The whole document: the head again, the heading, both blocks with their data',
      bytes: 3561,
    },
  ],
  here: [
    {
      what: 'The shell: the head, the heading, both blocks in their loading state, the app’s script',
      bytes: 4377,
    },
    { what: 'Reviews, with their data', bytes: 706 },
    { what: 'Recommendations, with their data', bytes: 745 },
  ],
};

/** `0.31` as "0.31 s". */
export function seconds(value: number): string {
  return `${value.toFixed(2)} s`;
}

/** `3910` as "3.9 kB". */
export function kilobytes(bytes: number): string {
  return `${(bytes / 1000).toFixed(1)} kB`;
}
