Angular runs on two platforms, the server and the browser, and its router only
uses the server for the first page. The platform router uses both: for each
navigation, the server or the browser renders the next page.

When it is the server, it renders the component the router is about to show, and
nothing around it. That HTML is called a **fragment**. The browser puts it in the
outlet and hydrates it, instead of building the page itself.

> [!WARNING]
> Experimental: the API may change. Read [the limits](limits.md#limits) before
> you build on it.

## The second page

Server rendering stops after the first page. From then on the browser does all
of it: it loads the next page's code, creates its components, asks the API for
what they show, and renders again as the answers come in. A fragment moves that
work back to the server, for the one part of the page that changes:

<!-- figure navigation -->

What arrives is one response with the component's HTML, the API answers it
was made from, its hydration data and its stylesheets. The header, the menu and
everything else around the outlet are not rendered, not sent and not touched.

In an app that is set up for streaming, a page that waits for data
[arrives in parts](streaming.md): the component at once, with its loading states,
and each part that needed data when the data is there.

## What you write

Your routes go through `platformRoutes()`, and the root component shows them in
`<platform-router-outlet />`:

```ts title="src/app/app.config.ts"
provideRouter(platformRoutes(routes));
```

```angular-html title="src/app/app.html"
<app-header />
<main><platform-router-outlet /></main>
```

On the server, one handler in front of the page handler answers the requests for
fragments:

```ts title="src/worker.ts"
const fragments = createPlatformRouterHandler({ config, allowedHosts });

export default {
  fetch: (request, env) => fragments(request) ?? pages.fetch(request, env),
};
```

Pages, links and `router.navigate()` stay as they are.
[Setting it up](setup.md) has the whole files, then there is a page each for
[the routes](routes.md), [the outlet](outlet.md), [navigating](navigation.md) and
[pages that wait for data](streaming.md).

## What it saves

- **The browser's requests for the page's data.** The server makes them, usually
  from closer to the API, and they come back with the markup. A page that asks
  for one thing and then for another because of it costs the visitor one round
  trip, not two or three.
- **Building the page.** Angular hydrates what is there: it keeps the server's
  elements and attaches listeners and bindings to them. In the movie browser, a
  click from the list to a movie keeps all 415 elements the server rendered, and
  the browser sends no request to the API.
- **Sending the page around it.** When it was measured, the movie page was 136 kB
  as a document and 69 kB as a fragment, both uncompressed.

## What it costs

- **The old page stays up until the new one is there.** A fragment that is sent
  whole is sent when its last request has answered. A page that takes two
  seconds to load is then two seconds of no visible change after the click,
  where the browser's own render would show its loading state.
  [Send it in parts](streaming.md) and the new page is there at once, loading
  states included. Until you do, show that a navigation is going on, with the
  router's `currentNavigation()` for instance.
- **The server renders on every navigation**, not only on the first load.
- **The page's code is still loaded.** Hydrating needs it. It is fetched at the
  same time as the fragment, so it adds nothing to the wait unless it is the
  slower of the two.

## When to use it

It fits pages that are mostly data: a detail page, a search result, a list. A
page that waits long for one slow part needs its fragment
[in parts](streaming.md), or the click feels slower than it was. It gains little
on a page with no data, where the browser has everything once the code is
loaded.

The routes are wrapped once, for the whole app. A link, a route, the outlet or the
app's config can then
[say who renders a page](navigation.md#choose-who-renders-a-page), the server or the
browser, or give a rule that decides at each click. A
route for which the server has no fragment is rendered by the browser, as it
would be without the package, so nothing breaks where it does not apply; see
[When the browser renders instead](limits.md#when-the-browser-renders-instead).

## What it needs

- **Angular 21.2.13 or later, or 22.** Older versions cannot start an app on a
  server without its root component.
- **`provideClientHydration()`**, as for any server-rendered Angular app.
- **A server that can answer a click.** It runs your Angular app, and has one
  function in front of the page handler.

It does not need streaming or one of this project's adapters. The first page can
be rendered by Angular itself, prerendered, or streamed. A fragment in parts
needs two providers in the app config, and still no adapter; see
[What it needs](streaming.md#what-it-needs).

## See it

[The platform router demo](https://ngstream-fragments-demo.chris-holder.workers.dev/)
has three pages and a log: what each navigation fetched, how long it took, and
how many API requests the browser made. Turn fragments off and repeat a click to
compare. [Angular Movies](https://ngstream-movies.chris-holder.workers.dev/)
uses it on every route.

Next: [Setting it up](setup.md).
