// Whether a fragment's elements have their component styles at the moment
// they are put in the page. A component inside a `@defer` block that has not
// hydrated yet is not created, so Angular has not added its stylesheet; the
// fragment brings the stylesheets for that reason. This loads the movies list,
// opens a movie by fragment, and counts the component scopes
// (`_ngcontent-…`, `_nghost-…`) in the fragment that no `<style>` in the
// document mentions: once in the same task the fragment lands in, once three
// seconds later. With STYLES=0 the stylesheets are taken out of the payload
// before the library sees it, which is what it did before.
//
// Against the production build, where component styles are `<style>` text:
//
//   (cd apps/demos/movies && pnpm build && pnpm preview --port 4401)
//   node styles-check.mjs && STYLES=0 node styles-check.mjs
import { openChrome } from './cdp.mjs';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4401';
const STYLES = process.env.STYLES !== '0';
const chrome = await openChrome(9355);
const { evaluate, sleep } = chrome;

await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
  window.__unstyled = (host) => {
    const scopes = new Set();
    for (const el of [host, ...host.querySelectorAll('*')]) {
      for (const { name } of el.attributes) if (/^_ng(content|host)-/.test(name)) scopes.add(name);
    }
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('');
    const missing = [...scopes].filter((scope) => !css.includes(scope));
    const elements = [host, ...host.querySelectorAll('*')].filter((el) => missing.some((scope) => el.hasAttribute(scope)));
    return { scopes: scopes.size, scopesWithoutStyles: missing.length, elementsWithoutStyles: elements.length, stylesInHead: document.head.querySelectorAll('style').length };
  };
  new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.localName === 'ct-movie' && window.__landed === undefined) window.__landed = window.__unstyled(node);
    }
  }).observe(document, { childList: true, subtree: true });
  if (${JSON.stringify(!STYLES)}) {
    const fetch_ = window.fetch;
    window.fetch = async (input, init) => {
      const response = await fetch_(input, init);
      if (!String(input).includes('/_fragment/') || response.status !== 200) return response;
      const payload = await response.json();
      delete payload.styles;
      return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
    };
  }
`,
});

console.log(
  STYLES ? 'with the stylesheets in the payload' : 'stylesheets taken out of the payload',
);
for (const round of [1, 2]) {
  await chrome.goto(`${ORIGIN}/list/category/popular`, 4000);
  chrome.console.length = 0;
  const before = await evaluate(`document.head.querySelectorAll('style').length`);
  await evaluate(`document.querySelector('a.ui-grid-list-item').click()`);
  await sleep(3000);
  const report = await evaluate(`({
    path: location.pathname,
    landed: window.__landed ?? null,
    later: document.querySelector('ct-movie') ? window.__unstyled(document.querySelector('ct-movie')) : null,
    log: null,
  })`);
  console.log(`round ${round}: <style> in head before the click`, before);
  console.log('  as the fragment landed', JSON.stringify(report.landed));
  console.log('  3 s later            ', JSON.stringify(report.later), report.path);
  console.log('  console:', chrome.console.length === 0 ? 'empty' : chrome.console);
}
chrome.close();
