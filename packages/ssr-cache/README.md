<p align="center">
  <img
    src="https://raw.githubusercontent.com/push-based/ngstream/main/press-kit/logo/png/ngstream-logo.png"
    alt="NgStream"
    width="500"
  />
</p>

# @push-based/ngstream-ssr-cache

A server render cache for Angular. What the server has rendered of a component is
kept, and written into the next response that has the same key. The rest of the
page is rendered for its visitor, and the browser hydrates all of it as usual. It
builds on
[`@push-based/ngstream-core`](https://www.npmjs.com/package/@push-based/ngstream-core),
whose renderer the page has to come from.

**Experimental.** It keeps one component at a time, in one server process's
memory, and the API may change. It needs Angular 19.2.22, 20.3.21, 21.2.13 or
later in those versions, or 22.

```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-ssr-cache@next
```

```ts
// src/app/app.config.server.ts
import { provideSsrCache } from '@push-based/ngstream-ssr-cache/server';

const serverConfig: ApplicationConfig = {
  providers: [provideServerRendering(), provideSsrCache()],
};
```

```ts
// On a component, with a key that says everything it shows
import { SsrCache } from '@push-based/ngstream-ssr-cache';

@Component({
  imports: [SsrCache, MovieList],
  template: `<movie-list *ssrCache="listKey()" [movies]="movies()" />`,
})
export class MovieListPage {}
```

A key that says too little shows one visitor what was rendered for another. In
development every part is rendered again and compared, and nothing is reused, so
that such a key is found. In production, `checkRate` does the same for as many
requests as you say.

- [The docs](https://push-based.github.io/ngstream/docs/caching/overview): what it
  saves and what it does not, the setup, what a key has to say, and the limits.
- [A demo](https://github.com/push-based/ngstream/tree/main/apps/demos/ssr-cache),
  to run from a clone with `pnpm run dev:ssr-cache`.
