import { type HttpBackend, type HttpEvent, HttpResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { type Observable, map, timer } from 'rxjs';

/** Stands in for an API that takes two seconds. Remove it once you have a real one. */
@Injectable({ providedIn: 'root' })
export class SlowApi implements HttpBackend {
  handle(): Observable<HttpEvent<unknown>> {
    return timer(2000).pipe(
      map(() => new HttpResponse({ body: ['Dry after a day in the rain.', 'Order a size up.'] })),
    );
  }
}
