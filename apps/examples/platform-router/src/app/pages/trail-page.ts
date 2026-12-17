import { httpResource } from '@angular/common/http';
import { Component, input } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import type { Conditions, Trail } from '../../trails';

@Component({
  selector: 'app-trail-page',
  imports: [RouterLink, RouterOutlet],
  template: `
    @if (trail.hasValue()) {
      <h1>{{ trail.value().name }}</h1>
      <p>{{ conditions().ground }}. {{ conditions().open ? 'Open' : 'Closed' }} today.</p>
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

  /** From the route's resources: the router waits for it, and binds its value. */
  readonly conditions = input.required<Conditions>();

  readonly trail = httpResource<Trail>(() => `/api/trails/${this.id()}`);
}
