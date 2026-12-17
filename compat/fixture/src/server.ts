import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  createWebRequestFromNodeRequest,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import { withStreaming } from '@push-based/ngstream-angular-cli';
import express from 'express';
import { join } from 'node:path';
import { fragments } from './platform-router';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
// The host check reads NG_ALLOWED_HOSTS where @angular/ssr has one.
const engine = new AngularNodeAppEngine();
// PLAIN: no page is streamed; Angular renders them all, as without this library.
const angularApp = process.env['PLAIN'] ? engine : withStreaming(engine);

app.use(express.static(browserDistFolder, { maxAge: '1y', index: false, redirect: false }));

/** What the server render cache did so far. */
app.get('/cache-stats', (_req, res) => {
  const { ssrCacheStores = [] } = globalThis as { ssrCacheStores?: { stats(): unknown }[] };
  res.json(ssrCacheStores.map((store) => store.stats()));
});

app.use((req, res, next) => {
  const fragment = fragments(createWebRequestFromNodeRequest(req));
  if (fragment === null) {
    next();
  } else {
    fragment.then((response) => writeResponseToNodeResponse(response, res)).catch(next);
  }
});

app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

if (isMainModule(import.meta.url)) {
  const port = Number(process.env['PORT'] ?? 4000);
  app.listen(port, () => console.log(`Listening on http://localhost:${port}`));
}

export const reqHandler = createNodeRequestHandler(app);
