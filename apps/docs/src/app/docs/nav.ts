/** One page: `src/content/<dir>/<slug>.md`, served at `docs/<dir>/<slug>`. */
export interface DocPageEntry {
  /**
   * The content folder, and the first segment of the URL. Where the page sits
   * in the navigation is its place in `DOCS`, so a page can move there without
   * its URL changing.
   */
  dir: string;
  slug: string;
  /** The page's name among the others: the sidebar, previous and next, search. */
  title: string;
  /**
   * Its name where it stands alone: the heading on the page, the browser tab,
   * a search result and a link preview. "Express" says enough in the sidebar
   * and nothing in a list of results. Left out where `title` already does;
   * read it with `headlineOf()`.
   */
  headline?: string;
  /** One sentence: the page's meta description and its line in llms.txt. */
  description: string;
  /** Set on a runtime's setup page: shown under its title, and on the home page. */
  runtime?: RuntimeFacts;
  load: () => Promise<{ default: { html: string; toc: TocEntry[] } }>;
}

/** What a runtime's setup is made of, besides the core. */
export interface RuntimeFacts {
  /**
   * `<adapter>` in `@push-based/ngstream-<adapter>`, which is also the
   * slug of its API page. Left out for a runtime that speaks `Request` and
   * `Response` itself, where the core is the whole server.
   */
  adapter?: string;
  /** The apps in the repository that are this setup: `apps/examples/<example>`. */
  examples: string[];
}

export interface TocEntry {
  id: string;
  text: string;
  level: 2 | 3;
}

/** Pages listed together; a section with one untitled group is a plain list. */
export interface DocGroup {
  title?: string;
  /**
   * Looked up, not read in order: the runtimes, of which a reader needs one, the
   * APIs, the project's own pages. Previous and next skip them (`neighboursOf()`).
   */
  apart?: boolean;
  pages: DocPageEntry[];
}

/** How far a part of the project is: usable but open to change, or not usable yet. */
export type SectionStatus = 'Experimental' | 'In development';

/**
 * An area of the docs, with a tab of its own at the top. Its pages are the whole
 * sidebar while the reader is in it, so what a feature needs is in its section,
 * its API too.
 */
export interface DocSection {
  id: string;
  title: string;
  /** One sentence, for llms.txt. */
  description: string;
  /**
   * Set on a part of the project that is not finished: shown next to its title
   * wherever the section is named, and on each of its pages.
   */
  status?: SectionStatus;
  groups: DocGroup[];
}

/**
 * Every page, in reading order. A page exists once it is listed here: the
 * tabs, the sidebar, the home page, previous/next links and prerendering all read this.
 */
