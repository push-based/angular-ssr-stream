Links and the router work as before. Once the app is
[set up](setup.md), this asks the server for the next page:

```html
<a routerLink="/trail/3">Larch Saddle</a>
```

So does `router.navigate()`, and so do the browser's back and forward buttons.

## Choose who renders a page

`renderOn` on a `routerLink` says who renders the page that link leads to:

```ts title="src/app/pages/catalog.ts"
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RenderOnLink } from '@push-based/ngstream-platform-router';

@Component({
  selector: 'app-catalog',
  imports: [RouterLink, RenderOnLink],
  template: `
    <a routerLink="/trail/3" renderOn="server">Larch Saddle</a>
    <a routerLink="/settings" renderOn="browser">Settings</a>
  `,
})
export class Catalog {}
```

> [!IMPORTANT]
> Import `RenderOnLink` next to `RouterLink`. Without it, `renderOn="browser"` is
> an attribute that does nothing, and the template still compiles.

| Value                 | Who renders the page                                     |
| --------------------- | -------------------------------------------------------- |
| `'server'`            | The server, or the browser where there is no fragment    |
| `'browser'`           | The browser. No fragment is asked for                    |
| `null` or `undefined` | Whoever the app's default says. Useful with `[renderOn]` |

Leave a page to the browser when:

- **it waits long for one slow part.** The old page stays up until the fragment
  is complete, where the browser would show the new page's loading state;
- **it has no data**, so there is nothing for the server to save;
- **it cannot render alone**, since it uses something
  [from around the outlet](outlet.md#what-a-page-cannot-use).

### Change the default

The default is the server, for every navigation. Turn it around to have only
the links that ask for it use fragments:

```ts title="src/app/app.config.ts"
provideRouter(platformRoutes(routes, { renderOn: 'browser' }));
```

Back and forward follow no link, so they go by this default, whoever rendered
the page the first time.

### Navigate from code

`renderOn()` says the same for a navigation started in code. It goes in `info`:

```ts
import { renderOn } from '@push-based/ngstream-platform-router';

router.navigate(['/trail', 3], { info: renderOn('browser') });
router.navigateByUrl('/trail/3', { info: renderOn('browser') });
```

Spread it to send `info` of your own along:

```ts
router.navigate(['/trail', 3], { info: { ...renderOn('browser'), from: 'menu' } });
```

On a link, `[info]` and `renderOn` work next to each other, as long as `[info]`
is an object.

## Show that a page is loading

The old page stays on the screen until the new one is there. Say that something
is happening, with the router's `currentNavigation()` signal:

```ts title="src/app/app.ts"
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { PlatformRouterOutlet } from '@push-based/ngstream-platform-router';

@Component({
  selector: 'app-root',
  imports: [PlatformRouterOutlet],
  template: `
    <div class="progress" [class.busy]="navigating()" aria-hidden="true"></div>
    <main [attr.aria-busy]="navigating()">
      <platform-router-outlet />
    </main>
  `,
})
export class App {
  private readonly router = inject(Router);
  protected readonly navigating = computed(() => this.router.currentNavigation() !== null);
}
```

Start the animation after a short delay in CSS, so a fast page does not flash
it. If another link is clicked meanwhile, the first fetch is aborted.

## Fetch a page ahead of the click

`FRAGMENT_LOADER` is the function that fetches a fragment. Provide your own to
answer from one that was fetched earlier:

```ts title="src/app/fragment-prefetch.ts"
import { Injectable, inject } from '@angular/core';
import { type FragmentLoader, fetchFragment } from '@push-based/ngstream-platform-router';

/** Fragments fetched ahead of a click, each used once. */
@Injectable({ providedIn: 'root' })
export class FragmentPrefetch {
  private readonly ahead = new Map<string, ReturnType<FragmentLoader>>();

  /** `url` is the page's path and query, as the router has it: `/trail/3`. */
  prefetch(url: string): void {
    if (!this.ahead.has(url)) {
      this.ahead.set(
        url,
        fetchFragment(url).catch(() => null),
      );
    }
  }

  take(url: string): ReturnType<FragmentLoader> | undefined {
    const fragment = this.ahead.get(url);
    this.ahead.delete(url);
    return fragment;
  }
}

export function prefetchingLoader(): FragmentLoader {
  const prefetched = inject(FragmentPrefetch);
  return (url, signal) => prefetched.take(url) ?? fetchFragment(url, signal);
}
```

```ts title="src/app/app.config.ts"
providers: [
  // …
  { provide: FRAGMENT_LOADER, useFactory: prefetchingLoader },
];
```

```html
<a routerLink="/trail/3" (mouseenter)="fragments.prefetch('/trail/3')">Larch Saddle</a>
```

Each prefetch is a render on your server, whether the link is clicked or not. A
fragment also holds data as it was when it was fetched, and this one is kept
until it is used: drop old ones if your data changes often.

## See what a navigation did

When there is no fragment, the browser renders the page and nothing looks wrong.
`PLATFORM_ROUTER` says what happened, and why:

```ts
readonly last = inject(PLATFORM_ROUTER).last;
// { url: '/trail/3', source: 'fragment', loadMs: 31, markupLength: 40120 }
// { url: '/trail/4', source: 'client', reason: 'route reused' }
```

[When the browser renders instead](limits.md#when-the-browser-renders-instead)
has every reason and what to do about it.

## Where to go next

- [How a navigation works](how-it-works.md), from the click to the hydrated page.
- [`RenderOnLink`](../reference/platform-router.md#renderonlink),
  [`renderOn()`](../reference/platform-router.md#renderon) and
  [`FRAGMENT_LOADER`](../reference/platform-router.md#fragment_loader) in the API.
