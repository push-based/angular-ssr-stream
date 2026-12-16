import { Component } from '@angular/core';
import { FastSvgComponent } from '@push-based/ngx-fast-svg';
import { RouterLink } from '@angular/router';

@Component({
  imports: [FastSvgComponent, RouterLink],
  selector: 'ct-not-found',
  template: ` <div class="not-found-container">
    <fast-svg size="350px" name="error" />
    <h1 class="title">Sorry, page not found</h1>
    <a class="btn" routerLink="/list/category/popular">See popular</a>
  </div>`,
  styleUrl: './not-found-page.component.scss',
})
export default class NotFoundPageComponent {}
