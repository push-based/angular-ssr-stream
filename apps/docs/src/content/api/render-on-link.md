```ts
import { RenderOnLink } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
@Directive({ selector: '[routerLink][renderOn]' })
class RenderOnLink {
  readonly renderOn: InputSignal<'server' | 'browser' | null | undefined>; // required
}
```

## Inputs

| Input      | Type                                         | Description                                                          |
| ---------- | -------------------------------------------- | -------------------------------------------------------------------- |
| `renderOn` | `'server' \| 'browser' \| null \| undefined` | Who renders the page. `null` and `undefined` leave it to the default |

The default is what [`platformRoutes()`](platform-routes.md) was given: `'server'`,
unless you say otherwise.

## Usage

### Leave one page to the browser

A page with no data gains nothing from a fragment. Import the directive next to
`RouterLink`, and say so on the link:

<!-- code ../../../../examples/platform-router/src/app/app.ts -->

### Choose while the app runs

Bind it. With `null`, the link goes by the default again:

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
- **Back and forward follow no link**, so they go by the default.

## See also

- [Choose who renders a page](../platform-router/navigation.md#choose-who-renders-a-page)
- [`renderOn()`](render-on.md), for a navigation started in code
