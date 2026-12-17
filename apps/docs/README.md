# docs

The documentation site for NgStream: Angular, server-rendered by ngp,
prerendered to static HTML and published to GitHub Pages.

## Develop

```bash
pnpm dev:docs
```

The dev server renders every page on the server, like the built site, and
reloads on edits to the Markdown.

## Build

```bash
pnpm nx build docs
```

`vp build` builds the browser app into `dist/client` and `src/main.server.ts`
into `dist/server` (ngp's `ssr` option). `scripts/prerender.ts` then renders
every route `src/app/docs/nav.ts` lists into `dist/client`, as `<route>.html`,
plus `404.html`. `dist/client` is the whole site.

Each page's description, link preview (`og:*`) and canonical URL are its own
(`src/app/page-head.ts`), and the prerender writes `sitemap.xml` and `llms.txt` (the
contents for a language model, from `src/app/llms.ts`). Those are
absolute URLs, at the address in `SITE` (`src/app/links.ts`): change it there if
the site moves.

The site is built for `/` unless `DOCS_BASE` says otherwise; the Pages workflow
sets it to `/ngstream/`. To preview that locally:

```bash
DOCS_BASE=/ngstream/ pnpm nx build docs
pnpm nx preview docs   # http://localhost:4173/ngstream/
```

`vite preview` serves each page's `.html` file the way Pages does, but answers
an unknown path with the home page rather than `404.html`.

## Write content

Pages are Markdown files at `src/content/<dir>/<page>.md`, served at
`docs/<dir>/<page>`. Add the page to `DOCS` in `src/app/docs/nav.ts` to give it
a title, a description and a place in the contents; the tabs, the sidebar,
previous/next links and prerendering all read that list. The page's title comes
from there, so the Markdown starts with its first paragraph, not a `#` heading.

A page has two names. `title` is the short one, for where the other pages are
next to it: the sidebar, previous/next, search. `headline` is the one that
stands alone: the page's heading, the browser tab, a search result, a link
preview. "Express" is a title; "Angular SSR on Express, with streaming" is its
headline. Leave `headline` out only when the title already says what the page
is about to someone who has not seen the site.

Where a page sits in the contents is its place in `DOCS`, not its folder: the
runtimes' setup pages are in `content/getting-started/` and listed under
"Runtimes", so moving a page in the contents never changes its URL.

A section of `DOCS` is an area of the docs: a tab at the top, and while the
reader is in it, its pages are the whole sidebar. Below 900px there are no tabs,
and the areas are the sections of the menu, folded. So keep what a feature needs
in its own section: its guide, its background and its API. A section may have a
`status` ("Experimental", "In development": shown next to its name in the tabs
and above the title of its pages). A group of pages may be `apart`: looked up,
not read in order, such as the runtimes and the APIs. Previous/next skip those.

A runtime's setup page also carries `runtime`: the adapter it installs, if any,
and its `apps/examples/*`. The page shows those under its title with a link to
the adapter's API page, the API page links back to every setup that uses it,
and "Find your server" lists the runtime, as does the home page. Set it when adding a runtime, and add
its logo as `public/runtimes/<slug>.svg`, on a square canvas; the build fails
without one.

The logos belong to their owners and are there to name what they stand for. The
files come from [gilbarbara/logos](https://github.com/gilbarbara/logos) and, for
Express and Fastly, [Simple Icons](https://github.com/simple-icons/simple-icons),
both CC0; Azure's from [Devicon](https://github.com/devicons/devicon) (MIT,
copyright 2015 konpa); Nitro's from [UnJS](https://github.com/unjs) (Apache 2.0).

`markdown.ts` renders each page at build time, so neither the parser nor the
highlighter ships to the browser:

- `##` and `###` headings get ids (GitHub's) and make up "On this page".
- Code blocks are highlighted. Name a file with ` ```ts title="src/worker.ts" `.
  Each gets a bar with that name, or else its language, and a copy button.
- ` ```mermaid ` blocks are drawn in the browser, on the pages that have one.
- `> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` and `[!CAUTION]` block
  quotes are callouts.
- Link with relative paths, as you would on GitHub: to another page
  (`../guides/debugging.md#quick-checks`) or to any file in the repository
  (`../../../../../packages/core/src/server/handler.ts`), which becomes a link
  to it on GitHub. A link to a file that does not exist fails the build, and so
  does a link to a heading that does not exist (`scripts/prerender.ts`).

A step several pages share is written once, in `src/content/_shared/`, and
pulled into each page by a line of its own:

```md
## 2. The server config

<!-- include ../_shared/server-config.md -->
```

The heading stays in the page, since its number differs from page to page; the
included file is the text under it. The reader gets the whole step on every
page, and there is one copy to keep right. An included file's links resolve from
the page that includes it, so keep it in a folder next to the pages'. A missing
file fails the build.

A file of an example app is shown by a line of its own too, so what a page shows is
the code that is built and run. `region=` takes the part between
`// #docregion <name>` and `// #enddocregion <name>`:

```md
<!-- code ../../../../examples/platform-router/src/app/app.ts -->
<!-- code ../../../../examples/platform-router/src/server.ts region=create -->
```

An app shown this way goes in the `inputs` and `implicitDependencies` of `docs` in its
`package.json`, so that a change to it rebuilds the docs.

The same plugin builds the search index (`virtual:docs-search`): the text of
every page, cut at its `##` and `###` headings, code included. A new page is
searchable once it is listed in `nav.ts`; there is nothing else to do. The index
is a chunk of its own that the browser downloads on the first search.

A drawing that moves is a figure: an Angular component in `src/app/figures/`,
placed in a page by a line of its own:

```md
<!-- figure race -->
```

`race` is one page sent three ways on one clock, `response` one response
stepped through. `navigation` and `render-cache` stand still: storyboards of a
click rendered by the browser and by a fragment, and of two requests with a part
kept in between (`figures/storyboards.ts`, drawn with `figures/page-sketch.ts`). `analog-replay`, `analog-steps` and `analog-timeline` are one
page sent through Analog and this library: played back at recorded speed,
stepped through, and as a chart of when each part was readable and clickable;
all three draw the recording in `figures/analog-recording.ts`. `analog-patch`
follows an Angular change through Analog's build-time patch and through this
library. To add one, write the component, list its name in
`figures/names.ts` and give it a case in `docs/doc-page.html`; a name that is
not listed fails the build. A figure is prerendered with the page, so it has to
say something before any script runs, and it must not depend on a request. Its
text is not in the search index.

A page may also hold HTML. The repository's `press-kit/` folder is published
under `press-kit/` (`press-kit.ts`), so `<img src="press-kit/...">` shows one of
its files and `<a href="press-kit/..." download>` links one; these paths are not
checked by the build.

Styles use the PushBased design system (`libs/design-system`); see its
`README.md`. Keep to its tokens, `.pb-*` classes and `.text-*` type styles.
