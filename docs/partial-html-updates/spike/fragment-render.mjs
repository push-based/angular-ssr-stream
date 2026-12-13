// One widget, rendered on the server five ways, compared and timed.
//
//   whole      the page (chrome + widget) as renderApplication renders it, widget cut out of the string
//   minimal    the same with a document that is only the widget's host (what Analog does)
//   host       createApplication + createComponent on an element appended to an empty body;
//              only that element is serialized, never the document
//   detached   the same on an element that is never in the document: what breaks
//   shared     one platform and application for every request; a request creates the component,
//              annotates it alone, serializes it and destroys it
//
//   node fragment-render.mjs
//   WIDGET=100 CHROME=60 RUNS=300 node fragment-render.mjs
globalThis.ngDevMode = false;
globalThis.ngServerMode = true;
globalThis.__spikeWidgetItems = Number(process.env.WIDGET ?? 20);
globalThis.__spikeChromeLinks = Number(process.env.CHROME ?? 60);
const RUNS = Number(process.env.RUNS ?? 200);

await import('@angular/compiler');
const {
  APP_ID,
  DOCUMENT,
  TransferState,
  createComponent,
  createEnvironmentInjector,
  mergeApplicationConfig,
  ɵannotateForHydration,
} = await import('@angular/core');
const { bootstrapApplication, createApplication, provideClientHydration, withEventReplay } =
  await import('@angular/platform-browser');
const { INITIAL_CONFIG, platformServer, provideServerRendering, ɵrenderInternal } =
  await import('@angular/platform-server');
const { Page, Widget } = await import('./app.mjs');

const URL = 'http://localhost/';
const HEAD =
  '<meta charset="utf-8"><title>Spike</title><meta name="viewport" content="width=device-width">' +
  '<link rel="stylesheet" href="/styles.css">';
const CONTRACT =
  '<script type="text/javascript" id="ng-event-dispatch-contract">/* contract */</script>';
const PAGE_DOCUMENT = `<!doctype html><html><head>${HEAD}</head><body>${CONTRACT}<app-root></app-root></body></html>`;
const WIDGET_DOCUMENT = `<html><head></head><body>${CONTRACT}<app-widget></app-widget></body></html>`;
const EMPTY_DOCUMENT = '<html><head></head><body></body></html>';

const config = (appId) =>
  mergeApplicationConfig(
    { providers: [provideClientHydration(withEventReplay())] },
    { providers: [provideServerRendering(), { provide: APP_ID, useValue: appId }] },
  );

/** The widget's element, as text, out of a serialized document. */
function cut(html) {
  const start = html.indexOf('<app-widget');
  const end = html.lastIndexOf('</app-widget>') + '</app-widget>'.length;
  return html.slice(start, end);
}

function stateOf(html, appId) {
  const match = new RegExp(
    `<script id="${appId}-state" type="application/json">([\\s\\S]*?)</script>`,
  ).exec(html);
  return match === null ? null : JSON.parse(match[1]);
}

// --- whole: render the page, cut the widget out ------------------------------

/**
 * `renderApplication`, step for step, except that the platform is destroyed at
 * once. `renderApplication` destroys it in a timer, which adds a millisecond of
 * waiting to every render and would be most of what is measured here.
 */
async function renderDocument(component, appId, document) {
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document, url: URL } },
  ]);
  try {
    const appRef = await bootstrapApplication(component, config(appId), { platformRef });
    await appRef.whenStable();
    return await ɵrenderInternal(platformRef, appRef);
  } finally {
    platformRef.destroy();
  }
}

async function whole() {
  const html = await renderDocument(Page, 'page', PAGE_DOCUMENT);
  return { markup: cut(html), state: stateOf(html, 'page'), document: html };
}

// --- minimal: a document that is only the host --------------------------------

async function minimal() {
  const html = await renderDocument(Widget, 'w', WIDGET_DOCUMENT);
  return { markup: cut(html), state: stateOf(html, 'w'), document: html };
}

// --- host / detached: no document in the output -------------------------------

const phases = {
  platform: 0,
  application: 0,
  render: 0,
  'wait for stable': 0,
  annotate: 0,
  serialize: 0,
  destroy: 0,
};
let phaseRuns = 0;

async function hostOnly(record = false, attach = true) {
  let at = performance.now();
  const lap = (name) => {
    const now = performance.now();
    if (record) {
      phases[name] += now - at;
    }
    at = now;
  };

  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document: EMPTY_DOCUMENT, url: URL } },
  ]);
  const doc = platformRef.injector.get(DOCUMENT);
  lap('platform');
  try {
    const appRef = await createApplication(config('w'), { platformRef });
    lap('application');

    const host = doc.createElement('app-widget');
    if (attach) {
      // Annotation asks every node whether it `isConnected`, and writes one that
      // is not down as absent from the DOM. So the host has to be in a document.
      doc.body.appendChild(host);
    }
    const ref = createComponent(Widget, {
      environmentInjector: appRef.injector,
      hostElement: host,
    });
    appRef.attachView(ref.hostView);
    // The render itself, now. Without this it runs when Angular's scheduler fires.
    appRef.tick();
    lap('render');
    // The scheduler is a timer: about a millisecond in which nothing runs.
    await appRef.whenStable();
    lap('wait for stable');

    const events = ɵannotateForHydration(appRef, doc);
    lap('annotate');

    const markup = host.outerHTML;
    const transferState = appRef.injector.get(TransferState);
    const state = JSON.parse(transferState.toJson());
    const styles = Array.from(doc.head.querySelectorAll('style'), (style) => style.outerHTML).join(
      '',
    );
    lap('serialize');
    return { markup, state, styles, events };
  } finally {
    platformRef.destroy();
    lap('destroy');
    if (record) {
      phaseRuns++;
    }
  }
}

