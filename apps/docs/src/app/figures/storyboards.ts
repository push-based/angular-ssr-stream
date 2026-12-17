import { Component } from '@angular/core';
import { PageSketch, type SketchPart } from './page-sketch';

interface Moment {
  name: string;
  text: string;
  parts: readonly SketchPart[];
}

interface Lane {
  name: string;
  moments: readonly Moment[];
}

/** The two figures below are the same drawing with other lanes. */
const TEMPLATE = `
  @for (lane of lanes; track lane.name) {
    <div class="lane">
      <!-- Not a heading: the figure can sit anywhere in a page's outline. -->
      <p class="lane-name text-card-title">{{ lane.name }}</p>
      <ol class="moments">
        @for (moment of lane.moments; track moment.name) {
          <li class="moment">
            <span class="moment-name">{{ moment.name }}</span>
            <docs-page-sketch [parts]="moment.parts" />
            <span class="moment-text">{{ moment.text }}</span>
          </li>
        }
      </ol>
    </div>
  }
  <p class="note">{{ note }}</p>
`;

const LIST: SketchPart = { label: 'Movie list', state: 'plain', says: 'stays', large: true };
const HEADER: SketchPart = { label: 'Header', state: 'plain', says: 'stays' };

/**
 * One click on a link, without the platform router and with it. It shows the price as
 * well as the gain: with a fragment the old page stays up until the new one is
 * there, where the browser's own render shows its loading state first.
 */
@Component({
  selector: 'docs-navigation',
  template: TEMPLATE,
  styleUrl: './storyboard.css',
  imports: [PageSketch],
})
export class Navigation {
  protected readonly note =
    'A drawing of the order things happen in, not a measurement of how long they take.';
  protected readonly lanes: readonly Lane[] = [
    {
      name: 'Rendered in the browser',
      moments: [
        {
          name: '1. Click',
          text: 'The router loads the code of the movie page.',
          parts: [HEADER, LIST],
        },
        {
          name: '2. Wait',
          text: 'The new page is there, and asks the API for what it shows.',
          parts: [
            HEADER,
            { label: 'Movie', state: 'loading', says: 'loading' },
            { label: 'Cast', state: 'loading', says: 'loading' },
          ],
        },
        {
          name: '3. Done',
          text: 'The browser has built the page from the answers.',
          parts: [
            HEADER,
            { label: 'Movie', state: 'plain', says: 'built here' },
            { label: 'Cast', state: 'plain', says: 'built here' },
          ],
        },
      ],
    },
    {
      name: 'Platform router',
      moments: [
        {
          name: '1. Click',
          text: 'The router loads the code, and asks the server for the page at the same time.',
          parts: [HEADER, LIST],
        },
        {
          name: '2. Wait',
          text: 'The server renders the movie page, and asks the API itself. The list stays up.',
          parts: [HEADER, LIST],
        },
        {
          name: '3. Done',
          text: 'One answer held the markup and the data. Angular hydrates it.',
          parts: [
            HEADER,
            { label: 'Movie', state: 'hydrated', says: 'hydrated' },
            { label: 'Cast', state: 'hydrated', says: 'hydrated' },
          ],
        },
      ],
    },
  ];
}

const RESPONSE: Moment = {
  name: 'In the browser',
  text: 'The same page either way, and Angular hydrates all of it.',
  parts: [
    { label: 'Header', state: 'hydrated', says: 'hydrated' },
    { label: 'Movie list', state: 'hydrated', says: 'hydrated', large: true },
    { label: 'Your watchlist', state: 'hydrated', says: 'hydrated' },
  ],
};

/** Two requests for one page, with its list kept after the first. */
@Component({
  selector: 'docs-render-cache',
  template: TEMPLATE,
  styleUrl: './storyboard.css',
  imports: [PageSketch],
})
export class RenderCache {
  protected readonly note =
    'A drawing of the idea. The prototype works this way; there is no package yet.';
  protected readonly lanes: readonly Lane[] = [
    {
      name: 'The first request',
      moments: [
        {
          name: 'On the server',
          text: 'Everything is rendered. The list is the same for everyone, so it is kept.',
          parts: [
            { label: 'Header', state: 'server', says: 'rendered' },
            { label: 'Movie list', state: 'stored', says: 'rendered, kept', large: true },
            { label: 'Your watchlist', state: 'server', says: 'rendered' },
          ],
        },
        RESPONSE,
      ],
    },
    {
      name: 'The next request',
      moments: [
        {
          name: 'On the server',
          text: 'The list is written out as it was kept. The rest is rendered.',
          parts: [
            { label: 'Header', state: 'server', says: 'rendered' },
            { label: 'Movie list', state: 'stored', says: 'reused', large: true },
            { label: 'Your watchlist', state: 'server', says: 'rendered' },
          ],
        },
        RESPONSE,
      ],
    },
  ];
}
