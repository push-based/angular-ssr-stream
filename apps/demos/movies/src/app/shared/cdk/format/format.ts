/**
 * Small, dependency-free formatters for TMDB values shown in meta lines.
 *
 * They parse strings by hand instead of going through `Date` or
 * `Intl`, so they give the same output on the server (a Cloudflare Worker) and
 * in every browser, and add nothing like `DatePipe` to the bundle.
 */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * TMDB's average vote, out of 10, to one decimal place. Empty for titles
 * nobody has rated yet (most upcoming ones), rather than a misleading "0.0".
 */
export function formatRating(voteAverage: number | undefined, voteCount: number | undefined) {
  if (!voteCount || !voteAverage) {
    return '';
  }
  return voteAverage.toFixed(1);
}

/** The year of a TMDB `YYYY-MM-DD` date, or empty when the date is missing. */
export function formatYear(isoDate: string | null | undefined) {
  return isoDate?.slice(0, 4) ?? '';
}

/** A runtime in minutes as "2h 19m", "2h" or "45m". Empty when unknown. */
export function formatRuntime(minutes: number | null | undefined) {
  if (!minutes) {
    return '';
  }

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  if (!hours) {
    return `${rest}m`;
  }
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

/**
 * A TMDB `YYYY-MM-DD` date as "18 December 1963". Returns the input unchanged
 * when it isn't in that shape, and empty when it's missing.
 */
export function formatDate(isoDate: string | null | undefined) {
  if (!isoDate) {
    return '';
  }

  const [year, month, day] = isoDate.split('-').map(Number);
  const monthName = MONTHS[month - 1];

  if (!year || !monthName || !day) {
    return isoDate;
  }
  return `${day} ${monthName} ${year}`;
}
