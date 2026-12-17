// Drives apps/demos/fragments in headless Chrome through the cases the other
// checks leave out, and prints what is on the page after each:
//
//  1. a fragment navigation while the page's own stream is still open;
//  2. a navigation that is replaced by another before its fragment arrives.
//
// Against the production build, where Angular starts well inside the 600 ms
// the trail page's stream stays open:
//
//   (cd apps/demos/fragments && pnpm build && pnpm preview --port 4411)
//   node stream-open-check.mjs
import { openChrome } from './cdp.mjs';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4411';
const chrome = await openChrome(9353);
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
  const hosts = [...document.querySelectorAll('main > :not(platform-router-outlet)')];
  const host = hosts[0];
  const all = host ? [host, ...host.querySelectorAll('*')] : [];
  const top = document.querySelector('demo-navigation-log li');
  return {
    path: location.pathname, host: host?.localName ?? null, pages: hosts.length,
    h1: document.querySelector('main h1')?.textContent.trim() ?? null,
    elements: all.length, fromFragment: all.filter((el) => el.__fromFragment).length,
    tags: [...document.querySelectorAll('main .tag')].map((t) => t.textContent.trim()),
    nghLeft: document.querySelectorAll('[ngh]').length,
    stream: window.__ngs ? { done: window.__ngs.done, n: window.__ngs.n } : null,
    log: top ? top.innerText.replace(/\\s+/g, ' ').trim().slice(0, 60) : null,
  };
})()`);
const click = (selector, text) =>
  evaluate(
    `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)})); if (!el) return 'not found'; el.click(); return el.textContent.trim().slice(0, 40); })()`,
  );
const net = () =>
  requests
    .splice(0)
    .filter((url) => /_fragment|\/api\/|\/assets\/.*\.js/.test(url))
    .map((url) => url.replace(ORIGIN, ''));
const show = async (label) =>
  console.log(`\n-- ${label}\n`, JSON.stringify(await page()), '\n   network', net());
/** Resolves once Angular has hydrated the shell, with the stream's state at that moment. */
const whenHydrated = () =>
  evaluate(`new Promise((resolve) => {
    const started = performance.now();
    const look = () => {
      // A component of the shell: Angular takes its \`ngh\` attribute off as it hydrates it.
      const shell = document.querySelector('demo-navigation-log');
      if (shell && !shell.hasAttribute('ngh') && window.__ngs) {
        resolve({ ms: Math.round(performance.now() - started), streamDone: window.__ngs?.done ?? null });
      } else if (performance.now() - started > 5000) resolve({ timeout: true });
      else setTimeout(look, 5);
    };
    look();
  })`);

for (const round of [1, 2]) {
  console.log(`\n===== round ${round}: a fragment while the page's stream is open =====`);
  for (const [link, label] of [
    ['How it works', 'to /how (no data)'],
    ['Trails', 'to / (data)'],
  ]) {
    await chrome.send('Page.navigate', { url: `${ORIGIN}/trail/2` });
    await sleep(60);
    console.log('\nhydrated:', JSON.stringify(await whenHydrated()));
    chrome.console.length = 0;
    net();
    console.log('click:', await click('.top-nav a', link));
    await sleep(120);
    await show(`${label}, 120 ms after the click`);
    await sleep(1500);
    await show(`${label}, after the stream has ended`);
    await evaluate('history.back()');
    await sleep(1600);
    await show('back to /trail/2');
    console.log(
      '   save button:',
      await click('main button', 'Save'),
      '->',
      await evaluate(
        `new Promise((r) => setTimeout(() => r(document.querySelector('main button')?.textContent.trim() + ' / ' + document.querySelector('.save span')?.textContent.trim()), 100))`,
      ),
    );
    console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);
  }

  console.log(`\n===== round ${round}: a navigation replaced before its fragment arrives =====`);
  await chrome.goto(`${ORIGIN}/`, 1500);
  chrome.console.length = 0;
  net();
  console.log('click:', await click('main a', 'Three Tarns'));
  await sleep(100);
  console.log('click:', await click('.top-nav a', 'How it works'));
  await sleep(1800);
  await show('/how, after a click on a trail was replaced');
  await evaluate('history.back()');
  await sleep(1200);
  await show('back to /');
  console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);
}
chrome.close();
