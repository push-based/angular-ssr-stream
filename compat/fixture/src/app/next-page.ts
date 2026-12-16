import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { WidgetData } from './backend';

/** Where the browser check navigates to: a page that arrives as a fragment. */
@Component({
  selector: 'app-next-page',
  template: `
    <main data-next>
      <h1>The next page</h1>
      @if (widget(); as data) {
        <p>Answered by the {{ data.answeredBy }}.</p>
      }
      <button type="button" (click)="count.set(count() + 1)">Count: {{ count() }}</button>
    </main>
  `,
})
export class NextPage {
  protected readonly widget = toSignal(inject(HttpClient).get<WidgetData>('/api/next'));
  protected readonly count = signal(0);
}
