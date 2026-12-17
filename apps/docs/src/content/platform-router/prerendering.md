A prerendered page is a file with everything a fragment holds: the page's HTML, the
data Angular hydrates from, the answers to its requests and its stylesheets.
`fetchFragmentFromPage` takes the fragment for a navigation out of that file. No
server renders anything for the click, and an app that is served as files only
gets the server's HTML on a navigation too.

## Take fragments from pages

Provide the loader in the app's config, and say that the browser renders a page
unless its route says otherwise:

```ts title="src/app/app.config.ts"
import {
  FRAGMENT_LOADER,
  fetchFragmentFromPage,
  platformRoutes,
  providePlatformRouter,
} from '@push-based/ngstream-platform-router';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(platformRoutes(routes), withComponentInputBinding()),
    provideClientHydration(withEventReplay()),
    // The browser renders a page, unless its route says that it is prerendered.
    providePlatformRouter({ renderOn: 'browser' }),
    // A prerendered page's HTML is taken from the page itself.
    { provide: FRAGMENT_LOADER, useValue: fetchFragmentFromPage },
  ],
};
```

Then mark the routes you prerender. They are the ones with `RenderMode.Prerender`
in the server's routes:

```ts title="src/app/app.routes.server.ts"
export const serverRoutes: ServerRoute[] = [
  { path: 'packing-list', renderMode: RenderMode.Prerender },
  { path: '**', renderMode: RenderMode.Server },
];
```

```ts title="src/app/app.routes.ts"
{
  path: 'packing-list',
  loadComponent: () => import('./pages/packing-list').then((m) => m.PackingList),
  // Prerendered: see app.routes.server.ts.
  data: renderOn('server'),
}
```

That file is the server's, and the browser has no copy of it. So the route says it
again, in a place the browser reads.

| The navigation leads to           | What happens                                                               |
| --------------------------------- | -------------------------------------------------------------------------- |
| A route with `renderOn('server')` | The browser fetches the page's file, and hydrates what the outlet shows    |
| Any other route                   | The browser renders it, and loads its data. Nothing is asked of the server |

You need no handler for fragments on the server for this:
`createPlatformRouterHandler()` is for pages that are rendered when they are asked
for.

## Why the routes are marked

The loader asks for the page's own URL. Without the mark it would do that for
every navigation, and for a route that is not prerendered the answer costs more
than it gives:

- **A server renders the whole page**, root component and all, to have the browser
  cut one part out of it.
- **A static host sends the app's empty shell.** The loader sees that nothing was
  rendered into it, and the browser renders the page: right, but one request
  late.

With `renderOn: 'browser'` for the app and `renderOn('server')` on the prerendered
routes, the file is fetched only where there is one.

## With a server for the other pages

An app can have both: prerendered pages taken from their files, and the rest
rendered as fragments by [the handler](setup.md). Leave the app's `renderOn` as it
is, and choose the loader by the URL:

```ts title="src/app/app.config.ts"
import {
  FRAGMENT_LOADER,
  type FragmentLoader,
  fetchFragment,
  fetchFragmentFromPage,
} from '@push-based/ngstream-platform-router';

const PRERENDERED = new Set(['/', '/packing-list']);

const loadFragment: FragmentLoader = (url, signal, request) =>
  PRERENDERED.has(url.split('?', 1)[0] ?? url)
    ? fetchFragmentFromPage(url, signal)
    : fetchFragment(url, signal, request);

export const appConfig: ApplicationConfig = {
  providers: [
    // …
    { provide: FRAGMENT_LOADER, useValue: loadFragment },
  ],
};
```

## On a host without a server

Files are all it takes. Two things to know:

- **The visitor has to arrive on a prerendered page.** Angular decides once, when
  the app starts, whether it hydrates. A tab that started from the app's empty
  shell renders every page itself from then on, and
  [the report](limits.md#when-the-browser-renders-instead) says
  `hydration is off`.
- **Requests the page made while it was prerendered are answered from the file**,
  as they are on a page load. The data is as old as the build.

## What is taken from the page

| From the document                              | What it is for                                                                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| The element after `<platform-router-outlet>`   | The page's HTML, layout route included                                                                                     |
| `<script id="ng-state">`                       | The hydration data of that element, the answers to the page's requests, and [the values of its route's resources](data.md) |
| The components' `<style>` elements in `<head>` | Styles the browser does not have yet                                                                                       |
| The `jsaction` attributes in the HTML          | The event types to listen for, with event replay                                                                           |

`@defer` blocks with `hydrate when` work as they do in any fragment.

## Good to know

- **A prerendered page is the same for every query.** `/trails?sort=km` gets the
  file of `/trails`. Leave a page that reads its query to the browser.
- **A tab that is open across a deployment is not given the new build's HTML.**
  The Angular CLI names its script files by their content, so a page of another
  build loads other scripts. The loader sees that, and the browser renders the
  page with the code it has. With `outputHashing` off, it cannot tell.
- **It is for pages Angular rendered whole.** A page NgStream streams arrives in
  parts that a script puts in place, and is not meant to be cut. Use the fragment
  handler there.
- **The `<platform-router-outlet />` has to be in the page's HTML**, which it is
  when the root component renders on the server.

## Where to go next

- [`fetchFragmentFromPage`](../api/fetch-fragment-from-page.md) in the API.
- [Choose who renders a page](navigation.md#choose-who-renders-a-page): every place
  `renderOn` goes.
- [Fallbacks and limits](limits.md).
