import { NgTemplateOutlet } from '@angular/common';
import { Component, booleanAttribute, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DOCS } from '../docs/nav';

/**
 * Every runtime's setup page, as a choice, each with its logo. A list of links,
 * but one made from `DOCS`, so a runtime added there is in it. Its logo is
 * `public/runtimes/<slug>.svg`; the build fails without one (`scripts/prerender.ts`).
 *
 * `flat` is for the home page: all of them together, without the groups and
 * without what each is installed with.
 */
@Component({
  selector: 'docs-runtimes',
  template: `
    @if (flat()) {
      <ng-container [ngTemplateOutlet]="tiles" [ngTemplateOutletContext]="{ $implicit: pages }" />
    } @else {
      @for (group of groups; track group.title) {
        <h2 class="runtimes-group text-subtitle">{{ group.title }}</h2>
        <ng-container
          [ngTemplateOutlet]="tiles"
          [ngTemplateOutletContext]="{ $implicit: group.pages }"
        />
      }
    }
    <ng-template #tiles let-pages>
      <ul class="tiles">
        @for (page of pages; track page.slug) {
          <li>
            <a class="tile" [routerLink]="['/docs', page.dir, page.slug]">
              <!-- Decorative: the name is the text under it. -->
              <img [src]="'runtimes/' + page.slug + '.svg'" alt="" width="32" height="32" />
              {{ page.title }}
              @if (!flat()) {
                <span>{{
                  page.runtime.adapter ? page.runtime.adapter + ' adapter' : 'core only'
                }}</span>
              }
            </a>
          </li>
        }
      </ul>
    </ng-template>
  `,
  imports: [NgTemplateOutlet, RouterLink],
})
export class Runtimes {
  readonly flat = input(false, { transform: booleanAttribute });

  protected readonly groups = DOCS.flatMap((section) => section.groups).filter((group) =>
    group.pages.every((page) => page.runtime),
  );
  protected readonly pages = this.groups.flatMap((group) => group.pages);
}
