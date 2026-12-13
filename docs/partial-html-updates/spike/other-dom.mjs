// The widget rendered into domino, into the DOM in `mini-dom.mjs`, and into
// nothing, to see what the server's DOM costs and what a lighter one could save.
//
//   domino          a host in an empty domino document; the host is serialized
//   mini            the same on a MiniDocument, passed to platform-server as the document
//   mini, no body   the host under a root that is not a document at all
//   no DOM          the components run with a renderer that builds nothing (hydration off)
//
//   node other-dom.mjs
//   WIDGET=200 RUNS=300 node other-dom.mjs
globalThis.ngDevMode = false;
globalThis.ngServerMode = true;
globalThis.__spikeWidgetItems = Number(process.env.WIDGET ?? 20);
const RUNS = Number(process.env.RUNS ?? 200);

await import('@angular/compiler');
const {
  DOCUMENT,
  RendererFactory2,
  TransferState,
  createComponent,
  mergeApplicationConfig,
  ɵannotateForHydration,
} = await import('@angular/core');
const { createApplication, provideClientHydration, withEventReplay } =
  await import('@angular/platform-browser');
const { INITIAL_CONFIG, platformServer, provideServerRendering } =
  await import('@angular/platform-server');
const { Widget } = await import('./app.mjs');
const { MiniDocument, createFragmentRoot } = await import('./mini-dom.mjs');

const URL = 'http://localhost/';
const hydrated = mergeApplicationConfig(
  { providers: [provideClientHydration(withEventReplay())] },
  { providers: [provideServerRendering()] },
);
const plain = { providers: [provideServerRendering()] };

const stub = () => ({});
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
const noDom = mergeApplicationConfig(plain, {
  providers: [
    {
      provide: RendererFactory2,
      useValue: { createRenderer: () => nullRenderer, begin: nothing, end: nothing },
    },
  ],
});

/**
 * @param document What platform-server is given as its document: markup for domino to parse, or a document.
 * @param place Puts the host somewhere that counts as connected.
 */
async function render({ document, place, config = hydrated, annotate = true, serialize = true }) {
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document: document(), url: URL } },
  ]);
  try {
    const appRef = await createApplication(config, { platformRef });
    const doc = platformRef.injector.get(DOCUMENT);
    const host = doc.createElement('app-widget');
    place(doc, host);
    const ref = createComponent(Widget, {
      environmentInjector: appRef.injector,
      hostElement: host,
    });
    appRef.attachView(ref.hostView);
    // Change detection now, so that `whenStable` has no scheduler timer to wait for.
    appRef.tick();
    await appRef.whenStable();
    if (annotate) {
      ɵannotateForHydration(appRef, doc);
    }
    return {
      markup: serialize ? host.outerHTML : '',
      state: appRef.injector.get(TransferState).toJson(),
    };
  } finally {
    platformRef.destroy();
  }
}

const inBody = (doc, host) => doc.body.appendChild(host);
const ways = {
  domino: () =>
    render({ document: () => '<html><head></head><body></body></html>', place: inBody }),
  mini: () => render({ document: () => new MiniDocument(URL), place: inBody }),
  'mini, no body': () =>
    render({
      document: () => new MiniDocument(URL),
      place: (doc, host) => createFragmentRoot(doc).appendChild(host),
    }),
  'domino, no hydration': () =>
    render({
      document: () => '<html><head></head><body></body></html>',
      place: inBody,
      config: plain,
      annotate: false,
    }),
  'mini, no hydration': () =>
    render({
      document: () => new MiniDocument(URL),
      place: inBody,
      config: plain,
      annotate: false,
    }),
  'no DOM': () =>
    render({
      document: () => new MiniDocument(URL),
      place: inBody,
      config: noDom,
      annotate: false,
      serialize: false,
    }),
};

console.log(`widget of ${globalThis.__spikeWidgetItems} cards\n`);
const reference = await ways.domino();
console.log('way                    markup bytes   markup equal to domino   state equal');
for (const [name, run] of Object.entries(ways)) {
  const result = await run();
  console.log(
    `${name.padEnd(22)} ${String(result.markup.length).padStart(12)}   ${String(result.markup === reference.markup).padEnd(22)}   ${result.state === reference.state}`,
  );
}

/** Wall clock per render, and CPU per render. */
async function time(run) {
  for (let i = 0; i < 40; i++) {
    await run();
  }
  const samples = [];
  const cpu = process.cpuUsage();
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    await run();
    samples.push(performance.now() - start);
  }
  const used = process.cpuUsage(cpu);
  samples.sort((a, b) => a - b);
  return {
    mean: samples.reduce((sum, value) => sum + value, 0) / samples.length,
    median: samples[Math.floor(samples.length / 2)],
    cpu: (used.user + used.system) / 1000 / RUNS,
  };
}

console.log(`\n${RUNS} renders each, after 40 to warm up; ms per render`);
console.log('way                     mean   median     CPU');
for (const [name, run] of Object.entries(ways)) {
  const { mean, median, cpu } = await time(run);
  console.log(
    `${name.padEnd(22)} ${mean.toFixed(2).padStart(5)}   ${median.toFixed(2).padStart(6)}   ${cpu.toFixed(2).padStart(5)}`,
  );
}
