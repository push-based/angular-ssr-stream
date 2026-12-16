import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SECTION_STATUS, type SectionStatus } from './docs/nav';

/** What a part of the page is at one time: the words in the picture, and the colour that repeats them. */
interface Face {
  label: string;
  says: string;
  state: 'plain' | 'loading' | 'server' | 'hydrated' | 'stored';
  /** When it replaces the one before it (`home-moments.css`); the first is there from the start. */
  at?: 'a' | 'b' | 'c' | 'd' | 'e' | 'f';
}

interface Moment {
  id: string;
  when: string;
  title: string;
  text: string;
  status?: SectionStatus;
  /** The line above the page: whose it is, or its address. */
  bar: readonly Pick<Face, 'says' | 'at'>[];
  parts: readonly (readonly Face[])[];
}

/** One made-up shop page, the same three parts in each moment. */
const MOMENTS: readonly Moment[] = [
  {
    id: 'streaming',
    when: 'The first load',
    title: 'Streaming',
    text: 'Send each part when it is ready.',
    status: SECTION_STATUS['streaming'],
    bar: [{ says: '/shoes/red' }],
    parts: [
      [
        { label: 'Menu', says: 'HTML', state: 'server' },
        { label: 'Menu', says: 'hydrated', state: 'hydrated', at: 'a' },
      ],
      [
        { label: 'Red shoes', says: 'HTML', state: 'server' },
        { label: 'Red shoes', says: 'hydrated', state: 'hydrated', at: 'a' },
      ],
      [
        { label: 'For you', says: 'loading', state: 'loading' },
        { label: 'For you', says: 'HTML', state: 'server', at: 'b' },
        { label: 'For you', says: 'hydrated', state: 'hydrated', at: 'c' },
      ],
    ],
  },
  {
    id: 'fragments',
    when: 'The next click',
    title: 'Fragment navigation',
    text: 'Render only the part that changes.',
    status: SECTION_STATUS['fragments'],
    bar: [{ says: '/shoes/red' }, { says: '/shoes/blue', at: 'd' }],
    parts: [
      [{ label: 'Menu', says: 'stays', state: 'plain' }],
      [
        { label: 'Red shoes', says: 'on screen', state: 'plain' },
        { label: 'Blue shoes', says: 'HTML', state: 'server', at: 'd' },
        { label: 'Blue shoes', says: 'hydrated', state: 'hydrated', at: 'e' },
      ],
      [
        { label: 'For you', says: 'on screen', state: 'plain' },
        { label: 'For you', says: 'HTML', state: 'server', at: 'd' },
        { label: 'For you', says: 'hydrated', state: 'hydrated', at: 'e' },
      ],
    ],
  },
  {
    id: 'caching',
    when: 'The next visitor',
    title: 'Render caching',
    text: 'Reuse the parts that stay the same.',
    status: SECTION_STATUS['caching'],
    bar: [{ says: '/shoes/red, visitor 1' }, { says: '/shoes/red, visitor 2', at: 'f' }],
    parts: [
      [
        { label: 'Menu', says: 'rendered', state: 'server' },
        { label: 'Menu', says: 'reused', state: 'stored', at: 'f' },
      ],
      [
        { label: 'Red shoes', says: 'rendered', state: 'server' },
        { label: 'Red shoes', says: 'reused', state: 'stored', at: 'f' },
      ],
      [
        { label: 'For you', says: 'rendered', state: 'server' },
        { label: 'For you', says: 'rendered', state: 'server', at: 'f' },
      ],
    ],
  },
];

/**
 * The home page's first drawing: one page at the three moments the project is
 * about, next to each other, each with the parts it deals with changing. It is
 * also the way to the three sections below it.
 *
 * A drawing of what happens, in turn from left to right; it has no clock, and
 * nothing in it is a measurement. It is all CSS, so it plays in the prerendered
 * page before Angular is there. It loops, so it can be paused; a reader who
 * asked for reduced motion gets each page at the time that says most.
 */
@Component({
  selector: 'docs-home-moments',
  template: `
    <ol class="moments" [class.moments--paused]="paused()">
      @for (moment of moments; track moment.id) {
        <li class="moment" [class]="'moment--' + moment.id">
          <p class="when text-subtitle">
            {{ moment.when }}
            @if (moment.status; as status) {
              <span class="status">{{ status }}</span>
            }
          </p>
          <p class="title text-title">
            <a routerLink="/" [fragment]="moment.id">{{ moment.title }}</a>
          </p>
          <p class="text">{{ moment.text }}</p>
          <!-- The line above says what the picture shows. -->
          <div class="page" aria-hidden="true">
            <div class="bar">
              @for (line of moment.bar; track line.says) {
                <span class="address" [class]="line.at ? 'at at-' + line.at : ''">{{
                  line.says
                }}</span>
              }
            </div>
            @for (faces of moment.parts; track $index) {
              <div class="part">
                @for (face of faces; track $index) {
                  <span
                    class="face"
                    [class]="'face--' + face.state + (face.at ? ' at at-' + face.at : '')"
                    >{{ face.label }}<small>{{ face.says }}</small></span
                  >
                }
              </div>
            }
          </div>
        </li>
      }
    </ol>
    <p class="note">
      <span>One page, at three moments. A drawing, not a measurement.</span>
      <button type="button" class="toggle pb-btn pb-btn-ghost" (click)="paused.set(!paused())">
        {{ paused() ? 'Play' : 'Pause' }}<span class="visually-hidden"> the animation</span>
      </button>
    </p>
  `,
  styleUrl: './home-moments.css',
  imports: [RouterLink],
})
export class HomeMoments {
  protected readonly moments = MOMENTS;
  protected readonly paused = signal(false);
}
