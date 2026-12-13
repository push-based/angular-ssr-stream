// Which parts of the server's DOM does Angular touch during a render?
//
// The document handed to Angular is wrapped in a membrane of proxies: every
// object reached through it is wrapped too, and every property read, write and
// call made from outside is counted by the kind of object and the member's
// name. Inside a call the real objects are used, so what domino asks of itself
// is not counted. The list is what another DOM would have to implement for
// this page.
//
//   node dom-surface.mjs              the page, with hydration and event replay
//   node dom-surface.mjs --plain      the page, no hydration
//   node dom-surface.mjs --fragment   only the widget, on a host in an empty body
//   node dom-surface.mjs --kitchen    the page with one of every other template feature added
globalThis.ngDevMode = false;
globalThis.ngServerMode = true;
globalThis.__spikeWidgetItems = Number(process.env.WIDGET ?? 20);
globalThis.__spikeChromeLinks = Number(process.env.CHROME ?? 60);

await import('@angular/compiler');
const { DOCUMENT, TransferState, createComponent, mergeApplicationConfig, ɵannotateForHydration } =
  await import('@angular/core');
const {
  bootstrapApplication,
  createApplication,
  provideClientHydration,
  withEventReplay,
  withIncrementalHydration,
} = await import('@angular/platform-browser');
const { INITIAL_CONFIG, platformServer, provideServerRendering, renderApplication } =
  await import('@angular/platform-server');
const { default: domino } =
  await import('./node_modules/@angular/platform-server/third_party/domino/bundled-domino.mjs');
const { KitchenPage, Page, Widget } = await import('./app.mjs');

const counts = new Map();
let counting = false;
const proxies = new WeakMap();
const targets = new WeakMap();

const KINDS = { 1: 'Element', 3: 'Text', 8: 'Comment', 9: 'Document', 11: 'DocumentFragment' };
function kindOf(target) {
  if (typeof target.nodeType === 'number') {
    return KINDS[target.nodeType] ?? `Node(${target.nodeType})`;
  }
  if (Array.isArray(target)) {
    return 'Array';
  }
  return target.constructor?.name || 'Object';
}

function count(target, member) {
  if (counting && typeof member === 'string') {
    const name = `${kindOf(target)}.${member}`;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
}

/** Lookups by selector or name: their arguments say how much of a selector engine is needed. */
const LOOKUPS = new Set([
  'querySelector',
  'querySelectorAll',
  'getElementById',
  'getElementsByTagName',
]);
const lookups = new Set();

const unwrap = (value) => targets.get(value) ?? value;

function wrap(value) {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return value;
  }
  if (targets.has(value)) {
    return value;
  }
  let proxy = proxies.get(value);
  if (proxy === undefined) {
    proxy = new Proxy(value, handler);
    proxies.set(value, proxy);
    targets.set(proxy, value);
  }
  return proxy;
}

const handler = {
  get(target, member) {
    const value = Reflect.get(target, member, target);
    if (typeof value === 'function') {
      // Constructors and classes are handed over as they are.
      if (typeof target === 'function' || member === 'constructor') {
        return value;
      }
      return function (...args) {
        count(target, `${String(member)}()`);
        if (counting && LOOKUPS.has(member)) {
          lookups.add(`${kindOf(target)}.${member}(${JSON.stringify(args[0])})`);
        }
        return wrap(value.apply(unwrap(this), args.map(unwrap)));
      };
    }
    count(target, member);
    return wrap(value);
  },
  set(target, member, value) {
    count(target, `${String(member)} =`);
    return Reflect.set(target, member, unwrap(value), target);
  },
  apply(target, self, args) {
    return wrap(Reflect.apply(target, unwrap(self), args.map(unwrap)));
  },
};

const plain = process.argv.includes('--plain');
const fragment = process.argv.includes('--fragment');
const config = mergeApplicationConfig(
  {
    providers: plain ? [] : [provideClientHydration(withEventReplay(), withIncrementalHydration())],
  },
  { providers: [provideServerRendering()] },
);
const URL = 'http://localhost/';
const PAGE_DOCUMENT =
  '<!doctype html><html><head><meta charset="utf-8"><title>Spike</title></head><body>' +
  '<script type="text/javascript" id="ng-event-dispatch-contract">/* contract */</script>' +
  '<app-root></app-root></body></html>';

const documentFor = (html) => wrap(domino.createWindow(html, URL).document);

const kitchen = process.argv.includes('--kitchen');

async function page() {
  const root = kitchen ? KitchenPage : Page;
  return renderApplication((context) => bootstrapApplication(root, config, context), {
    document: documentFor(PAGE_DOCUMENT),
    url: URL,
    allowedHosts: ['localhost'],
  });
}

async function widget() {
  const platformRef = platformServer([
    {
      provide: INITIAL_CONFIG,
      useValue: { document: documentFor('<html><head></head><body></body></html>'), url: URL },
    },
  ]);
  try {
    const appRef = await createApplication(config, { platformRef });
    const doc = appRef.injector.get(DOCUMENT);
    const host = doc.createElement('app-widget');
    doc.body.appendChild(host);
    const ref = createComponent(Widget, {
      environmentInjector: appRef.injector,
      hostElement: host,
    });
    appRef.attachView(ref.hostView);
    await appRef.whenStable();
    if (!plain) {
      ɵannotateForHydration(appRef, doc);
    }
    appRef.injector.get(TransferState).toJson();
    return host.outerHTML;
  } finally {
    platformRef.destroy();
  }
}

const render = fragment ? widget : page;
await render();
counting = true;
const html = await render();
counting = false;

const rows = [...counts].sort((a, b) => a[0].localeCompare(b[0]));
console.log(
  `${fragment ? 'the widget on a host' : kitchen ? 'the page with the kitchen sink' : 'the page'}, ${plain ? 'no hydration' : 'hydration + event replay'}: ` +
    `${html.length} bytes, ${rows.length} distinct members used from outside domino\n`,
);
let kind = '';
for (const [name, calls] of rows) {
  const [owner, member] = name.split(/\.(.*)/s);
  if (owner !== kind) {
    kind = owner;
    console.log(`${kind}`);
  }
  console.log(`  ${String(calls).padStart(6)}  ${member}`);
}
console.log('\nLookups:');
for (const lookup of lookups) {
  console.log(`  ${lookup}`);
}
