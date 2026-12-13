import { Component, model } from '@angular/core';

import { BackdropComponent } from '../backdrop/backdrop.component';

@Component({
  imports: [BackdropComponent],
  selector: 'ui-side-drawer',
  template: `
    <ui-backdrop (click)="opened.set(false)" [opened]="opened()" />
    <div class="side-drawer" [class.opened]="opened()">
      <ng-content />
    </div>
  `,
  styleUrl: './side-drawer.component.scss',
})
export class SideDrawerComponent {
  readonly opened = model(false);
}
