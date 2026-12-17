import { Component, inject } from '@angular/core';
import { TrailPage } from './trail-page';

@Component({
  selector: 'app-trail-about',
  template: `
    @if (trail.hasValue()) {
      <p>{{ trail.value().about }} {{ trail.value().km }} km.</p>
    }
  `,
})
export class TrailAbout {
  /** The page this is shown in. */
  protected readonly trail = inject(TrailPage).trail;
}
