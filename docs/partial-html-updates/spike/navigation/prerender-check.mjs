// A prerendered page as the source of a fragment: fetchFragmentFromPage. Drives
// a build of apps/examples/platform-router in headless Chrome. The example
// prerenders nothing, so apply prerender-check.patch for the build and take it
// out again. It prerenders the packing list, says so on its route, makes the
// browser render everything else, and puts a `@defer (hydrate when …)` block
// on the page:
//
//   git apply docs/partial-html-updates/spike/navigation/prerender-check.patch
//   (cd apps/examples/platform-router && pnpm exec ng build --configuration development --output-path /tmp/prerendered)
//   git apply -R docs/partial-html-updates/spike/navigation/prerender-check.patch
//
// A development build, because only there does Angular say of an element
// whether it was hydrated. Then, with the app's own server:
//
//   PORT=4312 node /tmp/prerendered/server/server.mjs
//   node docs/partial-html-updates/spike/navigation/prerender-check.mjs
//
// and as files, on a host with no server and no API (PROD=1 for a production
// build, which cannot say whether an element was hydrated):
//
//   node docs/partial-html-updates/spike/navigation/static-server.mjs /tmp/prerendered/browser 4313
//   STATIC=1 DIST=/tmp/prerendered/browser node docs/partial-html-updates/spike/navigation/prerender-check.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openChrome } from './cdp.mjs';
const STATIC = process.env.STATIC === '1';
// A production build does not say of an element whether it was hydrated.
const PROD = process.env.PROD === '1';
const ORIGIN = process.env.ORIGIN ?? (STATIC ? 'http://localhost:4313' : 'http://localhost:4312');
const chrome = await openChrome(9370);
const { evaluate, sleep } = chrome;
const sent = [];
chrome.listeners.add((message) => {
  if (
    message.method === 'Network.requestWillBeSent' &&
    (message.params.type === 'Fetch' || message.params.type === 'XHR')
  ) {
    sent.push(message.params.request.url.replace(ORIGIN, ''));
  }
});
let failed = 0;
const check = (label, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail === '' ? '' : ` | ${detail}`}`);
};
const click = (label) =>
  evaluate(
    `(() => { const el = [...document.querySelectorAll('a')].find((e) => e.textContent.trim() === ${JSON.stringify(label)}); el?.click(); return el !== undefined; })()`,
  );
const last = async () => JSON.parse(await evaluate(`JSON.stringify(window.__last())`));
const hostStatus = () =>
  PROD
    ? 'hydrated'
    : evaluate(
        `document.querySelector('platform-router-outlet')?.nextElementSibling?.__ngDebugHydrationInfo__?.status ?? 'no info'`,
      );
const text = (selector) =>
  evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent.trim()`);
const toPackingList = async (label) => {
  sent.length = 0;
  await click('Packing list');
  await sleep(1500);
  const report = await last();
  check(
    label,
    report.source === 'fragment' &&
      report.decidedBy === 'route' &&
      JSON.stringify(sent) === '["/packing-list"]' &&
      (await hostStatus()) === 'hydrated',
    `${JSON.stringify(sent)} ${JSON.stringify(report)} host: ${await hostStatus()}`,
  );
  check(
    '  the block came dehydrated',
    (await text('.deferred')) === 'Deferred: 0',
    await text('.deferred'),
  );
  await evaluate(`document.querySelectorAll('main input[type=checkbox]')[0].click(); 0`);
  await sleep(150);
  check(
    '  a checkbox counts',
    ((await text('app-packing-list > p')) ?? '').includes('1 of 3'),
    await text('app-packing-list > p'),
  );
  check(
    '  the block is still as the server left it',
    (await text('.deferred')) === 'Deferred: 0',
    await text('.deferred'),
  );
  await evaluate(`document.querySelectorAll('main input[type=checkbox]')[1].click(); 0`);
  await sleep(400);
  check(
    '  the block hydrates when its condition holds',
    (await text('.deferred')) === 'Deferred: 2',
    await text('.deferred'),
  );
  await evaluate(`document.querySelector('.deferred').click(); 0`);
  await sleep(150);
  check(
    '  and its listener works',
    ((await text('app-packing-list > p')) ?? '').includes('0 of 3'),
    await text('app-packing-list > p'),
  );
};
const toTrails = async (label) => {
  sent.length = 0;
  await click('Trails');
  await sleep(1500);
  const report = await last();
  check(
    label,
    report.source === 'client' &&
      report.reason === 'browser asked for' &&
      report.decidedBy === 'app' &&
      !sent.includes('/'),
    `${JSON.stringify(sent)} ${JSON.stringify(report)}`,
  );
};
for (const round of [1, 2]) {
  console.log(`\nround ${round}`);
  if (!STATIC) {
    await chrome.goto(`${ORIGIN}/trail/1`, 3000);
    chrome.console.length = 0;
    await toPackingList('to the prerendered page: its file is the fragment');
    await toTrails('to a page that is not prerendered: the browser renders, and asks for no page');
    await toPackingList('and to the prerendered page again');
    console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);
    if (chrome.console.length > 0) failed++;
    continue;
  }
  // A static host. It has no API, so the list stays empty; what counts is who rendered.
  await chrome.goto(`${ORIGIN}/packing-list`, 3000);
  await toTrails('from a prerendered page to one that is not: the browser renders');
  chrome.console.length = 0;
  await toPackingList('back to the prerendered page: its file is the fragment');
  console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);
  if (chrome.console.length > 0) failed++;

  // A page of another build: it loads other scripts.
  const file = join(process.env.DIST, 'packing-list/index.html');
  const html = readFileSync(file, 'utf8');
  await toTrails('away again');
  writeFileSync(file, html.replace(/src="main[^"]*\.js"/, 'src="main-of-another-build.js"'));
  sent.length = 0;
  await click('Packing list');
  await sleep(1500);
  writeFileSync(file, html);
  const skewed = await last();
  check(
    'a page of another build is not used',
    skewed.source === 'client' && skewed.reason === 'no fragment',
    JSON.stringify(skewed),
  );

  // A tab that started from the app's shell does not hydrate at all.
  // The list, whose navigation ends although its request fails: this host has no API.
  await chrome.goto(`${ORIGIN}/`, 3000);
  await click('Packing list');
  await sleep(1500);
  const fromShell = await last();
  check(
    'a tab that started from the shell renders everything itself',
    fromShell.source === 'client' && fromShell.reason === 'hydration is off',
    JSON.stringify(fromShell),
  );
}
chrome.close();
process.exit(failed === 0 ? 0 : 1);
