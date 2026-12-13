// Loads a page of the movie browser in headless Chrome and reports whether
// the list the server sent survived hydration and works.
//
//   node browser-check.mjs http://localhost:4320 http://localhost:4321
//
// For each origin the page is loaded three times (with the cache on, the
// second and third are hits). Reported per load:
//  - list items added to the document and removed from it. Hydration keeps
//    the server's nodes, so 20 added and 0 removed. A list Angular had to
//    render again shows as removals.
//  - whether a click on the first item navigates in the page, which needs the
//    item's listener, so the list was hydrated and not just left as markup.
//  - what Angular counted, when the build is a dev build.
//  - anything the console said.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PAGE = process.env.PAGE ?? '/list/category/popular';
const DEBUG_PORT = 9348;
const origins = process.argv.slice(2);

const profile = mkdtempSync(join(tmpdir(), 'ssr-cache-movies-'));
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

async function debuggerUrl() {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
      const page = targets.find((target) => target.type === 'page');
      if (page !== undefined) {
        return page.webSocketDebuggerUrl;
      }
    } catch {
      // Chrome is not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Chrome did not start');
}

const socket = new WebSocket(await debuggerUrl());
await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
let nextId = 0;
const waiting = new Map();
const listeners = new Set();
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  if (message.id !== undefined) {
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  } else {
    for (const listener of listeners) {
      listener(message);
    }
  }
});
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++nextId;
    waiting.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const { result } = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails !== undefined) {
    throw new Error(result.exceptionDetails.exception?.description ?? 'evaluation failed');
  }
  return result.result.value;
};

await send('Runtime.enable');
await send('Page.enable');
// Before any of the page's own scripts: count list items as they enter and
// leave the document.
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    window.__items = { added: 0, removed: 0 };
    const count = (nodes, field) => {
      for (const node of nodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches('a.ui-grid-list-item')) window.__items[field]++;
        window.__items[field] += node.querySelectorAll('a.ui-grid-list-item').length;
      }
    };
    new MutationObserver((records) => {
      for (const record of records) {
        count(record.addedNodes, 'added');
        count(record.removedNodes, 'removed');
      }
    }).observe(document, { childList: true, subtree: true });
  `,
});

async function load(url) {
  const messages = [];
  const listener = (message) => {
    if (message.method === 'Runtime.consoleAPICalled') {
      const { type, args } = message.params;
      if (type === 'error' || type === 'warning') {
        messages.push(`${type}: ${args.map((arg) => arg.value ?? arg.description).join(' ')}`);
      }
    } else if (message.method === 'Runtime.exceptionThrown') {
      messages.push(`exception: ${message.params.exceptionDetails.exception?.description}`);
    }
  };
  listeners.add(listener);
  await send('Page.navigate', { url });
  const result = await evaluate(`(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    for (let i = 0; i < 100 && !(window.__ngs && window.__ngs.done); i++) await wait(50);
    // Past the last chunk, hydration, and the clean-up that follows it.
    await wait(1500);
    const items = { ...window.__items };
    const first = document.querySelector('a.ui-grid-list-item');
    const title = first?.querySelector('h3')?.textContent.trim();
    const stars = document.querySelectorAll('ui-star-rating .star').length;
    window.__samePage = true;
    first?.click();
    for (let i = 0; i < 60 && !location.pathname.startsWith('/detail/movie/'); i++) await wait(50);
    return {
      streamDone: window.__ngs ? window.__ngs.done : null,
      items,
      stars,
      firstTitle: title,
      clickNavigatedTo: location.pathname,
      withoutReload: window.__samePage === true,
      angular: typeof ngDevMode === 'object' && ngDevMode ? {
        hydratedComponents: ngDevMode.hydratedComponents,
        hydratedNodes: ngDevMode.hydratedNodes,
        componentsSkippedHydration: ngDevMode.componentsSkippedHydration,
        dehydratedViewsRemoved: ngDevMode.dehydratedViewsRemoved,
      } : 'production build',
    };
  })()`);
  listeners.delete(listener);
  return { ...result, console: messages };
}

try {
  for (const origin of origins) {
    const cache = await (await fetch(`${origin}/__ssr-cache`)).json();
    console.log(`\n${origin}${PAGE}  cache: ${cache.mode}`);
    for (let i = 1; i <= 3; i++) {
      const before = await (await fetch(`${origin}/__ssr-cache`)).json();
      const run = await load(`${origin}${PAGE}`);
      const after = await (await fetch(`${origin}/__ssr-cache`)).json();
      console.log(
        `  load ${i}: region ${after.hits - before.hits} hit ${after.misses - before.misses} miss, ` +
          `route ${after.routeHits - before.routeHits} hit ${after.routeMisses - before.routeMisses} miss, ` +
          `${after.requestsMade - before.requestsMade} requests to the API | ` +
          JSON.stringify(run),
      );
    }
  }
} finally {
  socket.close();
  chrome.kill();
  await new Promise((resolve) => chrome.once('exit', resolve));
  rmSync(profile, { recursive: true, force: true });
}
