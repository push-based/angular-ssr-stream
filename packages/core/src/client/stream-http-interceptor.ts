import type { HttpInterceptorFn } from '@angular/common/http';
import { NgZone, PendingTasks, inject } from '@angular/core';
import { Observable, finalize, switchMap } from 'rxjs';
import { SERVER_REQUEST_TRACKER } from '../shared/server-request-tracker';
import { streamRequestKey } from '../shared/stream-protocol';
import { STREAM_HYDRATION_CLIENT } from './stream-hydration-client';

/**
 * On the server, reports each request to the streaming renderer. In the
 * browser, parks a request the server is already making until its response
 * has arrived on the stream, then lets it through to the transfer cache.
 */
export const streamHttpInterceptor: HttpInterceptorFn = (req, next) => {
  const key = streamRequestKey(req.method, req.urlWithParams);
  const tracker = inject(SERVER_REQUEST_TRACKER, { optional: true });
  if (tracker !== null) {
    return outsideAngular(inject(NgZone), () => next(req).pipe(finalize(tracker.track(key))));
  }

  const client = inject(STREAM_HYDRATION_CLIENT);
  const pendingTasks = inject(PendingTasks);
  const send = () => client.counted(pendingTasks, () => next(req));
  const released = client.released(key);
  return released === null ? send() : released.pipe(switchMap(send));
};

/**
 * Subscribes outside the Angular zone, and hands every event back inside it.
 *
 * With Zone.js, a request in flight is a pending zone task, and the zone isn't
 * stable until it ends, so `whenStable()` would wait for the data and the
 * shell with it. The tracker is what follows requests during a streamed
 * render; outside the zone they stop counting, and change detection still runs
 * when their data arrives. Without Zone.js, `NgZone` runs both straight away.
 */
function outsideAngular<T>(zone: NgZone, request: () => Observable<T>): Observable<T> {
  return new Observable<T>((subscriber) => {
    const subscription = zone.runOutsideAngular(() =>
      request().subscribe({
        next: (value) => zone.run(() => subscriber.next(value)),
        error: (error: unknown) => zone.run(() => subscriber.error(error)),
        complete: () => zone.run(() => subscriber.complete()),
      }),
    );
    return () => subscription.unsubscribe();
  });
}
