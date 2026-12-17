How the server render cache works, what else was tried, and what it measured.
The package has the first of the three keys below. The other two were built in a
prototype in December 2026, and nothing of them can be installed. The full record, with the
prototype's source and every table, is in
[the research folder](../../../../../docs/component-ssr-cache/README.md).

## More than HTML has to be kept

A part's HTML is the easy half. A server render also writes data for hydration,
and most of it only makes sense in the response it was written for:

| What                                    | Why it can't be pasted as it is                                                                      |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| The `ngh` numbers on elements           | They are positions in a list that each response numbers from zero                                    |
| The ids of `@defer` blocks              | Numbered from zero in each response too                                                              |
| The types of event the part listens for | The page names them once. Leave one out, and a click made before hydration is lost without a message |
| The components' stylesheets             | Angular adds them when a component renders. A kept component does not                                |
| The API answers the part was made from  | The browser needs them to hydrate, or it asks the API again                                          |

The HTML is kept with the first and the third of these and renumbered for the
response it goes into. The component still runs, so its stylesheets and the API's
answers are there anyway, and a component with a `@defer` block in it that has a `hydrate`
trigger is not kept. The prototype's result was compared with a page rendered in full: the
two are the same document, apart from numbering. A small test page was also
loaded in Chrome with Angular in development mode, which checks every node. With
kept parts it hydrated the same 55 components and 656 nodes as without, and
logged nothing. The package is checked the same way in CI, in production and
development builds, on every Angular version it supports.

One obstacle has gone since. Hydration data also names templates, and Angular's
names differ from one server process to the next, which tied a kept part to the
process that made it. The renderer now gives templates
[the same names everywhere](../concepts/internals.md#template-names). A store
that several servers share should be possible with that. It has not been tried.

## What makes two requests the same

Everything depends on the key: what has to be equal for a kept part to be
reused. Three were built, and the first is in the package.

| Key                                   | Known                 | The API is asked | Can be out of date | Who writes it      |
| ------------------------------------- | --------------------- | ---------------- | ------------------ | ------------------ |
| A value from the data, on a component | When the data arrives | Yes              | No                 | You, for each part |
| The URL and an age, on a route        | Before anything       | No               | For up to the age  | You, on the route  |
| What the route resolved               | When resolvers finish | Yes              | No                 | Nobody             |

### A component, by a value you choose

```html
<ui-movie-list *ssrCache="listKey()" [movies]="movies()" />
```

The key says what the list shows, its ids and ratings for instance. It cannot be
out of date, because other data makes another key. But the data has to be there
first, so this saves rendering and no waiting.

### A route, by its URL and an age (prototype)

```ts
{
  path: 'list/:type/:identifier',
  loadComponent: () => import('./movie-list-page'),
  data: { ssrCache: { maxAge: 300 } },
}
```

The route's HTML and the answers it was made from are kept for five minutes. A
later request starts with those answers in place, so the app's services make
their usual calls and nothing reaches the network. This is the one that takes
the wait away, and the one that can be out of date.

### A route, by what it resolved (prototype)

If a page takes all its data from its route's resolvers, equal data means an
equal page. Nobody writes a key, and nothing can be out of date. The price is
paid elsewhere: a resolver holds the shell back until it has finished. The first
byte went from 6 ms to 79 ms with a 70 ms API, so it gives up what streaming is
for. Combined with the second key, so that the resolver itself is answered from
memory, it was 6 ms again.

## Skipping a component, or running it without its HTML

A kept part can be left out altogether, or its components can run with a renderer
that builds nothing:

- **Left out**, it costs nothing, and nothing its components would have done
  happens: no title set, no request made.
- **Run without building**, those things still happen. Nearly all of what a
  component costs on the server is its DOM, so this gave 3 to 4 times the renders
  per second on a page of 200 and 1000 kept cards, where leaving them out gave 4.5
  and 10.

The package does the second. It breaks less, and needs less knowledge of
Angular's internals.

## What a kept part has to promise

That it is the same for every request with its key. A part that breaks the
promise shows one visitor what was made for another, and no error says so.
Anything the part reads that is not in the key breaks it: the visitor, the
locale, the clock, a random id.

Two checks were designed for it:

- **Render anyway, and compare.** Always in development, and for as many requests
  in production as you say. It reports the first place where the kept part and the
  fresh one differ. This is [`checkRate`](limits.md#the-check).
- **Make the request unreachable.** Inside a kept part, reading the request or its
  cookies throws, so a part that is not shareable fails the first time it
  renders. Not built.

## Measurements

### The package

Its [demo](https://github.com/push-based/ngstream/tree/main/apps/demos/ssr-cache):
a list of 48 cards and a short note, both kept, next to a part that is the visitor's own. A production build in
one workerd process on an Apple M4 Max, with the API's delay taken out, at eight
connections, three runs of five seconds each:

| What the server does                           | Requests per second |
| ---------------------------------------------- | ------------------- |
| Renders everything, without the package        | 312 to 318          |
| Reuses both parts                              | 424 to 502          |
| Renders both and compares them, `checkRate: 1` | 236 to 277          |

The response was 29,638 bytes in all three. Of 9,527 parts compared, none was
different.

### The prototype

One Node 26 process on an Apple M4 Max, with the load generator on the same
machine, a production build, and the movie API answered from memory. The page is
the popular list: 20 movies, 106 kB of HTML.

Requests per second with the API answering at once, so that all of it is
rendering:

| What is kept                   | 1 connection | 8 connections | 32 connections |
| ------------------------------ | ------------ | ------------- | -------------- |
| Nothing                        | 92.9         | 110.7         | 113.3          |
| The list                       | 123.1        | 170.2, 1.54 x | 176.1, 1.55 x  |
| The list and the route's data  | 128.5        | 175.8, 1.59 x | 188.7, 1.67 x  |
| The route's HTML and data      | 137.8        | 190.0, 1.72 x | 197.2, 1.74 x  |
| The whole response, no Angular |              | about 14,800  |                |

Time to the last byte for one visitor at a time, with the API taking 70 ms:

| What is kept                  | Last byte, median |
| ----------------------------- | ----------------- |
| Nothing                       | 84.8 ms           |
| The list                      | 78.8 ms           |
| The list and the route's data | 7.6 ms            |
| The route's HTML and data     | 7.6 ms            |

A part that is rendered and then kept costs more than one that is only rendered,
about 60% more in the first, simplest version. There, a part had to be reused a
little under half the time to be worth keeping.

## Where it is going

The aim is what Next.js calls
[partial prerendering](https://nextjs.org/docs/app/getting-started/cache-components):
keep the page, and render only what is a visitor's own. Streaming has half of
that already. The shell holds no answer from an API, so it is nearly the same
for everyone, and a `@defer` block is where the rest goes. Three steps are left:

1. Keep the shell by URL and send it before Angular has started. That takes the
   first byte to almost nothing. Angular still starts, for the blocks.
2. Let a kept part have a hole in it, for a `@defer` block that is rendered for
   each request.
3. The second check above, before a whole page with something personal on it uses
   either.
