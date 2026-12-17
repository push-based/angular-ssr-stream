import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DOCS, type DocSection, entryOf } from './docs/nav';

interface Moment {
  /** Of its area in `DOCS`, which has its status and is where the card leads. */
  id: 'streaming' | 'platform-router' | 'caching';
  when: string;
  title: string;
  text: string;
}

const MOMENTS: readonly Moment[] = [
  {
    id: 'streaming',
    when: 'The first load',
    title: 'Out-of-order streaming',
    text: 'Send each part when it is ready.',
  },
  {
    id: 'platform-router',
    when: 'The next click',
    title: 'Platform router',
    text: 'Render only the part that changes.',
  },
  {
    id: 'caching',
    when: 'The next visitor',
    title: 'Server render cache',
    text: 'Reuse the parts that stay the same.',
  },
];

/**
 * The three features, each with a mark of its own: strands that cross on their
 * way into a page, a click that one strand answers, and a component tree
 * with a branch that is reused. The marks are symbols, not figures: they have no words in them, and the
 * line under each says what it is. What happens in detail is drawn in the three
 * areas of the docs, which the cards link to.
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
      <linearGradient id="moment-brand-tree" href="#moment-brand" x1="104" x2="206" />
    </svg>
    <ol class="moments">
      @for (moment of moments; track moment.id) {
        <li class="moment" #card (pointerenter)="replay(card)">
          @switch (moment.id) {
            @case ('streaming') {
              <svg class="mark" viewBox="0 0 240 140" aria-hidden="true">
                <!--
                  Three states, as in a streamed page: the empty grid, which comes first and
                  whole; a part's HTML in its place; and the part hydrated, in full colour.
                  The parts come out of order: top, bottom, then the middle.
                -->
                <g class="slots slots--stream">
                  <rect x="143" y="28" width="70" height="20" rx="4" />
                  <rect x="143" y="60" width="70" height="20" rx="4" />
                  <rect x="143" y="92" width="70" height="20" rx="4" />
                </g>
                <!-- A strand over another has the panel's colour around it, as in the logo. -->
                <g class="strands">
                  <g class="first">
                    <path class="track" pathLength="1" d="M-140 70H28C70 70 88 38 128 38H134" />
                    <path class="sent" pathLength="1" d="M-140 70H28C70 70 88 38 128 38H134" />
                  </g>
                  <g class="last">
                    <path class="gap" pathLength="1" d="M-140 102H28C70 102 88 70 128 70" />
                    <path class="track" pathLength="1" d="M-140 102H28C70 102 88 70 128 70H134" />
                    <path class="sent" pathLength="1" d="M-140 102H28C70 102 88 70 128 70H134" />
                  </g>
                  <g class="second">
                    <path class="gap" pathLength="1" d="M-140 38H28C76 38 80 102 128 102" />
                    <path class="track" pathLength="1" d="M-140 38H28C76 38 80 102 128 102H134" />
                    <path class="sent" pathLength="1" d="M-140 38H28C76 38 80 102 128 102H134" />
                  </g>
                </g>
                <g class="part first">
                  <g class="html">
                    <rect class="outline" x="143" y="28" width="70" height="20" rx="4" />
                    <rect x="151" y="36" width="34" height="4" rx="2" />
                    <rect x="191" y="36" width="14" height="4" rx="2" />
                  </g>
                  <rect class="ripple" x="142" y="27" width="72" height="22" rx="5" />
                  <rect class="live" x="142" y="27" width="72" height="22" rx="5" />
                </g>
                <g class="part last">
                  <g class="html">
                    <rect class="outline" x="143" y="60" width="70" height="20" rx="4" />
                    <rect x="151" y="68" width="34" height="4" rx="2" />
                    <rect x="191" y="68" width="14" height="4" rx="2" />
                  </g>
                  <rect class="ripple" x="142" y="59" width="72" height="22" rx="5" />
                  <rect class="live" x="142" y="59" width="72" height="22" rx="5" />
                </g>
                <g class="part second">
                  <g class="html">
                    <rect class="outline" x="143" y="92" width="70" height="20" rx="4" />
                    <rect x="151" y="100" width="34" height="4" rx="2" />
                    <rect x="191" y="100" width="14" height="4" rx="2" />
                  </g>
                  <rect class="ripple" x="142" y="91" width="72" height="22" rx="5" />
                  <rect class="live" x="142" y="91" width="72" height="22" rx="5" />
                </g>
              </svg>
            }
            @case ('platform-router') {
              <svg class="mark" viewBox="0 0 240 140" aria-hidden="true">
                <!--
                  One click, from a list to one of its items. The browser asks the server, the
                  answer comes back the same way, and only what is under the header changes: from
                  the old page, which stays until then, to the new one's HTML, to that hydrated.
                -->
                <g class="strands click">
                  <path class="ask" pathLength="1" d="M92 80C48 80 54 44 10 44H-140" />
                  <path class="sent" pathLength="1" d="M-140 44H10C54 44 48 80 92 80" />
                </g>
                <rect class="page" x="100" y="18" width="114" height="104" rx="10" />
                <g class="stays">
                  <rect x="110" y="28" width="26" height="10" rx="4" />
                  <rect x="164" y="28" width="17" height="10" rx="4" />
                  <rect x="187" y="28" width="17" height="10" rx="4" />
                </g>
                <g class="old click">
                  <rect x="110" y="48" width="27" height="64" rx="5" />
                  <rect class="pressed" x="143.5" y="48" width="27" height="64" rx="5" />
                  <rect x="177" y="48" width="27" height="64" rx="5" />
                </g>
                <g class="part click">
                  <g class="html">
                    <rect class="outline" x="111" y="49" width="92" height="62" rx="5" />
                    <rect x="119" y="57" width="32" height="46" rx="3" />
                    <rect x="159" y="61" width="36" height="5" rx="2.5" />
                    <rect x="159" y="73" width="36" height="5" rx="2.5" />
                    <rect x="159" y="85" width="22" height="5" rx="2.5" />
                  </g>
                  <rect class="ripple" x="110" y="48" width="94" height="64" rx="6" />
                  <rect class="live" x="110" y="48" width="94" height="64" rx="6" />
                </g>
                <circle class="tap" cx="157" cy="82" r="9" />
                <path class="pointer" d="M157 82v17l4.4-4 3 6.6 3.6-1.6-3-6.5h6Z" />
              </svg>
            }
            @case ('caching') {
              <svg class="mark" viewBox="0 0 240 140" aria-hidden="true">
                <!--
                  A component tree, rendered for two visitors. A shape that goes down a branch is
                  an input. The first visitor's is rendered level by level, and two branches are
                  kept, in colour. For the second, the upper one gets the input it was kept with,
                  and is reused whole. The lower one gets another, and is rendered again. What is
                  above them has no cache, and is rendered each time.
                -->
                <g class="tree tree--empty">
                  <path d="M70 70C92 70 86 37 108 37" />
                  <path d="M70 70C92 70 86 103 108 103" />
                  <path d="M146 37C164 37 160 24 178 24" />
                  <path d="M146 37C164 37 160 50 178 50" />
                  <path d="M146 103C164 103 160 90 178 90" />
                  <path d="M146 103C164 103 160 116 178 116" />
                </g>
                <g class="slots">
                  <rect x="40" y="59" width="24" height="22" rx="3" />
                  <rect x="114" y="27" width="26" height="20" rx="3" />
                  <rect x="114" y="93" width="26" height="20" rx="3" />
                  <rect x="184" y="16" width="28" height="16" rx="2" />
                  <rect x="184" y="42" width="28" height="16" rx="2" />
                  <rect x="184" y="82" width="28" height="16" rx="2" />
                  <rect x="184" y="108" width="28" height="16" rx="2" />
                </g>
                <g class="tree visit">
                  <g class="level root">
                    <path d="M-140 70H34" />
                    <rect x="38" y="57" width="28" height="26" rx="5" />
                  </g>
                  <g class="level inputs">
                    <path d="M70 70C92 70 86 37 108 37" />
                    <path d="M70 70C92 70 86 103 108 103" />
                  </g>
                  <g class="level branch">
                    <rect x="112" y="25" width="30" height="24" rx="5" />
                    <rect x="112" y="91" width="30" height="24" rx="5" />
                    <circle class="input" cx="127" cy="37" r="5" />
                    <circle class="input" cx="127" cy="103" r="5" />
                  </g>
                  <g class="level leaves">
                    <path d="M146 37C164 37 160 24 178 24" />
                    <path d="M146 37C164 37 160 50 178 50" />
                    <path d="M146 103C164 103 160 90 178 90" />
                    <path d="M146 103C164 103 160 116 178 116" />
                    <rect x="182" y="14" width="32" height="20" rx="4" />
                    <rect x="182" y="40" width="32" height="20" rx="4" />
                    <rect x="182" y="80" width="32" height="20" rx="4" />
                    <rect x="182" y="106" width="32" height="20" rx="4" />
                  </g>
                </g>
                <g class="tree visit visit--second">
                  <g class="level root">
                    <path d="M-140 70H34" />
                    <rect x="38" y="57" width="28" height="26" rx="5" />
                  </g>
                  <g class="level inputs">
                    <path d="M70 70C92 70 86 37 108 37" />
                    <path d="M70 70C92 70 86 103 108 103" />
                  </g>
                  <g class="level branch">
                    <rect x="112" y="91" width="30" height="24" rx="5" />
                    <path class="input" d="M127 96l7 7-7 7-7-7Z" />
                  </g>
                  <g class="level leaves">
                    <path d="M146 103C164 103 160 90 178 90" />
                    <path d="M146 103C164 103 160 116 178 116" />
                    <rect x="182" y="80" width="32" height="20" rx="4" />
                    <rect x="182" y="106" width="32" height="20" rx="4" />
                  </g>
                </g>
                <rect class="reuse" x="107" y="8" width="112" height="58" rx="9" />
                <g class="tree kept hit">
                  <path d="M146 37C164 37 160 24 178 24" />
                  <path d="M146 37C164 37 160 50 178 50" />
                  <rect x="112" y="25" width="30" height="24" rx="5" />
                  <circle class="input" cx="127" cy="37" r="5" />
                  <rect x="182" y="14" width="32" height="20" rx="4" />
                  <rect x="182" y="40" width="32" height="20" rx="4" />
                </g>
                <g class="miss">
                  <g class="tree kept">
                    <path d="M146 103C164 103 160 90 178 90" />
                    <path d="M146 103C164 103 160 116 178 116" />
                    <rect x="112" y="91" width="30" height="24" rx="5" />
                    <circle class="input" cx="127" cy="103" r="5" />
                    <rect x="182" y="80" width="32" height="20" rx="4" />
                    <rect x="182" y="106" width="32" height="20" rx="4" />
                  </g>
                </g>
                <g class="sends">
                  <circle class="up" r="5" />
                  <circle class="down" r="5" />
                </g>
                <g class="sends sends--second">
                  <circle class="up" r="5" />
                  <path class="down" d="M0-7l7 7-7 7-7-7Z" />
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
            <a [routerLink]="moment.link">{{ moment.title }}</a>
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
  protected readonly moments = MOMENTS.map((moment) => {
    const area = DOCS.find(({ id }) => id === moment.id) as DocSection;
    return { ...moment, status: area.status, link: entryOf(area) };
  });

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
