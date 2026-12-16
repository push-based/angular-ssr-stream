import { NgOptimizedImage } from '@angular/common';
import { Component, input } from '@angular/core';
import { BACKDROP_SIZES, BACKDROP_SRCSET } from '../../../data-access/images/image-sizes';
import { ImageTag } from '../../../shared/cdk/image/image-tag.interface';

/**
 * The top of a movie or person page: an optional backdrop photo behind a dark
 * scrim, the poster (or portrait), and the projected title and actions.
 *
 * Content goes into two slots so phones can lay them out differently:
 * `[detailHeroHeading]` sits beside the poster on every screen, and the
 * rest (genres, actions) moves below the poster on phones.
 *
 * Styles for the projected content live in `_detail-hero-content.scss`, which
 * the pages include: projected elements are styled by the component that
 * declares them.
 */
@Component({
  imports: [NgOptimizedImage],
  selector: 'ui-detail-hero',
  template: `
    @if (backdrop(); as path) {
      <img
        class="detail-hero-backdrop"
        [ngSrc]="path"
        [ngSrcset]="backdropSrcset"
        [sizes]="backdropSizes"
        fill
        priority
        alt=""
      />
    }
    <img
      class="detail-hero-poster"
      [ngSrc]="poster().imgSrc"
      [ngSrcset]="poster().imgSrcset"
      [sizes]="poster().imgSizes"
      [width]="poster().imgWidth"
      [height]="poster().imgHeight"
      priority
      [alt]="posterAlt()"
      data-uf="hero-img"
    />
    <div class="detail-hero-heading">
      <ng-content select="[detailHeroHeading]" />
    </div>
    <div class="detail-hero-extra">
      <ng-content />
    </div>
  `,
  styleUrl: './detail-hero.component.scss',
  host: {
    '[class.detail-hero--photo]': '!!backdrop()',
  },
})
export class DetailHeroComponent {
  /** The poster or portrait, with its sources and intrinsic size. */
  readonly poster = input.required<ImageTag>();

  /** Describes the poster, e.g. "Fight Club poster". */
  readonly posterAlt = input.required<string>();

  /**
   * A TMDB backdrop path. Without one the hero is a plain dark panel with a
   * soft brand tint, so it never shows a broken or empty image.
   */
  readonly backdrop = input<string | null | undefined>('');

  protected readonly backdropSrcset = BACKDROP_SRCSET;
  protected readonly backdropSizes = BACKDROP_SIZES;
}
