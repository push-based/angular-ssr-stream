// Loads the host page in headless Chrome, takes a fragment in each way
// `client.mjs` knows, and reports what hydration did with it.
// `node serve.mjs` first (and `PORT=4321 node serve.mjs --decoy` for the last
// run), then `node browser-check.mjs`.
//
// Each run reports: the elements the fragment arrived with and how many of
// them are still there afterwards (a re-created element is a new object), what
// Angular's dev mode counted while hydrating the fragment, whether a click
// reaches the fragment's listener, and anything the console said.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4320';
const OTHER_PROCESS = process.env.OTHER_PROCESS ?? 'http://localhost:4321';
const DEBUG_PORT = 9348;

const profile = mkdtempSync(join(tmpdir(), 'fragment-spike-'));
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

async function load(way, origin) {
  const messages = [];
  const listener = (message) => {
    if (message.method === 'Runtime.consoleAPICalled') {
      const { type, args } = message.params;
      if (type === 'error' || type === 'warning') {
        messages.push(
          `${type}: ${args
            .map((arg) => arg.value ?? arg.description)
            .join(' ')
            .slice(0, 400)}`,
        );
      }
    } else if (message.method === 'Runtime.exceptionThrown') {
      messages.push(
        `exception: ${message.params.exceptionDetails.exception?.description?.slice(0, 400)}`,
      );
    }
  };
  listeners.add(listener);
  await send('Page.navigate', { url: `${ORIGIN}/` });
  let result;
  try {
    result = await evaluate(`(async () => {
      for (let i = 0; i < 200 && window.__hydrated === undefined; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return window.__spike.run(${JSON.stringify(way)}, ${JSON.stringify(origin)});
    })()`);
  } catch (error) {
    result = { way, origin, threw: String(error.message).slice(0, 600) };
  }
  listeners.delete(listener);
  return { ...result, console: messages };
}

const requested = process.argv.slice(2);
const runs = [];
try {
  const ways =
    requested.length > 0
      ? requested.map((way) => [way, ORIGIN])
      : [
          ['control', ORIGIN],
          ['own-root', ORIGIN],
          ['join', ORIGIN],
          ['join-outlet', ORIGIN],
          ['join-merged', ORIGIN],
          ['join', OTHER_PROCESS],
        ];
  for (const [way, origin] of ways) {
    runs.push(await load(way, origin));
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
