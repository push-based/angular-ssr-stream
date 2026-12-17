import { HttpClient } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { WidgetData } from './backend';

/** Where the browser check navigates to: a page that arrives as a fragment. */
@Component({
  selector: 'app-next-page',
  template: `
    <main data-next>
      <h1>{{ heading() }}</h1>
      <p>Number {{ id() }}, from {{ from() }}.</p>
      @if (widget(); as data) {
        <p>Answered by the {{ data.answeredBy }}.</p>
      }
      <button type="button" (click)="count.set(count() + 1)">Count: {{ count() }}</button>
    </main>
  `,
})
export class NextPage {
  // The router binds these: a path parameter, a query parameter and route data.
  // An id that is not set when the page is first checked is an error.
  readonly id = input.required<string>();
  readonly from = input<string>();
  readonly heading = input<string>();

  protected readonly widget = toSignal(inject(HttpClient).get<WidgetData>('/api/next'));
  protected readonly count = signal(0);
}
