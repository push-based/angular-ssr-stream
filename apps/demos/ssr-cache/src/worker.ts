import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { createStreamingWorker } from '@push-based/ngstream-cloudflare';
import { App } from './app/app';
import { config, store } from './app/app.config.server';

const pages = createStreamingWorker({
  rootComponent: App,
  config,
  // withEventReplay() needs Angular's event dispatch contract in the template,
  // and the built index.html the Worker renders into doesn't have it.
  eventDispatchContract,
  allowedHosts: ['localhost', 'ngstream-ssr-cache-demo.chris-holder.workers.dev'],
});

/** Cloudflare Worker entry. Static assets are served before a request gets here. */
export default {
  fetch: (request, env) =>
    new URL(request.url).pathname === '/stats'
      ? Response.json(store.stats(), { headers: { 'Cache-Control': 'no-store' } })
      : pages.fetch(request, env),
} satisfies ExportedHandler<Env>;
