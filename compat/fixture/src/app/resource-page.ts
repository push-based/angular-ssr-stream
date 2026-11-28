import { httpResource } from '@angular/common/http';
import { Component, afterNextRender, signal } from '@angular/core';
import type { WidgetData } from './backend';

/**
 * The page again, with the widget's data loaded by `httpResource()`. A
 * resource holds a pending task while it loads, which the renderer has to
 * follow like a request, not wait for before the shell.
 */
@Component({
  selector: 'app-resource-page',
  template: `
    <main>
      <h1>Compatibility fixture, with a resource</h1>
      <p data-shell>Sent at once.</p>
      <section>
        @defer (on immediate; hydrate when widget.hasValue()) {
          <div>
            @if (widget.value(); as data) {
              <div data-widget [attr.data-hydrated]="hydrated()">
                <p>Answered by the {{ data.answeredBy }}.</p>
                <p>Count: {{ count() }}</p>
                <button type="button" (click)="count.set(count() + 1)">Add one</button>
              </div>
            } @else {
              <p data-placeholder>Loading…</p>
            }
          </div>
        }
      </section>
    </main>
  `,
})
export class ResourcePage {
  protected readonly widget = httpResource<WidgetData>(() => '/api/widget');
  protected readonly hydrated = signal(false);
  protected readonly count = signal(0);

  constructor() {
    afterNextRender(() => this.hydrated.set(true));
  }
}
