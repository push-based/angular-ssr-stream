## The wire format

Defined in [`stream-protocol.ts`](../../../../../packages/core/src/shared/stream-protocol.ts).
Field names are short because every chunk repeats them.

A chunk is the stylesheets of any components new to the page, then one
`<template data-ngs="id">` per block, then one script:

```html
<style ng-app-id="ng">
  …
</style>
<template data-ngs="d1">…the block's new root nodes…</template>
<script>
  __ngs.push({ "b": [...], "s": {...}, "p": [...], "done": true })
</script>
```

Angular adds a component's stylesheet to `<head>` the first time the component
renders: a `<style>` in a production build, a `<link>` in dev. A component that
first renders inside a streamed block does so after the shell has gone out, so
the chunk carries its stylesheet, ahead of the markup that needs it. Without
that, the block would stay unstyled until the browser rendered the component
itself at hydration.

The script comes last so every template ahead of it has been fully parsed when
it runs.

| Field     | Meaning                                                                                                                                                              |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `b`       | Blocks to replace, in the order their templates appear                                                                                                               |
| `b[].id`  | The block's id as the client knows it, which is its `<!--ngh=id-->` anchor                                                                                           |
| `b[].o`   | How many root nodes the server thinks are in front of the anchor. Only used before Angular attaches; after that the app counts.                                      |
| `b[].v`   | The block's serialized view, replacing what the client holds                                                                                                         |
| `b[].n`   | Hydration views for components inside the block. The markup's `ngh` attributes index into this list, and the runtime rebases them onto the end of the client's list. |
| `b[].d`   | Defer info for this block and every block nested in it                                                                                                               |
| `s`       | Transfer state entries added since the previous flush (TMDB responses)                                                                                               |
| `p`       | Requests still in flight on the server, as `METHOD url`                                                                                                              |
| `e`       | Event types the chunk's blocks listen for that no earlier chunk named, for event replay. Left out when there are none.                                               |
| `ec`      | The same, for the event types listened for in the capture phase                                                                                                      |
| `done`    | The server render is complete; nothing follows                                                                                                                       |
| `aborted` | Never sent. The runtime adds it when the document ends without a `done` chunk.                                                                                       |

