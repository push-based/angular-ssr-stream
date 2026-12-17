// Route resources over the wire: what the browser asks for, and what its
// resources hold, on a page load and on navigations the server renders. Drives
// apps/examples/platform-router in headless Chrome.
//
// The app has two routes with resources. The run needs more, and a way to look
// at them, so apply transfer-resources-check.patch for it and take it out again:
//
//   git apply docs/partial-html-updates/spike/navigation/transfer-resources-check.patch
//   (cd apps/examples/platform-router && pnpm exec ng serve --port 4311)
//   node docs/partial-html-updates/spike/navigation/transfer-resources-check.mjs
//   git apply -R docs/partial-html-updates/spike/navigation/transfer-resources-check.patch
//
// The patch adds: a count of the API's requests (/api/hits); `area/:zone`, a
// route without a component whose resources go to the server too, with one
// value JSON cannot carry and one nonBlocking(); `solo`, a page with a
// resource that has an id; `vault/:id`, `safe/:id` and `moved`, whose
// resources are loaded on the server only, by functions that throw in a
// browser; the router, renderOn() and the resources on `window`; and the
// snippets of the docs, so that they are compiled.
//
// In what a step asked, `VALUES` is a request for values only: the fragment's
// URL with the header `x-fragment-only: resources`.
import { openChrome } from './cdp.mjs';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4311';
const chrome = await openChrome(9368);
const { evaluate, sleep } = chrome;
const sent = [];
chrome.listeners.add((message) => {
  if (message.method === 'Network.requestWillBeSent') {
    const { url, method, postData, headers } = message.params.request;
    if (url.includes('/api/') || url.includes('/_fragment')) {
      sent.push({
        url: url.replace(ORIGIN, ''),
        method: headers['x-fragment-only'] === 'resources' ? 'VALUES' : method,
        postData,
      });
    }
  }
});
let failed = 0;
const check = (label, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail === '' ? '' : ` | ${detail}`}`);
};
const click = (text) =>
  evaluate(
    `(() => { const el = [...document.querySelectorAll('a')].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); el?.click(); return el !== undefined; })()`,
  );
const go = (url, extras = '') =>
  evaluate(`window.__router.navigateByUrl(${JSON.stringify(url)}${extras}).then(() => 0)`);
const hits = async () => (await fetch(`${ORIGIN}/api/hits`)).json();
const step = async (label, act, want, wait = 1800) => {
  sent.length = 0;
  await act();
  await sleep(wait);
  const asked = sent.map(({ url, method }) => (method === 'GET' ? url : `${method} ${url}`));
  const sorted = (list) => JSON.stringify([...list].sort((one, other) => one.localeCompare(other)));
  const ok = sorted(asked) === sorted(want);
  const h1 = await evaluate(`document.querySelector('main h1')?.textContent`);
  const last = await evaluate(`JSON.stringify(window.__last())`);
  check(label, ok, `asked ${JSON.stringify(asked)} | ${h1} | ${last}`);
};
const status = (name) => evaluate(`window.__res?.[${JSON.stringify(name)}]?.status()`);
for (const round of [1, 2]) {
  console.log(`\nround ${round}`);
  // The page itself: what its resources resolved to on the server came with it.
  sent.length = 0;
  await chrome.goto(`${ORIGIN}/trail/3`, 3000);
  check(
    'a page: its resource is not loaded here',
    JSON.stringify(sent.map(({ url }) => url)) === '[]' &&
      (await evaluate('JSON.stringify(window.__loads ?? [])')) === '[]',
    JSON.stringify(sent.map(({ url }) => url)),
  );
  check(
    '  the page shows the value',
    (await evaluate(`document.querySelector('app-trail-page p')?.textContent.trim()`)) ===
      'Snow above the tree line. Closed today.',
  );
  check('  status is local', (await status('conditions')) === 'local', await status('conditions'));
  await step(
    '  the next trail: the browser loads, and asks for what only the server loads',
    () => go('/trail/2'),
    ['/api/trails/2/conditions', '/api/trails/2', 'VALUES /_fragment/trail/2'],
  );
  await chrome.goto(`${ORIGIN}/packing-list`, 2500);
  chrome.console.length = 0;

  // To the browser.
  await step('to the list', () => click('Trails'), ['/_fragment/']);
  await evaluate('window.__loads = []; 0');
  await step('to a trail: its resource is not loaded here', () => click('Larch Saddle'), [
    '/_fragment/trail/1',
  ]);
  check(
    '  the page shows the value',
    (await evaluate(`document.querySelector('app-trail-page p')?.textContent.trim()`)) ===
      'Dry. Open today.',
  );
  check(
    '  the loader did not run',
    (await evaluate('JSON.stringify(window.__loads)')) === '[]',
    await evaluate('JSON.stringify(window.__loads)'),
  );
  check('  status is local', (await status('conditions')) === 'local', await status('conditions'));
  await step('the next trail keeps the component: the browser loads', () => go('/trail/2'), [
    '/api/trails/2/conditions',
    '/api/trails/2',
    'VALUES /_fragment/trail/2',
  ]);
  check(
    '  status is resolved',
    (await status('conditions')) === 'resolved',
    await status('conditions'),
  );
  await step('reload() loads', () => evaluate('window.__res.conditions.reload()'), [
    '/api/trails/2/conditions',
  ]);
  await step('back to the list', () => click('Trails'), ['/_fragment/']);
  await step(
    'a trail the browser renders: the browser loads',
    () => go('/trail/1', `, { info: window.__renderOn('browser') }`),
    ['/api/trails/1/conditions', '/api/trails/1', 'VALUES /_fragment/trail/1'],
  );

  // A resource with an id, in a component.
  await step('a resource with an id is answered from the fragment', () => go('/solo'), [
    '/_fragment/solo',
  ]);
  check(
    '  the page shows the value',
    (await evaluate(`document.querySelector('main h1')?.textContent`)) === 'Solo: North Ridge',
  );
  await step('back to the list', () => click('Trails'), ['/_fragment/']);
  await step(
    'the same, rendered by the browser: it loads',
    () => go('/solo', `, { info: window.__renderOn('browser') }`),
    ['/api/trails/3'],
  );

  // To the server.
  await step('under a route with resources', () => go('/area/2/a'), ['/_fragment/area/2/a']);
  check(
    '  rendered from what the server loaded',
    (await evaluate(`document.querySelector('main h1')?.textContent`)) ===
      'Area A: Mill Valley Loop server',
  );
  check(
    '  status is local',
    (await status('area')) === 'local' && (await status('stamp')) === 'local',
  );
  check(
    '  what JSON cannot carry is loaded here',
    (await status('big')) === 'resolved',
    await status('big'),
  );
  check(
    "  a nonBlocking resource has the server's value",
    (await status('later')) === 'local' &&
      (await evaluate('window.__res.later.value().at')) === 'server',
    await status('later'),
  );
  const before = await hits();
  await step('the route stays: its values go to the server', () => go('/area/2/b'), [
    'POST /_fragment/area/2/b',
  ]);
  const after = await hits();
  const body = JSON.parse(sent[0]?.postData ?? 'null');
  check(
    '  the request carries them',
    body?.resources?.[0]?.route === '0:area/:zone' &&
      body.resources[0].values.area.name === 'Mill Valley Loop' &&
      body.resources[0].values.stamp.at === 'server' &&
      !('big' in body.resources[0].values),
    sent[0]?.postData,
  );
  check(
    '  the server did not load',
    before['/trails/2'] === after['/trails/2'],
    `${before['/trails/2']} -> ${after['/trails/2']}`,
  );
  check(
    '  the page shows them',
    (await evaluate(`document.querySelector('main h1')?.textContent`)) ===
      'Area B: Mill Valley Loop server',
  );
  await step(
    'the route stays with another parameter: nothing is sent, both load',
    () => go('/area/3/a'),
    ['/_fragment/area/3/a', '/api/trails/3'],
  );
  check(
    '  the page shows the new one',
    (await evaluate(`document.querySelector('main h1')?.textContent`)) ===
      'Area A: North Ridge server',
    await evaluate(`document.querySelector('main h1')?.textContent`),
  );
  // A server that takes less than was sent: asked again without.
  await evaluate(
    `(() => { const real = window.fetch; window.fetch = (url, init) => init?.method === 'POST' ? Promise.resolve(new Response('', { status: 413 })) : real(url, init); window.__real = real; return 0; })()`,
  );
  await step('refused as too much: asked again without', () => go('/area/3/b'), [
    '/_fragment/area/3/b',
  ]);
  check(
    '  and the fragment is used',
    JSON.parse(await evaluate('JSON.stringify(window.__last())')).source === 'fragment',
  );
  await evaluate('window.fetch = window.__real; 0');

  // A resource's id is all Angular goes by: a page that had it, then a fragment
  // that does not bring it (here taken out on the way), and the old value is used.
  await chrome.goto(`${ORIGIN}/solo`, 3000);
  await step('from a page that had the id', () => click('Trails'), ['/_fragment/']);
  await evaluate(
    `(() => { const real = window.fetch; window.fetch = async (url, init) => { const response = await real(url, init); if (!String(url).includes('/_fragment/solo')) return response; const payload = await response.json(); delete payload.state.tip; return new Response(JSON.stringify(payload), { status: 200 }); }; return 0; })()`,
  );
  await step("a fragment without the id: the page's old value answers", () => go('/solo'), [
    '/_fragment/solo',
  ]);
  check(
    '  and is shown',
    (await evaluate(`document.querySelector('main h1')?.textContent`)) === 'Solo: North Ridge',
  );

  // Loaded on the server only.
  const h1 = () => evaluate(`document.querySelector('main h1')?.textContent`);
  const count = async () => Number((await h1())?.split('#')[1]);
  const vault = (name, what = 'status()') =>
    evaluate(
      `(() => { try { return window.__vault.resources[${JSON.stringify(name)}].${what}; } catch (error) { return 'threw: ' + error.message; } })()`,
    );
  const goAndSay = (url, extras = '') =>
    evaluate(
      `window.__router.navigateByUrl(${JSON.stringify(url)}${extras}).then((ok) => 'resolved: ' + ok, (error) => 'rejected: ' + error.message)`,
    );
  sent.length = 0;
  await chrome.goto(`${ORIGIN}/vault/7`, 3000);
  check('server only, a page: nothing is asked', sent.length === 0, JSON.stringify(sent));
  check('  the page shows the value', /^Vault 7: vault 7 #\d+$/.test(await h1()), await h1());
  check(
    '  a loaded value is resolved, also when it is nothing',
    (await vault('secret')) === 'resolved' &&
      (await vault('nothing')) === 'resolved' &&
      (await vault('nothing', 'value() === undefined')) === true,
    `${await vault('secret')} ${await vault('nothing')}`,
  );
  check(
    "  a nonBlocking resource has the server's value",
    (await vault('later', 'value()')) === 'later 7',
    await vault('later', 'value()'),
  );
  check(
    '  what JSON cannot carry is an error',
    (await vault('big')) === 'error',
    await vault('big'),
  );
  await step(
    'the route is kept with another parameter: the server is asked for values',
    () => go('/vault/8'),
    ['VALUES /_fragment/vault/8'],
  );
  check('  the page shows them', /^Vault 8: vault 8 #\d+$/.test(await h1()), await h1());
  const loadedBefore = await count();
  await step(
    'reload() asks the server',
    () => evaluate('window.__vault.resources.secret.reload()'),
    ['VALUES /_fragment/vault/8'],
  );
  check(
    '  which loaded again',
    (await count()) > loadedBefore,
    `${loadedBefore} -> ${await count()}`,
  );
  await step(
    'a resource that does not block fails on the server: the page is shown',
    () => go('/vault/half'),
    ['VALUES /_fragment/vault/half'],
  );
  check('  with the others', /^Vault half: vault half #\d+$/.test(await h1()), await h1());
  check(
    '  and it is an error that does not say why',
    (await vault('later')) === 'error' &&
      !String(await vault('later', 'error().message')).includes('later failed'),
    `${await vault('later')} | ${await vault('later', 'error().message')}`,
  );
  sent.length = 0;
  const refused = await goAndSay('/vault/boom');
  await sleep(1200);
  check(
    'a resource that blocks fails on the server: the navigation fails',
    refused.startsWith('rejected') &&
      !refused.includes('stays on the server') &&
      (await evaluate('location.pathname')) === '/vault/half',
    `${refused} | ${await evaluate('location.pathname')} | asked ${JSON.stringify(sent.map(({ url, method }) => `${method} ${url}`))}`,
  );
  await step('  and the next one works', () => go('/vault/9'), ['VALUES /_fragment/vault/9']);
  check('  and is shown', /^Vault 9: vault 9 #\d+$/.test(await h1()), await h1());
  await step('back to the list', () => click('Trails'), ['/_fragment/']);
  await step(
    'the server renders the page: the values come with the fragment',
    () => go('/vault/3'),
    ['/_fragment/vault/3'],
  );
  check(
    '  and the fragment is used',
    JSON.parse(await evaluate('JSON.stringify(window.__last())')).source === 'fragment' &&
      /^Vault 3: vault 3 #\d+$/.test(await h1()),
    await h1(),
  );
  await step('back to the list', () => click('Trails'), ['/_fragment/']);
  await step(
    'the browser renders the page: it asks for the values first',
    () => go('/vault/4', `, { info: window.__renderOn('browser') }`),
    ['VALUES /_fragment/vault/4'],
  );
  check('  and shows them', /^Vault 4: vault 4 #\d+$/.test(await h1()), await h1());
  check(
    "  a nonBlocking resource has the server's value",
    (await vault('later', 'value()')) === 'later 4',
    await vault('later', 'value()'),
  );
  await step('under a route whose resources only the server loads', () => go('/safe/1/a'), [
    '/_fragment/safe/1/a',
  ]);
  check('  the page shows the value', /^Safe A: safe 1 #\d+$/.test(await h1()), await h1());
  await step(
    'its parameter changes and the server renders: the fragment has the values',
    () => go('/safe/2/b'),
    ['/_fragment/safe/2/b'],
  );
  check('  the page shows the new one', /^Safe B: safe 2 #\d+$/.test(await h1()), await h1());
  const held = await count();
  await step('the route stays as it is: nothing is asked for it', () => go('/safe/2/a'), [
    '/_fragment/safe/2/a',
  ]);
  check(
    '  the page shows what the browser held',
    (await h1()) === `Safe A: safe 2 #${held}`,
    await h1(),
  );
  await step('back to the list', () => click('Trails'), ['/_fragment/']);
  await step(
    "the server's router goes elsewhere: the browser follows",
    () => goAndSay('/moved', `, { info: window.__renderOn('browser') }`),
    ['VALUES /_fragment/moved'],
  );
  check(
    '  to where it went',
    (await evaluate('location.pathname')) === '/packing-list',
    await evaluate('location.pathname'),
  );
  await step('back to the list', () => click('Trails'), ['/_fragment/']);
  await step('the same when a fragment was asked for', () => goAndSay('/moved'), [
    '/_fragment/moved',
    'VALUES /_fragment/moved',
  ]);
  check(
    '  to where it went',
    (await evaluate('location.pathname')) === '/packing-list',
    await evaluate('location.pathname'),
  );

  console.log('console:', chrome.console.length === 0 ? 'empty' : chrome.console);
  if (chrome.console.length > 0) failed++;
}
chrome.close();
process.exit(failed === 0 ? 0 : 1);
