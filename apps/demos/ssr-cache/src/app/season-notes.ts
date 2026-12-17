import { Component, computed, input } from '@angular/core';
import type { Season } from './demo-backend';

/** Needs no data, so it is in the shell. */
@Component({
  selector: 'demo-season-notes',
  host: { class: 'box', '[attr.data-season]': 'season()' },
  template: `
    <h3 class="text-card-title">{{ title() }}</h3>
    @if (season() === 'winter') {
      <p>Trails longer than 12 km are closed. Carry a shovel above the tree line.</p>
    } @else {
      <p>Every trail is open. Start early: storms build after noon.</p>
    }
  `,
})
export class SeasonNotes {
  readonly season = input.required<Season>();
  protected readonly title = computed(() =>
    this.season() === 'winter' ? 'Before you go in winter' : 'Before you go in summer',
  );
}
