import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AccountListPageAdapter } from './account-list-page.adapter';
import { GridListComponent } from '../../../ui/component/grid-list/grid-list.component';
import { RouterLink } from '@angular/router';
import { NgOptimizedImage } from '@angular/common';

@Component({
  imports: [RouterLink, GridListComponent, NgOptimizedImage],
  selector: 'ct-person',
  templateUrl: './account-list-page.component.html',
  styleUrl: './account-list-page.component.scss',
})
export default class AccountListPageComponent {
  private readonly adapter = inject(AccountListPageAdapter);
  readonly lists = toSignal(this.adapter.select('lists'), {
    initialValue: [],
  });
}