export const DOCS: DocSection[] = [
  {
    id: 'getting-started',
    title: 'Start here',
    description:
      'What the project is made of, what it needs, which packages to install, and questions about the project.',
    groups: [
      {
        pages: [
          {
            dir: 'getting-started',
            slug: 'introduction',
            title: 'Introduction',
            headline: 'NgStream: a performance toolkit for Angular SSR',
            description:
              'What the packages do for a server-rendered Angular app: on the first load, on the next click and for the next visitor, and what is ready to use.',
            load: () => import('../../content/getting-started/introduction.md'),
          },
          {
            dir: 'getting-started',
            slug: 'installation',
            title: 'Installation',
            headline: 'Installing streaming SSR in an Angular app',
            description: 'The packages, what they need, and how to install them.',
            load: () => import('../../content/getting-started/installation.md'),
          },
        ],
      },
      {
        title: 'Project',
        apart: true,
        pages: [
          {
            dir: 'reference',
            slug: 'faq',
            title: 'FAQ',
            headline: 'Streaming SSR for Angular: frequently asked questions',
            description:
              'Short answers on Angular support, SEO, caching, the Angular CLI, failures and readiness, each linking the page with the long one.',
            load: () => import('../../content/reference/faq.md'),
          },
          {
            dir: 'reference',
            slug: 'releases',
            title: 'Releases and upgrading',
            headline: 'NgStream releases, and upgrading Angular and the packages',
            description:
              'How the packages are versioned and tagged, where the release notes are, and how to upgrade Angular and the packages.',
            load: () => import('../../content/reference/releases.md'),
          },
          {
            dir: 'reference',
            slug: 'press-kit',
            title: 'Press kit',
            description: 'The NgStream logo: the files, the colours and how to use them.',
            load: () => import('../../content/reference/press-kit.md'),
          },
        ],
      },
    ],
  },
  {
    id: 'streaming',
    title: 'Out-of-order streaming',
    description:
      'The first load: the page goes out at once, and its slow parts follow in the same response, each as soon as it is ready.',
    groups: [
      {
        title: 'Guide',
        pages: [
          {
            dir: 'streaming',
            slug: 'overview',
            title: 'How streaming works',
            headline: 'Out-of-order streaming for Angular',
            description:
              'One response, sent in pieces and hydrated while it is still arriving: what you write, what it changes, and what it does not.',
            load: () => import('../../content/streaming/overview.md'),
          },
          {
            dir: 'guides',
            slug: 'making-something-stream',
            title: 'Making something stream',
            headline: 'Making a @defer block stream from the server',
            description:
              'Which parts of a template stream, which hydrate trigger to pick, and the rules a block follows.',
            load: () => import('../../content/guides/making-something-stream.md'),
          },
          {
            dir: 'streaming',
            slug: 'data',
            title: 'Data and failures',
            headline: 'Loading data for a streamed page',
            description:
              'What the server waits for, what happens when a request fails, and how to stream data that does not come through HttpClient.',
            load: () => import('../../content/streaming/data.md'),
          },
          {
            dir: 'concepts',
            slug: 'walkthrough',
            title: 'One response, flush by flush',
            headline: 'One streamed Angular response, flush by flush',
            description:
              'A real response taken apart: the HTML each flush carries, and when each part hydrates.',
            load: () => import('../../content/concepts/walkthrough.md'),
          },
          {
            dir: 'concepts',
            slug: 'internals',
            title: 'Wire format and internals',
            headline: 'Wire format and internals of streamed Angular SSR',
            description:
              'The chunk format, what the server does on each flush, and what the browser does with it.',
            load: () => import('../../content/concepts/internals.md'),
          },
        ],
      },
      {
        title: 'Background',
        pages: [
          {
            dir: 'concepts',
            slug: 'angular-streaming-ssr',
            title: 'Does Angular support streaming SSR?',
            description:
              'No: Angular sends a server-rendered page whole. Why it can look as if it streamed, what it has instead, and how to add streaming to it.',
            load: () => import('../../content/concepts/angular-streaming-ssr.md'),
          },
          {
            dir: 'concepts',
            slug: 'why-stream-out-of-order',
            title: 'Why stream out of order',
            headline: 'Why stream server-rendered HTML out of order',
            description:
              'What streaming out of order buys a page, and how other frameworks came to it.',
            load: () => import('../../content/concepts/why-stream-out-of-order.md'),
          },
          {
            dir: 'guides',
            slug: 'coming-from-react-suspense',
            title: 'React Suspense streaming, in Angular',
            description:
              'A Suspense boundary, its fallback and loading.js: what each maps to here, and where streaming an Angular page differs from streaming a React one.',
            load: () => import('../../content/guides/coming-from-react-suspense.md'),
          },
          {
            dir: 'guides',
            slug: 'analog-streaming-ssr',
            title: "Analog's streaming SSR, compared",
            headline: "Analog's streaming SSR and NgStream, compared",
            description:
              'One page sent through both, step by step: when each part can be read and clicked, what is better here, and what Analog does that this library does not.',
            load: () => import('../../content/guides/analog-streaming-ssr.md'),
          },
        ],
      },
      {
        title: 'API',
        apart: true,
        pages: [
          {
            dir: 'reference',
            slug: 'core',
            title: 'ngstream-core',
            headline: '@push-based/ngstream-core API',
            description:
              'Every API of @push-based/ngstream-core, what each is for and where it goes: the app config, the server entry, and what is below them.',
            load: () => import('../../content/reference/core.md'),
          },
          {
            dir: 'api',
            slug: 'provide-stream-hydration',
            title: 'provideStreamHydration()',
            description:
              "Lets a page hydrate while the rest of it is still arriving. It goes in the app's config, next to Angular's own hydration.",
            load: () => import('../../content/api/provide-stream-hydration.md'),
          },
          {
            dir: 'api',
            slug: 'stream-http-interceptor',
            title: 'streamHttpInterceptor',
            description:
              'Connects HttpClient to the stream: the server sends a part of the page when its request is answered, and the browser does not ask again.',
            load: () => import('../../content/api/stream-http-interceptor.md'),
          },
          {
            dir: 'api',
            slug: 'create-streaming-handler',
            title: 'createStreamingHandler()',
            description:
              'Answers page requests with a streamed page, on any server that can take a web Request and send a web Response. Every adapter is built on it.',
            load: () => import('../../content/api/create-streaming-handler.md'),
          },
          {
            dir: 'api',
            slug: 'render-streaming-angular',
            title: 'renderStreamingAngular()',
            description:
              'Renders one page as a stream, for a handler of your own: to pass the request to the app, or to redirect before anything is sent.',
            load: () => import('../../content/api/render-streaming-angular.md'),
          },
        ],
      },
    ],
  },
  {
    id: 'platform-router',
    title: 'Platform router',
    status: 'Experimental',
    description:
      'The next click: the server renders the new page alone, and the browser hydrates it.',
    groups: [
      {
        title: 'Guide',
        pages: [
          {
            dir: 'platform-router',
            slug: 'overview',
            title: 'What it does',
            headline: 'A platform router for Angular',
            description:
              "On a navigation inside the app, the server renders the next page's component alone and the browser hydrates it. What that saves, what it costs, and when to use it.",
            load: () => import('../../content/platform-router/overview.md'),
          },
          {
            dir: 'platform-router',
            slug: 'setup',
            title: 'Setting it up',
            headline: 'Setting up the platform router',
            description:
              'The routes, the outlet, the server handler and the build id, on a Worker, on Node and with the Angular CLI.',
            load: () => import('../../content/platform-router/setup.md'),
          },
          {
            dir: 'platform-router',
            slug: 'example',
            title: 'A complete example',
            headline: 'The platform router: a complete example',
            description:
              'Every file of a small Angular app with the platform router, on the server ng new --ssr writes, and what each click in it does.',
            load: () => import('../../content/platform-router/example.md'),
          },
          {
            dir: 'platform-router',
            slug: 'routes',
            title: 'Define routes',
            headline: 'Defining routes for the platform router',
            description:
              'Which routes get a fragment, and how guards work when a route runs on the server and in the browser.',
            load: () => import('../../content/platform-router/routes.md'),
          },
          {
            dir: 'platform-router',
            slug: 'data',
            title: 'Load data',
            headline: 'Loading data with the platform router',
            description:
              'What the browser does not load again after the server rendered a page: HttpClient requests, route resources with transferResources(), and resources with an id. And how a route loads its resources on the server only.',
            load: () => import('../../content/platform-router/data.md'),
          },
          {
            dir: 'platform-router',
            slug: 'outlet',
            title: 'Show pages with the outlet',
            headline: 'Showing pages with the platform router outlet',
            description:
              'Where <platform-router-outlet /> goes, how it works with nested routes, and how it compares with <router-outlet />.',
            load: () => import('../../content/platform-router/outlet.md'),
          },
          {
            dir: 'platform-router',
            slug: 'navigation',
            title: 'Navigate between pages',
            headline: 'Navigating with the platform router',
            description:
              'Choose who renders a page, for a link, a route, the outlet or the whole app, or by a rule. Show that a page is loading, and fetch one ahead of the click.',
            load: () => import('../../content/platform-router/navigation.md'),
          },
          {
            dir: 'platform-router',
            slug: 'prerendering',
            title: 'Use prerendered pages',
            headline: 'Using prerendered pages with the platform router',
            description:
              "Take the server's HTML for a navigation from a prerendered page's file: no server renders anything for a click, and an app served as files only gets it too.",
            load: () => import('../../content/platform-router/prerendering.md'),
          },
          {
            dir: 'platform-router',
            slug: 'streaming',
            title: 'Stream a page that waits',
            headline: 'Pages that arrive in parts',
            description:
              'A fragment that does not wait for the slowest request: the page at once, and each @defer block when its data is there.',
            load: () => import('../../content/platform-router/streaming.md'),
          },
          {
            dir: 'platform-router',
            slug: 'how-it-works',
            title: 'How a navigation works',
            headline: 'One navigation through the platform router, step by step',
            description:
              'One navigation from the click to the hydrated page, on both sides, and what is sent in between.',
            load: () => import('../../content/platform-router/how-it-works.md'),
          },
          {
            dir: 'platform-router',
            slug: 'limits',
            title: 'Fallbacks and limits',
            headline: 'The platform router: fallbacks and limits',
            description:
              'When the browser renders the page itself, how to find out why, and what does not work yet.',
            load: () => import('../../content/platform-router/limits.md'),
          },
        ],
      },
      {
        title: 'API',
        apart: true,
        pages: [
          {
            dir: 'reference',
            slug: 'platform-router',
            title: 'ngstream-platform-router',
            headline: '@push-based/ngstream-platform-router API',
            description:
              'Every API of @push-based/ngstream-platform-router, what each is for and where it goes: in the browser, on the server and in the build.',
            load: () => import('../../content/reference/platform-router.md'),
          },
          {
            dir: 'api',
            slug: 'platform-routes',
            title: 'platformRoutes()',
            description:
              "Wraps an app's routes, so that a navigation can be rendered by the server.",
            load: () => import('../../content/api/platform-routes.md'),
          },
          {
            dir: 'api',
            slug: 'platform-router-outlet',
            title: 'PlatformRouterOutlet',
            description:
              "Marks where the router shows a page, in the root component. It takes the place of the app's outermost <router-outlet />.",
            load: () => import('../../content/api/platform-router-outlet.md'),
          },
          {
            dir: 'api',
            slug: 'provide-platform-router',
            title: 'providePlatformRouter()',
            description:
              'Configures the platform router for the whole app: who renders a page when nothing more specific says.',
            load: () => import('../../content/api/provide-platform-router.md'),
          },
          {
            dir: 'api',
            slug: 'render-on',
            title: 'renderOn()',
            description:
              'Says whether the server or the browser renders a page: for a route, in its data, or for one navigation started in code.',
            load: () => import('../../content/api/render-on.md'),
          },
          {
            dir: 'api',
            slug: 'render-on-link',
            title: 'RenderOnLink',
            description:
              'Says, on a routerLink, whether the server or the browser renders the page it leads to.',
            load: () => import('../../content/api/render-on-link.md'),
          },
          {
            dir: 'api',
            slug: 'render-on-rule',
            title: 'RenderOnRule',
            description:
              'A function that decides, when a navigation starts, whether the server or the browser renders the page: what it is told and what it may answer.',
            load: () => import('../../content/api/render-on-rule.md'),
          },
          {
            dir: 'api',
            slug: 'server-until-loaded',
            title: 'serverUntilLoaded',
            description:
              "A rule for renderOn: the server renders a page until the browser has loaded its route's code, and the browser from then on.",
            load: () => import('../../content/api/server-until-loaded.md'),
          },
          {
            dir: 'api',
            slug: 'transfer-resources',
            title: 'transferResources()',
            description:
              "Sends the values of a route's resources from the server to the browser, and from the browser to the server, so that neither loads what the other has. With loadOn: 'server', the resources load on the server only.",
            load: () => import('../../content/api/transfer-resources.md'),
          },
          {
            dir: 'api',
            slug: 'resources-loader',
            title: 'RESOURCES_LOADER',
            description:
              'The function that asks the server for the values of route resources that load on the server only. Provide your own to ask the way your fragment loader asks.',
            load: () => import('../../content/api/resources-loader.md'),
          },
          {
            dir: 'api',
            slug: 'platform-router',
            title: 'PLATFORM_ROUTER',
            description:
              'Tells what became of the latest navigation: which platform rendered the page, and why.',
            load: () => import('../../content/api/platform-router.md'),
          },
          {
            dir: 'api',
            slug: 'fragment-loader',
            title: 'FRAGMENT_LOADER',
            description:
              'The function that fetches a fragment. Provide your own to answer from a prefetch or a cache, or to have none for some pages.',
            load: () => import('../../content/api/fragment-loader.md'),
          },
          {
            dir: 'api',
            slug: 'fetch-fragment-from-page',
            title: 'fetchFragmentFromPage',
            description:
              "A loader for FRAGMENT_LOADER that takes a page's fragment out of the page's own HTML, for pages that are prerendered.",
            load: () => import('../../content/api/fetch-fragment-from-page.md'),
          },
          {
            dir: 'api',
            slug: 'create-platform-router-handler',
            title: 'createPlatformRouterHandler()',
            description:
              "Answers the browser's requests for fragments, on the server. It works with any server that can make a web Request and send a web Response.",
            load: () => import('../../content/api/create-platform-router-handler.md'),
          },
          {
            dir: 'api',
            slug: 'render-fragment',
            title: 'renderFragment()',
            description:
              "Renders one page's fragment on the server. Use it to write a handler of your own, when createPlatformRouterHandler() does not do what you need.",
            load: () => import('../../content/api/render-fragment.md'),
          },
          {
            dir: 'api',
            slug: 'load-route-resources',
            title: 'loadRouteResources()',
            description:
              'Loads the route resources that load on the server only, for one URL, without rendering anything. Use it in a handler of your own, next to renderFragment().',
            load: () => import('../../content/api/load-route-resources.md'),
          },
          {
            dir: 'api',
            slug: 'platform-router-build',
            title: 'platformRouterBuild()',
            description:
              'A Vite plugin that gives the browser bundle and the server bundle of one build the same id, so that a tab from before a deployment is not sent HTML it does not fit.',
            load: () => import('../../content/api/platform-router-build.md'),
          },
        ],
      },
    ],
  },
  {
    id: 'caching',
    title: 'Server render cache',
    status: 'Experimental',
    description:
      'The next visitor: parts of a page the server has already rendered are not rendered again.',
    groups: [
      {
        title: 'Guide',
        pages: [
          {
            dir: 'caching',
            slug: 'overview',
            title: 'What it is for',
            headline: 'Server render cache for Angular',
            description:
              'Keeping rendered parts of a page on the server and reusing them between requests: what it saves, what it does not, and when to use something else.',
            load: () => import('../../content/caching/overview.md'),
          },
          {
            dir: 'caching',
            slug: 'setup',
            title: 'Setting it up',
            headline: 'Setting up the server render cache',
            description:
              'The provider on the server, the directive on a component, what to use as its key, and how to see that it works.',
            load: () => import('../../content/caching/setup.md'),
          },
          {
            dir: 'caching',
            slug: 'limits',
            title: 'Keys and limits',
            headline: 'Server render cache: keys and limits',
            description:
              'What a key has to say, the check that finds one that says too little, what can be kept, and where it works.',
            load: () => import('../../content/caching/limits.md'),
          },
          {
            dir: 'caching',
            slug: 'design',
            title: 'Design and measurements',
            headline: 'Server render cache: the design, and what was measured',
            description:
              'What has to be kept besides the HTML, the three kinds of key that were tried, what each one saved, and where it is going.',
            load: () => import('../../content/caching/design.md'),
          },
        ],
      },
      {
        title: 'API',
        apart: true,
        pages: [
          {
            dir: 'reference',
            slug: 'ssr-cache',
            title: 'ngstream-ssr-cache',
            headline: '@push-based/ngstream-ssr-cache API',
            description:
              'The API of @push-based/ngstream-ssr-cache: the directive, the server provider and the store.',
            load: () => import('../../content/reference/ssr-cache.md'),
          },
        ],
      },
    ],
  },
  {
    id: 'runtimes',
    title: 'Runtimes',
    description:
      'One setup page per server or platform, of which you need only yours, and the API of each adapter.',
    groups: [
      {
        apart: true,
        pages: [
          {
            dir: 'getting-started',
            slug: 'runtimes',
            title: 'Find your server',
            headline: 'Streaming Angular SSR on your server or platform',
            description:
              'Every server and platform with a setup page: the Angular CLI, Node and its frameworks, edge runtimes and hosted platforms.',
            load: () => import('../../content/getting-started/runtimes.md'),
          },
        ],
      },
      {
        title: 'With the Angular CLI',
        apart: true,
        pages: [
          {
            dir: 'getting-started',
            slug: 'angular-cli',
            title: 'Angular CLI',
            description:
              'Stream the server-rendered routes of an app made by ng new --ssr, built by ng build and served by @angular/ssr.',
            runtime: { adapter: 'angular-cli', examples: ['angular-cli'] },
            load: () => import('../../content/getting-started/angular-cli.md'),
          },
        ],
      },
      {
        title: 'Node and its frameworks',
        apart: true,
        pages: [
          {
            dir: 'getting-started',
            slug: 'node',
            title: 'Node',
            headline: 'Angular SSR on Node, with streaming',
            description:
              'Stream an Angular app from Node with node:http, Express or Connect, from the app config to running it in production.',
            runtime: { adapter: 'node', examples: ['node'] },
            load: () => import('../../content/getting-started/node.md'),
          },
          {
            dir: 'getting-started',
            slug: 'express',
            title: 'Express',
            headline: 'Angular SSR on Express, with streaming',
            description:
              'Stream an Angular app from Express 5, next to your API routes and behind compression, from the app config to production.',
            runtime: { adapter: 'node', examples: ['express'] },
            load: () => import('../../content/getting-started/express.md'),
          },
          {
            dir: 'getting-started',
            slug: 'fastify',
            title: 'Fastify',
            headline: 'Angular SSR on Fastify, with streaming',
            description:
              'Stream an Angular app from a Fastify plugin, next to your routes, with @fastify/static and @fastify/compress.',
            runtime: { adapter: 'fastify', examples: ['fastify'] },
            load: () => import('../../content/getting-started/fastify.md'),
          },
          {
            dir: 'getting-started',
            slug: 'nestjs',
            title: 'NestJS',
            headline: 'Angular SSR on NestJS, with streaming',
            description:
              'Stream an Angular app from a NestJS app on platform-express or platform-fastify, next to its controllers, from the app config to running it in production.',
            runtime: { adapter: 'nestjs', examples: ['nestjs', 'nestjs-fastify'] },
            load: () => import('../../content/getting-started/nestjs.md'),
          },
          {
            dir: 'getting-started',
            slug: 'koa',
            title: 'Koa',
            headline: 'Angular SSR on Koa, with streaming',
            description:
              'Stream an Angular app from Koa, with koa-static, koa-compress and your API routes, from the app config to running it in production.',
            runtime: { adapter: 'node', examples: ['koa'] },
            load: () => import('../../content/getting-started/koa.md'),
          },
        ],
      },
      {
        title: 'Edge and other runtimes',
        apart: true,
        pages: [
          {
            dir: 'getting-started',
            slug: 'cloudflare-workers',
            title: 'Cloudflare Workers',
            headline: 'Angular SSR on Cloudflare Workers, with streaming',
            description:
              'Stream an Angular app from a Cloudflare Worker, from the app config to the deploy.',
            runtime: { adapter: 'cloudflare', examples: ['cloudflare'] },
            load: () => import('../../content/getting-started/cloudflare-workers.md'),
          },
          {
            dir: 'getting-started',
            slug: 'hono',
            title: 'Hono',
            headline: 'Angular SSR on Hono, with streaming',
            description:
              'Stream an Angular app from Hono on Node, Bun, Deno or Cloudflare Workers, next to your API routes.',
            runtime: { examples: ['hono', 'hono-workers'] },
            load: () => import('../../content/getting-started/hono.md'),
          },
          {
            dir: 'getting-started',
            slug: 'deno',
            title: 'Deno',
            headline: 'Angular SSR on Deno, with streaming',
            description:
              'Stream an Angular app from Deno with Deno.serve, deploy it to Deno Deploy, and what Supabase Edge Functions allow.',
            runtime: { examples: ['deno'] },
            load: () => import('../../content/getting-started/deno.md'),
          },
          {
            dir: 'getting-started',
            slug: 'bun',
            title: 'Bun',
            headline: 'Angular SSR on Bun, with streaming',
            description:
              'Stream an Angular app from Bun.serve(), or from Elysia, from the app config to production.',
            runtime: { examples: ['bun'] },
            load: () => import('../../content/getting-started/bun.md'),
          },
          {
            dir: 'getting-started',
            slug: 'fastly-compute',
            title: 'Fastly Compute',
            headline: 'Angular SSR on Fastly Compute, with streaming',
            description:
              'Stream an Angular app from Fastly Compute, with its files in a KV Store, from the app config to the deploy.',
            runtime: { examples: ['fastly'] },
            load: () => import('../../content/getting-started/fastly-compute.md'),
          },
        ],
      },
      {
        title: 'Hosted platforms',
        apart: true,
        pages: [
          {
            dir: 'getting-started',
            slug: 'vercel',
            title: 'Vercel',
            headline: 'Angular SSR on Vercel, with streaming',
            description:
              'Stream an Angular app from a Vercel Function, from the app config to the Build Output Vercel deploys.',
            runtime: { examples: ['vercel'] },
            load: () => import('../../content/getting-started/vercel.md'),
          },
          {
            dir: 'getting-started',
            slug: 'netlify',
            title: 'Netlify',
            headline: 'Angular SSR on Netlify, with streaming',
            description:
              'Stream an Angular app from a Netlify Function or an Edge Function, from the app config to the deploy.',
            runtime: { examples: ['netlify'] },
            load: () => import('../../content/getting-started/netlify.md'),
          },
          {
            dir: 'getting-started',
            slug: 'aws-lambda',
            title: 'AWS Lambda',
            headline: 'Angular SSR on AWS Lambda, with streaming',
            description:
              'Stream an Angular app from AWS Lambda through a streaming Function URL and CloudFront.',
            runtime: { adapter: 'aws-lambda', examples: ['aws-lambda'] },
            load: () => import('../../content/getting-started/aws-lambda.md'),
          },
          {
            dir: 'getting-started',
            slug: 'azure-functions',
            title: 'Azure Functions',
            headline: 'Angular SSR on Azure Functions, with streaming',
            description:
              'Stream an Angular app from Azure Functions, from the app config to the deploy.',
            runtime: { examples: ['azure'] },
            load: () => import('../../content/getting-started/azure-functions.md'),
          },
          {
            dir: 'getting-started',
            slug: 'nitro',
            title: 'Nitro',
            headline: 'Angular SSR on Nitro, with streaming',
            description:
              'Stream an Angular app from a Nitro server, deployed with any of its presets: Node, Vercel, Netlify and more.',
            runtime: { adapter: 'nitro', examples: ['nitro'] },
            load: () => import('../../content/getting-started/nitro.md'),
          },
        ],
      },
      {
        title: 'Adapter APIs',
        apart: true,
        pages: [
          {
            dir: 'reference',
            slug: 'angular-cli',
            title: 'ngstream-angular-cli',
            description:
              'The API of @push-based/ngstream-angular-cli: streaming for @angular/ssr, and the renderer main.server.ts exports.',
            load: () => import('../../content/reference/angular-cli.md'),
          },
          {
            dir: 'reference',
            slug: 'node',
            title: 'ngstream-node',
            headline: '@push-based/ngstream-node API',
            description:
              'Every API of @push-based/ngstream-node and where it goes, and the pieces an adapter for another Node framework is made of.',
            load: () => import('../../content/reference/node.md'),
          },
          {
            dir: 'api',
            slug: 'create-node-handler',
            title: 'createNodeHandler()',
            description:
              'Answers requests with streamed pages and serves the files of the browser build, as a node:http listener or as Express middleware.',
            load: () => import('../../content/api/create-node-handler.md'),
          },
          {
            dir: 'api',
            slug: 'angular-stream-node',
            title: 'angularStreamNode()',
            description:
              'A Vite plugin: pages stream in dev as they do in production, through the same server entry, and so does your API.',
            load: () => import('../../content/api/angular-stream-node.md'),
          },
          {
            dir: 'reference',
            slug: 'fastify',
            title: 'ngstream-fastify',
            headline: '@push-based/ngstream-fastify API',
            description:
              'Every API of @push-based/ngstream-fastify and where it goes, and how it works with @fastify/static and @fastify/compress.',
            load: () => import('../../content/reference/fastify.md'),
          },
          {
            dir: 'api',
            slug: 'angular-stream',
            title: 'angularStream',
            description:
              'A Fastify plugin that streams a page for every URL no other route answers, with the hooks, logging and errors of any route.',
            load: () => import('../../content/api/angular-stream.md'),
          },
          {
            dir: 'api',
            slug: 'create-fastify-handler',
            title: 'createFastifyHandler()',
            description:
              'The page route of the Fastify plugin as a handler, for a route of your own that decides which requests are pages.',
            load: () => import('../../content/api/create-fastify-handler.md'),
          },
          {
            dir: 'reference',
            slug: 'nestjs',
            title: 'ngstream-nestjs',
            headline: '@push-based/ngstream-nestjs API',
            description:
              'Every API of @push-based/ngstream-nestjs and where it goes, what differs on Fastify, and the ways to serve static files.',
            load: () => import('../../content/reference/nestjs.md'),
          },
          {
            dir: 'api',
            slug: 'angular-stream-module',
            title: 'AngularStreamModule',
            description:
              'A Nest module that streams a page for every URL no controller answers, on Express or on Fastify.',
            load: () => import('../../content/api/angular-stream-module.md'),
          },
          {
            dir: 'api',
            slug: 'create-request-listener',
            title: 'createRequestListener()',
            description:
              'Makes a Nest app something the dev server can call: the default export of the server entry.',
            load: () => import('../../content/api/create-request-listener.md'),
          },
          {
            dir: 'api',
            slug: 'angular-stream-nest',
            title: 'angularStreamNest()',
            description:
              'A Vite plugin that runs the whole Nest app in dev: pages stream, and the controllers answer.',
            load: () => import('../../content/api/angular-stream-nest.md'),
          },
          {
            dir: 'reference',
            slug: 'cloudflare',
            title: 'ngstream-cloudflare',
            headline: '@push-based/ngstream-cloudflare API',
            description:
              'The API of @push-based/ngstream-cloudflare: a Worker fetch handler over the ASSETS binding.',
            load: () => import('../../content/reference/cloudflare.md'),
          },
          {
            dir: 'reference',
            slug: 'aws-lambda',
            title: 'ngstream-aws-lambda',
            headline: '@push-based/ngstream-aws-lambda API',
            description:
              'The API of @push-based/ngstream-aws-lambda: a response-streaming handler for a Lambda Function URL.',
            load: () => import('../../content/reference/aws-lambda.md'),
          },
          {
            dir: 'reference',
            slug: 'nitro',
            title: 'ngstream-nitro',
            headline: '@push-based/ngstream-nitro API',
            description:
              'The API of @push-based/ngstream-nitro: an h3 handler, and a Vite plugin that gives it the template.',
            load: () => import('../../content/reference/nitro.md'),
          },
        ],
      },
    ],
  },
  {
    id: 'guides',
    title: 'Going live',
    description:
      'Testing a streamed app, finding out why one does not stream, and running it in production.',
    groups: [
      {
        pages: [
          {
            dir: 'guides',
            slug: 'testing',
            title: 'Testing',
            headline: 'Testing streamed Angular SSR',
            description:
              'Component tests in a browser environment, server render tests in Node that read the stream chunk by chunk, and end-to-end tests that see the page hydrate.',
            load: () => import('../../content/guides/testing.md'),
          },
          {
            dir: 'guides',
            slug: 'debugging',
            title: 'Troubleshooting',
            headline: 'Troubleshooting streamed Angular SSR',
            description:
              'What you see when a page does not stream or hydrate, how to confirm the cause, and what to change.',
            load: () => import('../../content/guides/debugging.md'),
          },
          {
            dir: 'guides',
            slug: 'production',
            title: 'Going to production',
            headline: 'Server-rendered Angular in production, streamed',
            description:
              'Status codes, crawlers and metadata, Content Security Policy, caching, deployments, Web Vitals and request context, with a checklist.',
            load: () => import('../../content/guides/production.md'),
          },
          {
            dir: 'guides',
            slug: 'streaming-through-proxies',
            title: 'Streaming through proxies',
            headline: 'Streaming SSR through proxies, CDNs and compression',
            description:
              'Compression, Nginx, CDNs and timeouts: what holds a streamed response back, and how to check that it does not.',
            load: () => import('../../content/guides/streaming-through-proxies.md'),
          },
          {
            dir: 'reference',
            slug: 'limitations',
            title: 'Caveats and limitations',
            headline: 'Caveats and limitations',
            description: 'What does not work yet, and why, for each part of the project.',
            load: () => import('../../content/reference/limitations.md'),
          },
          {
            dir: 'guides',
            slug: 'service-worker',
            title: 'Service Worker (experimental)',
            headline: 'Angular SSR in a Service Worker (experimental)',
            description:
              'Render and stream every navigation from a Service Worker in the browser, offline included, and what that costs.',
            runtime: { examples: ['service-worker'] },
            load: () => import('../../content/guides/service-worker.md'),
          },
        ],
      },
    ],
  },
];

