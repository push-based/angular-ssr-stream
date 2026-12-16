import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { createFragmentHandler } from '@push-based/angular-ssr-stream-fragments/server';
import { createStreamingWorker } from '@push-based/angular-ssr-stream-cloudflare';
import { App } from './app/app';
import { config } from './app/app.config.server';
import { crawlerRefused, isCrawler } from './crawlers';

const allowedHosts = ['localhost', 'angular-ssr-stream-movies.chris-holder.workers.dev'];

/** Renders every page request as a streamed response; see `packages/core` for how. */
const page = createStreamingWorker({
  rootComponent: App,
  config,
  // withEventReplay() needs Angular's event dispatch contract in the template,
  // and the built index.html the Worker renders into doesn't have it.
  eventDispatchContract,
  allowedHosts,
});

/**
 * Renders the routed component alone, for a navigation inside the running
 * application: `/_fragment/detail/movie/7` is the page of `/detail/movie/7`
 * without the shell around it. See `packages/fragments`.
 */
const fragments = createFragmentHandler({ config, allowedHosts });

/**
 * Cloudflare Worker entry. A crawler gets a `403` instead of a page or a
 * fragment: see `./crawlers`.
 */
export default {
  fetch: (request, env) =>
    isCrawler(request.headers.get('user-agent'))
      ? crawlerRefused()
      : (fragments(request) ?? page.fetch(request, env)),
} satisfies ExportedHandler<Env>;
