import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ListDetailAdapter, ListPoster } from '../list-detail-page.adapter';
import { GridListComponent } from '../../../../ui/component/grid-list/grid-list.component';
import { NgOptimizedImage } from '@angular/common';

@Component({
  imports: [GridListComponent, NgOptimizedImage],
  selector: 'ct-list-image',
  templateUrl: './list-image.component.html',
  styleUrl: './list-image.component.scss',
})
export default class ListImageComponent {
  public adapter = inject(ListDetailAdapter);
  readonly posters = toSignal(this.adapter.posters$, {
    initialValue: [] as ListPoster[],
  });
}
