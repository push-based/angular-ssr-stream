A small trail guide: a list, a page per trail with two tabs, and a packing list. It is
an app made by `ng new --ssr`, with Angular's own server and nothing else from this
project. Each file is here as a whole, taken from
[the repository](../../../../examples/platform-router), where it is built with every
change.

## What happens in it

| You click                    | Who renders it | Why                                                                    |
| ---------------------------- | -------------- | ---------------------------------------------------------------------- |
| Larch Saddle, in the list    | The server     | A new page in the root outlet. One request, and none to the API        |
| Reviews, on the trail's page | The browser    | The page stays, and only its inner outlet changes                      |
| About, on the trail's page   | The browser    | The same. It asks the server for the ranger's note, which only it has  |
| Trails, in the header        | The server     | A new page in the root outlet again                                    |
| Packing list, in the header  | The browser    | Its route says `renderOn('browser')`: the page has no data to wait for |

The line at the bottom of the app says the same after every click.

## Run it

```bash
git clone https://github.com/push-based/ngstream.git
cd ngstream
pnpm install
pnpm nx dev example-platform-router
```

Then open `http://localhost:4200`.

## The app

The routes are ordinary Angular routes. A trail's has resources, and the packing
list's says that the browser renders it:

<!-- code ../../../../examples/platform-router/src/app/app.routes.ts -->

`platformRoutes()` goes around them in the config. The pages take route parameters
and resources as inputs, so `withComponentInputBinding()` and
`withRouterResources()` are there too:

<!-- code ../../../../examples/platform-router/src/app/app.config.ts -->

The root component has the outlet, and says while a navigation is going on:

<!-- code ../../../../examples/platform-router/src/app/app.ts -->

## The pages

They know nothing of the platform router. The list loads its trails:

<!-- code ../../../../examples/platform-router/src/app/pages/trail-list.ts -->

A trail's page has an outlet of its own for its two tabs. It loads the trail
itself, and gets today's conditions from its route:

<!-- code ../../../../examples/platform-router/src/app/pages/trail-page.ts -->

The route loads those with `fetch()`. `transferResources()` sends what the server
loaded to the browser, which then does not ask again; see [Load data](data.md):

<!-- code ../../../../examples/platform-router/src/app/trail-resources.ts -->

The "About" tab shows the rangers' latest note, which its route loads on the
server only:

<!-- code ../../../../examples/platform-router/src/app/pages/trail-about.ts -->

<!-- code ../../../../examples/platform-router/src/app/note-resources.ts -->

The log is behind a token that only the server's config provides, so the browser
has none of the code that reads it:

<!-- code ../../../../examples/platform-router/src/app/ranger-log.ts -->

<!-- code ../../../../examples/platform-router/src/app/app.config.server.ts -->

<!-- code ../../../../examples/platform-router/src/app/ranger-log.server.ts -->

The "Reviews" tab loads its own:

<!-- code ../../../../examples/platform-router/src/app/pages/trail-reviews.ts -->

The packing list has no data, only state:

<!-- code ../../../../examples/platform-router/src/app/pages/packing-list.ts -->

## The line at the bottom

<!-- code ../../../../examples/platform-router/src/app/navigation-log.ts -->

## The server

The file `ng new --ssr` writes, with an API and the handler for fragments added:

<!-- code ../../../../examples/platform-router/src/server.ts -->

<!-- code ../../../../examples/platform-router/src/trails.ts -->

## Where to go next

- [Setting it up](setup.md), in an app of your own.
- [Define routes](routes.md), [data](data.md), [the outlet](outlet.md) and
  [navigation](navigation.md), one at a time.
