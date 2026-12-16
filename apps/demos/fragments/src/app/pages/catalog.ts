import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { RenderOnLink } from '@push-based/angular-ssr-stream-fragments';
import type { TrailsResponse } from '../demo-backend';

/** The first page: the catalogue, each trail a link into the app. */
@Component({
  selector: 'demo-catalog',
  imports: [RouterLink, RenderOnLink],
  template: `
    <header class="intro">
      <p class="text-subtitle eyebrow">Fragment navigation for Angular, live</p>
      <h1 class="text-hero-title">Open a trail</h1>
      <p class="text-lead">
        Each link below is an ordinary <code>routerLink</code>. When you follow one, the server
        renders the next page's component, alone, and the browser hydrates that markup instead of
        rendering the page itself. The log shows what each navigation did.
      </p>
    </header>

    <section class="part" aria-labelledby="trails-title">
      <!-- The whole section, the tag included: all of it depends on the response. -->
      @defer (on immediate; hydrate when trails()) {
        <div class="part-head">
          <h2 id="trails-title" class="text-section-title">Trails</h2>
          @if (trails(); as list) {
            <span [class]="'tag tag--' + list.answeredBy">
              data from the {{ list.answeredBy }}
            </span>
          }
        </div>
        @if (trails(); as list) {
          <ul class="cards">
            @for (trail of list.trails; track trail.id) {
              <li class="box">
                <h3 class="text-card-title">
                  <a [routerLink]="['/trail', trail.id]">{{ trail.name }}</a>
                </h3>
                <p>{{ trail.region }} · {{ trail.km }} km</p>
              </li>
            }
          </ul>
        } @else {
          <div class="placeholder">
            <span class="loader" aria-hidden="true"></span>
            <p>The browser is fetching the trails and will render them itself.</p>
          </div>
        }
      }
    </section>

    <section class="part" aria-labelledby="choice-title">
      <h2 id="choice-title" class="text-section-title">One page, rendered either way</h2>
      <p>
        Both links lead to the same trail. Each says who renders it, with
        <code>renderOn</code> next to its <code>routerLink</code>.
      </p>
      <div class="choice">
        <a class="pb-btn pb-btn-ghost" routerLink="/trail/5" renderOn="server">
          Heron Marsh, from the server
        </a>
        <a class="pb-btn pb-btn-ghost" routerLink="/trail/5" renderOn="browser">
          Heron Marsh, in the browser
        </a>
      </div>
    </section>
  `,
})
export class Catalog {
  protected readonly trails = toSignal(inject(HttpClient).get<TrailsResponse>('/api/trails'));
}
