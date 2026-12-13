// A routed page below a root component and a layout, rendered on the server
// four ways, compared and timed.
//
//   whole          the application at the URL as renderApplication renders it; the page cut out of the string
//   no layouts     a root that is only <router-outlet>, routes with their layout components removed;
//                  the page's element is serialized
//   parents, no DOM  the real root, the real routes; everything above the page runs with a renderer
//                  that builds nothing, the page with the real one; the page's element is serialized
//   widget         the page's component created directly, no router: what a widget costs
//
//   node route-fragment.mjs
//   WIDGET=100 CHROME=60 RUNS=300 node route-fragment.mjs
globalThis.ngDevMode = false;
globalThis.ngServerMode = true;
globalThis.__spikeWidgetItems = Number(process.env.WIDGET ?? 20);
globalThis.__spikeChromeLinks = Number(process.env.CHROME ?? 60);
const RUNS = Number(process.env.RUNS ?? 200);

await import('@angular/compiler');
const {
  DOCUMENT,
  RendererFactory2,
  TransferState,
  createComponent,
  inject,
  mergeApplicationConfig,
  ɵannotateForHydration,
} = await import('@angular/core');
const {
  bootstrapApplication,
  createApplication,
  provideClientHydration,
  withEventReplay,
  ɵDomRendererFactory2,
} = await import('@angular/platform-browser');
const { INITIAL_CONFIG, platformServer, provideServerRendering, ɵrenderInternal } =
  await import('@angular/platform-server');
const { ActivatedRoute, ChildrenOutletContexts, Router, provideRouter } =
  await import('@angular/router');
const { Detail, OutletRoot, Shell, constructed, routes, withoutLayouts } =
  await import('./routed-app.mjs');

const PATH = '/section/detail/7';
const URL = `http://localhost${PATH}`;
const CONTRACT =
  '<script type="text/javascript" id="ng-event-dispatch-contract">/* contract */</script>';
const PAGE_DOCUMENT = `<!doctype html><html><head><meta charset="utf-8"><title>Spike</title></head><body>${CONTRACT}<app-root></app-root></body></html>`;
const EMPTY_DOCUMENT = '<html><head></head><body></body></html>';

const config = (routeConfig, ...more) =>
  mergeApplicationConfig(
    { providers: [provideRouter(routeConfig), provideClientHydration(withEventReplay())] },
    { providers: [provideServerRendering(), ...more] },
  );

function cut(html) {
  const start = html.indexOf('<app-detail');
  const end = html.lastIndexOf('</app-detail>') + '</app-detail>'.length;
  return html.slice(start, end);
}

/** The component the router put in the innermost primary outlet. */
function activatedPage(injector) {
  let contexts = injector.get(ChildrenOutletContexts);
  let ref = null;
  for (;;) {
    const context = contexts.getContext('primary');
    // `activated` is private to RouterOutlet. `component` is public, but it is the instance.
    const activated = context?.outlet?.activated;
    if (activated === undefined || activated === null) {
      return ref;
    }
    ref = activated;
    contexts = context.children;
  }
}

/** Annotates one component's view and nothing else; returns its markup and its hydration data. */
function serializePage(appRef, doc, ref) {
  const transferState = appRef.injector.get(TransferState);
  const events = ɵannotateForHydration({ injector: appRef.injector, _views: [ref.hostView] }, doc);
  return {
    markup: ref.location.nativeElement.outerHTML,
    state: JSON.parse(transferState.toJson()),
    events,
  };
}

// --- whole ---------------------------------------------------------------------

/**
 * `renderApplication`, step for step, except that the platform is destroyed at
 * once and not in a timer, which would add a millisecond of waiting.
 */
async function whole() {
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document: PAGE_DOCUMENT, url: URL } },
  ]);
  let html;
  try {
    const appRef = await bootstrapApplication(Shell, config(routes), { platformRef });
    await appRef.whenStable();
    html = await ɵrenderInternal(platformRef, appRef);
  } finally {
    platformRef.destroy();
  }
  const state = JSON.parse(
    /<script id="ng-state" type="application\/json">([\s\S]*?)<\/script>/.exec(html)[1],
  );
  return { markup: cut(html), state, document: html };
}

// --- no layouts ----------------------------------------------------------------

const flattened = withoutLayouts(routes);

async function noLayouts() {
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document: EMPTY_DOCUMENT, url: URL } },
  ]);
  try {
    const appRef = await createApplication(config(flattened), { platformRef });
    const doc = platformRef.injector.get(DOCUMENT);
    const host = doc.body.appendChild(doc.createElement('ng-fragment-root'));
    appRef.bootstrap(OutletRoot, { hostElement: host });
    await appRef.whenStable();
    return serializePage(appRef, doc, activatedPage(appRef.injector));
  } finally {
    platformRef.destroy();
  }
}

// --- parents, no DOM -----------------------------------------------------------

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

