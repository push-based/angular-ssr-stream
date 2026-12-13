// The page the spike renders. Plain JavaScript compiled by Angular's JIT, so it
// runs in Node and in a browser without a build. Decorators are called as
// functions and inputs are declared in metadata for the same reason; an app
// would use `input()`.
import '@angular/compiler';
import { Component } from '@angular/core';
import { SsrCache } from './ssr-cache.mjs';

export class Badge {
  label = '';
}
Component({
  selector: 'app-badge',
  inputs: ['label'],
  template: `<span class="badge">{{ label }}</span>`,
  styles: `
    .badge {
      border: 1px solid currentColor;
      border-radius: 4px;
      padding: 0 4px;
    }
  `,
})(Badge);

export class Card {
  /** How many have been constructed: what the spike counts to show a render was skipped. */
  static instances = 0;

  item = { id: 0, title: '', featured: false, tags: [], text: '', facts: [] };
  likes = 0;

  constructor() {
    Card.instances++;
  }

  like() {
    this.likes++;
  }
}
Component({
  selector: 'app-card',
  inputs: ['item'],
  imports: [Badge],
  template: `
    <article class="card">
      <header>
        <h3>{{ item.title }}</h3>
        @if (item.featured) {
          <app-badge label="featured" />
        }
      </header>
      <ul class="tags">
        @for (tag of item.tags; track tag) {
          <li><app-badge [label]="tag" /></li>
        }
      </ul>
      <p>{{ item.text }}</p>
      <dl>
        @for (fact of item.facts; track fact.name) {
          <dt>{{ fact.name }}</dt>
          <dd>{{ fact.value }}</dd>
        }
      </dl>
      <button type="button" (click)="like()">Like ({{ likes }})</button>
    </article>
  `,
  styles: `
    .card {
      border: 1px solid #888;
      margin: 8px 0;
      padding: 8px;
    }
  `,
})(Card);

/** Used twice with the same structure, so its hydration data is deduplicated. */
export class Shelf {
  item = null;
  name = '';
}
Component({
  selector: 'app-shelf',
  inputs: ['item', 'name'],
  imports: [Card, SsrCache],
  template: `
    <section class="shelf">
      <h2>{{ name }}</h2>
      <app-card *ssrCache="'shelf:' + item.id" [item]="item" />
    </section>
  `,
})(Shelf);

export function makeItems(count) {
  return Array.from({ length: count }, (_, id) => ({
    id,
    title: `Item ${id}`,
    featured: id % 3 === 0,
    tags: ['a', 'b', 'c', 'd'].slice(0, 1 + (id % 4)),
    text: `Text of item ${id}. `.repeat(4),
    facts: [
      { name: 'Runtime', value: `${90 + (id % 60)} min` },
      { name: 'Year', value: String(1990 + (id % 30)) },
      { name: 'Score', value: String((id * 7) % 100) },
    ],
  }));
}

const template = (cached) => `
  <main>
    <h1>{{ items.length }} items</h1>
    <button type="button" (dblclick)="shown = !shown">Toggle</button>
    <app-shelf name="First" [item]="items[0]" />
    <app-shelf name="Second" [item]="items[1]" />
    @if (shown) {
      <div class="list">
        @for (item of items; track item.id) {
          <app-card ${cached ? `*ssrCache="'list:' + item.id"` : ''} [item]="item" />
        }
      </div>
    }
    <footer>End of {{ items.length }} items</footer>
  </main>
`;

/** The page, with every card in the list behind `*ssrCache`. */
export class App {
  items = makeItems(globalThis.__spikeItems ?? 200);
  shown = true;
}
Component({
  selector: 'app-root',
  imports: [Card, Shelf, SsrCache],
  template: template(true),
})(App);

/** The same page without the directive in the list: what a render costs today. */
export class PlainApp {
  items = makeItems(globalThis.__spikeItems ?? 200);
  shown = true;
}
Component({
  selector: 'app-root',
  imports: [Card, Shelf, SsrCache],
  template: template(false),
})(PlainApp);
