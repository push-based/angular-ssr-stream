// The components the spike renders. Plain JavaScript compiled by Angular's JIT,
// so it runs in Node and in a browser without a build. Decorators are called as
// functions and inputs are declared in metadata for the same reason; an app
// would use `input()`.
import '@angular/compiler';
import { DOCUMENT, NgOptimizedImage, NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, Renderer2, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';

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
  item = { id: 0, title: '', featured: false, tags: [], text: '', facts: [] };
  likes = 0;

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

/**
 * The fragment: the piece a request wants on its own. A heading, a list of
 * cards with control flow, nested components, a listener and its own styles.
 */
export class Widget {
  count = globalThis.__spikeWidgetItems ?? 20;
  title = 'Recommended';
  items = [];
  shown = true;

  ngOnInit() {
    this.items = makeItems(this.count);
  }
}
Component({
  selector: 'app-widget',
  inputs: ['count', 'title'],
  imports: [Card],
  template: `
    <section class="widget">
      <h2>{{ title }} ({{ items.length }})</h2>
      <button type="button" (dblclick)="shown = !shown">Toggle</button>
      @if (shown) {
        <div class="list">
          @for (item of items; track item.id) {
            <app-card [item]="item" />
          }
        </div>
      }
    </section>
  `,
  styles: `
    .widget {
      padding: 8px;
    }
  `,
})(Widget);

const links = (count, prefix) =>
  Array.from({ length: count }, (_, id) => ({
    id,
    href: `/${prefix}/${id}`,
    label: `${prefix} ${id}`,
  }));

/**
 * Everything around the fragment: a header with navigation, a sidebar and a
 * footer. About as many nodes as the widget with 20 cards, so "render the
 * whole page" costs about twice "render the widget".
 */
export class Chrome {
  nav = links(globalThis.__spikeChromeLinks ?? 60, 'section');
  side = links(globalThis.__spikeChromeLinks ?? 60, 'topic');
  year = 2026;
}
Component({
  selector: 'app-chrome',
  imports: [Badge],
  template: `
    <header class="top">
      <a href="/" class="brand">Spike</a>
      <nav>
        <ul>
          @for (link of nav; track link.id) {
            <li>
              <a [attr.href]="link.href" (click)="(0)">{{ link.label }}</a>
              @if (link.id % 5 === 0) {
                <app-badge label="new" />
              }
            </li>
          }
        </ul>
      </nav>
    </header>
    <aside>
      <ul>
        @for (link of side; track link.id) {
          <li>
            <a [attr.href]="link.href">{{ link.label }}</a>
          </li>
        }
      </ul>
    </aside>
    <main><ng-content /></main>
    <footer>
      <p>&copy; {{ year }} Spike</p>
    </footer>
  `,
  styles: `
    .top {
      display: flex;
    }
  `,
})(Chrome);

/** The whole page: the chrome with the widget inside it. */
export class Page {}
Component({
  selector: 'app-root',
  imports: [Chrome, Widget],
  template: `<app-chrome><app-widget /></app-chrome>`,
})(Page);

/** Takes projected content in two slots. */
export class Panel {}
Component({
  selector: 'app-panel',
  template: `
    <div class="panel">
      <div class="panel-title"><ng-content select="[title]" /></div>
      <ng-content />
    </div>
  `,
})(Panel);

/**
 * The template features the other components do not use, in one place, so the
 * DOM surface can be read for more than lists: class, style, attribute and
 * property bindings, `[innerHTML]`, `<ng-container>`, a template outlet,
 * projection into slots, `@switch`, `@defer` with a hydrate trigger, listeners
 * on `window` and `document`, the title and meta services, an optimized image,
 * `Renderer2` used directly and the document read by hand.
 */
export class KitchenSink {
  title = inject(Title);
  meta = inject(Meta);
  doc = inject(DOCUMENT);
  renderer = inject(Renderer2);
  element = inject(ElementRef);
  active = true;
  width = 120;
  mode = 'b';
  html = '<b>bold</b> and <i>italic</i> <script>alert(1)</script>';
  language = '';

  ngOnInit() {
    this.title.setTitle('Kitchen sink');
    this.meta.updateTag({ name: 'description', content: 'Everything at once' });
    this.language = this.doc.documentElement.getAttribute('lang') ?? 'none';
    this.renderer.addClass(this.element.nativeElement, 'made-by-renderer');
    this.renderer.setStyle(this.element.nativeElement, 'display', 'block');
  }
}
Component({
  selector: 'app-kitchen-sink',
  imports: [Badge, NgOptimizedImage, NgTemplateOutlet, Panel],
  host: {
    '[class.sink]': 'true',
    '[attr.data-mode]': 'mode',
    '(window:resize)': '(0)',
    '(document:keydown.escape)': '(0)',
  },
  template: `
    <p [class.active]="active" [class]="'mode-' + mode" [style.width.px]="width" [style]="{ color: 'red' }">
      classes and styles
    </p>
    <input [value]="mode" [disabled]="active" [id]="'field-' + mode" [attr.aria-label]="mode" />
    <div [innerHTML]="html"></div>
    <ng-container>
      <span>in a container</span>
    </ng-container>
    <ng-template #row let-label>
      <em>{{ label }}</em>
    </ng-template>
    <ng-container *ngTemplateOutlet="row; context: { $implicit: 'from an outlet' }" />
    <app-panel>
      <strong title>Projected title</strong>
      <app-badge label="projected" />
    </app-panel>
    @switch (mode) {
      @case ('a') {
        <span>a</span>
      }
      @case ('b') {
        <span>b</span>
      }
    }
    <div class="deferred">
      @defer (on immediate; hydrate on interaction) {
        <app-badge label="deferred" />
      } @placeholder {
        <span>placeholder</span>
      }
    </div>
    <img ngSrc="/poster.jpg" width="200" height="300" priority alt="Poster" />
    <p>lang: {{ language }}</p>
  `,
})(KitchenSink);

/** The page again, with the kitchen sink beside the widget. */
export class KitchenPage {}
Component({
  selector: 'app-root',
  imports: [Chrome, KitchenSink, Widget],
  template: `<app-chrome><app-kitchen-sink /><app-widget /></app-chrome>`,
})(KitchenPage);
