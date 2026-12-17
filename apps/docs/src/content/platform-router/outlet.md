`<platform-router-outlet />` marks the place where the router shows a page. It stands
where the app's outermost `<router-outlet />` was:

```ts title="src/app/app.ts"
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlatformRouterOutlet } from '@push-based/ngstream-platform-router';

@Component({
  selector: 'app-root',
  imports: [RouterLink, PlatformRouterOutlet],
  template: `
    <header>
      <a routerLink="/">Trails</a>
    </header>
    <main>
      <platform-router-outlet />
    </main>
  `,
})
export class App {}
```

When the navigation brought a fragment, the outlet puts its HTML in the page and
creates the component on it, so Angular hydrates what the server rendered. When
there is none, it creates the component as `<router-outlet />` does.

Either way the component is placed **after** the outlet's element, not inside
it. At `/trail/3` the page holds:

```html
<main>
  <platform-router-outlet></platform-router-outlet>
  <app-trail>…</app-trail>
</main>
```

Everything around the outlet, the header here, is rendered once, with the page
load. A fragment does not hold it, and a navigation does not touch it.

## Nested routes

Use `<platform-router-outlet />` once, in the root component. A page with child routes
keeps an ordinary `<router-outlet />` for them:

```ts title="src/app/app.routes.ts"
export const routes: Routes = [
  { path: '', component: Home },
  {
    path: 'account',
    component: Account,
    children: [
      { path: 'profile', component: Profile },
      { path: 'orders', component: Orders },
    ],
  },
];
```

```ts title="src/app/pages/account.ts"
import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-account',
  imports: [RouterLink, RouterOutlet],
  template: `
    <nav>
      <a routerLink="profile">Profile</a>
      <a routerLink="orders">Orders</a>
    </nav>
    <router-outlet />
  `,
})
export class Account {}
```

What the server renders depends on what is new in the root outlet:

| From               | To                 | What happens                                                                       |
| ------------------ | ------------------ | ---------------------------------------------------------------------------------- |
| `/`                | `/account/profile` | One fragment, with `Account` and `Profile` inside it                               |
| `/account/profile` | `/account/orders`  | No fragment. `Account` stays, and the browser renders `Orders` in the inner outlet |
| `/account/orders`  | `/`                | One fragment, with `Home`                                                          |

## What it supports

Most of what you do with the root `<router-outlet />` works the same here:

| Feature                                              | `<router-outlet />` | `<platform-router-outlet />`                                                     |
| ---------------------------------------------------- | ------------------- | -------------------------------------------------------------------------------- |
| Lazy routes, guards, redirects, titles               | Yes                 | Yes                                                                              |
| `withViewTransitions()`                              | Yes                 | Yes                                                                              |
| `ActivatedRoute` in the page                         | Yes                 | Yes                                                                              |
| `withComponentInputBinding()`                        | Yes                 | Yes, on the server too. [Read route parameters](#read-route-parameters)          |
| `(activate)`, `(deactivate)`, `(attach)`, `(detach)` | Yes                 | Yes. [React to a new page](#react-to-a-new-page)                                 |
| A `RouteReuseStrategy` that stores pages             | Yes                 | Yes. A page that is put back is the stored one, so no fragment is fetched for it |
| `name`, for named outlets                            | Yes                 | No. It is always the primary outlet, and a `name` attribute is ignored           |
| `[routerOutletData]`                                 | Yes                 | No: the template does not compile (NG8002)                                       |
| `#outlet="outlet"`                                   | Yes                 | No: the template does not compile (NG8003). [Use a query](#get-hold-of-the-page) |

None of this applies to the `<router-outlet />` inside a page. It works in full
there, in a fragment too.

## Read route parameters

With `withComponentInputBinding()`, the router sets a page's inputs from the URL
and the route. Turn it on next to `platformRoutes()`:

```ts title="src/app/app.config.ts"
provideRouter(platformRoutes(routes), withComponentInputBinding());
```

An input takes the value that has its name. For `/trail/3?tab=map` and this route:

```ts title="src/app/app.routes.ts"
{ path: 'trail/:id', component: Trail, data: { season: 'summer' } }
```

the page gets all three:

```ts title="src/app/pages/trail.ts"
import { Component, input } from '@angular/core';

@Component({
  selector: 'app-trail',
  template: `<h1>Trail {{ id() }}</h1>`,
})
export class Trail {
  readonly id = input.required<string>(); // '3', from the path
  readonly tab = input<string>(); // 'map', from the query
  readonly season = input<string>(); // 'summer', from the route's data
}
```

They are set before the page is first rendered, on the server for a fragment and
again in the browser when it hydrates, so a required input is safe. When only a
parameter changes, from `/trail/3` to `/trail/4`, the router keeps the component
and sets the inputs again.

Without it, read them from `ActivatedRoute`, as in any Angular app.

## Get hold of the page

Query the outlet by its class:

```ts title="src/app/app.ts"
export class App {
  private readonly outlet = viewChild.required(PlatformRouterOutlet);

  currentPage(): object | null {
    return this.outlet().component;
  }
}
```

`component` is `null` when the outlet shows nothing, where `RouterOutlet`
throws. The other members are in
[the API](../reference/platform-router.md#platformrouteroutlet). None is a signal: read them
when you need them, not in a `computed()`.

## React to a new page

The outlet tells when a page is created and when it is destroyed, with the page's
component as `$event`:

```ts title="src/app/app.ts"
@Component({
  selector: 'app-root',
  imports: [PlatformRouterOutlet],
  template: `
    <main>
      <platform-router-outlet (activate)="shown($event)" (deactivate)="gone($event)" />
    </main>
  `,
})
export class App {
  protected shown(page: unknown): void {
    console.log('Now showing', page);
  }

  protected gone(page: unknown): void {
    console.log('No longer showing', page);
  }
}
```

| Output         | Emits the page's component when                        |
| -------------- | ------------------------------------------------------ |
| `(activate)`   | It was created, from a fragment or by the browser      |
| `(deactivate)` | It was destroyed                                       |
| `(detach)`     | A `RouteReuseStrategy` took it out, to keep it         |
| `(attach)`     | A `RouteReuseStrategy` put the one it had kept back in |

- `(activate)` also runs while the server renders the whole page. It does not for
  a fragment: that has no root component, and so no outlet.
- None of them runs when the router keeps the component and only a parameter
  changed. Listen to the router's `NavigationEnd` event for those.

## What a page cannot use

On the server, the page is rendered alone: the root component and everything
around the outlet do not exist. A page that injects something they provide
fails there, with NG0201 in the server's log, and the browser renders it
instead. Provide what a page needs in the app config, on its route or in a
service with `providedIn: 'root'`.

## Where to go next

- [Navigate between pages](navigation.md): choose who renders a page, and show
  that one is loading.
- [Fallbacks and limits](limits.md): why a page was rendered by the browser.
- [`PlatformRouterOutlet`](../reference/platform-router.md#platformrouteroutlet) in the API.
