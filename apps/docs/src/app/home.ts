import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DOCS, SECTION_STATUS } from './docs/nav';
import { CodeSample, type Sample } from './figures/code-sample';
import { PageSketch, type SketchPart } from './figures/page-sketch';
import { HomeMoments } from './home-moments';
import { HomeRace } from './home-race';
import { DEMO, FRAGMENTS_DEMO } from './links';

/** The template of a slow part, as in "Making something stream". */
const STREAMING: Sample = {
  file: 'product.html',
  key: ['@defer'],
  code: `<section>
  @defer (on immediate; hydrate when reviews()) {
    <div>
      @if (reviews(); as list) {
        <app-reviews [reviews]="list" />
      } @else {
        <p>Loading the reviews…</p>
      }
    </div>
  }
</section>`,
};

/** The three changes of "Setting it up", without what is around them. */
const FRAGMENTS: Sample = {
  file: 'Three changes to an app that streams',
  key: ['fragmentRoutes', 'fragment-outlet', 'fragments('],
  code: `// app.config.ts: the routes
provideRouter(fragmentRoutes(routes)),

// app.html: the root outlet
<app-header />
<main><fragment-outlet /></main>

// worker.ts: the server entry
fetch: (request, env) =>
  fragments(request) ?? pages.fetch(request, env),`,
};

interface Side {
  name: string;
  text: string;
  parts: readonly SketchPart[];
}

/** The page after a click, built by the browser and rendered by the server. */
const CLICK: readonly Side[] = [
  {
    name: 'Without fragments',
    text: 'The browser asks your API for what the page shows, and builds it.',
    parts: [
      { label: 'Menu', state: 'plain', says: 'stays' },
      { label: 'Blue shoes', state: 'plain', says: 'built here' },
      { label: 'For you', state: 'plain', says: 'built here' },
    ],
  },
  {
    name: 'With fragments',
    text: 'The server asked your API. The browser hydrates what it sent.',
    parts: [
      { label: 'Menu', state: 'plain', says: 'stays' },
      { label: 'Blue shoes', state: 'hydrated', says: 'hydrated' },
      { label: 'For you', state: 'hydrated', says: 'hydrated' },
    ],
  },
];

/** What the server does for the second visitor of a page. */
const VISIT: readonly Side[] = [
  {
    name: 'Without a cache',
    text: 'The second visitor costs the server as much as the first.',
    parts: [
      { label: 'Menu', state: 'server', says: 'rendered' },
      { label: 'Red shoes', state: 'server', says: 'rendered' },
      { label: 'For you', state: 'server', says: 'rendered' },
    ],
  },
  {
    name: 'With a cache',
    text: "Only what is the visitor's own is rendered again.",
    parts: [
      { label: 'Menu', state: 'stored', says: 'reused' },
      { label: 'Red shoes', state: 'stored', says: 'reused' },
      { label: 'For you', state: 'server', says: 'rendered' },
    ],
  },
];

/** What comes with the three, each on a page that says more. */
const KIT: readonly { title: string; text: string; link: string; fragment?: string }[] = [
  {
    title: 'Usable while it loads',
    text: 'Angular hydrates the page while the response is still open, so its links and buttons work before the slow parts are there.',
    link: '/docs/streaming/overview',
    fragment: 'what-changes-for-the-reader',
  },
  {
    title: 'Parts in any order',
    text: 'A fast part does not wait for a slow one above it. Each is sent, and hydrated, when its own data is there.',
    link: '/docs/concepts/why-stream-out-of-order',
  },
  {
    title: 'No second request',
    text: 'A part comes with the API responses it was made from, so the browser does not ask for them again.',
    link: '/docs/concepts/walkthrough',
  },
  {
    title: 'Early clicks count',
    text: "With Angular's event replay on, a click made before Angular has started is kept, and runs once it has.",
    link: '/docs/concepts/internals',
    fragment: 'event-replay',
  },
  {
    title: 'On your server',
    text: 'It works with an Angular CLI app and @angular/ssr, with Node and its frameworks, and on edge and serverless platforms.',
    link: '/docs/getting-started/installation',
  },
  {
    title: 'Web Vitals',
    text: 'Which of them streaming changes, how to keep the layout from moving as parts arrive, and how to measure it.',
    link: '/docs/guides/production',
    fragment: 'web-vitals',
  },
];

