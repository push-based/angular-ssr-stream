```ts
import { fetchFragmentFromPage, fragmentOfPage } from '@push-based/ngstream-platform-router';
```

```ts title="Signature"
const fetchFragmentFromPage: FragmentLoader;

function fragmentOfPage(html: string, url: string): FragmentPayload | null;
```

`fetchFragmentFromPage` is a [`FragmentLoader`](fragment-loader.md): it fetches the
document at the page's URL and returns `fragmentOfPage()` of it.

## Parameters

Of `fragmentOfPage()`:

| Parameter | Type     | Description                                                                      |
| --------- | -------- | -------------------------------------------------------------------------------- |
| `html`    | `string` | A page's document, as the server sent it or as it was prerendered                |
| `url`     | `string` | The page's path and query, as the router has it. It becomes the fragment's `url` |

## Returns

The fragment: what the page's root outlet shows, with what hydration needs. Or
`null`, and the browser renders the page, when:

- the answer is not `200`, or is not HTML;
- the document has no `<platform-router-outlet>`, or nothing was rendered after
  it: the app's empty shell, which a static host sends for a route that was not
  prerendered;
- the document has no transfer state;
- the page is of another build: it loads none of the scripts this tab runs.

`fetchFragmentFromPage` gives up after ten seconds.

## Usage

### Take every fragment from its page

```ts title="src/app/app.config.ts"
export const appConfig: ApplicationConfig = {
  providers: [
    // …
    providePlatformRouter({ renderOn: 'browser' }),
    { provide: FRAGMENT_LOADER, useValue: fetchFragmentFromPage },
  ],
};
```

With `data: renderOn('server')` on the routes that are prerendered.
[Use prerendered pages](../platform-router/prerendering.md) has the whole setup,
and says why the routes are marked.

### Take some from their pages, and the rest from the server

```ts title="src/app/app.config.ts"
const PRERENDERED = new Set(['/', '/packing-list']);

const loadFragment: FragmentLoader = (url, signal, request) =>
  PRERENDERED.has(url.split('?', 1)[0] ?? url)
    ? fetchFragmentFromPage(url, signal)
    : fetchFragment(url, signal, request);
```

### Cut a document you fetched yourself

`fragmentOfPage()` is the cut without the fetch, for a loader that gets its pages
another way: from a cache, or ahead of the click.

```ts
const loadFragment: FragmentLoader = async (url, signal) => {
  const html = await pages.get(url, signal);
  return html === null ? null : fragmentOfPage(html, url);
};
```

## Good to know

- **It runs in the browser.** `fragmentOfPage()` parses the document with
  `DOMParser`.
- **It sends nothing to the server.** A loader's third argument, the values of
  route resources with `toServer`, is not used: a file cannot take them.
- **The fragment has no `build`.** A page does not carry the id that
  [`platformRouterBuild()`](platform-router-build.md) compiles in. Pages of
  another build are told apart by the scripts they load.
- **A page with a query gets the file of its path** on a static host.

## See also

- [Use prerendered pages](../platform-router/prerendering.md)
- [`FRAGMENT_LOADER`](fragment-loader.md), where it goes
- [`renderOn()`](render-on.md), to say which routes are prerendered
