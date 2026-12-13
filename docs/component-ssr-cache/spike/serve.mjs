// Serves the page for a browser: `node serve.mjs`, then
// http://localhost:4310/?cache=on (a miss the first time, a hit after that) or
// ?cache=off. Angular runs in dev mode on both sides, which is the only mode
// in which it checks every node it hydrates.
//
//   ?events=off   leaves out the repair of the event replay bootstrap call
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

globalThis.ngServerMode = true;
const ITEMS = Number(process.env.ITEMS ?? 12);
globalThis.__spikeItems = ITEMS;

await import('@angular/compiler');
const { mergeApplicationConfig } = await import('@angular/core');
const { bootstrapApplication, provideClientHydration, withEventReplay } =
  await import('@angular/platform-browser');
const { provideServerRendering } = await import('@angular/platform-server');
const { App } = await import('./app.mjs');
const { FragmentStore, renderWithCache } = await import('./ssr-cache.server.mjs');
// MODE=renderer: the region's components run and build nothing, instead of not running.
const { provideSsrCache } = await import(
  process.env.MODE === 'renderer' ? './ssr-cache.renderer.mjs' : './ssr-cache.server.mjs'
);

const require = createRequire(import.meta.url);
const contract = readFileSync(
  require.resolve('@angular/core/event-dispatch-contract.min.js'),
  'utf8',
);

const client = await build({
  entryPoints: [new URL('./client.mjs', import.meta.url).pathname],
  bundle: true,
  format: 'esm',
  write: false,
  logLevel: 'error',
  // The browser bundle is not a server. Unset, Angular treats it as one.
  define: { ngServerMode: 'false' },
});
const clientScript = client.outputFiles[0].text;

// Two classic scripts that run while the document is parsed, so before the
// module script that starts Angular:
//  - every element the server sent is marked, to tell afterwards whether
//    hydration kept it or made a new one;
//  - the first card's button is clicked, which only event replay can deliver.
const probe = `
  for (const element of document.querySelectorAll('app-root, app-root *')) {
    element.__fromServer = true;
  }
  window.__serverElements = document.querySelectorAll('app-root, app-root *').length;
  document.querySelector('app-card button')?.click();
`;
const document =
  '<!doctype html><html><head><meta charset="utf-8"><title>Spike</title></head><body>' +
  `<script type="text/javascript" id="ng-event-dispatch-contract">${contract}</script>` +
  `<app-root></app-root><script>window.__spikeItems = ${ITEMS};${probe}</script>` +
  '<script type="module" src="/client.js"></script></body></html>';

const browserConfig = { providers: [provideClientHydration(withEventReplay())] };
const serverConfig = mergeApplicationConfig(browserConfig, {
  providers: [provideSsrCache(), provideServerRendering()],
});

const store = new FragmentStore();

const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (url.pathname === '/client.js') {
    response.writeHead(200, { 'content-type': 'text/javascript' }).end(clientScript);
    return;
  }
  if (url.pathname !== '/') {
    response.writeHead(404).end();
    return;
  }
  try {
    store.enabled = url.searchParams.get('cache') !== 'off';
    globalThis.__spikeSkipEventRepair = url.searchParams.get('events') === 'off';
    const before = { hits: store.hits, misses: store.misses };
    const html = await renderWithCache(
      (context) => bootstrapApplication(App, serverConfig, context),
      { document, url: 'http://localhost/', store },
    );
    response
      .writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'x-ssr-cache': `hits=${store.hits - before.hits} misses=${store.misses - before.misses}`,
      })
      .end(html);
  } catch (error) {
    console.error(error);
    response.writeHead(500).end(String(error));
  }
});

const port = Number(process.env.PORT ?? 4310);
server.listen(port, () => console.log(`http://localhost:${port}/?cache=on`));
