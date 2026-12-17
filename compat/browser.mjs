// Opens a page in headless Chrome over the DevTools protocol, with nothing
// but Node's own WebSocket, and reports whether the streamed widget hydrated
// from the server's HTML.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  process.env['CHROME_PATH'],
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

function findChrome() {
  const found = CANDIDATES.find((candidate) => candidate && existsSync(candidate));
  if (!found) {
    throw new Error('No Chrome found: set CHROME_PATH.');
  }
  return found;
}

/**
 * Starts headless Chrome on a free DevTools port, and resolves with that port
 * once Chrome has written it to `DevToolsActivePort` in its profile, which is
 * steadier than watching its log.
 */
async function launchChrome() {
  const profile = mkdtempSync(join(tmpdir(), 'compat-chrome-'));
  const chrome = spawn(
    findChrome(),
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--no-first-run',
      '--no-default-browser-check',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let output = '';
  chrome.stderr.on('data', (data) => (output += data));

  const deadline = Date.now() + 60000;
  for (;;) {
    try {
      const [port] = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n');
      if (port) {
        return { chrome, profile, port };
      }
    } catch {
      // Not written yet.
    }
    if (Date.now() > deadline || chrome.exitCode !== null) {
      chrome.kill();
      rmSync(profile, { recursive: true, force: true });
      throw new Error(`Chrome did not start:\n${output.slice(-2000)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * Opens `url`, waits, and runs `body` with a function that evaluates an
 * expression on the page. Resolves with what `body` returned and the errors
 * the page logged or threw meanwhile. `early` runs before the document does.
 */
async function onPage(url, waitMs, body, early = '') {
  // A cold start on a CI runner can be slow, and a first launch can die;
  // one more try is cheaper than a red cell.
  let launched;
  try {
    launched = await launchChrome();
  } catch {
    launched = await launchChrome();
  }
  const { chrome, profile, port } = launched;

  try {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = targets.find((target) => target.type === 'page');

    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let id = 0;
    const pending = new Map();
    const errors = [];
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
      }
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        errors.push(
          'console: ' +
            message.params.args
              .map((arg) => arg.value ?? arg.description)
              .join(' ')
              .slice(0, 300),
        );
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        errors.push('exception: ' + (details.exception?.description ?? details.text).slice(0, 300));
      }
    });
    const send = (method, params = {}) =>
      new Promise((resolve) => {
        const callId = ++id;
        pending.set(callId, resolve);
        ws.send(JSON.stringify({ id: callId, method, params }));
      });
    const evaluate = async (expression) =>
      (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))
        .result?.result?.value;

    await send('Runtime.enable');
    await send('Page.enable');
    if (early !== '') {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: early });
    }
    await send('Page.navigate', { url });
    await new Promise((resolve) => setTimeout(resolve, waitMs));

    const result = await body(evaluate);
    ws.close();
    return { ...result, errors };
  } finally {
    // Chrome goes on writing to its profile for a moment after it is told to
    // stop, so wait for it to exit before cleaning up after it.
    const exited = new Promise((resolve) => chrome.once('exit', resolve));
    chrome.kill();
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5000))]);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      // A temporary folder; the OS clears it eventually.
    }
  }
}

/**
 * @returns {Promise<{
 *   streamed: boolean, done: boolean, widgetText: string | null,
 *   hydratedAttr: string | null, debugStatus: string | null,
 *   zone: boolean, click: string, errors: string[]
 * }>}
 */
export function checkInBrowser(url, { waitMs = 5000 } = {}) {
  return onPage(url, waitMs, async (evaluate) => {
    const report = await evaluate(`(() => {
      const widget = document.querySelector('[data-widget]');
      return {
        streamed: typeof window.__ngs !== 'undefined',
        done: Boolean(window.__ngs && window.__ngs.done),
        widgetText: widget && widget.textContent.trim().replace(/\\s+/g, ' '),
        hydratedAttr: widget && widget.getAttribute('data-hydrated'),
        debugStatus: (widget && widget.__ngDebugHydrationInfo__ && widget.__ngDebugHydrationInfo__.status) || null,
        zone: typeof Zone !== 'undefined',
      };
    })()`);
    const click = await evaluate(`(async () => {
      const button = document.querySelector('[data-widget] button');
      if (!button) return 'no button';
      const count = () => button.closest('[data-widget]').textContent.match(/Count: (\\d+)/)?.[1];
      const before = count();
      button.click();
      await new Promise((resolve) => setTimeout(resolve, 300));
      return before + ' -> ' + count();
    })()`);
    return { ...report, click };
  });
}

/**
 * Opens `url`, then navigates inside the running app with the fixture's
 * `navigate()`: to `to`, to `then`, which is the same route with other
 * parameters, and back again.
 *
 * The page it navigates to has a block that waits for a request. `first` is
 * the page 300 ms after the navigation ended, `text` the page once the block
 * has its answer.
 *
 * @returns {Promise<{
 *   source: string, reason?: string, streamed: boolean, first: string | null,
 *   text: string | null, pages: number, debugStatus: string | null,
 *   answerStatus: string | null, outletEvents: string, reused: string | null,
 *   click: string, like: string, back: boolean, errors: string[]
 * }>}
 */
export function checkNavigation(url, [to, then], { waitMs = 5000 } = {}) {
  return onPage(url, waitMs, (evaluate) =>
    evaluate(`(async () => {
      const settle = () => new Promise((resolve) => setTimeout(resolve, 300));
      outletEvents();
      const { source, reason, streamed } = (await navigate(${JSON.stringify(to)})) ?? {};
      await settle();
      const page = document.querySelector('[data-next]');
      const text = () => page && page.textContent.trim().replace(/\\s+/g, ' ');
      const button = page?.querySelector('button');
      const count = () => button?.textContent.match(/Count: (\\d+)/)?.[1];
      const first = text();
      // The button outside the block works while the block is on its way.
      const before = count();
      button?.click();
      await settle();
      const click = before + ' -> ' + count();
      const result = {
        source,
        reason,
        streamed: streamed === true,
        first,
        outletEvents: outletEvents().join(),
        pages: document.querySelectorAll('[data-next]').length,
        debugStatus: page?.parentElement.__ngDebugHydrationInfo__?.status ?? null,
      };
      // The fixture's backend answers after two seconds.
      const deadline = Date.now() + 5000;
      while (!page?.querySelector('[data-answer]') && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      await settle();
      const answer = page?.querySelector('[data-answer]');
      const answerStatus = answer?.__ngDebugHydrationInfo__?.status ?? null;
      const finished = text();
      const likeButton = answer?.querySelector('button');
      likeButton?.click();
      await settle();
      const like = likeButton?.textContent.trim() ?? 'no button';
      await navigate(${JSON.stringify(then)});
      await settle();
      const reused = text();
      await navigate('/');
      await settle();
      const back =
        document.querySelector('[data-next]') === null &&
        document.querySelectorAll('[data-shell]').length === 1;
      return { ...result, text: finished, answerStatus, reused, click, like, back };
    })()`),
  );
}

/**
 * Opens a page with a part in the shell and one in a chunk, and clicks the
 * shell's button as soon as it is parsed, which is before Angular starts.
 * Counts the parts that entered the document and left it: one that Angular
 * rendered again, instead of hydrating it, is in both.
 *
 * @returns {Promise<Record<'shell' | 'chunk', {
 *   added: number, removed: number, inner: number, debugStatus: string | null, click: string
 * }> & { errors: string[] }>}
 */
export function checkCached(url, { waitMs = 5000 } = {}) {
  const early = `(() => {
    const seen = (window.__parts = { shell: [0, 0], chunk: [0, 0] });
    let clicked = false;
    const isPart = (node) => node.nodeName === 'APP-PART';
    const whereOf = (node) => node.closest?.('[data-part]')?.dataset.part;
    new MutationObserver((records) => {
      for (const { addedNodes, removedNodes, target } of records) {
        for (const node of addedNodes) if (isPart(node)) seen[whereOf(target)][0]++;
        for (const node of removedNodes) if (isPart(node)) seen[whereOf(target)][1]++;
      }
      const button = document.querySelector('[data-part="shell"] button');
      if (!clicked && button !== null && button.textContent !== '') {
        clicked = true;
        button.click();
      }
    }).observe(document, { childList: true, subtree: true });
  })()`;
  return onPage(
    url,
    waitMs,
    (evaluate) =>
      evaluate(`(async () => {
        const result = {};
        for (const name of ['shell', 'chunk']) {
          const part = document.querySelector('[data-part="' + name + '"] app-part');
          const button = part?.querySelector('button');
          const count = () => button?.textContent.match(/Count: (\\d+)/)?.[1];
          const before = count();
          button?.click();
          await new Promise((resolve) => setTimeout(resolve, 300));
          const [added, removed] = window.__parts[name];
          result[name] = {
            added,
            removed,
            inner: part?.querySelectorAll('app-inner-part').length ?? 0,
            debugStatus: part?.__ngDebugHydrationInfo__?.status ?? null,
            click: before + ' -> ' + count(),
          };
        }
        return result;
      })()`),
    early,
  );
}
