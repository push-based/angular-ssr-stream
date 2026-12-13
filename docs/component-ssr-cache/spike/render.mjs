// Renders the page without the cache, on a miss and on a hit, checks that the
// three documents are the same to a browser, and times them.
//
//   node render.mjs            the check, then the timings
//   node render.mjs --dev      the same with Angular in dev mode
//   ITEMS=50 RUNS=300 node render.mjs
const dev = process.argv.includes('--dev');
if (!dev) {
  // Has to be set before Angular loads. Unbundled, it defaults to dev mode.
  globalThis.ngDevMode = false;
}
// A build sets this. Unbundled, nothing does.
globalThis.ngServerMode = true;
globalThis.__spikeItems = Number(process.env.ITEMS ?? 200);
const RUNS = Number(process.env.RUNS ?? 150);

// The JIT compiler, before anything that needs it.
await import('@angular/compiler');
const { mergeApplicationConfig } = await import('@angular/core');
const { bootstrapApplication, provideClientHydration, withEventReplay } =
  await import('@angular/platform-browser');
const { provideServerRendering } = await import('@angular/platform-server');
const { App, Card, PlainApp } = await import('./app.mjs');
const { FragmentStore, renderWithCache } = await import('./ssr-cache.server.mjs');
// MODE=renderer: the region's components run and build nothing, instead of not running.
const { provideSsrCache } = await import(
  process.env.MODE === 'renderer' ? './ssr-cache.renderer.mjs' : './ssr-cache.server.mjs'
);

export const DOCUMENT_TEMPLATE =
  '<!doctype html><html><head><title>Spike</title></head><body>' +
  '<script type="text/javascript" id="ng-event-dispatch-contract">/* contract */</script>' +
  '<app-root></app-root></body></html>';

const browserConfig = { providers: [provideClientHydration(withEventReplay())] };
const serverConfig = mergeApplicationConfig(browserConfig, {
  providers: [provideSsrCache(), provideServerRendering()],
});

export function render(component, store, splice = 'text') {
  return renderWithCache((context) => bootstrapApplication(component, serverConfig, context), {
    document: DOCUMENT_TEMPLATE,
    url: 'http://localhost/',
    store,
    splice,
  });
}

async function counted(component, store) {
  Card.instances = 0;
  const html = await render(component, store);
  return { html, cards: Card.instances };
}

/**
 * A document with every `ngh` attribute replaced by the entry it points at,
 * folded views unfolded. Two documents with the same canonical form give the
 * browser the same nodes and the same hydration data; only the numbering and
 * the folding differ.
 */
function canonical(html) {
  const match = /<script id="ng-state" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  const state = JSON.parse(match[1]);
  const views = state.__nghData__;
  delete state.__nghData__;
  const unfold = (value) => {
    if (Array.isArray(value)) {
      return value.flatMap((entry) => {
        if (entry !== null && typeof entry === 'object' && 'x' in entry) {
          const { x, ...rest } = entry;
          return Array.from({ length: x }, () => unfold(rest));
        }
        return [unfold(entry)];
      });
    }
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, unfold(entry)]));
    }
    return value;
  };
  const body = html
    .replace(match[0], `<script id="ng-state">${JSON.stringify(state)}</script>`)
    .replace(/ ngh="([^"]*)"/g, (_all, value) => {
      const entries = value
        .split('|')
        .map((part) => (part === '' ? '' : JSON.stringify(unfold(views[Number(part)]))));
      return ` ngh=${entries.join('|')}`;
    });
  return { body, entries: views.length };
}

function firstDifference(a, b) {
  let at = 0;
  while (at < a.length && a[at] === b[at]) {
    at++;
  }
  return `at ${at}:\n  ${JSON.stringify(a.slice(at - 80, at + 160))}\n  ${JSON.stringify(b.slice(at - 80, at + 160))}`;
}

// --- 1. The check -----------------------------------------------------------

