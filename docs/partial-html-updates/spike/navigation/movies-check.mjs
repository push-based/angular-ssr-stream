// Drives apps/demos/movies in headless Chrome: list, movie, genre, back, back.
// Prints what is on the page after each step and which requests the browser
// made (fragments and TMDB). Dev mode only: it reads `ngDevMode`.
//
//   (cd apps/demos/movies && pnpm dev --port 4400)
//   node movies-check.mjs
import { openChrome } from './cdp.mjs';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4400';
const chrome = await openChrome();
const { evaluate, sleep, requests } = chrome;

const snapshot = (selector) =>
  evaluate(`(() => {
  const host = document.querySelector(${JSON.stringify(selector)});
  const all = host ? [host, ...host.querySelectorAll('*')] : [];
  const status = {};
  for (const el of all) { const s = el.__ngDebugHydrationInfo__?.status ?? 'none'; status[s] = (status[s] ?? 0) + 1; }
  return {
    path: location.pathname,
    hosts: document.querySelectorAll(${JSON.stringify(selector)}).length,
    elements: all.length, status,
    marked: all.filter((el) => el.__fromFragment).length,
    dev: { hydratedNodes: ngDevMode.hydratedNodes, hydratedComponents: ngDevMode.hydratedComponents, removed: ngDevMode.dehydratedViewsRemoved, skipped: ngDevMode.componentsSkippedHydration },
    title: document.querySelector('h1')?.textContent?.trim(),
    tab: document.title,
    nghLeft: document.querySelectorAll('[ngh]').length,
    outletSiblings: [...(document.querySelector('platform-router-outlet')?.parentNode?.childNodes ?? [])].map((n) => n.nodeName.toLowerCase()).join(' '),
  };
})()`);
const interesting = () =>
  requests
    .splice(0)
    .filter((url) => /_fragment|themoviedb\.org\/3/.test(url))
    .map((url) =>
      url
        .replace(ORIGIN, '')
        .replace(/api_key=[^&]+/, 'api_key=…')
        .slice(0, 110),
    );

// Tag what the fragment brings, before Angular sees it.
await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
  const set = Object.getOwnPropertyDescriptor(HTMLTemplateElement.prototype, 'innerHTML') ?? Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  Object.defineProperty(HTMLTemplateElement.prototype, 'innerHTML', { configurable: true, get() { return set.get.call(this); }, set(value) {
    set.set.call(this, value);
    // Every part of a fragment goes through a <template>; a later one need not have hydration marks.
    if (typeof value === 'string') for (const el of this.content.querySelectorAll('*')) el.__fromFragment = true;
  }});
`,
});

for (const round of [1, 2]) {
  console.log(`\n===== round ${round} =====`);
  await chrome.goto(`${ORIGIN}/list/category/popular`, 4500);
  chrome.console.length = 0;
  console.log('loaded', JSON.stringify(await snapshot('ct-movies-list')));
  interesting();

  const before = await evaluate('({n: ngDevMode.hydratedNodes, c: ngDevMode.hydratedComponents})');
  await evaluate(`document.querySelector('a.ui-grid-list-item').click()`);
  await sleep(3000);
  const detail = await snapshot('ct-movie');
  console.log('-> detail', JSON.stringify(detail));
  console.log(
    '   hydrated by the fragment: nodes',
    detail.dev.hydratedNodes - before.n,
    'components',
    detail.dev.hydratedComponents - before.c,
  );
  console.log('   requests', interesting());
  console.log(
    '   old page gone:',
    await evaluate(`document.querySelector('ct-movies-list') === null`),
  );

  // A listener inside the page: the trailer dialog or the back button.
  const clicked = await evaluate(
    `(() => { const g = document.querySelector('.hero-chips a'); if (!g) return null; g.click(); return g.getAttribute('href'); })()`,
  );
  await sleep(3000);
  console.log('-> genre link', clicked, JSON.stringify(await snapshot('ct-movies-list')));
  console.log('   requests', interesting());

  await evaluate('history.back()');
  await sleep(3000);
  console.log('-> back', JSON.stringify(await snapshot('ct-movie')));
  console.log('   requests', interesting());

  await evaluate(`document.querySelector('[data-uf=back]')?.click()`);
  await sleep(3000);
  console.log('-> back button', JSON.stringify(await snapshot('ct-movies-list')));
  console.log('   requests', interesting());
  console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);
}
chrome.close();
