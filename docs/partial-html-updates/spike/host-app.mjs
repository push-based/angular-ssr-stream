// The page a fragment arrives into: a small server-rendered application that
// is hydrated and running before any fragment is fetched. It shows a card of
// its own, so the browser has already met `Card`'s templates when a fragment
// with more cards comes in.
import '@angular/compiler';
import { Component, Directive, ViewContainerRef, inject } from '@angular/core';
import { Card, makeItems } from './app.mjs';

/** Where a fragment can be inserted the way a router outlet inserts a page. */
export class SlotAnchor {
  static container = null;

  constructor() {
    SlotAnchor.container = inject(ViewContainerRef);
  }
}
Directive({ selector: '[slotAnchor]' })(SlotAnchor);

export class HostApp {
  clicks = 0;
  item = makeItems(1)[0];
}
Component({
  selector: 'app-root',
  imports: [Card, SlotAnchor],
  template: `
    <h1>Host page</h1>
    <button id="host-button" type="button" (click)="clicks = clicks + 1">Host ({{ clicks }})</button>
    <app-card [item]="item" />
    <section id="slot"><ng-container slotAnchor /></section>
  `,
})(HostApp);
