// A routed application for `route-fragment.mjs`: a root component with the
// site's header, a layout route with a sidebar, and a page below both.
//
//   /section/detail/7  ->  Shell  >  SectionLayout  >  Detail
//
// The page reads four things from above it, one for each way a parent can hand
// something down: the route's parameters, data resolved for it, a service the
// layout ROUTE provides, and a service the layout COMPONENT provides.
import '@angular/compiler';
import { Component, Injectable, inject } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterOutlet } from '@angular/router';
import { Badge, Widget } from './app.mjs';

const links = (count, prefix) =>
  Array.from({ length: count }, (_, id) => ({
    id,
    href: `/${prefix}/${id}`,
    label: `${prefix} ${id}`,
  }));

/** Provided by the layout's route: `providers` in the route config. */
export class RouteScope {
  name = 'route scope';
}
Injectable()(RouteScope);

/** Provided by the layout's component: `providers` in its decorator. */
export class LayoutScope {
  name = 'layout scope';
}
Injectable()(LayoutScope);

/** Counts what ran, so a render can say which components were constructed. */
export const constructed = { Shell: 0, SectionLayout: 0, Detail: 0 };

export class Shell {
  nav = links(globalThis.__spikeChromeLinks ?? 60, 'section');

  constructor() {
    constructed.Shell++;
  }
}
Component({
  selector: 'app-root',
  imports: [Badge, RouterLink, RouterOutlet],
  template: `
    <header class="top">
      <a routerLink="/" class="brand">Spike</a>
      <nav>
        <ul>
          @for (link of nav; track link.id) {
            <li>
              <a [routerLink]="link.href">{{ link.label }}</a>
              @if (link.id % 5 === 0) {
                <app-badge label="new" />
              }
            </li>
          }
        </ul>
      </nav>
    </header>
    <main><router-outlet /></main>
    <footer><p>&copy; 2026 Spike</p></footer>
  `,
})(Shell);

export class SectionLayout {
  side = links(globalThis.__spikeChromeLinks ?? 60, 'topic');

  constructor() {
    constructed.SectionLayout++;
  }
}
Component({
  selector: 'app-section-layout',
  imports: [RouterLink, RouterOutlet],
  providers: [LayoutScope],
  template: `
    <aside>
      <ul>
        @for (link of side; track link.id) {
          <li>
            <a [routerLink]="link.href">{{ link.label }}</a>
          </li>
        }
      </ul>
    </aside>
    <section class="content"><router-outlet /></section>
  `,
})(SectionLayout);

export class Detail {
  route = inject(ActivatedRoute);
  routeScope = inject(RouteScope, { optional: true });
  layoutScope = inject(LayoutScope, { optional: true });
  id = this.route.snapshot.paramMap.get('id');
  item = this.route.snapshot.data.item;
  area = this.route.snapshot.data.area;

  constructor() {
    constructed.Detail++;
  }
}
Component({
  selector: 'app-detail',
  imports: [Widget],
  template: `
    <h1>Detail {{ id }}: {{ item }}</h1>
    <p class="facts">
      area: {{ area ?? 'none' }}; from the route: {{ routeScope?.name ?? 'missing' }}; from the
      layout: {{ layoutScope?.name ?? 'missing' }}
    </p>
    <app-widget title="Related" />
  `,
})(Detail);

export class Home {}
Component({ selector: 'app-home', template: `<h1>Home</h1>` })(Home);

export const routes = [
  { path: '', pathMatch: 'full', component: Home },
  {
    path: 'section',
    component: SectionLayout,
    data: { area: 'catalogue' },
    providers: [RouteScope],
    children: [
      {
        path: 'detail/:id',
        component: Detail,
        resolve: { item: (route) => `item ${route.paramMap.get('id')}, resolved` },
      },
    ],
  },
];

/** Nothing but an outlet: a root for a render that wants only what the router puts in it. */
export class OutletRoot {}
Component({
  selector: 'ng-fragment-root',
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})(OutletRoot);

/**
 * The same routes with every layout's component taken out. A route with
 * children and no component is "componentless": the router renders its
 * children into its parent's outlet. Paths, data, resolvers, guards and the
 * route's `providers` stay.
 */
export function withoutLayouts(config) {
  return config.map((route) => {
    if (route.children === undefined) {
      return route;
    }
    const { component: _component, loadComponent: _loadComponent, ...rest } = route;
    return { ...rest, children: withoutLayouts(route.children) };
  });
}
