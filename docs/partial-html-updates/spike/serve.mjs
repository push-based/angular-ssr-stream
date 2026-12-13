// Serves a host page and fragments for a browser. Angular runs in dev mode on
// both sides, which is the only mode in which it checks every node it hydrates.
//
//   node serve.mjs                    http://localhost:4320/ and /fragment?appId=ng&count=5
//   STABLE_IDS=1 node serve.mjs       names templates the same way in every process
//   PORT=4321 node serve.mjs --decoy  a second process whose template ids differ: it
//                                     serializes another page first, as a server that has
//                                     answered other requests would have
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

globalThis.ngServerMode = true;
const PORT = Number(process.env.PORT ?? 4320);

await import('@angular/compiler');
const { mergeApplicationConfig } = await import('@angular/core');
const { bootstrapApplication, provideClientHydration, withEventReplay } =
  await import('@angular/platform-browser');
const { provideServerRendering, renderApplication } = await import('@angular/platform-server');
const { KitchenPage, Widget } = await import('./app.mjs');
const { HostApp } = await import('./host-app.mjs');
const { renderFragment } = await import('./render-fragment.server.mjs');
const { nameTemplates } = await import('./template-ids.server.mjs');
const STABLE_IDS = process.env.STABLE_IDS === '1';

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

const document =
  '<!doctype html><html><head><meta charset="utf-8"><title>Spike</title></head><body>' +
  `<script type="text/javascript" id="ng-event-dispatch-contract">${contract}</script>` +
  '<app-root></app-root><script type="module" src="/client.js"></script></body></html>';
const serverConfig = mergeApplicationConfig(
  { providers: [provideClientHydration(withEventReplay())] },
  { providers: [provideServerRendering()] },
);
const page = (component) =>
  renderApplication(
    async (context) => {
      const appRef = await bootstrapApplication(component, serverConfig, context);
      if (STABLE_IDS) {
        // Before `renderApplication` annotates: it does that once this returns and is stable.
        await appRef.whenStable();
        nameTemplates(appRef._views);
      }
      return appRef;
    },
    {
      document,
      url: `http://localhost:${PORT}/`,
      allowedHosts: ['localhost'],
    },
  );

if (process.argv.includes('--decoy')) {
  await page(KitchenPage);
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname === '/client.js') {
      response.writeHead(200, { 'content-type': 'text/javascript' }).end(clientScript);
    } else if (url.pathname === '/') {
      response
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(await page(HostApp));
    } else if (url.pathname === '/fragment') {
      const fragment = await renderFragment(Widget, {
        appId: url.searchParams.get('appId') ?? 'ng',
        selector: 'app-widget',
        inputs: { count: Number(url.searchParams.get('count') ?? 5) },
        url: url.href,
        stableTemplateIds: STABLE_IDS,
      });
      response
        .writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
        .end(JSON.stringify(fragment));
    } else {
      response.writeHead(404).end();
    }
  } catch (error) {
    console.error(error);
    response.writeHead(500).end(String(error?.stack ?? error));
  }
});
server.listen(PORT, () => console.log(`http://localhost:${PORT}/`));
