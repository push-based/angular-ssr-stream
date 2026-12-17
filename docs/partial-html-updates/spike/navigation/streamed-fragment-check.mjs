// Drives apps/demos/platform-router in headless Chrome and prints what a
// fragment that is sent in parts does to the page: what is on screen at each
// moment after the click, whose elements they are, and what the browser asked for.
//
//   (cd apps/demos/platform-router && pnpm vp dev --port 4310)   or `vp preview`, with DEV=0
//   node streamed-fragment-check.mjs
//
// `fromFragment` counts elements that were created from markup the server sent
// (a fragment's first part or a later one) and are still in the page: a
// re-created element is a new object. `status` is Angular's dev-mode hydration
// status per element.
import { openChrome } from './cdp.mjs';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4310';
const DEV = process.env.DEV !== '0';
const chrome = await openChrome(9354);
const { evaluate, sleep, requests } = chrome;
await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
  const set = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  Object.defineProperty(HTMLTemplateElement.prototype, 'innerHTML', { configurable: true, get() { return set.get.call(this); }, set(value) {
    set.set.call(this, value);
    // Every part goes through a <template>: the first has hydration marks, a later one need not.
    if (typeof value === 'string') for (const el of this.content.querySelectorAll('*')) el.__fromFragment = true;
  }});
  // What the page shows, each time it changes, from a click on.
  window.__timeline = [];
  window.__watch = () => {
    const started = performance.now();
    let last = '';
    const look = () => {
      const main = document.querySelector('main');
      const state = JSON.stringify({
        host: main?.querySelector(':scope > :not(platform-router-outlet)')?.localName ?? null,
        h1: main?.querySelector('h1')?.textContent.trim() ?? null,
        placeholders: main?.querySelectorAll('.placeholder').length ?? 0,
        tags: [...(main?.querySelectorAll('.tag') ?? [])].map((t) => t.textContent.trim()),
        reports: main?.querySelectorAll('.reports li').length ?? 0,
      });
      if (state !== last) { last = state; window.__timeline.push({ ms: Math.round(performance.now() - started), ...JSON.parse(state) }); }
      if (performance.now() - started < 1500) requestAnimationFrame(look);
    };
    window.__timeline.length = 0;
    look();
  };
`,
});
const page = () =>
  evaluate(`(() => {
  const host = document.querySelector('main > :not(platform-router-outlet)');
  const all = host ? [host, ...host.querySelectorAll('*')] : [];
  const status = {};
  for (const el of all) { const s = el.__ngDebugHydrationInfo__?.status ?? 'none'; status[s] = (status[s] ?? 0) + 1; }
  const top = document.querySelector('demo-navigation-log li');
  return {
    path: location.pathname, host: host?.localName ?? null, pages: document.querySelectorAll('main > :not(platform-router-outlet)').length,
    h1: document.querySelector('main h1')?.textContent.trim() ?? null,
    elements: all.length, fromFragment: all.filter((el) => el.__fromFragment).length, ${DEV ? 'status,' : ''}
    tags: [...document.querySelectorAll('main .tag')].map((t) => t.textContent.trim()),
    nghLeft: document.querySelectorAll('[ngh]').length,
    stream: window.__ngs ? { done: window.__ngs.done, n: window.__ngs.n } : null,
    log: top ? top.innerText.replace(/\\s+/g, ' ').trim() : null,
  };
})()`);
const click = (selector, text) =>
  evaluate(
    `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => ${text ? `e.textContent.includes(${JSON.stringify(text)})` : 'true'}); if (!el) return 'not found: ${selector}'; window.__watch(); el.click(); return el.textContent.trim().slice(0, 40); })()`,
  );
const net = () =>
  requests
    .splice(0)
    .filter((url) => /_fragment|\/api\//.test(url))
    .map((url) => url.replace(ORIGIN, ''));
const show = async (label, wait = 1700) => {
  await sleep(wait);
  console.log(`\n-- ${label}`);
  for (const moment of await evaluate('window.__timeline'))
    console.log('   ', JSON.stringify(moment));
  console.log('  ', JSON.stringify(await page()), '\n   network', net());
};
const save = async () =>
  console.log(
    '   save button:',
    await evaluate(
      `(() => { const b = document.querySelector('main button'); b?.click(); return b?.textContent.trim() ?? 'none'; })()`,
    ),
    '->',
    await evaluate(
      `new Promise((r) => setTimeout(() => r(document.querySelector('main button')?.textContent.trim() + ' / ' + document.querySelector('.save span')?.textContent.trim()), 100))`,
    ),
  );

for (const round of [1, 2]) {
  console.log(`\n===== round ${round}: a fragment in three parts =====`);
  await chrome.goto(`${ORIGIN}/`, 2500);
  chrome.console.length = 0;
  net();
  console.log('click:', await click('main a', 'Three Tarns'));
  await show('/trail/2: two requests, 250 and 600 ms');
  await save();
  console.log('click:', await click('.top-nav a', 'How it works'));
  await show('/how: no data, so it is whole');
  console.log('click:', await click('main a', 'Open a trail'));
  await show('/trail/2 again');
  await save();
  console.log('click:', await click('.top-nav a', 'Trails'));
  await show('/: one request, 150 ms');
  console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);

  console.log(`\n===== round ${round}: leaving while the parts are arriving =====`);
  chrome.console.length = 0;
  console.log('click:', await click('main a', 'Granite Steps'));
  await sleep(350);
  console.log('   350 ms in:', JSON.stringify(await evaluate('window.__timeline.at(-1)')));
  console.log('click:', await click('.top-nav a', 'How it works'));
  await show('/how, after leaving /trail/4 with its reports still out');
  await evaluate('history.back()');
  await evaluate('window.__watch()');
  await show('back to /trail/4');
  await save();
  console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);

  console.log(
    `\n===== round ${round}: a fragment in parts while the page's own stream is open =====`,
  );
  await chrome.send('Page.navigate', { url: `${ORIGIN}/trail/2` });
  // Angular has the shell hydrated a good while before the 600 ms its reports
  // take. The log's first entry says the router has finished the page load's
  // own navigation: a click before that is part of it, and gets no fragment.
  await evaluate(
    `new Promise((resolve) => { const look = () => { if (document.querySelector('demo-navigation-log li') && window.__ngs) resolve(); else setTimeout(look, 5); }; look(); })`,
  );
  chrome.console.length = 0;
  net();
  console.log(
    'stream when clicked:',
    JSON.stringify(await evaluate('({ done: window.__ngs.done, n: window.__ngs.n })')),
  );
  console.log('click:', await click('.top-nav a', 'Trails'));
  await show('/ as a fragment in parts, the page stream of /trail/2 still open');
  console.log('click:', await click('main a', 'Mill Valley Loop'));
  await show('/trail/3');
  await save();
  console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);
}
chrome.close();
