```ts
import { renderOn } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
function renderOn(where: 'server' | 'browser'): object;
```

## Parameters

| Parameter | Type                    | Description                    |
| --------- | ----------------------- | ------------------------------ |
| `where`   | `'server' \| 'browser'` | Who renders the page. Required |

## Returns

An object for a navigation's `info` option. It keeps the choice under a symbol, so it
does not get in the way of keys of your own.

## Usage

### Navigate from code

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

### Send `info` of your own

Spread it into your object:

```ts
this.router.navigate(['/trail', id], {
  info: { ...renderOn('browser'), from: 'search' },
});
```

## See also

- [`RenderOnLink`](render-on-link.md), the same choice on a link
- [`platformRoutes()`](platform-routes.md), which sets the default
