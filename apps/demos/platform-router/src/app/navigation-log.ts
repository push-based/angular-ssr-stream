import { isPlatformBrowser } from '@angular/common';
import {
  ApplicationRef,
  Component,
  PLATFORM_ID,
  Service,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import {
  PLATFORM_ROUTER,
  type NavigationReport,
  fragmentUrl,
} from '@push-based/ngstream-platform-router';
import { DemoBackend } from './demo-backend';
import { FragmentSwitch } from './fragment-switch';

/** Where the page on screen came from. */
type Source = 'document' | 'fragment' | 'browser';

interface LogEntry {
  n: number;
  url: string;
  source: Source;
  /** What happened, in a sentence. */
  text: string;
  /** From the click until the router had the page up, in milliseconds. */
  shownMs: number | null;
  /** API requests the browser made for this page; null until the page has settled. */
  requests: number | null;
  /** The fragment itself, to open in a tab. */
  fragment: string | null;
}

const kb = (characters: number): string => `${(characters / 1000).toFixed(1)} kB`;

/**
 * One entry per navigation, written when the router finishes it: what the
 * platform router reports, how long it took, and how many API requests the
 * browser made itself by the time the page had settled.
 */
@Service()
export class NavigationLog {
  readonly entries = signal<LogEntry[]>([]);

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }

    const platformRouter = inject(PLATFORM_ROUTER);
    const fragmentSwitch = inject(FragmentSwitch);
    const backend = inject(DemoBackend);
    const appRef = inject(ApplicationRef);
    let started = 0;
    let requestsBefore = 0;

    inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        started = performance.now();
        requestsBefore = backend.browserRequests();
        return;
      }
      if (!(event instanceof NavigationEnd)) {
        return;
      }

      const n = this.entries().length + 1;
      const report = platformRouter.last();
      const entry: LogEntry =
        n === 1 || report === null
          ? {
              n,
              url: event.urlAfterRedirects,
              source: 'document',
              text: 'The page load. The server streamed a whole document, and Angular hydrated it.',
              shownMs: null,
              requests: null,
              fragment: null,
            }
          : {
              n,
              url: event.urlAfterRedirects,
              ...describe(report, fragmentSwitch.on()),
              shownMs: Math.round(performance.now() - started),
              requests: null,
              fragment: report.source === 'fragment' ? fragmentUrl(report.url) : null,
            };
      this.entries.update((entries) => [...entries, entry]);

      const before = requestsBefore;
      void appRef.whenStable().then(() => {
        const requests = backend.browserRequests() - before;
        this.entries.update((entries) =>
          entries.map((other) => (other.n === n ? { ...other, requests } : other)),
        );
      });
    });
  }
}

function describe(
  report: NavigationReport,
  switchedOn: boolean,
): Pick<LogEntry, 'source' | 'text'> {
  if (report.source === 'fragment') {
    const arrived = `here after ${Math.round(report.loadMs ?? 0)} ms`;
    return {
      source: 'fragment',
      text: report.streamed
        ? `The server sent this page's component before its data was in: ` +
          `${kb(report.markupLength ?? 0)} of markup, ${arrived}. The rest followed in the same ` +
          `response, and Angular hydrated each part.`
        : `The server rendered this page's component alone: ${kb(report.markupLength ?? 0)} of ` +
          `markup, ${arrived}. Angular hydrated it.`,
    };
  }

  switch (report.reason) {
    case 'route reused':
      return {
        source: 'browser',
        text:
          'The router kept the component that was on the page, so there was nothing to ' +
          'hydrate and no fragment was fetched. The component fetched its new data itself.',
      };
    case 'browser asked for':
      return {
        source: 'browser',
        text: 'The link asked for this: it says renderOn="browser", so no fragment was fetched.',
      };
    case 'no fragment':
      return {
        source: 'browser',
        text: switchedOn
          ? 'The server had no fragment for this page, so the browser rendered it.'
          : 'Fragments are switched off, so the browser rendered the page itself.',
      };
    case 'not adopted':
      return {
        source: 'browser',
        text: 'A fragment arrived but did not fit the page, so the browser rendered it.',
      };
    case 'templates not named':
      return {
        source: 'browser',
        text:
          'This page did not come from the streaming renderer, so a fragment would not ' +
          'match it and none was fetched. The browser rendered the page itself.',
      };
    default:
      return { source: 'browser', text: 'The browser rendered the page itself.' };
  }
}

@Component({
  selector: 'demo-navigation-log',
  styleUrl: './navigation-log.css',
  template: `
    <h2 class="text-card-title">Navigation log</h2>
    <p class="hint">Where each page came from. The newest is first.</p>
    <button
      class="pb-btn pb-btn-ghost"
      type="button"
      [attr.aria-pressed]="fragments.on()"
      (click)="fragments.on.set(!fragments.on())"
    >
      Fragments: {{ fragments.on() ? 'on' : 'off' }}
    </button>
    <ol>
      @for (entry of newestFirst(); track entry.n) {
        <li>
          <p class="where">
            <span [class]="'tag tag--' + entry.source">{{ entry.source }}</span>
            <code>{{ entry.url }}</code>
          </p>
          <p>{{ entry.text }}</p>
          <p class="numbers">
            @if (entry.shownMs !== null) {
              <span>shown after {{ entry.shownMs }} ms</span>
            }
            @if (entry.requests !== null) {
              <span>API requests from the browser: {{ entry.requests }}</span>
            }
            @if (entry.fragment; as href) {
              <a [href]="href" target="_blank" rel="noopener">the fragment, whole, as JSON</a>
            }
          </p>
        </li>
      }
    </ol>
  `,
})
export class NavigationLogPanel {
  private readonly log = inject(NavigationLog);
  protected readonly fragments = inject(FragmentSwitch);

  protected readonly newestFirst = computed(() => [...this.log.entries()].reverse());
}
