A wrong key does not fail. It shows one visitor what was rendered for another, and
nothing says so. This page is about getting the key right, finding out when it is
not, and what the cache cannot do yet.

## What a key has to say

Everything the component's HTML depends on, apart from the app's own code:

- **Its inputs**, or whatever identifies them: an id and a version, not only an id.
- **What it injects.** The locale, the theme, a feature flag, a service's state.
- **Who is asking**, if it shows anything of theirs. Better: keep that out of the
  part, or pass `false` for a visitor who is signed in.
- **The time**, if it shows one. "3 minutes ago" is only right for a minute.

This holds for every component inside it as well.

The component itself is part of the key already: two components can use the same
string. The same component in two places cannot, unless it shows the same in
both.

## The check

With `checkRate`, a part that could be reused is rendered anyway and compared with
what was kept. When they differ, the server logs an error with the key and the
first place that is different, and forgets the part:

```txt
[ssr-cache] <movie-list> was rendered twice for the key "popular", and not the same. …
  before: …<p>3 minutes ago</p>…
  now:    …<p>4 minutes ago</p>…
```

It is 1 in development: every part is checked and none is reused. It is 0 in
production, unless you say otherwise:

```ts
// One in a hundred.
provideSsrCache({ checkRate: 0.01 });
```

A checked part is rendered and then compared, so it costs more than without the
cache: [about a quarter](design.md#the-package) on the demo. `stats().different`
counts what was found. It finds what actually differed between two requests, and
nothing else: a part that shows the visitor's name passes as long as only you
load the page.

## What can be kept

A part that cannot be is rendered every time, as without the cache, and the server
says so once in its log.

- **One component, with nothing between its tags.** Not an element, not two
  components, and no projected content.
- **No `@defer` block with a `hydrate` trigger inside it.** The other way round
  works: put the part inside the block.
- **No `ngSkipHydration`** on it.

## What still happens when a part is reused

Its components are created and run, with a renderer that builds nothing. So a title
is still set and a service still told. It also means:

- **The API is still asked.** The cache saves rendering, not waiting.
- **Code that reads its own element on the server finds none.** `ElementRef` holds
  a stand-in that answers `getAttribute()` and the like with nothing. Anything more
  fails there.
- **A part should not load its own data.** Its HTML is in the page at once, and the browser hydrates
  it before the answer is there. Load the data outside and pass it in.

## Where it works

- **Where pages stream**, which is every runtime's setup. A
  [fragment](../platform-router/overview.md), a prerendered page and the buffered
  fallback render every part.
- **In one process.** Each has a store of its own, and a restart empties it. On Cloudflare
  Workers that is each isolate, which come and go: expect fewer parts to be reused
  there than on a server that keeps running.
- **500 parts.** The one that was not used for the longest goes first.
  [`maxEntries`](../reference/ssr-cache.md#ssrcachestore) changes that.
- **With no expiry.** A key that says enough is never out of date.
  `store.clear()` forgets everything.

## Not tried

- Parts with `i18n` blocks in them.
- Together with `provideAnimations()`, which replaces the same renderer.
