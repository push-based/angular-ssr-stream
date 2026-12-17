// Who renders a page, link by link: drives apps/demos/fragments in headless
// Chrome and checks what `renderOn` does.
//
//   (cd apps/demos/fragments && pnpm dev --port 4410)   or `pnpm preview`
//   node render-on-check.mjs
//
// With DEFAULT=browser it expects a server built with
// `fragmentRoutes(routes, { renderOn: 'browser' })`.
import { openChrome } from './cdp.mjs';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4410';
const DEFAULT = process.env.DEFAULT ?? 'server';
const chrome = await openChrome(9356);
const { evaluate, sleep, requests } = chrome;
let failed = 0;

const click = async (selector, text) => {
  const found = await evaluate(
    `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)})); el?.click(); return el !== undefined; })()`,
  );
  if (!found) {
    chrome.close();
    throw new Error(`no ${selector} with "${text}"`);
  }
};
/** Runs one navigation and compares what rendered the page with `expected`. */
const step = async (label, navigate, path, expected) => {
  requests.length = 0;
  await navigate();
  await sleep(1600);
  const page = await evaluate(`({
    path: location.pathname,
    pages: document.querySelectorAll('main > :not(platform-router-outlet)').length,
    source: document.querySelector('demo-navigation-log li .tag')?.textContent.trim(),
  })`);
  const fetched = requests.filter((url) => url.includes('/_fragment')).length;
  const ok =
    page.path === path &&
    page.pages === 1 &&
    page.source === (expected === 'server' ? 'fragment' : 'browser') &&
    fetched === (expected === 'server' ? 1 : 0);
  if (!ok) failed++;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${label}: ${page.source}, ${fetched} fragment request(s), ${page.path}`,
  );
};
const trails = () =>
  step('a link that says nothing', () => click('.top-nav a', 'Trails'), '/', DEFAULT);

for (const round of [1, 2]) {
  console.log(`\nround ${round}, default ${DEFAULT}`);
  await chrome.goto(`${ORIGIN}/`, 2500);
  chrome.console.length = 0;
  await step('renderOn="browser"', () => click('main a', 'in the browser'), '/trail/5', 'browser');
  await trails();
  await step('renderOn="server"', () => click('main a', 'from the server'), '/trail/5', 'server');
  await trails();
  await step('back, no link', () => evaluate('history.back()'), '/trail/5', DEFAULT);
  if (chrome.console.length > 0) failed++;
  console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);
}
chrome.close();
process.exit(failed === 0 ? 0 : 1);
