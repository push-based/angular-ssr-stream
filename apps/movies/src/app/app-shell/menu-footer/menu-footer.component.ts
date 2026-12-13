import { Component } from '@angular/core';
import { FastSvgComponent } from '@push-based/ngx-fast-svg';
import streamSymbol from '@angular-ssr-stream/press-kit/symbol/angular-ssr-stream-symbol.svg';

/**
 * The foot of the side menu: links to the angular-ssr-stream docs and source,
 * the TMDB attribution its data requires, and the "made by" credit.
 */
@Component({
  imports: [FastSvgComponent],
  selector: 'app-menu-footer',
  templateUrl: './menu-footer.component.html',
  styleUrl: './menu-footer.component.scss',
})
export class MenuFooterComponent {
  protected readonly streamSymbol = streamSymbol;
}
