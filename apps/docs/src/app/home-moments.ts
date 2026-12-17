import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SECTION_STATUS, type SectionStatus } from './docs/nav';

interface Moment {
  id: 'streaming' | 'fragments' | 'caching';
  when: string;
  title: string;
  text: string;
  status?: SectionStatus;
}

const MOMENTS: readonly Moment[] = [
  {
    id: 'streaming',
    when: 'The first load',
    title: 'Streaming',
    text: 'Send each part when it is ready.',
    status: SECTION_STATUS['streaming'],
  },
  {
    id: 'fragments',
    when: 'The next click',
    title: 'Fragment navigation',
    text: 'Render only the part that changes.',
    status: SECTION_STATUS['fragments'],
  },
  {
    id: 'caching',
    when: 'The next visitor',
    title: 'Render caching',
    text: 'Reuse the parts that stay the same.',
    status: SECTION_STATUS['caching'],
  },
];

/**
 * The three features, each with a mark of its own: strands that cross on their
 * way into a page, a piece that fits into one, and a stack whose lower layers
 * stay. The marks are symbols, not figures: they have no words in them, and the
 * line under each says what it is. What happens in detail is drawn in the three
 * sections below, which the cards link to.
 *
 * The logo's gradient is what the feature is about, grey is the rest of the page.
 *
 * Each mark plays once, in CSS, so it does in the prerendered page before
 * Angular is there. It ends on the finished mark, which is also what a reader
 * who asked for reduced motion gets. Pointing at a card plays it again.
 */
@Component({
  selector: 'docs-home-moments',
  template: `
    <!-- One gradient for the three, in the coordinates of a mark. -->
    <svg class="defs" aria-hidden="true">
      <linearGradient
        id="moment-brand"
        gradientUnits="userSpaceOnUse"
        x1="56"
        y1="110"
        x2="184"
        y2="30"
      >
        <stop class="stop-a" />
        <stop class="stop-b" offset="1" />
      </linearGradient>
      <linearGradient id="moment-brand-wide" href="#moment-brand" x1="10" x2="214" />
    </svg>
    <ol class="moments">
      @for (moment of moments; track moment.id) {
        <li class="moment" #card (pointerenter)="replay(card)">
          @switch (moment.id) {
            @case ('streaming') {
              <svg class="mark" viewBox="0 0 240 140" aria-hidden="true">
                <g class="slots">
                  <rect x="143" y="28" width="70" height="20" rx="4" />
                  <rect x="143" y="60" width="70" height="20" rx="4" />
                  <rect x="143" y="92" width="70" height="20" rx="4" />
                </g>
                <!--
                  They arrive out of order: top, bottom, then the middle.
                  A strand over another has the panel's colour around it, as in the logo.
                -->
                <g class="strands" stroke="url(#moment-brand-wide)">
                  <path class="first" pathLength="1" d="M-140 70H28C70 70 88 38 128 38H134" />
                  <path class="last gap" pathLength="1" d="M-140 102H28C70 102 88 70 128 70" />
                  <path class="last" pathLength="1" d="M-140 102H28C70 102 88 70 128 70H134" />
                  <path class="second gap" pathLength="1" d="M-140 38H28C76 38 80 102 128 102" />
                  <path class="second" pathLength="1" d="M-140 38H28C76 38 80 102 128 102H134" />
                </g>
                <g fill="url(#moment-brand-wide)">
                  <rect class="part" x="142" y="27" width="72" height="22" rx="5" />
                  <rect class="part part-last" x="142" y="59" width="72" height="22" rx="5" />
                  <rect class="part part-second" x="142" y="91" width="72" height="22" rx="5" />
                </g>
              </svg>
            }
            @case ('fragments') {
              <svg class="mark" viewBox="0 0 240 140" aria-hidden="true">
                <rect class="page" x="56" y="20" width="128" height="100" rx="10" />
                <g class="stays">
                  <rect x="66" y="30" width="108" height="12" rx="4" />
                  <rect x="66" y="50" width="26" height="60" rx="4" />
                </g>
                <g class="slots"><rect x="101" y="51" width="72" height="58" rx="5" /></g>
                <rect class="old" x="100" y="50" width="74" height="60" rx="6" />
                <rect
                  class="new"
                  x="100"
                  y="50"
                  width="74"
                  height="60"
                  rx="6"
                  fill="url(#moment-brand)"
                />
              </svg>
            }
            @case ('caching') {
              <svg class="mark" viewBox="0 0 240 140" aria-hidden="true">
                <g class="layer" fill="url(#moment-brand)" stroke="url(#moment-brand)">
                  <path d="M120 66 178 92 120 118 62 92Z" />
                  <path class="gap" d="M120 44 178 70 120 96 62 70Z" />
                  <path d="M120 44 178 70 120 96 62 70Z" />
                </g>
                <g class="layer top">
                  <path class="gap" d="M120 22 178 48 120 74 62 48Z" />
                  <path class="edge" d="M120 22 178 48 120 74 62 48Z" />
                  <path class="face" d="M120 22 178 48 120 74 62 48Z" />
                </g>
              </svg>
            }
          }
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
        </li>
      }
    </ol>
  `,
  styleUrl: './home-moments.css',
  imports: [RouterLink],
})
export class HomeMoments {
  protected readonly moments = MOMENTS;

  /** Plays a card's mark from the start, unless it is still playing. */
  protected replay(card: HTMLElement): void {
    const animations = card.getAnimations({ subtree: true });
    if (animations.some((animation) => animation.playState === 'running')) return;
    for (const animation of animations) {
      animation.currentTime = 0;
      animation.play();
    }
  }
}
