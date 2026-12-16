A streamed page has two halves, and each one can be tested where it runs: what
the browser does, in a browser environment, and what the server sends, in
Node. The server half needs no server and no browser, since the renderer takes
and returns web `Request` and `Response`. A test can render a route and read
the response a chunk at a time. This page sets up both in one Vitest config,
adds a browser test against a running server for what neither can show, and
ends with what to test where.

The code here runs as written against
[`apps/examples/node`](../../../../examples/node/src/server.ts), whose page is a
shell and one widget whose data takes two seconds
([`example-page.ts`](../../../../../libs/stream-example/src/example-page.ts)).
Its selectors, `[data-placeholder]` and `[data-widget]`, are that page's; use
your own.

## Three kinds of test

| Test          | Runs in                                 | Proves                                                                                     | Misses                                                      |
| ------------- | --------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Component     | Vitest, browser environment (jsdom)     | A component renders its loading state, then its data, and reacts to clicks                 | Anything about the server, the stream or hydration          |
| Server render | Vitest, Node environment                | What is in the shell, which block arrives as a chunk and when; status, headers, host guard | Whether the runtime, a proxy or the browser keeps it so     |
| End-to-end    | A real browser against a running server | The response streams through the runtime, and the page hydrates without errors             | Which change broke it; and it is slow, and needs a slow API |

Component tests are the ones an Angular app has already. The other two are what
streaming adds: one checks the server's half alone, quickly, and the other the
whole way through.

## Two environments in one config

Vitest's `projects` run the same files through different environments and
setup files. Name the server tests `*.server.spec.ts` and give each group its
own project:

```bash
npm install -D vitest jsdom
```

```ts title="vitest.config.ts"
import { ngp } from '@push-based/vite-plugin-ngp';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [ngp()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'browser',
          environment: 'jsdom',
          include: ['src/**/*.spec.ts'],
          exclude: ['src/**/*.server.spec.ts'],
          setupFiles: ['src/test-setup.browser.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'server',
          environment: 'node',
          include: ['src/**/*.server.spec.ts'],
          setupFiles: ['src/test-setup.server.ts'],
        },
      },
    ],
  },
});
```

`extends: true` hands each project the plugins above it, so both compile
Angular with ngp. ngp reads `tsconfig.spec.json` when there is one, then
`tsconfig.app.json`; a spec config that includes the test files and the app is
enough:

```json title="tsconfig.spec.json"
{
  "extends": "./tsconfig.json",
  "compilerOptions": { "types": ["node", "vite/client"] },
  "include": ["src/**/*.ts"]
}
```

The browser setup starts TestBed, as for any Angular component test:

```ts title="src/test-setup.browser.ts"
import '@angular/compiler';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';

getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
```

The server setup tells Angular it is on the server:

```ts title="src/test-setup.server.ts"
import '@angular/compiler';

(globalThis as { ngServerMode?: boolean }).ngServerMode = true;
```

Both lines are things a build does, and a test runner doesn't:

- **`@angular/compiler`.** Vitest loads Angular's packages from
  `node_modules` without running them through Angular's linker, so their
  classes are compiled just in time, which needs the compiler loaded. Without
  it, the first test fails with "The injectable 'PlatformLocation' needs to be
  compiled using the JIT compiler".
- **`ngServerMode`.** A build defines it, `true` in the server bundle and
  `false` in the browser's. In a test nothing does, and Angular takes an
  undefined flag to mean the browser. The render still works, but once the app
  is stable Angular sets up event replay as a browser would, and the run ends
  with `ReferenceError: window is not defined`, reported as an unhandled error
  after the test passed.

The flag is global, which is why it goes in the server project's setup file
rather than in a test: each project runs its files in workers of its own.

Run both with `vitest run`, or one with `vitest run --project server`.

> [!NOTE]
> The examples in this repository use Vite+, where the same config is
> `defineConfig` from `vite-plus`, the test functions come from
> `vite-plus/test`, and the command is `vp test`. That is the setup this page
> was checked with. In an Angular CLI app, `ng test` sets up the browser half
> itself.

## Component tests

The browser providers do nothing without the inline runtime, `window.__ngs`,
which only a streamed page carries. A component test can therefore use the
app's providers as they are, or leave the streaming ones out; it passes either
way. This one keeps them, and decides itself when the data arrives:

```ts title="src/app/app.spec.ts"
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import { provideStreamHydration, streamHttpInterceptor } from '@push-based/angular-ssr-stream-core';
import { expect, test } from 'vitest';
import { App } from './app';

test('shows the widget once its data is there', async () => {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([streamHttpInterceptor])),
      provideHttpClientTesting(),
      provideStreamHydration(),
    ],
  });
  const fixture = TestBed.createComponent(App);
  const [block] = await fixture.getDeferBlocks();
  await block.render(DeferBlockState.Complete);

  const page: HTMLElement = fixture.nativeElement;
  expect(page.querySelector('[data-placeholder]')).not.toBeNull();

  TestBed.inject(HttpTestingController)
    .expectOne('/api/widget?delay=2000')
    .flush({ delayMs: 0, answeredBy: 'server' });
  await fixture.whenStable();

  expect(page.querySelector('[data-widget]')?.textContent).toContain('Answered by the server');
});
```

