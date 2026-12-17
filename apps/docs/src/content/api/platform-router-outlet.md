```ts
import { PlatformRouterOutlet } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
@Directive({ selector: 'platform-router-outlet' })
class PlatformRouterOutlet implements RouterOutletContract {
  // Inputs
  readonly renderOn: InputSignal<'server' | 'browser' | RenderOnRule | null | undefined>;

  // Outputs
  readonly activateEvents: EventEmitter<unknown>; // (activate)
  readonly deactivateEvents: EventEmitter<unknown>; // (deactivate)
  readonly attachEvents: EventEmitter<unknown>; // (attach)
  readonly detachEvents: EventEmitter<unknown>; // (detach)

  // Properties
  readonly isActivated: boolean;
  readonly component: object | null;
  readonly activatedComponentRef: ComponentRef<unknown> | null;
  readonly activatedRoute: ActivatedRoute | null;
  readonly activatedRouteData: Data;
}
```

## Inputs

| Input      | Type                                                                                  | Description                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `renderOn` | `'server' \| 'browser' \|` [`RenderOnRule`](render-on-rule.md) `\| null \| undefined` | Who renders the pages the outlet shows, when the navigation and the route do not say. Optional. `null` and `undefined` leave it to the app |

## Outputs

Each emits the page's component.

| Output         | Emits when                                              |
| -------------- | ------------------------------------------------------- |
| `(activate)`   | A page was created, from a fragment or by the browser   |
| `(deactivate)` | A page was destroyed                                    |
| `(attach)`     | A `RouteReuseStrategy` put a page it had stored back in |
| `(detach)`     | A `RouteReuseStrategy` took a page out to store it      |

## Properties

| Property                | Type                            | Description                                                      |
| ----------------------- | ------------------------------- | ---------------------------------------------------------------- |
| `isActivated`           | `boolean`                       | Whether a page is shown                                          |
| `component`             | `object \| null`                | The page's component, `null` when there is none                  |
| `activatedComponentRef` | `ComponentRef<unknown> \| null` | The same component's `ComponentRef`                              |
| `activatedRoute`        | `ActivatedRoute \| null`        | The route the page belongs to                                    |
| `activatedRouteData`    | `Data`                          | That route's data, resolved values included. `{}` without a page |

None of them is a signal: read them when you need them, not in a `computed()`.
`activateWith()`, `deactivate()`, `attach()` and `detach()` are there for the router.
Do not call them.

## Usage

### Put it in the root component

<!-- code ../../../../examples/platform-router/src/app/app.ts -->

The page's component is placed after the element, not inside it. What is around the
outlet is rendered once, with the first page, and a navigation leaves it alone.

### Use an ordinary outlet inside a page

Child routes of a page show in the page's own `<router-outlet />`:

<!-- code ../../../../examples/platform-router/src/app/pages/trail-page.ts -->

### Do something when the page changes

```ts title="src/app/app.ts"
@Component({
  selector: 'app-root',
  imports: [PlatformRouterOutlet],
  template: `<platform-router-outlet (activate)="shown($event)" />`,
})
export class App {
  protected shown(page: unknown): void {
    console.log('Now showing', page);
  }
}
```

### Switch for every page

Bind `renderOn` to decide for everything the outlet shows. Here a setting leaves
all pages to the browser:

```ts title="src/app/app.ts"
@Component({
  selector: 'app-root',
  imports: [PlatformRouterOutlet],
  template: `
    <label>
      <input type="checkbox" [checked]="saveData()" (change)="saveData.set(!saveData())" />
      Use less data
    </label>
    <main><platform-router-outlet [renderOn]="saveData() ? 'browser' : null" /></main>
  `,
})
export class App {
  protected readonly saveData = signal(false);
}
```

A link or a route with a `renderOn` of its own is asked first, so one that says
`'server'` still gets a fragment.

### Get hold of the current page

Query the outlet by its class. There is no `exportAs`, so `#outlet="outlet"` does not
compile:

```ts title="src/app/app.ts"
export class App {
  private readonly outlet = viewChild.required(PlatformRouterOutlet);

  protected currentPage(): object | null {
    return this.outlet().component;
  }
}
```

## Good to know

- **Input binding works.** With `withComponentInputBinding()`, a page's inputs are
  set before it is first rendered, in the browser and on the server.
- **`renderOn` is its only input.** Named outlets and `[routerOutletData]` are not
  supported here. They are in the `<router-outlet />` of a page.
- **It is not a `RouterOutlet`.** It implements the router's
  [`RouterOutletContract`](https://angular.dev/api/router/RouterOutletContract), so a
  query for `RouterOutlet` does not find it.

## See also

- [Show pages with the outlet](../platform-router/outlet.md): nested routes, route
  parameters, and the comparison with `<router-outlet />`.
- [`platformRoutes()`](platform-routes.md)
