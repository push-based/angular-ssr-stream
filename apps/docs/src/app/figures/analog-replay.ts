import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import {
  FIRST_PAINT,
  RECOMMENDATIONS_DATA_AT,
  RENDERERS,
  type Renderer,
  moment,
} from './analog-recording';

/** Who owns a piece of the drawn page: the server's HTML, or Angular. */
type Owner = 'server' | 'hydrated';

/** A block: its loading state until its content is there. */
type BlockState = 'placeholder' | Owner;

/** What a reader has at a moment, from nothing to a page that answers. */
type Phase = 'blank' | 'preview' | 'shown' | 'live';

const PHASE_LABEL: Record<Phase, string> = {
  blank: 'Blank',
  preview: 'Loading boxes, no page',
  shown: 'Page on screen, not answering',
  live: 'Answers clicks',
};

const ORDER: readonly Renderer[] = ['buffered', 'analog', 'here'];

const HEADING = moment('heading');
const HEADING_CLICK = moment('headingClick');
const REVIEWS = moment('reviews');
const REVIEWS_CLICK = moment('reviewsClick');
const RECOMMENDATIONS = moment('recommendations');
const RECOMMENDATIONS_CLICK = moment('recommendationsClick');

/** The clock's end, in seconds: a little past the last thing that happens. */
const END =
  Math.ceil(
    (Math.max(...ORDER.map((id) => RECOMMENDATIONS_CLICK[id]), RECOMMENDATIONS_DATA_AT) + 0.3) * 10,
  ) / 10;

/** How often the clock moves while playing, in milliseconds. */
const TICK = 20;

/** Where the clock starts: where the three differ most, so the prerendered page says it. */
const START = 1.5;

/** A stretch of a lane's track: one phase, from one time to the next. */
interface Segment {
  phase: Phase;
  from: number;
  to: number;
}

/** A lane's phases over the whole clock, from the recording. */
function segmentsOf(id: Renderer): Segment[] {
  const marks: [Phase, number][] = [
    ['blank', 0],
    ...(FIRST_PAINT[id] < HEADING[id] ? ([['preview', FIRST_PAINT[id]]] as [Phase, number][]) : []),
    ['shown', HEADING[id]],
    ['live', HEADING_CLICK[id]],
  ];
  return marks
    .map(([phase, from], i) => ({ phase, from, to: marks[i + 1]?.[1] ?? END }))
    .filter((segment) => segment.to > segment.from);
}

function phaseAt(id: Renderer, t: number): Phase {
  if (t >= HEADING_CLICK[id]) return 'live';
  if (t >= HEADING[id]) return 'shown';
  if (t >= FIRST_PAINT[id]) return 'preview';
  return 'blank';
}

function blockAt(readable: number, answers: number, t: number): BlockState {
  if (t >= answers) return 'hydrated';
  if (t >= readable) return 'server';
  return 'placeholder';
}

const STATE_LABEL: Record<BlockState, string> = {
  placeholder: 'loading state',
  server: 'server HTML, not hydrated',
  hydrated: 'hydrated',
};

/** What a click on the button under the heading did, at the time it was made. */
function clickAt(id: Renderer, t: number): string {
  if (t < HEADING[id]) return 'Nothing to click: the button is not on screen yet.';
  if (t < HEADING_CLICK[id])
    return `On screen, but Angular only starts at ${format(HEADING_CLICK[id])}.`;
  return 'Counted.';
}

function format(t: number): string {
  return `${t.toFixed(2)} s`;
}

/**
 * The `analog-replay` figure: one page loading three ways, on one clock that
 * runs at the speed it was recorded at. Analog buffered, Analog streamed, and
 * this library; for each, what the browser shows, and a track of what the
 * reader has: nothing, loading boxes, a page that does not answer yet, or one
 * that does. The reader can click the page's button at any point and see what
 * that click did in each.
 *
 * Every time is from the recording (`analog-recording.ts`); the page's content
 * is made up. It starts part way through, where the three differ most, so the
 * prerendered page says something before any script runs.
 */
