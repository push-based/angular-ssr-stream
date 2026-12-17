The server render cache goes on top of an app whose pages already stream. If yours
do not yet, start with [Installation](../getting-started/installation.md).

```bash
npm install @push-based/ngstream-ssr-cache@next
```

> [!NOTE]
> The `@push-based` packages are not on npm yet, so this command fails today. Until
> the first release you can try this setup in the repository, where
> [`apps/demos/ssr-cache`](../../../../../apps/demos/ssr-cache) is an app that has it:
>
> ```bash
> git clone https://github.com/push-based/ngstream.git
> cd ngstream
> pnpm install
> pnpm dev:ssr-cache
> ```

## 1. Turn it on, on the server

```ts title="src/app/app.config.server.ts"
import { provideSsrCache } from '@push-based/ngstream-ssr-cache/server';

const serverConfig: ApplicationConfig = {
  providers: [provideServerRendering(), provideSsrCache()],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
```

The browser's config stays as it is. The config has to be made once, outside the
function that answers a request, as it is here: what has been rendered is kept
with it.

## 2. Say what to keep, and by what key

`*ssrCache` goes on a component:

```ts title="src/app/pages/movie-list-page.ts"
import { SsrCache } from '@push-based/ngstream-ssr-cache';

@Component({
  imports: [SsrCache, MovieList],
  template: `
    <section>
      @defer (on immediate; hydrate when movies()) {
        <movie-list *ssrCache="listKey()" [movies]="movies() ?? []" />
      }
    </section>
  `,
})
export class MovieListPage {
  readonly movies = toSignal(inject(HttpClient).get<Movie[]>('/api/popular'));

  readonly listKey = computed(() =>
    this.movies()
      ?.map((movie) => `${movie.id}.${movie.rating}`)
      .join(),
  );
}
```

The key says everything the component shows. Here that is which movies, in which
order, and their ratings. If the API has a version or a date for the list, that is
a shorter key. [What a key has to say](limits.md#what-a-key-has-to-say) is the part
to get right.

| The key is            | What happens                                                          |
| --------------------- | --------------------------------------------------------------------- |
| A string              | Reused if the server has rendered this component with it, kept if not |
| `null` or `undefined` | Nothing is rendered yet: the data for the key is not there            |
| `false`               | Rendered, and not kept: for a signed-in visitor, for instance         |

Nothing is rendered without a key in the browser either, so `*ssrCache` also does
what an `@if` around the component would.

## What to put it on

- **Something large.** A whole list, a menu, a footer. One part around a list
  gains more than one for each item, unless the items change one at a time.
- **Something that gets all it shows through its inputs.** Then the inputs are
  what the key is made of.
- **Something shared.** A part that every visitor has their own version of is
  kept for each of them and reused for none.

## Check that it works

In development nothing is reused: each part is rendered again and
[compared](limits.md#the-check) with what was kept. So build the app, and make the
store yourself to read its counts:

```ts title="src/app/app.config.server.ts"
import { SsrCacheStore, provideSsrCache } from '@push-based/ngstream-ssr-cache/server';

export const store = new SsrCacheStore();

const serverConfig: ApplicationConfig = {
  providers: [provideServerRendering(), provideSsrCache({ store })],
};
```

```ts
store.stats();
// { reused: 41, rendered: 2, checked: 0, different: 0, entries: 2 }
```

Load the page twice. `rendered` counts the first time, `reused` the second. If
`reused` stays at 0, look in the server's log for `[ssr-cache]`: a part that
cannot be kept says why, once. The reasons are under
[What can be kept](limits.md#what-can-be-kept).
