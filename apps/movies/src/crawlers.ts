/**
 * Crawlers are refused before anything is rendered. Every page here is
 * rendered on request, and the cast and recommendation links lead to an
 * endless number of them, so one crawler can spend the Worker's whole CPU
 * allowance. `public/robots.txt` asks them not to come; this is for the ones
 * that come anyway.
 */

/**
 * What a crawler calls itself. Most carry `bot`, `crawl` or `spider` in their
 * name; the rest are the ones that don't (Meta's AI crawler, Yahoo, the
 * Internet Archive, and so on).
 */
const CRAWLER =
  /bot|crawl|spider|slurp|scrapy|externalagent|externalfetcher|googleother|ia_archiver|anthropic-ai|cohere-ai|omgili|bytedance|yandex|mediapartners/i;

/**
 * Fetchers that make one request when someone shares a link, to draw its
 * card. Several have `bot` in their name, and they are not crawling.
 */
const LINK_PREVIEW =
  /facebookexternalhit|twitterbot|slackbot|linkedinbot|discordbot|telegrambot|whatsapp|skypeuripreview|mastodon|bluesky|iframely|embedly/i;

/** Whether a request's `User-Agent` is a crawler's. */
export function isCrawler(userAgent: string | null): boolean {
  return !!userAgent && CRAWLER.test(userAgent) && !LINK_PREVIEW.test(userAgent);
}

/** The answer a crawler gets instead of a page. */
export function crawlerRefused(): Response {
  return new Response('Crawlers are not served here. See /robots.txt.\n', {
    status: 403,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
    },
  });
}
