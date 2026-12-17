import { httpResource } from '@angular/common/http';
import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-product-page',
  template: `
    <h1>Walking boots</h1>
    <p>Waterproof, and good for a thousand kilometres.</p>

    <section>
      @defer (on immediate; hydrate when reviews.hasValue()) {
        <div>
          @if (reviews.hasValue()) {
            <ul>
              @for (review of reviews.value(); track review) {
                <li>{{ review }}</li>
              }
            </ul>
            <button type="button" (click)="thanks.set(thanks() + 1)">
              Thanks ({{ thanks() }})
            </button>
          } @else {
            <p>Loading the reviews…</p>
          }
        </div>
      }
    </section>
  `,
})
export class ProductPage {
  protected readonly reviews = httpResource<string[]>(() => '/api/reviews');
  protected readonly thanks = signal(0);
}
