<p align="center">
  <img
    src="https://raw.githubusercontent.com/push-based/angular-ssr-stream/main/press-kit/logo/png/angular-ssr-stream-logo.png"
    alt="angular-ssr-stream"
    width="500"
  />
</p>

# @push-based/angular-ssr-stream-fragments

Fragment navigation for Angular. On a navigation inside the running app, the
server renders the component the router is about to show, alone, and the
browser hydrates that markup instead of rendering the page itself. It builds on
[`@push-based/angular-ssr-stream-core`](https://www.npmjs.com/package/@push-based/angular-ssr-stream-core),
whose renderer the page itself has to come from.

**Experimental.** A fragment is sent whole, not streamed, and the API may
change. It needs Angular 21.2.13 or later, or 22.

```bash
npm install @push-based/angular-ssr-stream-core@next @push-based/angular-ssr-stream-fragments@next
```

```ts
// src/app/app.config.ts: every route gets fragment navigation
import { fragmentRoutes } from '@push-based/angular-ssr-stream-fragments';

provideRouter(fragmentRoutes(routes));
```

```ts
// src/app/app.ts: the root outlet, in place of <router-outlet />
import { FragmentOutlet } from '@push-based/angular-ssr-stream-fragments';

@Component({
  selector: 'app-root',
  imports: [FragmentOutlet],
  template: `<fragment-outlet />`,
})
export class App {}
```

```ts
// The server entry, in front of the page handler
import { createFragmentHandler } from '@push-based/angular-ssr-stream-fragments/server';

const fragments = createFragmentHandler({ config, allowedHosts });

export default {
  fetch: (request, env) => fragments(request) ?? page.fetch(request, env),
};
```

A link can say who renders its page, with `RenderOnLink` in the component's
`imports`:

```html
<a routerLink="/trail/3" renderOn="browser">Larch Saddle</a>
```

- [The docs](https://push-based.github.io/angular-ssr-stream/docs/reference/fragments):
  the whole setup, what happens on a navigation, the API and the limits.
- [The live demo](https://angular-ssr-stream-fragments-demo.chris-holder.workers.dev/),
  and [its source](https://github.com/push-based/angular-ssr-stream/tree/main/apps/demos/fragments).
