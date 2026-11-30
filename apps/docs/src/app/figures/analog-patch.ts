import { Component, computed, signal } from '@angular/core';

/** How a stage came through the change. */
type Outcome = 'ok' | 'warns' | 'stops' | 'silent' | 'breaks';

interface Stage {
  /** Where: the build, the server, the reader. */
  where: string;
  outcome: Outcome;
  text: string;
  /** A line the tool prints, verbatim, if any. */
  output?: string;
}

interface Scenario {
  /** The label on the scenario's button. */
  short: string;
  /** What Angular changed, in a sentence. */
  change: string;
  analog: readonly Stage[];
  here: readonly Stage[];
}

/** Analog 3.0.0's build warning when the code it edits has moved, verbatim. */
const DRIFT_WARNING =
  "experimental streaming SSR: found @angular/core's @defer runtime but could not apply the resolution hook (changed applyDeferBlockState parameters). The installed Angular version likely changed internals the patch depends on; streaming will fall back to buffered rendering.";

const SCENARIOS: readonly Scenario[] = [
  {
    short: 'A rename inside Angular',
    change:
      'A release renames a parameter of applyDeferBlockState, the function in Angular’s bundled code that Analog edits. Nothing public changes, and no changelog would mention it.',
    analog: [
      {
        where: 'Build',
        outcome: 'warns',
        text: 'Passes. The plugin cannot find the code it looks for, so it leaves Angular as it is and prints one warning among the build output.',
        output: DRIFT_WARNING,
      },
      {
        where: 'Server',
        outcome: 'silent',
        text: 'Every page is rendered buffered. The warning that says so at request time is printed in development only, so production logs nothing.',
      },
      {
        where: 'Your readers',
        outcome: 'silent',
        text: 'Get each page whole, when its slowest request is done. Nothing errors, so nothing alerts. The only sign is in your field metrics.',
      },
    ],
    here: [
      {
        where: 'Build',
        outcome: 'ok',
        text: 'Unaffected. This library rewrites none of Angular’s code, so a parameter’s name does not matter to it.',
      },
      { where: 'Server', outcome: 'ok', text: 'Streams as before.' },
      { where: 'Your readers', outcome: 'ok', text: 'See no difference.' },
    ],
  },
  {
    short: 'A new hydration data layout',
    change:
      'A release changes how Angular lays out the hydration data it writes into the page: what this library rewrites for every block it streams.',
    analog: [
      {
        where: 'Build',
        outcome: 'ok',
        text: 'Unaffected. Analog hydrates the document Angular’s own renderer made, with Angular’s own data.',
      },
      { where: 'Server', outcome: 'ok', text: 'Streams as before.' },
      { where: 'Your readers', outcome: 'ok', text: 'See no difference.' },
    ],
    here: [
      {
        where: 'Build',
        outcome: 'ok',
        text: 'Passes: the names it imports are all still there.',
      },
      {
        where: 'Compatibility check',
        outcome: 'stops',
        text: 'Fails. CI builds a real app against every supported Angular minor and Angular’s next release each week, and checks that it streams and hydrates, so a change like this is meant to fail there before it ships.',
      },
      {
        where: 'Your readers',
        outcome: 'breaks',
        text: 'An app that takes the release before this library has a fix can have a streamed block that fails to hydrate.',
      },
    ],
  },
  {
    short: 'A private export renamed',
    change:
      'A release renames or removes a private export one of them imports, such as ɵrenderInternal, which both call.',
    analog: [
      {
        where: 'Build',
        outcome: 'stops',
        text: 'Fails, or the server fails to start, naming the missing export.',
      },
      { where: 'Server', outcome: 'stops', text: 'Does not ship until Analog is updated.' },
      { where: 'Your readers', outcome: 'ok', text: 'Never see it.' },
    ],
    here: [
      {
        where: 'Build',
        outcome: 'stops',
        text: 'Fails, or the server fails to start, naming the missing export.',
      },
      { where: 'Server', outcome: 'stops', text: 'Does not ship until this library is updated.' },
      { where: 'Your readers', outcome: 'ok', text: 'Never see it.' },
    ],
  },
];

const OUTCOME_LABEL: Record<Outcome, string> = {
  ok: 'Unaffected',
  warns: 'Passes, with a warning',
  stops: 'Stops, and says why',
  silent: 'Degrades without telling you',
  breaks: 'Can break',
};

/**
 * The `analog-patch` figure: what happens when Angular changes something each
 * renderer depends on, from the build to the reader. Analog edits Angular's
 * bundled code at build time and falls back to buffered rendering when the
 * code it looks for has moved; this library edits nothing but imports more of
 * Angular's private API. The outcomes are read from each one's source (Analog
 * 3.0.0's `defer-streaming-plugin.ts` and `render-stream.ts`) and this
 * repository's CI, not measured.
 *
 * It starts on the scenario that tells them apart most, so the prerendered
 * page says something before any script runs.
 */
@Component({
  selector: 'docs-analog-patch',
  template: `
    <div class="pick" role="group" aria-label="What Angular changes">
      @for (item of scenarios; track item.short; let i = $index) {
        <button
          class="pb-btn pb-btn-ghost"
          type="button"
          [attr.aria-pressed]="i === index()"
          (click)="index.set(i)"
        >
          {{ item.short }}
        </button>
      }
    </div>

    <!-- Not a heading: the figure can sit anywhere in a page's outline. -->
    <p class="change" aria-live="polite">
      <span class="change-name text-subtitle">Angular changes</span> {{ scenario().change }}
    </p>

    <div class="lanes">
      @for (lane of lanes(); track lane.id) {
        <div class="lane">
          <p class="lane-name text-card-title">{{ lane.name }}</p>
          <ol class="stages">
            @for (stage of lane.stages; track stage.where) {
              <li class="stage" [class]="'stage stage--' + stage.outcome">
                <p class="stage-head">
                  <span class="stage-where">{{ stage.where }}</span>
                  <span class="stage-outcome">{{ label(stage.outcome) }}</span>
                </p>
                <p class="stage-text">{{ stage.text }}</p>
                @if (stage.output; as output) {
                  <pre class="stage-output"><code>{{ output }}</code></pre>
                }
              </li>
            }
          </ol>
        </div>
      }
    </div>

    <p class="note">
      Read from each one’s source and CI, not measured: Analog 3.0.0’s build plugin and renderer,
      and this repository’s compatibility workflow. The Analog warning is quoted as the plugin
      prints it.
    </p>
  `,
  styleUrl: './analog-patch.css',
})
export class AnalogPatch {
  protected readonly scenarios = SCENARIOS;
  protected readonly index = signal(0);
  protected readonly scenario = computed(() => SCENARIOS[this.index()]);

  protected readonly lanes = computed(() => {
    const scenario = this.scenario();
    return [
      { id: 'analog', name: 'Analog 3.0.0', stages: scenario.analog },
      { id: 'here', name: 'angular-ssr-stream', stages: scenario.here },
    ];
  });

  protected label(outcome: Outcome): string {
    return OUTCOME_LABEL[outcome];
  }
}