// --- shared: one application, many fragments ----------------------------------

let shared;

async function sharedApp() {
  if (shared === undefined) {
    const platformRef = platformServer([
      { provide: INITIAL_CONFIG, useValue: { document: EMPTY_DOCUMENT, url: URL } },
    ]);
    const appRef = await createApplication(config('w'), { platformRef });
    shared = { platformRef, appRef, doc: platformRef.injector.get(DOCUMENT) };
  }
  return shared;
}

async function sharedFragment() {
  const { appRef, doc } = await sharedApp();
  // What belongs to one request: its own transfer state, under the application's injector.
  const transferState = new TransferState();
  const injector = createEnvironmentInjector(
    [{ provide: TransferState, useValue: transferState }],
    appRef.injector,
  );
  const host = doc.createElement('app-widget');
  doc.body.appendChild(host);
  const ref = createComponent(Widget, { environmentInjector: injector, hostElement: host });
  appRef.attachView(ref.hostView);
  try {
    appRef.tick();
    await appRef.whenStable();
    // Annotation reads two things off the application: its injector and its views.
    // Given only this fragment's view, it annotates only this fragment.
    const events = ɵannotateForHydration({ injector, _views: [ref.hostView] }, doc);
    return { markup: host.outerHTML, state: JSON.parse(transferState.toJson()), events };
  } finally {
    ref.destroy();
    injector.destroy();
    host.remove();
  }
}

// --- compare -------------------------------------------------------------------

/** Markup with every `ngh` number replaced by the entry it points at. */
function canonical({ markup, state }) {
  const views = state.__nghData__;
  // `renderApplication` also stamps the root with the kind of server that rendered it.
  return markup
    .replace(/ ng-server-context="[^"]*"/, '')
    .replace(/ ngh="([^"]*)"/g, (_all, value) => ` ngh=${JSON.stringify(views[Number(value)])}`);
}

const results = {
  whole: await whole(),
  minimal: await minimal(),
  host: await hostOnly(),
  detached: await hostOnly(false, false),
  shared: await sharedFragment(),
  'shared again': await sharedFragment(),
};

console.log(
  `widget of ${globalThis.__spikeWidgetItems} cards, chrome of 2 x ${globalThis.__spikeChromeLinks} links\n`,
);
console.log('way            markup bytes   ngh entries   same as minimal, numbering aside');
const reference = canonical(results.minimal);
for (const [name, result] of Object.entries(results)) {
  const same = canonical(result) === reference;
  console.log(
    `${name.padEnd(14)} ${String(result.markup.length).padStart(12)}   ${String(result.state.__nghData__.length).padStart(11)}   ${same}`,
  );
}
console.log(`\nwhole document: ${results.whole.document.length} bytes`);
console.log(`host: styles ${results.host.styles.length} bytes, events`, results.host.events);
console.log('shared: events', results.shared.events);
console.log('detached: events', results.detached.events);
console.log('detached, hydration data:', JSON.stringify(results.detached.state.__nghData__));
console.log('host element of the host render:', results.host.markup.slice(0, 90));

if (process.argv.includes('--print')) {
  console.log('\n--- host ---\n' + results.host.markup.slice(0, 1500));
  console.log('\n--- state ---\n' + JSON.stringify(results.host.state).slice(0, 1500));
}

// --- time ----------------------------------------------------------------------

/**
 * Wall clock per render, and CPU per render. A render waits for Angular's
 * scheduler, which is a timer: about a millisecond in which nothing runs. The
 * CPU figure leaves that out.
 */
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
  console.log('way             mean   median     CPU');
  const ways = {
    whole,
    minimal,
    host: () => hostOnly(true),
    shared: sharedFragment,
  };
  for (const [name, run] of Object.entries(ways)) {
    const { mean, median, cpu } = await time(run);
    console.log(
      `${name.padEnd(14)} ${mean.toFixed(2).padStart(5)}   ${median.toFixed(2).padStart(6)}   ${cpu.toFixed(2).padStart(5)}`,
    );
  }
  console.log('\nhost, by phase (ms, mean):');
  for (const [name, total] of Object.entries(phases)) {
    console.log(`  ${name.padEnd(16)} ${(total / phaseRuns).toFixed(3)}`);
  }
}

shared?.platformRef.destroy();
