import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { createStreamingWorker } from '@push-based/angular-ssr-stream-cloudflare';
import { App } from './app/app';
import { config } from './app/app.config.server';
import { crawlerRefused, isCrawler } from './crawlers';

const app = createStreamingWorker({
  rootComponent: App,
  config,
  // withEventReplay() needs Angular's event dispatch contract in the template,
  // and the built index.html the Worker renders into doesn't have it.
  eventDispatchContract,
  allowedHosts: ['localhost', 'angular-ssr-stream-movies.chris-holder.workers.dev'],
});

/**
 * Cloudflare Worker entry. Renders every page request as a streamed response;
 * see `packages/core` for how. A crawler gets a `403` instead: see
 * `./crawlers`.
 */
export default {
  fetch: (request, env) =>
    isCrawler(request.headers.get('user-agent')) ? crawlerRefused() : app.fetch(request, env),
} satisfies ExportedHandler<Env>;
