// What swapping the renderer could save, at most.
//
// A `RendererFactory2` is asked for a renderer once per component, with the
// component's host element, before its template runs. So it can tell that a
// component is in a region it has stored, and answer with a renderer that
// builds nothing. The components still run: constructors, injection, bindings,
// change detection. Only their DOM is not made.
//
// This times exactly that, with hydration off (annotation reads the nodes, and
// here there are none), against a plain render and against a region that is
// skipped altogether:
//
//   node renderer-ceiling.mjs
//
// and, for a CPU profile of plain renders with hydration on:
//
//   node --cpu-prof --cpu-prof-dir=<dir> renderer-ceiling.mjs --profile
globalThis.ngDevMode = false;
globalThis.ngServerMode = true;
globalThis.__spikeItems = Number(process.env.ITEMS ?? 200);
const RUNS = Number(process.env.RUNS ?? 150);

await import('@angular/compiler');
const { RendererFactory2, inject, mergeApplicationConfig } = await import('@angular/core');
const { bootstrapApplication, provideClientHydration, withEventReplay, ɵDomRendererFactory2 } =
  await import('@angular/platform-browser');
const { provideServerRendering, renderApplication } = await import('@angular/platform-server');
const { App, Card, PlainApp } = await import('./app.mjs');
const { FragmentStore, provideSsrCache, renderWithCache } = await import('./ssr-cache.server.mjs');

const DOCUMENT_TEMPLATE =
  '<!doctype html><html><head><title>Spike</title></head><body><app-root></app-root></body></html>';

/** A node that is nothing. Marked, so that a component hosted on one is skipped too. */
const stub = () => ({ skipped: true });
const nothing = () => {};

const nullRenderer = {
  data: {},
  destroy: nothing,
  destroyNode: null,
  createElement: stub,
  createComment: stub,
  createText: stub,
  appendChild: nothing,
  insertBefore: nothing,
  removeChild: nothing,
  selectRootElement: stub,
  parentNode: () => null,
  nextSibling: () => null,
  setAttribute: nothing,
  removeAttribute: nothing,
  addClass: nothing,
  removeClass: nothing,
  setStyle: nothing,
  removeStyle: nothing,
  setProperty: nothing,
  setValue: nothing,
  listen: () => nothing,
};

/** Builds nothing for `Card` and for everything inside one. */
const skipCards = {
  provide: RendererFactory2,
  useFactory: () => {
    const dom = inject(ɵDomRendererFactory2);
    return {
      createRenderer: (host, type) =>
        host?.skipped || host?.localName === 'app-card'
          ? nullRenderer
          : dom.createRenderer(host, type),
      begin: () => dom.begin?.(),
      end: () => dom.end?.(),
    };
  },
};

const plain = { providers: [provideServerRendering()] };
const hydrated = mergeApplicationConfig(
  { providers: [provideClientHydration(withEventReplay())] },
  { providers: [provideSsrCache(), provideServerRendering()] },
);

const render = (component, config) =>
  renderApplication((context) => bootstrapApplication(component, config, context), {
    document: DOCUMENT_TEMPLATE,
    url: 'http://localhost/',
    allowedHosts: ['localhost'],
  });

async function time(name, run) {
  const samples = [];
  let last;
  for (let i = -20; i < RUNS; i++) {
    Card.instances = 0;
    const start = performance.now();
    last = await run();
    if (i >= 0) {
      samples.push(performance.now() - start);
    }
  }
  const mean = samples.reduce((sum, sample) => sum + sample, 0) / samples.length;
  console.log(
    `${name.padEnd(46)} ${mean.toFixed(2).padStart(7)} ms ${String(last.length).padStart(8)} bytes ${String(Card.instances).padStart(5)} cards`,
  );
}

if (process.argv.includes('--profile')) {
  const store = new FragmentStore();
  store.enabled = false;
  for (let i = 0; i < 400; i++) {
    await renderWithCache((context) => bootstrapApplication(PlainApp, hydrated, context), {
      document: DOCUMENT_TEMPLATE,
      url: 'http://localhost/',
      store,
    });
  }
} else {
  console.log(`${globalThis.__spikeItems} cards, ${RUNS} renders each, mean\n`);
  await time('hydration off, plain', () => render(PlainApp, plain));
  await time('hydration off, cards run but build no DOM', () =>
    render(PlainApp, { providers: [skipCards, provideServerRendering()] }),
  );
  const off = new FragmentStore();
  off.enabled = false;
  const on = new FragmentStore();
  const cached = (store) => () =>
    renderWithCache((context) => bootstrapApplication(App, hydrated, context), {
      document: DOCUMENT_TEMPLATE,
      url: 'http://localhost/',
      store,
    });
  await time('hydration on, plain', cached(off));
  await time('hydration on, cards skipped (the spike, a hit)', cached(on));
}
