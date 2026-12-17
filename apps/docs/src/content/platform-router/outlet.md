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

`<platform-router-outlet />` has no inputs and no outputs. This is how it compares:

| Feature                                              | `<router-outlet />` | `<platform-router-outlet />`                                                                                           |
| ---------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Lazy routes, guards, redirects, titles               | Yes                 | Yes                                                                                                                    |
| `withViewTransitions()`                              | Yes                 | Yes                                                                                                                    |
| `ActivatedRoute` in the page                         | Yes                 | Yes                                                                                                                    |
| `(activate)`, `(deactivate)`, `(attach)`, `(detach)` | Yes                 | **No, and nothing says so**: the template compiles and the handler never runs. [Do this instead](#react-to-a-new-page) |
| `withComponentInputBinding()`                        | Yes                 | No. Inputs of the page stay unset, and a required one throws NG0950. [Do this instead](#read-route-parameters)         |
| `name`, for named outlets                            | Yes                 | No. It is always the primary outlet, and a `name` attribute is ignored                                                 |
| `[routerOutletData]`                                 | Yes                 | No: the template does not compile (NG8002)                                                                             |
| `#outlet="outlet"`                                   | Yes                 | No: the template does not compile (NG8003). [Use a query](#get-hold-of-the-page)                                       |
| A `RouteReuseStrategy` that stores pages             | Yes                 | Written, but never tried                                                                                               |

None of this applies to the `<router-outlet />` inside a page. It works in full
there, input binding and `(activate)` included, in a fragment too.

## Read route parameters

Without input binding, a page reads its parameters from `ActivatedRoute`:

```ts title="src/app/pages/trail.ts"
export class Trail {
  private readonly route = inject(ActivatedRoute);

  /** A signal: it follows the URL when the router keeps this component. */
  protected readonly id = toSignal(this.route.paramMap.pipe(map((params) => params.get('id'))));
}
```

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

In place of `(activate)`, listen to the router. At `NavigationEnd` the new page
is in the outlet:

```ts title="src/app/app.ts"
export class App {
  private readonly outlet = viewChild.required(PlatformRouterOutlet);

  constructor() {
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => console.log('Now showing', this.outlet().component));
  }
}
```

It also fires when the router keeps the component and only a parameter changed,
which `(activate)` does not.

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
