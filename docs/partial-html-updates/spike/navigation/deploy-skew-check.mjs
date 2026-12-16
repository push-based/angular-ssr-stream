// A tab that stays open across a deployment: apps/demos/fragments is built and
// served as one build, a tab opens it and visits a trail, the app is built
// again as another build and the server restarted, and the same tab navigates.
// It should render the route itself from then on, and say so in its log.
//
//   node deploy-skew-check.mjs      (builds and serves the demo itself, on 4412)
import { execFileSync, spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome } from './cdp.mjs';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../apps/demos/fragments');
const PORT = 4412;
const ORIGIN = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let server;
async function deploy(build) {
  server?.kill();
  await sleep(500);
  execFileSync('pnpm', ['build'], {
    cwd: app,
    stdio: 'ignore',
    env: { ...process.env, FRAGMENTS_BUILD: build },
  });
  server = spawn('pnpm', ['preview', '--port', String(PORT), '--strictPort'], {
    cwd: app,
    stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await fetch(ORIGIN)).ok) return;
    } catch {}
    await sleep(100);
  }
  throw new Error('the preview server did not start');
}

await deploy('build-one');
const chrome = await openChrome(9357);
const { evaluate } = chrome;
const statuses = [];
chrome.listeners.add((message) => {
  if (
    message.method === 'Network.responseReceived' &&
    /_fragment/.test(message.params.response.url)
  ) {
    statuses.push(
      `${message.params.response.status} ${message.params.response.url.replace(ORIGIN, '')}`,
    );
  }
});
const page = () =>
  evaluate(`(() => {
  const top = document.querySelector('demo-navigation-log li');
  return { path: location.pathname, h1: document.querySelector('main h1')?.textContent.trim() ?? null,
    tags: [...document.querySelectorAll('main .tag')].map((t) => t.textContent.trim()),
    log: top ? top.innerText.replace(/\\s+/g, ' ').trim().slice(0, 90) : null };
})()`);
const click = (selector, text) =>
  evaluate(
    `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)})); if (!el) return 'not found'; el.click(); return 'clicked'; })()`,
  );
const step = async (label) => {
  await sleep(1600);
  console.log(
    `-- ${label}\n  `,
    JSON.stringify(await page()),
    '\n   fragment responses',
    statuses.splice(0),
  );
};

await chrome.goto(`${ORIGIN}/`, 1500);
await click('main a', 'Three Tarns');
await step('build one: trail 2');
await click('.top-nav a', 'Trails');
await step('build one: back to the trails');

await deploy('build-two');
console.log('\n(deployed build two; the tab still runs build one)\n');
chrome.console.length = 0;
await click('main a', 'Three Tarns');
await step('the old tab: trail 2');
await click('.top-nav a', 'Trails');
await step('the old tab: the trails');
console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);

await chrome.goto(`${ORIGIN}/`, 1500);
await click('main a', 'Three Tarns');
await step('after a reload, on build two: trail 2');
chrome.close();
server.kill();
