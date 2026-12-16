import { isPlatformBrowser } from '@angular/common';
import {
  type HttpBackend,
  type HttpEvent,
  type HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { PLATFORM_ID, Service, inject, signal } from '@angular/core';
import { type Observable, map, timer } from 'rxjs';

/** Where a response was produced. With fragments working, always the server. */
export type AnsweredBy = 'server' | 'browser';

export interface TrailSummary {
  id: number;
  name: string;
  region: string;
  km: number;
}

export interface Trail extends TrailSummary {
  ascentM: number;
  grade: 'easy' | 'moderate' | 'hard';
  description: string;
}

export interface TrailReport {
  author: string;
  days: number;
  text: string;
}

export interface TrailsResponse {
  trails: TrailSummary[];
  answeredBy: AnsweredBy;
}

export interface TrailResponse {
  trail: Trail;
  /** The trail after this one, for the link that keeps the page's component. */
  next: TrailSummary;
  answeredBy: AnsweredBy;
}

export interface ReportsResponse {
  reports: TrailReport[];
  answeredBy: AnsweredBy;
}

/** How long each endpoint takes, in milliseconds: on the server and in the browser alike. */
export const DELAYS = { trails: 150, trail: 250, reports: 600 } as const;

const TRAILS: Trail[] = [
  {
    id: 1,
    name: 'Larch Saddle',
    region: 'North range',
    km: 11.4,
    ascentM: 720,
    grade: 'moderate',
    description:
      'A steady climb through larch forest to a broad saddle, with the glacier in view for the last hour.',
  },
  {
    id: 2,
    name: 'Three Tarns',
    region: 'North range',
    km: 16.8,
    ascentM: 1040,
    grade: 'hard',
    description:
      'Three small lakes on one long ridge walk. The second tarn is the usual turning point when the weather closes in.',
  },
  {
    id: 3,
    name: 'Mill Valley Loop',
    region: 'Foothills',
    km: 7.2,
    ascentM: 210,
    grade: 'easy',
    description:
      'A loop along the stream and back over the meadows, past the ruin of the old sawmill.',
  },
  {
    id: 4,
    name: 'Granite Steps',
    region: 'East wall',
    km: 9.6,
    ascentM: 880,
    grade: 'hard',
    description:
      'Cut steps and fixed chains up the east wall. Short, steep and exposed; not for wet days.',
  },
  {
    id: 5,
    name: 'Heron Marsh Boardwalk',
    region: 'Lowlands',
    km: 4.5,
    ascentM: 15,
    grade: 'easy',
    description:
      'A flat boardwalk through the reed beds, with two hides. Best an hour after sunrise.',
  },
  {
    id: 6,
    name: 'Cold Spring Traverse',
    region: 'Foothills',
    km: 13.1,
    ascentM: 560,
    grade: 'moderate',
    description:
      'A hillside traverse between two villages, crossing five springs. A bus runs back from the far end.',
  },
];

const REPORTS: TrailReport[] = [
  {
    author: 'Ines',
    days: 2,
    text: 'Dry and clear all the way. The upper section is free of snow.',
  },
  {
    author: 'Tobias',
    days: 5,
    text: 'One fallen tree after the second bridge, easy to step over.',
  },
  { author: 'Maya', days: 9, text: 'Muddy in the shade. Poles were worth carrying.' },
];

/**
 * A fake API that lives inside the app, on the server and in the browser, so
 * the demo needs no network and every delay is under its control.
 *
 *   GET /api/trails               the catalogue
 *   GET /api/trails/<id>          one trail
 *   GET /api/trails/<id>/reports  what walkers said about it, slowest of the three
 *
 * Requests still go through `HttpClient` and its interceptors, so the transfer
 * cache stores them exactly as it would for a real API.
 *
 * In the browser it also counts every request that actually reaches it. A page
 * hydrated from a fragment asks for the same data the server rendered it from,
 * and is answered from the fragment's transfer state: the count does not move.
 */
@Service()
export class DemoBackend implements HttpBackend {
  private readonly answeredBy: AnsweredBy = isPlatformBrowser(inject(PLATFORM_ID))
    ? 'browser'
    : 'server';

  /** Requests the browser sent itself, rather than taking from a server render. */
  readonly browserRequests = signal(0);

  handle(request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
    if (this.answeredBy === 'browser') {
      this.browserRequests.update((count) => count + 1);
    }

    const [id, sub] = new URL(request.urlWithParams, 'http://demo.invalid').pathname
      .replace('/api/trails', '')
      .split('/')
      .filter((segment) => segment !== '');
    const answeredBy = this.answeredBy;
    const answer = (delayMs: number, body: unknown, status = 200) =>
      timer(delayMs).pipe(
        map(() => new HttpResponse({ status, url: request.urlWithParams, body })),
      );

    if (id === undefined) {
      const trails = TRAILS.map(({ id, name, region, km }) => ({ id, name, region, km }));
      return answer(DELAYS.trails, { trails, answeredBy } satisfies TrailsResponse);
    }

    const index = TRAILS.findIndex((trail) => String(trail.id) === id);
    const trail = TRAILS[index];
    if (trail === undefined) {
      // Not an error response: a missing trail is something the page shows.
      return answer(DELAYS.trail, null);
    }
    if (sub === 'reports') {
      const reports = REPORTS.map((report) => ({ ...report, days: report.days + index }));
      return answer(DELAYS.reports, { reports, answeredBy } satisfies ReportsResponse);
    }

    const { id: nextId, name, region, km } = TRAILS[(index + 1) % TRAILS.length]!;
    return answer(DELAYS.trail, {
      trail,
      next: { id: nextId, name, region, km },
      answeredBy,
    } satisfies TrailResponse);
  }
}
