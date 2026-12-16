import { Component } from '@angular/core';
import { FastSvgComponent } from '@push-based/ngx-fast-svg';
import streamSymbol from '@ngstream/press-kit/symbol/ngstream-symbol.svg';

/**
 * The foot of the side menu: links to the NgStream docs and source,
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
