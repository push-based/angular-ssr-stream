// Who renders a page, in all five places: drives apps/examples/platform-router
// in headless Chrome. The app has no rules of its own, so put these hooks in
// for the run (and take them out again):
//
//   app.config.ts
//     const hook = (name: string): RenderOnRule => (nav) => {
//       (globalThis as any).__seen = { ...(globalThis as any).__seen, [name]: { url: nav.url, loaded: nav.loaded } };
//       return (globalThis as any)['__' + name]?.(nav);
//     };
//     provideRouter(platformRoutes(routes, { renderOn: hook('routes') }), withComponentInputBinding()),
//     providePlatformRouter({ renderOn: hook('app') }),
//   app.ts
//     <a routerLink="/packing-list" [renderOn]="link">Packing list</a>
//     <a routerLink="/trail/2" renderOn="server">Two</a>
//     <platform-router-outlet [renderOn]="outlet" />
//     link: RenderOnRule = (nav) => (globalThis as any).__link?.(nav);
//     outlet: RenderOnRule = (nav) => (globalThis as any).__outlet?.(nav);
//     constructor() { (globalThis as any).__last = inject(PLATFORM_ROUTER).last; (globalThis as any).__router = this.router; }
//   app.routes.ts
//     { path: 'lazy', loadChildren: () => Promise.resolve([{ path: '', component: TrailList }]) },
//     packing-list: data: renderOn((nav) => (globalThis as any).__route?.(nav)),
//
//   (cd apps/examples/platform-router && pnpm exec ng serve --port 4311)
//   node render-on-rules-check.mjs
import { openChrome } from './cdp.mjs';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:4311';
const chrome = await openChrome(9362);
const { evaluate, sleep, requests } = chrome;
let failed = 0;

const reset = async (hooks = {}) => {
  await chrome.goto(`${ORIGIN}/`, 2500);
  chrome.console.length = 0;
  for (const [name, body] of Object.entries(hooks)) await evaluate(`window.__${name} = ${body}; 0`);
};
const click = (text) =>
  evaluate(
    `(() => { const el = [...document.querySelectorAll('a')].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); el?.click(); return el !== undefined; })()`,
  );
const expect = async (label, act, want) => {
  requests.length = 0;
  await act();
  await sleep(1500);
  const last = await evaluate(
    `(() => { const r = window.__last(); return r && { url: r.url, source: r.source, reason: r.reason, decidedBy: r.decidedBy }; })()`,
  );
  const fetched = requests.filter((url) => url.includes('/_fragment')).length;
  const ok = Object.entries(want).every(
    ([key, value]) => (key === 'fetched' ? fetched : last?.[key]) === value,
  );
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${JSON.stringify(last)} fetched=${fetched}`);
};
const server = (by) => ({ source: 'fragment', decidedBy: by, fetched: 1 });
const browser = (by) => ({
  source: 'client',
  reason: 'browser asked for',
  decidedBy: by,
  fetched: 0,
});

for (const round of [1, 2]) {
  console.log(`\nround ${round}`);
  await reset();
  await expect('nobody says', () => click('Larch Saddle'), server('default'));

  await reset({ app: `() => 'browser'` });
  await expect('app: browser', () => click('Larch Saddle'), browser('app'));
  await expect('app: browser, link says server', () => click('Two'), {
    source: 'client',
    reason: 'route reused',
  });
  await click('Trails');
  await sleep(800);
  await expect('app: browser, link says server', () => click('Two'), server('navigation'));

  await reset({ app: `() => 'browser'`, routes: `() => 'server'` });
  await expect('routes over app', () => click('Larch Saddle'), server('routes'));

  await reset({ routes: `() => 'server'`, outlet: `() => 'browser'` });
  await expect('outlet over routes', () => click('Larch Saddle'), browser('outlet'));
  await click('Trails');
  await sleep(800);
  await expect(
    'route over outlet',
    async () => {
      await evaluate(`window.__route = () => 'server'; 0`);
      await click('Packing list');
    },
    server('route'),
  );

  await reset({ route: `() => 'server'`, link: `() => 'browser'` });
  await expect('link rule over route', () => click('Packing list'), browser('navigation'));
  await expect('back: no link, default', () => evaluate('history.back()'), server('default'));
  await expect('forward: no link, the route', () => evaluate('history.forward()'), server('route'));

  await reset({
    link: `() => null`,
    route: `() => undefined`,
    outlet: `() => 'nonsense'`,
    routes: `() => { throw new Error('rule broke') }`,
    app: `() => 'browser'`,
  });
  await expect(
    'null, undefined, nonsense and a throw fall through',
    () => click('Packing list'),
    browser('app'),
  );
  const threw = chrome.console.filter((line) => line.includes('a renderOn rule threw')).length;
  console.log(`${threw === 1 ? 'ok  ' : 'FAIL'} the throw is reported once: ${threw}`);
  if (threw !== 1) failed++;
  chrome.console.length = 0;

  // serverUntilLoaded, by hand: the trail page is lazy, the list is not.
  await reset({ app: `(nav) => (nav.loaded ? 'browser' : 'server')` });
  await expect('not loaded yet: server', () => click('Larch Saddle'), server('app'));
  console.log('   seen:', JSON.stringify(await evaluate('window.__seen.app')));
  await expect('the list is in the main bundle: browser', () => click('Trails'), browser('app'));
  await expect('loaded now: browser', () => click('Larch Saddle'), browser('app'));
  console.log('   seen:', JSON.stringify(await evaluate('window.__seen.app')));
  await click('Trails');
  await sleep(800);
  await expect(
    'code in router.navigate',
    () => evaluate(`window.__router.navigate(['/trail', 3]).then(() => 0)`),
    browser('app'),
  );

  // A loadChildren route: its children are loaded in the navigation that first needs them.
  await chrome.goto(`${ORIGIN}/packing-list`, 2500);
  await evaluate(`window.__app = (nav) => (nav.loaded ? 'browser' : 'server'); 0`);
  const to = (url) => () =>
    evaluate(`window.__router.navigateByUrl(${JSON.stringify(url)}).then(() => 0)`);
  await expect('loadChildren, first time: server', to('/lazy'), server('app'));
  await to('/packing-list')();
  await sleep(800);
  await expect('loadChildren, loaded now: browser', to('/lazy'), browser('app'));

  const other = chrome.console.filter((line) => !line.includes('a renderOn rule threw'));
  if (other.length > 0) failed++;
  console.log('console:', other.length === 0 ? 'empty' : other);
}
chrome.close();
process.exit(failed === 0 ? 0 : 1);
