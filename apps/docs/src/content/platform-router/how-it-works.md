This follows one click, from `/list` to `/movie/7`, through the browser and the
server. Nothing in Angular is patched for it: the outlet is built on the
router's public `RouterOutletContract`, and hydration is Angular's own.

## The navigation

1. **The router matches the URL** and runs guards, as always.
2. **A resolver asks for the fragment.** `platformRoutes()` put it on a route
   around yours, one with no path and no component. It fetches
   `/_fragment/movie/7`. The router waits for resolvers before it shows
   anything, so the old page stays up. The route's lazy component is loaded at
   the same time.
3. **The server renders the component**; see [below](#on-the-server).
4. **The fragment's API answers go into transfer state**, as soon as it has
   arrived. The router then runs your routes' own resolvers and resources. Their
   requests are answered from the fragment, so none reaches the network. A route's
   resources with [`transferResources()`](data.md#route-resources) are given the
   values the server loaded, and do not run their loaders.
5. **The rest of the fragment is folded into the page.** The browser adds its
   hydration data to the page's own, and the stylesheets it does not have yet to
   `<head>`.
6. **`<platform-router-outlet />` puts the HTML in the document** and creates the
   component on it. Angular hydrates: the elements are kept, and listeners and
   bindings are attached.
7. **The component asks for its data**, as it would on any navigation. Those
   requests are answered from the fragment too.

The answers are dropped when the page has settled, or when the navigation was
given up.

If another navigation starts before the fragment is there, the fetch is aborted
and the new one takes over.

## On the server

A page render starts the app with its root component. A fragment render starts it
without one:

1. The app is created from the same server config, with an empty document.
2. Its router navigates to the URL. Guards, resolvers, redirects and lazy routes
   run as they do for a page.
3. The component the router settled on is created the way an outlet creates it,
   with the route's own injectors.
4. The server waits until it is stable, every request included, and renders its
   `@defer` blocks.
5. It sends the component's HTML with everything hydration needs.

A request is a `GET`. When a route sends its resources' values to the server
([`toServer`](data.md#send-values-to-the-server)), it is a `POST` with those values
as its body, and the server's resources start with them.

Nothing above the outlet exists in that render. That is the point, since the
browser has it already, and it is also a limit: a page that injects a component
from around the outlet fails to render there.

## What is sent

The response is JSON, always with `Cache-Control: no-store`, since a fragment is
as personal as the page it is part of:

| Field    | What it holds                                                                     |
| -------- | --------------------------------------------------------------------------------- |
| `url`    | The URL the server's router ended up on                                           |
| `build`  | The build of the server, when the app is built with `platformRouterBuild()`       |
| `markup` | The component's host element and everything in it                                 |
| `state`  | Transfer state: the hydration data, the API answers, and the values of resources  |
| `events` | The types of event the markup listens for, for event replay                       |
| `styles` | The stylesheets of its components, so that nothing is unstyled before it hydrates |

## Why it needs names for templates

Hydration data refers to each template, the content of an `@if` or a `@for`, by
an id. Angular numbers them in the order a server process first met them, so two
processes, or two renders of different pages, disagree. One page never notices.
A fragment would, because it comes from a later render and often from another
process.

Every template is therefore given a name made from its component and its place in
it; see [Template names](../concepts/internals.md#template-names). On the server
the outlet does that for a page Angular renders, before Angular numbers anything,
and NgStream's renderer does it for a page it streams.

## How it goes together with streaming

The first load is a streamed page. A click can come while that page is still
arriving, and it works: the fragment is hydrated, and the rest of the stream
finds its place around it.

A fragment itself is not streamed. The data model was chosen so that it can be,
with the same chunks a page uses. How that would work is written down in
[the research record](../../../../../docs/partial-html-updates/fragment-navigation.md#5-how-fragments-and-out-of-order-streaming-join),
with everything that was measured so far.
