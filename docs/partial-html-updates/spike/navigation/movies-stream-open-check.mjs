// Drives apps/demos/movies in headless Chrome through a fragment navigation made
// while the page's own stream is still open, and then lets the stream finish:
// the shell's genre list arrives after the fragment has been hydrated.
//
// TMDB answers too fast for that, so the genre list has to be held back. Put
// this at the end of apps/demos/movies/src/worker.ts for the run, and restart the
// dev server afterwards (the patched fetch outlives hot updates):
//
//   const realFetch = globalThis.fetch;
//   globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
//     const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
//     const response = await realFetch(input, init);
//     if (!url.includes('/genre/movie/list')) return response;
//     const body = await response.arrayBuffer();
//     await new Promise((resolve) => setTimeout(resolve, 6000));
//     return new Response(body, { status: response.status, headers: response.headers });
//   }) as typeof fetch;
//
//   (cd apps/demos/movies && pnpm dev --port 4400)
//   node movies-stream-open-check.mjs
//
// The first block printed is a control: the same page left alone. The side
// drawer should count the same there and after a navigation.
import { openChrome } from './cdp.mjs';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4400';
const chrome = await openChrome(9354);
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
const count = (selector) => `(() => {
  const host = document.querySelector(${JSON.stringify(selector)});
  const all = host ? [host, ...host.querySelectorAll('*')] : [];
  const status = {};
  for (const el of all) { const s = el.__ngDebugHydrationInfo__?.status ?? 'none'; status[s] = (status[s] ?? 0) + 1; }
  return { elements: all.length, fromFragment: all.filter((el) => el.__fromFragment).length, status };
})()`;
const state = async (label) => {
  const s = await evaluate(`({
    path: location.pathname,
    stream: window.__ngs ? { done: window.__ngs.done, n: window.__ngs.n } : null,
    genreLinks: document.querySelectorAll('ui-side-drawer a[href^="/list/genre"]').length,
    nghLeft: document.querySelectorAll('[ngh]').length,
    page: ${count('ct-movie')},
    list: ${count('ct-movies-list')},
    drawer: ${count('ui-side-drawer')},
  })`);
  console.log(`-- ${label}\n  `, JSON.stringify(s));
};
// Control: the same page left alone until its stream has ended.
await chrome.send('Page.navigate', { url: `${ORIGIN}/list/category/popular` });
await sleep(8500);
await state('control: no navigation, stream ended');
for (const round of [1, 2]) {
  console.log(`\n===== round ${round} =====`);
  await chrome.send('Page.navigate', { url: `${ORIGIN}/list/category/popular` });
  // Until the list has hydrated; the genre list is still on its way.
  const ready =
    await evaluate(`new Promise((resolve) => { const t0 = performance.now(); const look = () => {
    const item = document.querySelector('a.ui-grid-list-item');
    if (item && item.__ngDebugHydrationInfo__?.status === 'hydrated') resolve({ ms: Math.round(performance.now() - t0), streamDone: window.__ngs?.done });
    else if (performance.now() - t0 > 5500) resolve({ timeout: true, streamDone: window.__ngs?.done }); else setTimeout(look, 20); }; look(); })`);
  console.log('list hydrated:', JSON.stringify(ready));
  chrome.console.length = 0;
  requests.length = 0;
  await state('before the click');
  await evaluate(`document.querySelector('a.ui-grid-list-item').click()`);
  await sleep(1500);
  await state('movie page, stream still open');
  console.log(
    '   requests',
    requests
      .splice(0)
      .filter((u) => /_fragment|themoviedb/.test(u))
      .map((u) => u.replace(ORIGIN, '').slice(0, 70)),
  );
  await sleep(6500);
  await state('after the genre chunk and the end of the stream');
  await evaluate(`document.querySelector('.hero-chips a').click()`);
  await sleep(8500);
  await state('genre list, by fragment (its render waits for the held-back genre list too)');
  console.log(
    '   requests',
    requests
      .splice(0)
      .filter((u) => /_fragment|themoviedb/.test(u))
      .map((u) => u.replace(ORIGIN, '').slice(0, 70)),
  );
  console.log(
    'console:',
    chrome.console.filter((l) => !/NG02956|preconnect/.test(l)).length === 0
      ? 'empty'
      : chrome.console,
  );
}
chrome.close();