/**
 * A real renderer for the wanted component and everything inside it, one that
 * builds nothing for everything else. Angular asks for a renderer twice per
 * component: once with no host, to create the host element of a component that
 * is created dynamically (the router does that), and once with the host, for
 * the component's own view.
 */
const onlyBuild = (wanted) => ({
  provide: RendererFactory2,
  useFactory: () => {
    const dom = inject(ɵDomRendererFactory2);
    return {
      createRenderer: (host, type) => {
        const real = host === null ? type?.type === wanted : host.skipped !== true;
        return real ? dom.createRenderer(host, type) : nullRenderer;
      },
      begin: () => dom.begin?.(),
      end: () => dom.end?.(),
    };
  },
});

async function parentsWithoutDom() {
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document: EMPTY_DOCUMENT, url: URL } },
  ]);
  try {
    const appRef = await createApplication(config(routes, onlyBuild(Detail)), { platformRef });
    const doc = platformRef.injector.get(DOCUMENT);
    appRef.bootstrap(Shell, { hostElement: doc.createElement('app-root') });
    await appRef.whenStable();
    const ref = activatedPage(appRef.injector);
    // Its parent's renderer dropped it, so it is nowhere. Annotation wants it connected.
    doc.body.appendChild(ref.location.nativeElement);
    return serializePage(appRef, doc, ref);
  } finally {
    platformRef.destroy();
  }
}

// --- widget: no router ---------------------------------------------------------

async function widget() {
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document: EMPTY_DOCUMENT, url: URL } },
  ]);
  try {
    const appRef = await createApplication(
      mergeApplicationConfig(
        { providers: [provideClientHydration(withEventReplay())] },
        {
          providers: [
            provideServerRendering(),
            // What the page reads from the router, handed to it by hand.
            {
              provide: ActivatedRoute,
              useValue: {
                snapshot: {
                  paramMap: new Map([['id', '7']]),
                  data: { item: 'item 7, resolved', area: 'catalogue' },
                },
              },
            },
          ],
        },
      ),
      { platformRef },
    );
    const doc = platformRef.injector.get(DOCUMENT);
    const host = doc.body.appendChild(doc.createElement('app-detail'));
    const ref = createComponent(Detail, {
      environmentInjector: appRef.injector,
      hostElement: host,
    });
    appRef.attachView(ref.hostView);
    await appRef.whenStable();
    return serializePage(appRef, doc, ref);
  } finally {
    platformRef.destroy();
  }
}

// --- compare -------------------------------------------------------------------

function canonical({ markup, state }) {
  const views = state.__nghData__;
  return markup
    .replace(/ ng-version="[^"]*"/, '')
    .replace(/ ngh="([^"]*)"/g, (_all, value) => ` ngh=${JSON.stringify(views[Number(value)])}`);
}

const facts = (markup) =>
  /<p[^>]*class="facts"[^>]*>([\s\S]*?)<\/p>/.exec(markup)?.[1].replace(/\s+/g, ' ').trim();

const ways = { whole, 'no layouts': noLayouts, 'parents, no DOM': parentsWithoutDom, widget };
const results = {};
console.log(
  `${PATH}: widget of ${globalThis.__spikeWidgetItems} cards, 2 x ${globalThis.__spikeChromeLinks} links above it\n`,
);
console.log(
  'way               bytes  ngh entries  constructed (Shell/Layout/Detail)  same as whole',
);
for (const [name, run] of Object.entries(ways)) {
  Object.keys(constructed).forEach((key) => (constructed[key] = 0));
  const result = (results[name] = await run());
  const made = `${constructed.Shell}/${constructed.SectionLayout}/${constructed.Detail}`;
  console.log(
    `${name.padEnd(16)} ${String(result.markup.length).padStart(6)}  ${String(result.state.__nghData__.length).padStart(11)}  ${made.padEnd(33)}  ${canonical(result) === canonical(results.whole)}`,
  );
}
console.log(`\nwhole document: ${results.whole.document.length} bytes\n`);
for (const [name, result] of Object.entries(results)) {
  console.log(`${name.padEnd(16)} ${facts(result.markup)}`);
}
if (process.argv.includes('--print')) {
  for (const [name, result] of Object.entries(results)) {
    console.log(
      `\n--- ${name} ---\n${result.markup.slice(0, 600)}\n${JSON.stringify(result.state).slice(0, 600)}`,
    );
  }
}

// --- time ----------------------------------------------------------------------

async function time(run) {
  for (let i = 0; i < 30; i++) {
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

if (!process.argv.includes('--no-time')) {
  console.log(`\n${RUNS} renders each, after 30 to warm up; ms per render`);
  console.log('way               mean   median     CPU');
  for (const [name, run] of Object.entries(ways)) {
    const { mean, median, cpu } = await time(run);
    console.log(
      `${name.padEnd(16)} ${mean.toFixed(2).padStart(5)}   ${median.toFixed(2).padStart(6)}   ${cpu.toFixed(2).padStart(5)}`,
    );
  }
}
