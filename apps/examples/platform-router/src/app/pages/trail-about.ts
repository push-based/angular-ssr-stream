import { Component, inject, input } from '@angular/core';
import type { RangerNote } from '../../trails';
import { TrailPage } from './trail-page';

@Component({
  selector: 'app-trail-about',
  template: `
    @if (trail.hasValue()) {
      <p>{{ trail.value().about }} {{ trail.value().km }} km.</p>
    }
    @if (note(); as note) {
      <p>Ranger, {{ note.on }}: {{ note.text }}</p>
    }
  `,
})
export class TrailAbout {
  /** The page this is shown in. */
  protected readonly trail = inject(TrailPage).trail;

  /** From the route's resources, which only the server loads. */
  readonly note = input.required<RangerNote | null>();
}
