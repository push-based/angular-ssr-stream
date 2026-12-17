import { httpResource } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import type { Review } from '../../trails';
import { TrailPage } from './trail-page';

@Component({
  selector: 'app-trail-reviews',
  template: `
    @for (review of reviews.value(); track review.by) {
      <p>“{{ review.text }}” {{ review.by }}</p>
    } @empty {
      <p>No reviews yet.</p>
    }
  `,
})
export class TrailReviews {
  private readonly page = inject(TrailPage);

  protected readonly reviews = httpResource<Review[]>(
    () => `/api/trails/${this.page.id()}/reviews`,
    { defaultValue: [] },
  );
}