@Component({
  selector: 'docs-analog-replay',
  host: { '[style.--end]': 'end' },
  template: `
    <div class="controls">
      <button class="pb-btn pb-btn-primary" type="button" (click)="toggle()">
        {{ playing() ? 'Pause' : 'Play at real speed' }}
      </button>
      <label class="scrub">
        <span>Time since the request</span>
        <input
          #scrub
          type="range"
          min="0"
          [max]="end"
          step="0.01"
          [value]="t()"
          [attr.aria-valuetext]="format(t())"
          (input)="seek(scrub.valueAsNumber)"
        />
      </label>
      <span class="now">{{ format(t()) }}</span>
    </div>

    <ul class="legend" aria-label="What the reader has">
      @for (phase of phases; track phase.id) {
        <li>
          <span class="swatch" [class]="'swatch phase--' + phase.id" aria-hidden="true"></span>
          {{ phase.label }}
        </li>
      }
    </ul>

    <ol class="lanes">
      @for (lane of lanes(); track lane.id) {
        <li class="lane" [class.lane--here]="lane.id === 'here'">
          <!-- Not a heading: the figure can sit anywhere in a page's outline. -->
          <p class="lane-name text-card-title">{{ lane.name }}</p>

          <div class="mock">
            @switch (lane.phase) {
              @case ('blank') {
                <p class="mock-empty">Blank page</p>
              }
              @case ('preview') {
                <p class="mock-missing">
                  No heading, no button: they come with the final document.
                </p>
                <div class="preview">
                  <p class="preview-name">Preview, replaced at the end</p>
                  @for (block of lane.blocks; track block.name) {
                    <div class="mock-part mock-part--placeholder">
                      <span class="mock-label">{{ block.name }}</span>
                      <span class="mock-state">{{ label('placeholder') }}</span>
                    </div>
                  }
                </div>
              }
              @default {
                <div class="mock-part" [class]="'mock-part mock-part--' + lane.shell">
                  <span class="mock-label">Trail shoes</span>
                  <span class="mock-state">{{ label(lane.shell) }}</span>
                  <span class="mock-bars" aria-hidden="true"></span>
                </div>
                @for (block of lane.blocks; track block.name) {
                  <div class="mock-part" [class]="'mock-part mock-part--' + block.state">
                    <span class="mock-label">{{ block.name }}</span>
                    <span class="mock-state">{{ label(block.state) }}</span>
                    @if (block.state !== 'placeholder') {
                      <span class="mock-bars" aria-hidden="true"></span>
                    }
                  </div>
                }
              }
            }
          </div>

          <div class="track" aria-hidden="true">
            @for (segment of lane.segments; track segment.from) {
              <span
                class="segment"
                [class]="'segment phase--' + segment.phase"
                [style.--from]="segment.from"
                [style.--to]="segment.to"
              ></span>
            }
            <span class="playhead" [style.--at]="t()"></span>
          </div>
          <p class="lane-now"><span class="lane-now-name">Now:</span> {{ lane.phaseLabel }}.</p>
          <p class="lane-live">
            <span class="lane-live-at">{{ format(lane.liveAt) }}</span>
            <span class="lane-live-what">until the page answers a click</span>
          </p>
        </li>
      }
    </ol>

    <div class="try">
      <button class="pb-btn pb-btn-ghost click" type="button" (click)="click()">
        Click the button under the heading, now
      </button>
      <div class="results" aria-live="polite">
        @if (clicks(); as made) {
          <p class="results-title">You clicked at {{ format(made.at) }}:</p>
          <dl class="results-list">
            @for (result of made.results; track result.id) {
              <div>
                <dt>{{ result.name }}</dt>
                <dd [class.counted]="result.counted">{{ result.text }}</dd>
              </div>
            }
          </dl>
        } @else {
          <p class="results-title">Press play, then click while it loads.</p>
        }
      </div>
    </div>

    <p class="note">
      A recording, not a made-up timeline: each time is the median of five loads in Chrome, with the
      servers on one machine. The page’s content is made up.
    </p>
  `,
  styleUrl: './analog-replay.css',
})
export class AnalogReplay {
  protected readonly end = END;
  protected readonly t = signal(START);
  protected readonly playing = signal(false);
  protected readonly clicks = signal<{
    at: number;
    results: { id: Renderer; name: string; text: string; counted: boolean }[];
  } | null>(null);

  protected readonly phases = (['blank', 'preview', 'shown', 'live'] as const).map((id) => ({
    id,
    label: PHASE_LABEL[id],
  }));

  protected readonly lanes = computed(() => {
    const t = this.t();
    return ORDER.map((id) => {
      const phase = phaseAt(id, t);
      return {
        id,
        name: RENDERERS[id],
        phase,
        phaseLabel: PHASE_LABEL[phase],
        liveAt: HEADING_CLICK[id],
        shell: (phase === 'live' ? 'hydrated' : 'server') as Owner,
        segments: segmentsOf(id),
        // Top to bottom, as the page holds them.
        blocks: [
          {
            name: 'Recommendations',
            state: blockAt(RECOMMENDATIONS[id], RECOMMENDATIONS_CLICK[id], t),
          },
          { name: 'Reviews', state: blockAt(REVIEWS[id], REVIEWS_CLICK[id], t) },
        ],
      };
    });
  });

  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected toggle(): void {
    if (this.playing()) {
      this.stop();
      return;
    }
    this.clicks.set(null);
    this.t.set(0);
    this.playing.set(true);
    // The wall clock, not a count of ticks, so it runs at the recorded speed.
    const started = performance.now();
    this.timer = setInterval(() => {
      const next = Math.min(END, (performance.now() - started) / 1000);
      this.t.set(next);
      if (next >= END) {
        this.stop();
      }
    }, TICK);
  }

  protected seek(t: number): void {
    this.stop();
    this.t.set(t);
  }

  protected click(): void {
    const at = this.t();
    this.clicks.set({
      at,
      results: ORDER.map((id) => ({
        id,
        name: RENDERERS[id],
        text: clickAt(id, at),
        counted: at >= HEADING_CLICK[id],
      })),
    });
  }

  protected label(state: BlockState): string {
    return STATE_LABEL[state];
  }

  protected format(t: number): string {
    return format(t);
  }

  private stop(): void {
    clearInterval(this.timer);
    this.playing.set(false);
  }
}