The shell carries `StreamInit` (`n`, `p`, and `a`, the application's `APP_ID`)
inline in the runtime script.

A [fragment of the platform router](../platform-router/how-it-works.md#a-fragment-in-parts)
that comes in parts is sent the same chunk, as JSON and with the blocks' markup
next to it, since there is no document to put templates in. The platform router
does there what the inline runtime does here, and hands the chunk to the same
code in the app.

### Template names

Hydration data refers to each template (the content of an `@if`, a `@for`, a
`@defer` block, an `<ng-template>`) by an id. Angular's own are `t0`, `t1`, …:
a counter in the server process, in the order that process first serialized
them. The renderer names them before Angular does, in
[`template-ids.ts`](../../../../../packages/core/src/angular/template-ids.ts):
`c2060624494.2` is the template in slot 2 of the component with that id, and a
template inside it adds its own slot, `c2060624494.2.0`.

These names are the same in every server process and in every render. One
response always agrees with itself, so a page does not need that. Markup that
another render sends to the same page later does, because the browser keeps
the name it first learned for a template. [The platform router](../platform-router/how-it-works.md#why-it-needs-names-for-templates)
is built on it.

The buffered fallback names its templates the same way, and so does the platform
router for a page that Angular renders itself. If naming fails on
some release of Angular, the server warns once and the ids are Angular's again:
a page hydrates as it did.

## What the server does on each flush

[`streaming-angular-renderer.ts`](../../../../../packages/core/src/server/streaming-angular-renderer.ts)
loops: wait for the next tracked request or task to finish, wait for the app to
settle (stable, a task, stable again, so near-simultaneous responses share a
flush), render any new `@defer` blocks, then flush.

[`chunk-renderer.ts`](../../../../../packages/core/src/server/chunk-renderer.ts) builds
the flush. Angular's hydration annotation only works on a whole app, so every
flush:

1. Runs `ɵannotateForHydration` over the whole app again.
2. Finds each block and compares a signature of its own content (markup and
   view, with nested blocks cut out) against what the client was last sent.
3. Cuts out only the blocks that changed, and rewrites the two things a fresh
   pass renumbers:
   - **`ngh` indices**, which become positions in the block's own `n` list;
   - **block ids**, since a pass numbers blocks from `d0` in the order it
     meets them. Each block keeps the id the client first saw it under.
4. Adds only the transfer state keys the client does not have yet.
5. Names the event types the pass found listeners for that no chunk has named
   yet. The first chunk names the shell's once more: they are not known here.

A flush is skipped when nothing changed: no block, no new state, the same
pending list, and not done.

## What the browser does with a chunk

**The inline runtime**
([`inline-runtime.ts`](../../../../../packages/core/src/server/inline-runtime.ts)) is a
classic script, so it exists before Angular does, and each chunk's script
calls it while the parser is still running. For each block it:

- takes the template, and finds the anchor comment;
- rebases the `ngh` indices in the new markup onto the end of the client's
  hydration list;
- resolves Angular's text markers (`ngetn`, `ngtns`) itself, since Angular
  only resolves them once at bootstrap;
- removes the old root nodes in front of the anchor and inserts the new ones.

Before Angular attaches, chunks are queued in `__ngs.log`. After that they go
straight to the app.

It also adds the chunk's event types to Angular's early event contract, for as
long as that is what queues the page's events; see
[Event replay](#event-replay).

**`StreamHydrationClient`**
([`stream-hydration-client.ts`](../../../../../packages/core/src/client/stream-hydration-client.ts)) keeps
Angular in step:

- **Hydration data.** It rewrites the view Angular holds for a replaced block
  in place, so hydrating it later walks the new markup.
- **Declining a swap.** It reports `null` root nodes for a block Angular has
  already hydrated, and the runtime then drops that block's template.
- **HTTP.** `streamHttpInterceptor` holds back any request listed in `p` until
  a chunk no longer lists it. By then its response is in transfer state, and
  Angular's transfer cache answers it without a fetch.
- **Triggers that ignore data.** Blocks whose hydrate trigger is `idle`,
  `immediate`, `timer` or `viewport` are kept out of Angular's dehydrated block
  registry until the stream is done. Such a trigger can fire while the block's
  content is still on its way. Kept out, the block waits the way a nested block
  waits for its parent, and resumes when it is released. `hydrate when` blocks
  are never held: their condition only turns true from data that arrived in
  the same chunk as their markup.

## Event replay

With `withEventReplay()`, Angular's server marks every listener with a
`jsaction` attribute, and a small script in the template, the event dispatch
contract, queues the events of the types the page listens for until Angular
has started. Angular then takes the queue over, replays it, and keeps
listening for as long as a block is still server markup: an event inside such
a block makes it hydrate the block and run the listener. Four things keep that
working on a streamed page.

- **The contract is always there.** Angular takes the script back out of a
  shell that has no listeners, and decides once, when it starts, whether replay
  is on: by whether the contract was started. So when something is still to
  come, the renderer puts the script back, started with no event types.
- **A chunk brings its event types.** Angular registered the shell's types and
  no others. The inline runtime adds a chunk's to the early contract
  (`window._ejsas[appId]`): the type to the lists Angular reads when it takes
  over, and the contract's handler to its container. Once Angular has taken
  over, `StreamHydrationClient` adds them to Angular's own event contract.
- **Angular takes over when the shell has hydrated.** It waits for the
  application to be stable, and a request counts from the moment it is made.
  A held request would keep that waiting for the slowest piece of data, so on a
  streamed page the interceptor counts a request from the moment it lets it
  through. Angular's transfer cache goes by the same moment, and stops
  answering once the application is stable; it is kept on until the stream is
  done, or a request let through later would go to the network.
- **The contract outlives a held block.** Angular ends event replay for good
  when its registry has no block left in it. A held block is not in it, so the
  client keeps replay going until the stream is done.

## When something goes wrong

- **Before the first flush:** the Worker catches the error, logs
  `[ssr] streaming render failed before commit, falling back`, and renders the
  page with a buffered `renderApplication` instead (`createStreamingHandler()`
  in [`handler.ts`](../../../../../packages/core/src/server/handler.ts)). That render has
  incremental hydration switched off, so `@defer` blocks are left for the
  client. A page with no `window.__ngs` came from this path.
- **After the first flush:** the status is already sent. The server logs
  `[ssr] streaming render failed after commit` and breaks the stream. The
  browser keeps what it has. When the document ends without a `done` chunk, the
  runtime pushes `{done: true, aborted: true}`, the client releases everything
  it was holding, and the app fetches what is missing itself.
- **The client goes away:** cancelling the body tears down the server
  platform.

Streamed responses are sent with `Cache-Control: no-store`: a cached copy of a
partial response would be worse than none.
