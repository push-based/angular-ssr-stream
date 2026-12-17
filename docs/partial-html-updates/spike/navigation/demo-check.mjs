// Drives apps/demos/fragments in headless Chrome and prints, for each
// navigation, what is on the page and what the navigation log says.
//
//   (cd apps/demos/fragments && pnpm dev --port 4410)   or `pnpm preview`, with DEV=0
//   node demo-check.mjs
//
// `fromFragment` counts elements that were created from a fragment's markup
// and are still in the page: a re-created element is a new object. `status` is
// Angular's dev-mode hydration status per element.
import { openChrome } from './cdp.mjs';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4410';
const DEV = process.env.DEV !== '0';
const chrome = await openChrome(9352);
const { evaluate, sleep, requests } = chrome;
await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
  const set = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  Object.defineProperty(HTMLTemplateElement.prototype, 'innerHTML', { configurable: true, get() { return set.get.call(this); }, set(value) {
    set.set.call(this, value);
    if (typeof value === 'string' && value.includes('ngh=')) for (const el of this.content.querySelectorAll('*')) el.__fromFragment = true;
  }});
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
    log: top ? top.innerText.replace(/\\s+/g, ' ').trim() : null,
    entries: document.querySelectorAll('demo-navigation-log li').length,
    title: document.title,
  };
})()`);
const click = (selector, text) =>
  evaluate(
    `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => ${text ? `e.textContent.includes(${JSON.stringify(text)})` : 'true'}); if (!el) return 'not found: ${selector}'; el.click(); return el.textContent.trim().slice(0, 40); })()`,
  );
const net = () =>
  requests
    .splice(0)
    .filter((url) => /_fragment|\/api\//.test(url))
    .map((url) => url.replace(ORIGIN, ''));
const step = async (label, wait = 1600) => {
  await sleep(wait);
  console.log(`\n-- ${label}\n`, JSON.stringify(await page()), '\n   network', net());
};

for (const round of [1, 2]) {
  console.log(`\n===== round ${round} =====`);
  await chrome.goto(`${ORIGIN}/`, 2500);
  chrome.console.length = 0;
  net();
  await step('page load', 0);
  await click('main a', 'Three Tarns');
  await step('trail 2 (fragment)');
  console.log(
    '   save button:',
    await click('main button', 'Save'),
    '->',
    await evaluate(
      `new Promise((r) => setTimeout(() => r(document.querySelector('main button').textContent.trim() + ' / ' + document.querySelector('.save span').textContent.trim()), 100))`,
    ),
  );
  await click('main a', 'Next:');
  await step('next trail (route reused)');
  await click('.top-nav a', 'How it works');
  await step('how (fragment, no data)');
  await click('.top-nav a', 'Trails');
  await step('trails (fragment)');
  await click('demo-navigation-log button');
  await click('main a', 'Granite Steps');
  await step('trail 4, fragments off');
  await click('demo-navigation-log button');
  await evaluate('history.back()');
  await step('back to trails, fragments on');
  await evaluate('history.forward()');
  await step('forward to trail 4');
  console.log('\nconsole:', chrome.console.length === 0 ? 'empty' : chrome.console);
}
chrome.close();
