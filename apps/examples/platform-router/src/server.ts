import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  createWebRequestFromNodeRequest,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import { createPlatformRouterHandler } from '@push-based/ngstream-platform-router/server';
import express from 'express';
import { join } from 'node:path';
import { config } from './app/app.config.server';
import { conditions, reviews, trails } from './trails';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();
// #docregion create
const fragments = createPlatformRouterHandler({ config, allowedHosts: ['localhost'] });
// #enddocregion create

/**
 * The API. It takes a moment, as a real one does.
 */
app.use('/api', (_req, _res, next) => setTimeout(next, 300));
app.get('/api/trails', (_req, res) => {
  res.json(trails);
});
app.get('/api/trails/:id', (req, res) => {
  const trail = trails.find(({ id }) => id === req.params.id);
  res.status(trail ? 200 : 404).json(trail ?? null);
});
app.get('/api/trails/:id/conditions', (req, res) => {
  res.json(conditions.find(({ trail }) => trail === req.params.id) ?? null);
});
app.get('/api/trails/:id/reviews', (req, res) => {
  res.json(reviews.filter(({ trail }) => trail === req.params.id));
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

// #docregion answer
/**
 * Answer the platform router's requests for fragments.
 */
app.use((req, res, next) => {
  const fragment = fragments(createWebRequestFromNodeRequest(req));
  if (fragment === null) {
    next();
  } else {
    fragment.then((response) => writeResponseToNodeResponse(response, res)).catch(next);
  }
});
// #enddocregion answer

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
