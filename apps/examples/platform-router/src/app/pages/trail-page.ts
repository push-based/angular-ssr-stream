import { httpResource } from '@angular/common/http';
import { Component, input } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import type { Trail } from '../../trails';

@Component({
  selector: 'app-trail-page',
  imports: [RouterLink, RouterOutlet],
  template: `
    @if (trail.hasValue()) {
      <h1>{{ trail.value().name }}</h1>
      <nav>
        <a [routerLink]="['/trail', id()]">About</a>
        <a [routerLink]="['/trail', id(), 'reviews']">Reviews</a>
      </nav>
      <router-outlet />
    }
  `,
})
export class TrailPage {
  /** From the path, `trail/:id`. */
  readonly id = input.required<string>();

  readonly trail = httpResource<Trail>(() => `/api/trails/${this.id()}`);
}