/**
 * The home page. It says what the project is, a toolkit for fast server-rendered
 * Angular apps, and how it gets there: it works on the parts of a page where
 * Angular works on the whole, at three moments. The first screen says both and
 * shows the three next to each other, each with its mark; then each has a section with the same
 * order: what gets faster, the difference drawn, and what it takes (the code, or
 * for caching, which cannot be installed, what was measured). The smaller things
 * the packages do for speed follow, and it ends on the choice every reader
 * makes, where the app runs.
 *
 * How each of them works is in the docs, which a section links to. The contents
 * are in the sidebar and the footer, not here as well.
 */
@Component({
  selector: 'docs-home',
  template: `
    <header class="home-hero">
      <p class="text-subtitle eyebrow">
        Out-of-order streaming, fragments and a server render cache for Angular
      </p>
      <h1 class="text-hero-title">The performance toolkit for Angular SSR</h1>
      <p class="text-lead lede">
        NgStream is built to make a server-rendered Angular app as fast as possible: on the first
        load, on the next click and for the next visitor. Angular works in whole pages; the toolkit
        works in parts.
      </p>
      <p class="home-actions">
        <a class="pb-btn pb-btn-lg pb-btn-primary" routerLink="/docs/getting-started/installation"
          >Get started</a
        >
        <a class="pb-btn pb-btn-lg pb-btn-ghost" [href]="demo">Open the live demo</a>
      </p>
      <docs-home-moments />
    </header>

    <section class="home-section" id="streaming" aria-labelledby="home-streaming">
      <p class="text-subtitle eyebrow">The first load</p>
      <h2 class="text-section-title" id="home-streaming">
        Out-of-order streaming: nothing waits for the slowest request
      </h2>
      <p class="home-text">
        A page sent whole is blank until its last request has answered. Streamed, everything that
        waits for no data goes out at once, and the browser starts hydrating it. Each slow part
        follows in the same response when its data is there, whatever its place on the page. A slow
        request takes as long as before, but nothing else waits for it.
      </p>
      <div class="home-pair">
        <docs-home-race />
        <docs-code [sample]="streaming" />
      </div>
      <p class="home-facts">
        The first byte and the first paint no longer depend on your slowest API. A slow part is a
        <code>&#64;defer</code> block with a <code>hydrate</code> trigger. Besides that, an app
        needs two providers and a server entry. Works with Angular 19.2 to 22; there is no npm
        release yet.
      </p>
      <ul class="home-links">
        <li><a routerLink="/docs/streaming/overview">How streaming works</a></li>
        <li><a routerLink="/docs/guides/making-something-stream">Making something stream</a></li>
        <li><a [href]="demo">The streaming demo</a></li>
      </ul>
    </section>

    <section class="home-section" id="fragments" aria-labelledby="home-fragments">
      <p class="text-subtitle eyebrow">
        The next click
        @if (status['fragments']; as label) {
          <span class="status">{{ label }}</span>
        }
      </p>
      <h2 class="text-section-title" id="home-fragments">
        Fragment navigation: the next page arrives rendered
      </h2>
      <p class="home-text">
        After the first page an Angular app leaves the server behind, and the browser does the work:
        it asks your API and builds each page itself. With fragments, the server renders the
        component the router is about to show, and nothing around it. It arrives with its data, and
        Angular hydrates it in place.
      </p>
      <div class="home-pair">
        <div class="compare">
          @for (side of click; track side.name) {
            <div class="compare-side">
              <p class="compare-name">{{ side.name }}</p>
              <docs-page-sketch [parts]="side.parts" />
              <p>{{ side.text }}</p>
            </div>
          }
        </div>
        <docs-code [sample]="fragments" />
      </div>
      <p class="home-facts">
        A fragment is sent whole for now, not streamed, so the old page stays up until the new one
        is complete. Needs Angular 21.2.13 or later, or 22.
      </p>
      <ul class="home-links">
        <li><a routerLink="/docs/fragments/overview">What a fragment saves, and costs</a></li>
        <li><a routerLink="/docs/fragments/setup">Setting it up</a></li>
        <li><a [href]="fragmentsDemo">The fragments demo</a></li>
      </ul>
    </section>

    <section class="home-section" id="caching" aria-labelledby="home-caching">
      <p class="text-subtitle eyebrow">
        The next visitor
        @if (status['caching']; as label) {
          <span class="status">{{ label }}</span>
        }
      </p>
      <h2 class="text-section-title" id="home-caching">
        Server render cache: shared parts are rendered once
      </h2>
      <p class="home-text">
        A page that is the same for everyone can be cached whole. Most pages are not quite that: one
        part is the visitor's own, so the server renders all of it for each of them. The server
        render cache keeps the parts they share, with what hydration needs, and renders the rest.
      </p>
      <div class="home-pair">
        <div class="compare">
          @for (side of visit; track side.name) {
            <div class="compare-side">
              <p class="compare-name">{{ side.name }}</p>
              <docs-page-sketch [parts]="side.parts" />
              <p>{{ side.text }}</p>
            </div>
          }
        </div>
        <table class="measured">
          <caption>
            Measured with the prototype, on a list of movies
          </caption>
          <thead>
            <tr>
              <th scope="col">What is kept</th>
              <th scope="col">Requests per second</th>
              <th scope="col">Last byte</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Nothing</th>
              <td>111</td>
              <td>85 ms</td>
            </tr>
            <tr>
              <th scope="row">The list's HTML</th>
              <td>170</td>
              <td>79 ms</td>
            </tr>
            <tr>
              <th scope="row">Its HTML and the route's data</th>
              <td>176</td>
              <td>8 ms</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="home-facts">
        There is nothing to install yet. The numbers are one laptop's, for one page; the last byte
        is with an API that takes 70 ms.
      </p>
      <ul class="home-links">
        <li><a routerLink="/docs/caching/overview">What it is for, and where it stands</a></li>
        <li><a routerLink="/docs/caching/design">Design and measurements</a></li>
      </ul>
    </section>

    <section class="home-section" aria-labelledby="home-kit">
      <h2 class="text-section-title" id="home-kit">Also in the toolkit</h2>
      <ul class="kit">
        @for (item of kit; track item.title) {
          <li>
            <h3 class="text-card-title">
              <a [routerLink]="item.link" [fragment]="item.fragment">{{ item.title }}</a>
            </h3>
            <p>{{ item.text }}</p>
          </li>
        }
      </ul>
    </section>

    <!-- The one choice every reader makes: where the app runs. -->
    @for (section of runtimes; track section.id) {
      <section class="home-section" [attr.aria-labelledby]="'home-' + section.id">
        <h2 class="text-section-title" [id]="'home-' + section.id">Start with your server</h2>
        <p class="home-text">
          Streaming comes first, and fragments go on top of it. Pick where your app runs: each has
          one page with the whole setup, from the app config to running it.
        </p>
        @for (group of section.groups; track $index) {
          <h3 class="home-group text-subtitle">{{ group.title }}</h3>
          <ul class="tiles">
            @for (page of group.pages; track page.slug) {
              <li>
                <a class="tile" [routerLink]="['/docs', page.dir, page.slug]">
                  {{ page.title }}
                  <span>{{
                    page.runtime?.adapter ? page.runtime?.adapter + ' adapter' : 'core only'
                  }}</span>
                </a>
              </li>
            }
          </ul>
        }
      </section>
    }
  `,
  host: { class: 'home' },
  imports: [CodeSample, HomeMoments, HomeRace, PageSketch, RouterLink],
})
export class Home {
  protected readonly demo = DEMO;
  protected readonly fragmentsDemo = FRAGMENTS_DEMO;
  protected readonly status = SECTION_STATUS;
  protected readonly streaming = STREAMING;
  protected readonly fragments = FRAGMENTS;
  protected readonly click = CLICK;
  protected readonly visit = VISIT;
  protected readonly kit = KIT;

  /** The sections whose pages are alternatives: shown as a choice, group by group. */
  protected readonly runtimes = DOCS.filter((section) => section.alternatives);
}
