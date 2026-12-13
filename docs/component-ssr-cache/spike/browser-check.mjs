// Loads the page in headless Chrome and reports what hydration did with it.
// `node serve.mjs` first, then `node browser-check.mjs`.
//
// Each load reports: the elements the server sent and how many of them are
// still in the page afterwards (a re-created element is a new object), what
// Angular's dev mode counted while hydrating, whether the click made before
// Angular started was replayed, and anything the console said.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4310';
const DEBUG_PORT = 9347;

const profile = mkdtempSync(join(tmpdir(), 'ssr-cache-spike-'));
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
await send('Network.enable');

async function load(path) {
  const messages = [];
  let cacheHeader = '';
  const listener = (message) => {
    if (message.method === 'Runtime.consoleAPICalled') {
      const { type, args } = message.params;
      if (type === 'error' || type === 'warning') {
        messages.push(`${type}: ${args.map((arg) => arg.value ?? arg.description).join(' ')}`);
      }
    } else if (message.method === 'Runtime.exceptionThrown') {
      messages.push(`exception: ${message.params.exceptionDetails.exception?.description}`);
    } else if (
      message.method === 'Network.responseReceived' &&
      message.params.type === 'Document'
    ) {
      cacheHeader = message.params.response.headers['x-ssr-cache'] ?? '';
    }
  };
  listeners.add(listener);
  await send('Page.navigate', { url: `${ORIGIN}${path}` });
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 200 && window.__hydrated === undefined; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    // Hydration removes what it did not claim a moment after the app is stable.
    await new Promise((resolve) => setTimeout(resolve, 300));
    const now = [...document.querySelectorAll('app-root, app-root *')];
    const button = document.querySelector('app-card button');
    const afterReplay = button.textContent.trim();
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    return {
      hydrated: window.__hydrated,
      serverElements: window.__serverElements,
      elementsNow: now.length,
      keptFromServer: now.filter((element) => element.__fromServer).length,
      angular: {
        hydratedComponents: ngDevMode.hydratedComponents,
        hydratedNodes: ngDevMode.hydratedNodes,
        componentsSkippedHydration: ngDevMode.componentsSkippedHydration,
        dehydratedViewsRemoved: ngDevMode.dehydratedViewsRemoved,
      },
      clickBeforeHydration: afterReplay,
      clickAfterHydration: button.textContent.trim(),
      styles: document.querySelectorAll('head style').length,
      badgeBorder: getComputedStyle(document.querySelector('app-badge span')).borderTopStyle,
    };
  })()`);
  listeners.delete(listener);
  return { path, server: cacheHeader, ...result, console: messages };
}

const paths = process.argv.slice(2);
const runs = [];
try {
  for (const path of paths.length > 0
    ? paths
    : ['/?cache=off', '/?cache=on', '/?cache=on', '/?cache=on', '/?cache=on&events=off']) {
    runs.push(await load(path));
  }
} finally {
  socket.close();
  chrome.kill();
  await new Promise((resolve) => chrome.once('exit', resolve));
  rmSync(profile, { recursive: true, force: true });
}

for (const run of runs) {
  console.log(JSON.stringify(run, null, 2));
}
