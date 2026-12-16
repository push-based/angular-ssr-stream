import { NgOptimizedImage } from '@angular/common';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TMDBMovieCastModel } from '../../../data-access/api/model/movie-credits.model';
import { ImageTag } from '../../../shared/cdk/image/image-tag.interface';

/** A cast member with the sources for their profile photo. */
export type CastMember = TMDBMovieCastModel & ImageTag;

/**
 * A movie's cast as a horizontally scrolling row of faces, each linking to
 * the person's page with their name and character underneath.
 *
 * The row scrolls natively (touch, trackpad, and keyboard focus moving from
 * link to link), so it needs no scroll buttons or scroll arithmetic.
 */
@Component({
  imports: [NgOptimizedImage, RouterLink],
  selector: 'ui-cast-list',
  template: `
    <ul class="cast-list">
      @for (member of cast(); track member.credit_id; let idx = $index) {
        <li>
          <a
            class="cast-member"
            [routerLink]="['/detail/person/', member.id]"
            [attr.data-uf]="'cast-' + idx"
          >
            <span class="cast-photo">
              <!-- The name is the link text, so the face is decorative. -->
              <img
                [ngSrc]="member.imgSrc"
                [ngSrcset]="member.imgSrcset"
                [sizes]="member.imgSizes"
                [width]="member.imgWidth"
                [height]="member.imgHeight"
                alt=""
              />
            </span>
            <span class="cast-name">{{ member.name }}</span>
            @if (member.character) {
              <span class="cast-character">{{ member.character }}</span>
            }
          </a>
        </li>
      }
    </ul>
  `,
  styleUrl: './cast-list.component.scss',
})
export class CastListComponent {
  /** The cast in billing order. */
  readonly cast = input.required<CastMember[]>();
}
