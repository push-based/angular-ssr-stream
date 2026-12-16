import { Component, afterNextRender, input, signal } from '@angular/core';
import { logDemoEvent } from '../event-log';

/**
 * One part of the page: a count and the button that adds to it. The server
 * renders it, and it is plain HTML until Angular hydrates it. A click before
 * that is one Angular has to replay, and the count says whether it did.
 */
@Component({
  selector: 'demo-counter',
  template: `
    <div class="counter" [class.counter--live]="hydrated()">
      <p class="counter-state">
        @if (hydrated()) {
          Hydrated
        } @else {
          Server HTML · not hydrated yet
        }
      </p>
      <p class="counter-value" aria-live="polite">{{ count() }}</p>
      <button
        class="pb-btn pb-btn-primary"
        type="button"
        [attr.data-replay]="name()"
        (click)="add()"
      >
        {{ action() }}
      </button>
    </div>
  `,
  styleUrl: './counter.css',
})
export class Counter {
  /** The part this is in, for the event log. */
  readonly name = input.required<string>();
  /** What the button says. */
  readonly action = input.required<string>();

  protected readonly hydrated = signal(false);
  protected readonly count = signal(0);

  constructor() {
    afterNextRender(() => {
      this.hydrated.set(true);
      logDemoEvent('hydrate', `${this.name()} hydrated.`);
    });
  }

  protected add(): void {
    this.count.update((count) => count + 1);
    logDemoEvent('click', `${this.name()}: Angular ran the click. The count is ${this.count()}.`);
  }
}
