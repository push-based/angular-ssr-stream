```ts
import { RenderOnLink } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
@Directive({ selector: '[routerLink][renderOn]' })
class RenderOnLink {
  readonly renderOn: InputSignal<'server' | 'browser' | RenderOnRule | null | undefined>; // required
}
```

## Inputs

| Input      | Type                                                                                  | Description                                                                                 |
| ---------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `renderOn` | `'server' \| 'browser' \|` [`RenderOnRule`](render-on-rule.md) `\| null \| undefined` | Who renders the page, or a rule that says so. `null` and `undefined` leave it to the others |

A link is asked first. When it says nothing, the route decides, then the outlet,
then the app: [Choose who renders a page](../platform-router/navigation.md#choose-who-renders-a-page).

## Usage

### Decide for one link

Import the directive next to `RouterLink`, and say on the link who renders its
page:

```ts title="src/app/pages/trail-list.ts"
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RenderOnLink } from '@push-based/ngstream-platform-router';

@Component({
  selector: 'app-trail-list',
  imports: [RenderOnLink, RouterLink],
  template: `<a routerLink="/trail/1" renderOn="browser">Larch Saddle</a>`,
})
export class TrailList {}
```

When every link to a page would say the same, say it once,
[on the route](render-on.md#say-it-for-a-route).

### Choose while the app runs

Bind it. With `null`, the link leaves it to the route, the outlet and the app again:

```ts title="src/app/pages/trail-list.ts"
@Component({
  selector: 'app-trail-list',
  imports: [RenderOnLink, RouterLink],
  template: `<a routerLink="/trail/1" [renderOn]="slow() ? 'browser' : null">Larch Saddle</a>`,
})
export class TrailList {
  protected readonly slow = signal(false);
}
```

### Give a rule

Bind a [rule](render-on-rule.md) from a property of the component. It is asked
when the link is clicked:

```ts title="src/app/pages/trail-list.ts"
@Component({
  selector: 'app-trail-list',
  imports: [RenderOnLink, RouterLink],
  template: `<a routerLink="/trail/1" [renderOn]="untilLoaded">Larch Saddle</a>`,
})
export class TrailList {
  protected readonly untilLoaded = serverUntilLoaded;
}
```

### Send `info` along

The choice travels in the navigation's `info`, next to what you put there yourself:

```html
<a routerLink="/trail/1" renderOn="browser" [info]="{ from: 'menu' }">Larch Saddle</a>
```

`[info]` has to be an object then. With any other value `renderOn` is ignored, and a
warning is logged.

## Good to know

- **Do not forget the import.** Without it `renderOn="browser"` is an attribute that
  does nothing, and the template still compiles.
- **`'server'` is a preference.** Where the server has no fragment, the browser
  renders the page.
- **Back and forward follow no link**, so they go by the route, the outlet and the app.

## See also

- [Choose who renders a page](../platform-router/navigation.md#choose-who-renders-a-page)
- [`renderOn()`](render-on.md), for a route and for a navigation started in code
