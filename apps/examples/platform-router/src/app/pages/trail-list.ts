import { httpResource } from '@angular/common/http';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Trail } from '../../trails';

@Component({
  selector: 'app-trail-list',
  imports: [RouterLink],
  template: `
    <h1>Trails</h1>
    <ul>
      @for (trail of trails.value(); track trail.id) {
        <li>
          <a [routerLink]="['/trail', trail.id]">{{ trail.name }}</a>
        </li>
      }
    </ul>
  `,
})
export class TrailList {
  protected readonly trails = httpResource<Trail[]>(() => '/api/trails', { defaultValue: [] });
}
