import {
  type HttpBackend,
  type HttpEvent,
  type HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { Service } from '@angular/core';
import { type Observable, map, timer } from 'rxjs';

export type Season = 'summer' | 'winter';

export interface Trail {
  id: number;
  name: string;
  region: string;
  km: number;
  open: boolean;
}

export interface TrailsResponse {
  /** Changes when any trail does: what the list is kept by. */
  version: string;
  trails: Trail[];
}

/** How long the list takes, in milliseconds. The cache does not change that: the API is still asked. */
export const DELAY_MS = 400;

const REGIONS = ['North range', 'East wall', 'Foothills', 'Lowlands'];
const PLACES = ['Larch', 'Granite', 'Heron', 'Cold Spring', 'Mill', 'Raven', 'Copper', 'Juniper'];
const KINDS = ['Saddle', 'Loop', 'Traverse', 'Ridge', 'Steps', 'Meadow'];

const TRAILS = PLACES.flatMap((place, p) =>
  KINDS.map((kind, k) => ({
    id: p * KINDS.length + k + 1,
    name: `${place} ${kind}`,
    region: REGIONS[(p + k) % REGIONS.length]!,
    km: 4 + ((p * 7 + k * 5) % 17),
  })),
);

/**
 * A fake API that lives inside the app, on the server and in the browser:
 * `GET /api/trails?season=summer` is the list.
 */
@Service()
export class DemoBackend implements HttpBackend {
  handle(request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
    const { searchParams } = new URL(request.urlWithParams, 'http://demo.invalid');
    const season: Season = searchParams.get('season') === 'winter' ? 'winter' : 'summer';
    const body: TrailsResponse = {
      version: `${season}-1`,
      trails: TRAILS.map((trail) => ({ ...trail, open: season === 'summer' || trail.km < 12 })),
    };
    return timer(DELAY_MS).pipe(
      map(() => new HttpResponse({ status: 200, url: request.urlWithParams, body })),
    );
  }
}
