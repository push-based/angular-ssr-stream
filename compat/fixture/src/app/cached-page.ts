import { HttpClient } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SsrCache } from '@push-based/ngstream-ssr-cache';
import type { WidgetData } from './backend';

/** A part inside a part: kept by itself, and with the one around it. */
@Component({
  selector: 'app-inner-part',
  template: `<em>{{ text() }}</em
    >{{ empty }}{{ text() }}`,
})
export class InnerPart {
  readonly text = input.required<string>();
  protected readonly empty = '';
}

/**
 * A part with what hydration has to find its way through: a host with bindings
 * and a listener of its own, control flow, and a button. Nothing else on the
 * page listens for a click.
 */
@Component({
  selector: 'app-part',
  imports: [InnerPart, SsrCache],
  host: { '[class.is-wide]': 'items().length > 2', '[title]': "'a > b ' + name()" },
  template: `
    <h2>{{ name() }}</h2>
    @if (items().length > 0) {
      <ul>
        @for (item of items(); track item) {
          <li><app-inner-part *ssrCache="item" [text]="item" /></li>
        }
      </ul>
    }
    <button type="button" (click)="count.set(count() + 1)">Count: {{ count() }}</button>
  `,
})
export class Part {
  readonly name = input.required<string>();
  readonly items = input.required<readonly string[]>();
  protected readonly count = signal(0);
}

/** Two parts that are the same for everyone: one in the shell, one that comes with its data. */
@Component({
  selector: 'app-cached-page',
  imports: [Part, SsrCache],
  template: `
    <main>
      <h1>Server render cache</h1>
      <section data-part="shell">
        <app-part *ssrCache="'shell'" name="shell" [items]="items" />
      </section>
      <section data-part="chunk">
        <div>
          @defer (on immediate; hydrate when widget()) {
            <app-part
              *ssrCache="widget()?.answeredBy"
              [name]="'from the ' + widget()?.answeredBy"
              [items]="items"
            />
          }
        </div>
      </section>
    </main>
  `,
})
export class CachedPage {
  protected readonly items = ['one', 'two', 'three'];
  protected readonly widget = toSignal(inject(HttpClient).get<WidgetData>('/api/cached'));
}

let renders = 0;

/** Not the same twice, and its key does not say so. */
@Component({ selector: 'app-leak', template: `Render {{ n }}` })
export class Leak {
  protected readonly n = ++renders;
}

@Component({
  selector: 'app-leak-page',
  imports: [Leak, SsrCache],
  template: `<app-leak *ssrCache="'leak'" />`,
})
export class LeakPage {}