- **Don't wait for `whenStable()` while a request is open.** Angular counts an
  `HttpClient` request as pending work, so `whenStable()` waits until it is
  answered, and with `HttpTestingController` that is never, unless the test
  flushes it first. The test times out.
- **Render the `@defer` block yourself.** Its content loads asynchronously,
  even `on immediate`, so it isn't there right after `createComponent()`.
  `getDeferBlocks()` and `render(DeferBlockState.Complete)` put it in place.
- **The `hydrate` trigger is ignored here.** Nothing in a component test came
  from a server, so there is nothing to hydrate: the block renders as it would
  in a client-side app.
- **A warning about hydration is expected.** Without
  `provideClientHydration()` Angular warns that the template has `hydrate`
  triggers (NG0508); with it, that there was no server response to hydrate
  (NG0505). Neither fails the test.

## Server render tests

`renderStreamingAngular()` is the renderer every adapter ends in. Given the
root component, the server config and a template, it resolves with the
response once the shell is ready, and the body is the shell followed by a chunk
for each block. Reading the body a piece at a time shows what went out when:

```ts title="src/app/app.server.spec.ts"
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ApplicationRef, mergeApplicationConfig } from '@angular/core';
import { renderStreamingAngular } from '@push-based/angular-ssr-stream-core/server';
import { expect, test } from 'vitest';
import { App } from './app';
import { config } from './app.config.server';

const document = '<!doctype html><html><head></head><body><app-root></app-root></body></html>';

test('the shell goes out first, and the widget once its request answers', async () => {
  let app!: ApplicationRef;
  const response = await renderStreamingAngular({
    rootComponent: App,
    config: mergeApplicationConfig(config, { providers: [provideHttpClientTesting()] }),
    document,
    url: '/',
    beforeCommit: (applicationRef) => {
      app = applicationRef;
      return undefined;
    },
  });
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();

  const shell = (await reader.read()).value!;
  expect(shell).toContain('data-placeholder');
  expect(shell).not.toContain('data-widget');

  app.injector
    .get(HttpTestingController)
    .expectOne((request) => new URL(request.url).pathname === '/api/widget')
    .flush({ delayMs: 0, answeredBy: 'server' });

  let rest = '';
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    rest += read.value;
  }
  expect(rest).toMatch(/<template data-ngs="d0">[\s\S]*data-widget/);
});
```

The test holds the request instead of waiting for an API, so it runs in a few
milliseconds and asserts the order rather than a time:

- **`provideHttpClientTesting()` goes last.** It replaces the `HttpBackend`, so
  merged after the app's config it wins over a backend the app provides itself.
  The interceptors stay, `streamHttpInterceptor` included, and the renderer
  still follows the request.
- **`beforeCommit` hands over the application** once it is stable, before the
  shell is sent, and the request is open by then. Return `undefined` and the
  render goes on.
- **The server sees an absolute URL**, `http://localhost/api/widget?…`, so
  match the path rather than the string the component wrote.
- **The first read is the shell** here, because the shell is sent in one write.
  Don't count on a number of reads in general: what one `read()` returns is up
  to the stream. Assert on what came before the flush and what came after.

