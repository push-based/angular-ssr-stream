import { DOCS } from './docs/nav';
import { DEMO, PLATFORM_ROUTER_DEMO, REPO, SITE } from './links';

/**
 * What a language model should know before it reads a page: what the project
 * is, and the facts it most often gets wrong about Angular and streaming.
 * Each line is said at length, with its sources, on a page listed below it.
 */
const SUMMARY = `# NgStream

> A toolkit for fast server-side rendering (SSR) in Angular, in three parts. Out-of-order streaming: the server sends a page's shell at once and streams each slow part into the same response as its data arrives, and the browser hydrates the page while the response is still open. Platform router (experimental): on a click inside the app, the server renders the next page's component alone and the browser hydrates it. Server render cache (experimental): a component the server has rendered is kept, and written into the next response that has the same key.

- Angular has no streaming SSR of its own: \`renderApplication()\` and \`@angular/ssr\` send a page whole, once the application is stable. NgStream is a library that adds out-of-order streaming on top of Angular's incremental hydration. It is a community project by PushBased, not affiliated with or endorsed by Google or the Angular team.
- A part of a page streams when it is a \`@defer\` block with a \`hydrate\` trigger, placed directly inside an element, with its data loaded through \`HttpClient\` or a resource (\`httpResource()\`, \`resource()\`). \`hydrate when <its data is there>\` is the trigger to prefer. Everything outside such a block is the shell, which is sent once.
- For streaming, an app needs \`provideStreamHydration()\` and \`streamHttpInterceptor\` in its browser config, and a server entry. The server entry is \`createStreamingHandler()\` from \`@push-based/ngstream-core/server\` on a runtime that speaks web \`Request\` and \`Response\`, or the adapter package for its runtime.
- With the Angular CLI, \`@angular/ssr\` stays in charge: \`withStreaming()\` from \`@push-based/ngstream-angular-cli\` streams its \`RenderMode.Server\` routes. Every other setup builds with Vite and \`@push-based/vite-plugin-ngp\` and does not use \`@angular/ssr\`, so server routes and per-route render modes are not available there.
- It supports Angular 19.2, 20.3, 21.2 and 22, zoneless and with Zone.js, from the patches named on the Installation page. The platform router needs 21.2.13 or later, or 22. No release is on npm yet.
- For the platform router, an app wraps its routes in \`platformRoutes()\`, uses \`<platform-router-outlet />\` as its root outlet, and puts \`createPlatformRouterHandler()\` in front of its page handler, all from \`@push-based/ngstream-platform-router\`. A fragment is sent in parts, the component first and each \`@defer\` block when its data is there, in an app that has \`provideStreamHydration()\` and \`streamHttpInterceptor\`; without them it is sent whole. For prerendered pages, \`fetchFragmentFromPage\` as the \`FRAGMENT_LOADER\` takes the fragment out of the page's own file, and no server renders for a click. What the server loaded through \`HttpClient\` to render a page, the browser does not load again; \`transferResources()\` around a route's \`resources\` does the same for resources that load another way, and with \`loadOn: 'server'\` the browser never runs the loaders: it asks the server for the values.
- For the server render cache, an app adds \`provideSsrCache()\` from \`@push-based/ngstream-ssr-cache/server\` to its server config and puts \`*ssrCache="key"\` on a component. The key has to say everything the component shows. It saves rendering, not the wait for an API. \`data.ssrCache\` on a route, in its design page, is a prototype's and does nothing.
- Streaming does not make a slow request faster. It stops the rest of the page from waiting for it. The status code is sent with the shell, and a streamed response is sent with \`Cache-Control: no-store\`.

Source: ${REPO}
Out-of-order streaming demo: ${DEMO}
Platform router demo: ${PLATFORM_ROUTER_DEMO}`;

/**
 * The docs as [llms.txt](https://llmstxt.org/): the summary, then every page
 * of the contents with its one-sentence description, by section. Written from
 * the same list as the sidebar and the sitemap, so a page added to `DOCS` is
 * in it. `scripts/prerender.ts` writes it next to sitemap.xml.
 */
export function llmsTxt(): string {
  const sections = DOCS.map((section) => {
    const pages = section.groups
      .flatMap((group) => group.pages)
      .map(
        (page) => `- [${page.title}](${SITE}docs/${page.dir}/${page.slug}): ${page.description}`,
      );
    return `## ${section.title}${section.status ? ` (${section.status.toLowerCase()})` : ''}\n\n${section.description}\n\n${pages.join('\n')}`;
  });
  return `${SUMMARY}\n\n${sections.join('\n\n')}\n`;
}
