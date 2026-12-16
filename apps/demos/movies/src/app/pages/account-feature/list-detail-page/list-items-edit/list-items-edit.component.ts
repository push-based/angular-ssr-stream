import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ListItemsEditAdapter } from './list-items-edit.adapter';
import { FastSvgComponent } from '@push-based/ngx-fast-svg';
import { NgOptimizedImage } from '@angular/common';

@Component({
  imports: [NgOptimizedImage, FastSvgComponent],
  selector: 'ct-list-items-edit',
  templateUrl: './list-items-edit.component.html',
  styleUrl: './list-items-edit.component.scss',
})
export default class ListItemsEditComponent {
  public readonly adapter = inject(ListItemsEditAdapter);

  readonly vm = toSignal(this.adapter.vm$, {
    initialValue: {
      items: [],
      searchResults: [],
      showResults: false,
      searchValue: '',
    },
  });
}