What a chunk carries is in
[Wire format and internals](../concepts/internals.md#the-wire-format): the
block's markup in `<template data-ngs="…">`, then a script that hands it to the
runtime with the response in transfer state.

A test that lets the real backend answer works too, and is the closer copy of
production. It takes as long as the API does, so give it a timeout, and
measure with `performance.now()` around each `read()` if the timing is the
point.

### The whole handler

`createStreamingHandler()` adds what happens around the render: the host
guard, the template, the fallback. It is a function from a `Request` to a
`Response`, so a test calls it directly:

```ts title="src/handler.server.spec.ts"
import { createStreamingHandler } from '@push-based/angular-ssr-stream-core/server';
import { expect, test } from 'vitest';
import { App } from './app/app';
import { config } from './app/app.config.server';

const template = '<!doctype html><html><head></head><body><app-root></app-root></body></html>';

const handle = createStreamingHandler({
  rootComponent: App,
  config,
  allowedHosts: ['localhost'],
  loadTemplate: async () => new Response(template),
});

test('streams a page', async () => {
  const response = await handle(new Request('http://localhost/'));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');

  const html = await response.text();
  expect(html).toContain('window.__ngs');
  expect(html).toContain('<template data-ngs=');
}, 10_000);

test('streams it again in the same process', async () => {
  const html = await (await handle(new Request('http://localhost/'))).text();
  expect(html).toContain('<template data-ngs=');
}, 10_000);

test('refuses a host it was not given', async () => {
  const response = await handle(new Request('http://evil.example/'));
  expect(response.status).toBe(403);
});
```

- **`window.__ngs` says it streamed.** A page rendered by the buffered
  fallback has no inline runtime; see
  [`window.__ngs` is missing](debugging.md#window__ngs-is-missing).
- **Render each page twice in one file.** Some failures only show once the
  process has rendered the page before, when the block's dependencies are
  already loaded. A single render per process can pass where the second fails.
- **A `loadTemplate` that answers anything but `ok` is a `404`.** Use that to
  test a missing template, and pass the real `index.html` (`readFile` it, or
  `?raw`-import it) to test what the template contributes.
- **The server warns that the template has no event dispatch contract.** Pass
  `eventDispatchContract` to the handler, as the server does, to quiet it.

Every adapter wraps this handler, so these tests cover each runtime's page
rendering. What they don't cover is the adapter's own part, such as serving
files or converting a Node request; the end-to-end test below does.

## End-to-end tests

Only a browser against a running server shows that the response really streams
through the runtime and that the page hydrates. A test with
[Playwright](https://playwright.dev), against the production build:

```ts title="playwright.config.ts"
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:3000' },
  webServer: {
    command: 'node dist/server/server.js',
    url: 'http://localhost:3000/',
  },
});
```

```ts title="e2e/stream.spec.ts"
import { expect, test } from '@playwright/test';

test('the shell shows before the widget, and the widget hydrates', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('[data-placeholder]')).toBeVisible();
  await expect(page.locator('[data-widget]')).toHaveCount(0);

  await expect(page.locator('[data-widget]')).toHaveAttribute('data-hydrated', 'true');
  await page.getByRole('button', { name: 'Add one' }).click();
  await expect(page.getByText('Count: 1')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the response streams', async () => {
  const start = performance.now();
  const response = await fetch('http://localhost:3000/');
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  const arrivals: number[] = [];
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    arrivals.push(performance.now() - start);
  }
  expect(arrivals[0]).toBeLessThan(1000);
  expect(arrivals.at(-1)! - arrivals[0]).toBeGreaterThan(1500);
});
```

- **`waitUntil: 'commit'`.** A streamed document's `load` event fires when the
  response ends, so `page.goto()`'s default waits for the whole stream, and the
  shell's moment is gone by the time the test looks.
- **Give the component a mark of its own for "hydrated".** The example's
  widget sets `data-hydrated` in `afterNextRender()`, which runs only in the
  browser once Angular has the component. The server's HTML has it `false`, so
  it turns `true` only by hydrating.
- **The second test is the `curl` check** from each runtime's page, as a test:
  the first bytes come at once, the last ones when the data does. If it fails
  while the server render tests pass, something between the render and the
  network buffers; see [Streaming through proxies](streaming-through-proxies.md).
- **The page needs a slow API.** Against a fast one every chunk arrives before
  Angular starts, and both tests prove less. The examples answer from an
  in-process fake with a fixed delay
  ([`example-backend.ts`](../../../../../libs/stream-example/src/example-backend.ts));
  a dev-only interceptor that delays each request works too.

A production build skips Angular's hydration checks: a mismatch there gives no
error. To catch one, run the same test against the dev server, where Angular
checks each node it claims, and add:

```ts
expect(await page.evaluate(() => (window as any).ngDevMode.hydratedNodes)).toBeGreaterThan(0);
```

Load the page twice there too. On Bun, Vercel, AWS Lambda, Azure Functions and
Fastly Compute the dev server renders nothing on the server (see
[Developing](../getting-started/installation.md#developing)), so run their
end-to-end tests against the build.

## What to test where

- **Most tests are component tests**, as without streaming. They are fast and
  say nothing about the stream, which is fine: most of a page is not about the
  stream.
- **One server render test for each page that streams.** Hold its requests,
  check what the shell has and what it lacks, flush, and check each block came
  as a chunk. It is fast enough to run on every change, and it catches the
  common regressions: a resolver that now loads the data before the shell, a
  block moved out of its element so it no longer streams, a shell that now
  waits for something.
- **A few handler tests**: the host list, the status, the template.
- **One end-to-end test per runtime you deploy to**, against the build: the
  page streams and hydrates. Run it again against each hop in front of the
  server (the proxy, the CDN), since that is where streams are most often
  buffered.
- **A test in Node proves the render, not the runtime.** The render is the same
  everywhere, but workerd, Lambda or Deno can still differ in what they allow
  and how they send a response. The end-to-end test against that runtime's own
  local tooling (`wrangler dev`, the platform's emulator) is the check for it.

[The demo](https://angular-ssr-stream-demo.chris-holder.workers.dev/) shows
by eye what these tests check: `/walkthrough` steps through each flush and each
hydration, and `/inspect` logs them as they happen.
