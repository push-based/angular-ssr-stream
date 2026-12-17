// Route resources that load on the server only, in an app that streams: what a
// resource that does not block shows when the page, or a fragment's first
// part, was written while it was loading. Drives apps/demos/platform-router in
// headless Chrome.
//
// The demo has no route with resources, so apply server-only-stream-check.patch
// for the run and take it out again:
//
//   git apply docs/partial-html-updates/spike/navigation/server-only-stream-check.patch
//   (cd apps/demos/platform-router && pnpm vp dev --port 4310)
//   node docs/partial-html-updates/spike/navigation/server-only-stream-check.mjs
//   git apply -R docs/partial-html-updates/spike/navigation/server-only-stream-check.patch
//
// VALUES marks a request for values only (`x-fragment-only: resources`). The
// first page load after the dev server rebuilt is loaded twice by Vite, and
// asks twice: run it with a warm server.
import { openChrome } from './cdp.mjs';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4310';
const chrome = await openChrome(9361);
const { evaluate, sleep, listeners } = chrome;
const asked = [];
listeners.add((m) => {
  if (m.method === 'Network.requestWillBeSent') {
    const { url, method, headers } = m.params.request;
    if (url.includes('/_fragment/')) {
      const only = headers['x-fragment-only'] ?? headers['X-Fragment-Only'];
      asked.push(`${only ? 'VALUES' : method} ${url.replace(ORIGIN, '')}`);
    }
  }
});
await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
  window.__seen = [];
  const look = () => {
    const slow = document.querySelector('main .slow')?.textContent.trim() ?? null;
    const block = document.querySelector('demo-probe .block')?.textContent.trim() ?? null;
    const h1 = document.querySelector('main h1')?.textContent.trim() ?? null;
    const s = JSON.stringify([h1, slow, block]);
    if (window.__seen.at(-1) !== s) window.__seen.push(s);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);`,
});
let failed = 0;
const ok = (name, pass, detail) => {
  if (!pass) failed++;
  console.log(
    `${pass ? 'ok  ' : 'FAIL'} ${name}${detail === undefined ? '' : '  ' + JSON.stringify(detail)}`,
  );
};
const seen = async () => (await evaluate('window.__seen')).map((s) => JSON.parse(s));
const take = () => asked.splice(0, asked.length);
const status = (name) =>
  evaluate(
    `(() => { try { const r = window.__probe.resources[${JSON.stringify(name)}]; return r.status() + '|' + (r.hasValue() ? r.value() : '-'); } catch (e) { return 'threw: ' + e.message; } })()`,
  );
const errorOf = (name) =>
  evaluate(
    `(() => { try { return window.__probe.resources[${JSON.stringify(name)}].error()?.message ?? null; } catch (e) { return 'threw: ' + e.message; } })()`,
  );
for (const round of [1, 2]) {
  console.log(`--- round ${round}`);
  // 1. A streamed page.
  take();
  await chrome.goto(`${ORIGIN}/probe/1`, 4000);
  let s = await seen();
  let a = take();
  ok(
    'page: first seen loading',
    s.some(([h, slow]) => h?.startsWith('Probe 1: fast 1') && slow === 'loading|-'),
    s,
  );
  ok(
    'page: ends resolved',
    /^resolved\|slow 1 #\d+$/.test(await status('slow')),
    await status('slow'),
  );
  ok(
    'page: text follows',
    s.at(-1)[1].startsWith('resolved|slow 1') && (s.at(-1)[2] ?? '').startsWith('resolved|slow 1'),
    s.at(-1),
  );
  ok(
    'page: one values request, no fragment',
    a.length === 1 && a[0] === 'VALUES /_fragment/probe/1',
    a,
  );
  ok('page: fast stays', /^Probe 1: fast 1 #\d+$/.test(s.at(-1)[0]), s.at(-1)[0]);
  // 2. A streamed fragment: from another page.
  await evaluate(`window.__router.navigateByUrl('/how')`);
  await sleep(1500);
  take();
  await evaluate('window.__seen.length = 0');
  await evaluate(`window.__router.navigateByUrl('/probe/2')`);
  await sleep(3500);
  s = await seen();
  a = take();
  ok(
    'fragment: shown while loading',
    s.some(([h, slow]) => h?.startsWith('Probe 2: fast 2') && slow === 'loading|-'),
    s,
  );
  ok(
    'fragment: ends resolved',
    /^resolved\|slow 2 #\d+$/.test(await status('slow')),
    await status('slow'),
  );
  ok(
    'fragment: text follows',
    s.at(-1)[1].startsWith('resolved|slow 2') && (s.at(-1)[2] ?? '').startsWith('resolved|slow 2'),
    s.at(-1),
  );
  ok(
    'fragment: fragment, then values',
    a.length === 2 && a[0] === 'GET /_fragment/probe/2' && a[1] === 'VALUES /_fragment/probe/2',
    a,
  );
  // 3. The route is kept: values only, nothing was loading in that answer.
  await evaluate('window.__seen.length = 0');
  await evaluate(`window.__router.navigateByUrl('/probe/3')`);
  await sleep(3000);
  s = await seen();
  a = take();
  ok('kept: values only, once', a.length === 1 && a[0] === 'VALUES /_fragment/probe/3', a);
  ok('kept: resolved', /^resolved\|slow 3 #\d+$/.test(await status('slow')), await status('slow'));
  ok('kept: h1', s.at(-1)[0].startsWith('Probe 3: fast 3'), s.at(-1));
  // 4. The slow one fails on the server.
  await evaluate(`window.__router.navigateByUrl('/how')`);
  await sleep(1500);
  take();
  await evaluate(`window.__router.navigateByUrl('/probe/bad')`);
  await sleep(3500);
  a = take();
  const st = await status('slow');
  const err = await errorOf('slow');
  ok('failing: error after the top-up', st.startsWith('error') || st.startsWith('threw'), st);
  ok(
    'failing: message stays on the server',
    typeof err === 'string' && !err.includes('slow failed'),
    err,
  );
  ok(
    'failing: page shown',
    (await evaluate(`document.querySelector('main h1')?.textContent`)).startsWith(
      'Probe bad: fast bad',
    ),
    a,
  );
  // 5. Leaving while the top-up is out: nothing lands on the next page.
  await evaluate(`window.__router.navigateByUrl('/how')`);
  await sleep(1500);
  take();
  await evaluate(`window.__router.navigateByUrl('/probe/5')`);
  await sleep(350);
  await evaluate(`window.__router.navigateByUrl('/how')`);
  await sleep(3000);
  ok('left early: on /how', (await evaluate('location.pathname')) === '/how', take());
  // 6. A route that stays, under a fragment: its values come in the fragment, one still loading.
  await evaluate(`window.__router.navigateByUrl('/wing/1/a')`);
  await sleep(3500);
  ok(
    'parent: first',
    (await status('slow')).startsWith('resolved|slow 1 #') &&
      (await evaluate(`document.querySelector('main h1')?.textContent`)).startsWith(
        'Wing 1: fast 1',
      ),
    await status('slow'),
  );
  take();
  await evaluate('window.__seen.length = 0');
  await evaluate(`window.__router.navigateByUrl('/wing/2/b')`);
  await sleep(3500);
  s = await seen();
  a = take();
  ok(
    'parent kept: fragment, then values',
    a.length === 2 && a[0] === 'GET /_fragment/wing/2/b' && a[1] === 'VALUES /_fragment/wing/2/b',
    a,
  );
  ok(
    'parent kept: ends resolved',
    (await status('slow')).startsWith('resolved|slow 2 #') &&
      s.at(-1)[0].startsWith('Wing 2: fast 2') &&
      (await evaluate(`document.querySelector('demo-wing-b') !== null`)),
    s,
  );
  ok(`round ${round}: console empty`, chrome.console.length === 0, chrome.console);
  chrome.console.length = 0;
}
chrome.close();
console.log(failed === 0 ? 'ALL OK' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
