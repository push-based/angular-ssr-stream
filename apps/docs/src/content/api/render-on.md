```ts
import { renderOn } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
function renderOn(where: RenderOnChoice): Record<symbol, RenderOnChoice>;

type RenderOnChoice = 'server' | 'browser' | RenderOnRule;
```

## Parameters

| Parameter | Type                                                           | Description                                                                |
| --------- | -------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `where`   | `'server' \| 'browser' \|` [`RenderOnRule`](render-on-rule.md) | Who renders the page, or a rule that says so for each navigation. Required |

## Returns

An object for a navigation's `info`, or for a route's `data`. It keeps the choice
under a symbol, so it does not get in the way of keys of your own, and a page's
inputs are not bound to it.

## Usage

### Say it for a route

In the route's `data`, it holds for every navigation that leads there: links,
code, back and forward.

<!-- code ../../../../examples/platform-router/src/app/app.routes.ts -->

A route's children go by it too, unless one has a `renderOn()` of its own.

### Navigate from code

In a navigation's `info`, it holds for that navigation, whatever the route says:

```ts title="src/app/pages/trail-search.ts"
import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { renderOn } from '@push-based/ngstream-platform-router';

@Component({
  selector: 'app-trail-search',
  template: `
    <input #id aria-label="Trail number" />
    <button type="button" (click)="open(id.value)">Open</button>
  `,
})
export class TrailSearch {
  private readonly router = inject(Router);

  protected open(id: string): void {
    this.router.navigate(['/trail', id], { info: renderOn('browser') });
  }
}
```

`navigateByUrl()` takes it in the same place.

### Keep `info` or `data` of your own

Spread it into your object:

```ts
this.router.navigate(['/trail', id], {
  info: { ...renderOn('browser'), from: 'search' },
});
```

```ts
{ path: 'packing-list', component: PackingList, data: { ...renderOn('browser'), section: 'gear' } }
```

### Give a rule

Anywhere a value goes, a [rule](render-on-rule.md) goes too. This route is
rendered by the server until the browser has its code:

```ts
{
  path: 'trail/:id',
  loadComponent: () => import('./pages/trail-page').then((m) => m.TrailPage),
  data: renderOn(serverUntilLoaded),
}
```

## Good to know

- **`'server'` is a preference.** Where the server has no fragment, the browser
  renders the page.
- **A navigation's `info` is asked before a route's `data`**, and both before the
  outlet and the app. [Choose who renders a page](../platform-router/navigation.md#choose-who-renders-a-page)
  has the whole order.
- **It reads the route's own `data`**, from the last route the navigation leads to
  up to the first. Angular's rules for which `data` a child inherits do not apply.

## See also

- [`RenderOnLink`](render-on-link.md), the same choice on a link
- [`providePlatformRouter()`](provide-platform-router.md), which sets the default
- [`RenderOnRule`](render-on-rule.md)
