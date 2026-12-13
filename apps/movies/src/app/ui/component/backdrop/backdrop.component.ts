import { Component, input } from '@angular/core';

@Component({
  selector: 'ui-backdrop',
  template: ``,
  styleUrl: './backdrop.component.scss',
  host: {
    '[class.opened]': 'opened()',
  },
})
export class BackdropComponent {
  readonly opened = input.required<boolean>();
}
