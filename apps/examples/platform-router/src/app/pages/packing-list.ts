import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-packing-list',
  template: `
    <h1>Packing list</h1>
    @for (item of items; track item) {
      <label><input type="checkbox" (change)="toggle($event)" /> {{ item }}</label>
    }
    <p>{{ packed() }} of {{ items.length }} packed</p>
  `,
})
export class PackingList {
  protected readonly items = ['Water', 'Map', 'Rain jacket'];
  protected readonly packed = signal(0);

  protected toggle(event: Event): void {
    const { checked } = event.target as HTMLInputElement;
    this.packed.update((count) => count + (checked ? 1 : -1));
  }
}