export interface FlatDocPage extends DocPageEntry {
  section: DocSection;
  group: DocGroup;
  /** `docs/<dir>/<slug>`, relative to the base href. */
  path: string;
}

export const ALL_PAGES: FlatDocPage[] = DOCS.flatMap((section) =>
  section.groups.flatMap((group) =>
    group.pages.map((page) => ({
      ...page,
      section,
      group,
      path: `docs/${page.dir}/${page.slug}`,
    })),
  ),
);

/** The link into an area: to its first page. */
export function entryOf(section: DocSection): string[] {
  const { dir, slug } = section.groups[0].pages[0];
  return ['/docs', dir, slug];
}

export function findPage(dir: string, slug: string): FlatDocPage | undefined {
  return ALL_PAGES.find((page) => page.dir === dir && page.slug === slug);
}

/** What a page is called where it stands alone: see `DocPageEntry.headline`. */
export function headlineOf(page: DocPageEntry): string {
  return page.headline ?? page.title;
}

/** The API page of a runtime's adapter; the core's, for a runtime that needs none. */
export function referenceOf(runtime: RuntimeFacts): FlatDocPage | undefined {
  return findPage('reference', runtime.adapter ?? 'core');
}

/** The setup pages an API page belongs to: the reverse of `referenceOf()`. */
export function setupsOf(page: FlatDocPage): FlatDocPage[] {
  if (page.dir !== 'reference') {
    return [];
  }
  return ALL_PAGES.filter(
    (other) => other.runtime !== undefined && referenceOf(other.runtime) === page,
  );
}

/**
 * The pages before and after one, in reading order. Groups that are `apart` are
 * left out of that order, except the page itself: after Installation and after NestJS
 * comes the first guide, not the next runtime.
 */
export function neighboursOf(page: FlatDocPage): {
  previous: FlatDocPage | undefined;
  next: FlatDocPage | undefined;
} {
  const sequence = ALL_PAGES.filter((other) => other === page || !other.group.apart);
  const index = sequence.indexOf(page);
  return { previous: sequence[index - 1], next: sequence[index + 1] };
}

/** What `scripts/prerender.ts` writes, relative to the base href. `404` becomes `404.html`. */
export const PRERENDERED_ROUTES: string[] = ['', ...ALL_PAGES.map((page) => page.path), '404'];