const store = new FragmentStore();
store.enabled = false;
const off = await counted(App, store);
store.enabled = true;
const miss = await counted(App, store);
const hit = await counted(App, store);
const hitAgain = await counted(App, store);
// Only the first server side can parse a stored region back into the document.
const rendererMode = process.env.MODE === 'renderer';
const hitAsDom = rendererMode
  ? undefined
  : { html: await render(App, store, 'dom'), cards: Card.instances };

console.log(
  `Angular ${dev ? 'dev' : 'prod'} mode, ${globalThis.__spikeItems} items in the list, ` +
    `${process.env.MODE === 'renderer' ? 'regions run without a DOM' : 'regions skipped'}\n`,
);
console.log('render          Card instances   bytes   ngh entries');
const results = { 'cache off': off, miss, hit, 'hit again': hitAgain };
if (hitAsDom !== undefined) {
  results['hit, as DOM'] = hitAsDom;
}
for (const [name, result] of Object.entries(results)) {
  const { entries } = canonical(result.html);
  console.log(
    `${name.padEnd(15)} ${String(result.cards).padStart(14)} ${String(result.html.length).padStart(7)} ${String(entries).padStart(13)}`,
  );
}
console.log(
  `\nstore: ${store.fragments.size} fragments, ${store.hits} hits, ${store.misses} misses, refused: ${JSON.stringify([...store.refused])}`,
);

const reference = canonical(off.html).body;
let failed = false;
for (const [name, result] of Object.entries(results).slice(1)) {
  const body = canonical(result.html).body;
  const same = body === reference;
  failed ||= !same;
  console.log(`${name} == cache off, canonically: ${same}`);
  if (!same) {
    console.log(firstDifference(reference, body));
  }
}
console.log(`hit == cache off, byte for byte: ${hit.html === off.html}`);
if (failed) {
  process.exit(1);
}

// --- 2. The timings ---------------------------------------------------------

async function time(name, component, timedStore, { emptyFirst = false, splice = 'text' } = {}) {
  const samples = [];
  for (let i = -20; i < RUNS; i++) {
    if (emptyFirst) {
      timedStore.fragments.clear();
    }
    const start = performance.now();
    await render(component, timedStore, splice);
    if (i >= 0) {
      samples.push(performance.now() - start);
    }
  }
  samples.sort((a, b) => a - b);
  const mean = samples.reduce((sum, sample) => sum + sample, 0) / samples.length;
  const median = samples[Math.floor(samples.length / 2)];
  const p95 = samples[Math.floor(samples.length * 0.95)];
  console.log(
    `${name.padEnd(34)} ${mean.toFixed(2).padStart(8)} ${median.toFixed(2).padStart(8)} ${p95.toFixed(2).padStart(8)} ${(1000 / mean).toFixed(0).padStart(9)}`,
  );
  return mean;
}

if (!process.argv.includes('--check')) {
  console.log(`\n${RUNS} renders each, one at a time, after 20 to warm up (ms)`);
  console.log(
    `${''.padEnd(34)} ${'mean'.padStart(8)} ${'median'.padStart(8)} ${'p95'.padStart(8)} ${'renders/s'.padStart(9)}`,
  );
  const disabled = new FragmentStore();
  disabled.enabled = false;
  const plain = await time('no directive', PlainApp, disabled);
  const directive = await time('directive, cache off', App, disabled);
  await time('directive, every region a miss', App, new FragmentStore(), { emptyFirst: true });
  if (!rendererMode) {
    await time('every region a hit, parsed into DOM', App, store, { splice: 'dom' });
  }
  const hits = await time('directive, every region a hit', App, store);
  console.log(
    `\nhit vs no directive: ${(plain / hits).toFixed(2)}x the renders per second; ` +
      `the directive alone costs ${(((directive - plain) / plain) * 100).toFixed(1)}%`,
  );
}
