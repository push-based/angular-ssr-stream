// What does it cost to start an application for one fragment, before anything
// is rendered? A platform and an application, created and destroyed, with the
// providers a real application has.
//
//   node app-start.mjs
globalThis.ngDevMode = false;
globalThis.ngServerMode = true;
const RUNS = Number(process.env.RUNS ?? 500);

await import('@angular/compiler');
const { ApplicationRef, DOCUMENT, mergeApplicationConfig } = await import('@angular/core');
const { provideHttpClient, withFetch } = await import('@angular/common/http');
const { createApplication, provideClientHydration, withEventReplay } =
  await import('@angular/platform-browser');
const { INITIAL_CONFIG, platformServer, provideServerRendering } =
  await import('@angular/platform-server');
const { Router, provideRouter } = await import('@angular/router');
const { OutletRoot, routes } = await import('./routed-app.mjs');

const URL = 'http://localhost/section/detail/7';
const INDEX =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Spike</title>' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<link rel="stylesheet" href="/styles.css">' +
  `<style>${'.rule { color: red; margin: 0; padding: 0 }\n'.repeat(400)}</style>` +
  '</head><body><app-root></app-root><script type="module" src="/main.js"></script></body></html>';
const EMPTY = '<html><head></head><body></body></html>';

const hydration = provideClientHydration(withEventReplay());
const ways = {
  'platform only, empty document': { document: EMPTY, providers: null },
  'platform only, index.html with 16 kB of CSS': { document: INDEX, providers: null },
  'application: hydration': { document: EMPTY, providers: [hydration] },
  'application: hydration, HttpClient': {
    document: EMPTY,
    providers: [hydration, provideHttpClient(withFetch())],
  },
  'application: hydration, HttpClient, router (not navigated)': {
    document: EMPTY,
    providers: [hydration, provideHttpClient(withFetch()), provideRouter(routes)],
  },
  'the same, and navigated into an empty outlet root': {
    document: EMPTY,
    providers: [hydration, provideHttpClient(withFetch()), provideRouter([])],
    navigate: true,
  },
};

async function run({ document, providers, navigate }) {
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document, url: URL } },
  ]);
  try {
    const doc = platformRef.injector.get(DOCUMENT);
    if (providers === null) {
      return;
    }
    const appRef = await createApplication(
      mergeApplicationConfig({ providers }, { providers: [provideServerRendering()] }),
      { platformRef },
    );
    if (navigate) {
      appRef.bootstrap(OutletRoot, {
        hostElement: doc.body.appendChild(doc.createElement('ng-fragment-root')),
      });
      await appRef.injector.get(Router).navigateByUrl('/');
    }
    appRef.injector.get(ApplicationRef);
  } finally {
    platformRef.destroy();
  }
}

console.log(`${RUNS} each, after 50 to warm up; ms, CPU ms`);
for (const [name, way] of Object.entries(ways)) {
  for (let i = 0; i < 50; i++) {
    await run(way);
  }
  const cpu = process.cpuUsage();
  const start = performance.now();
  for (let i = 0; i < RUNS; i++) {
    await run(way);
  }
  const wall = (performance.now() - start) / RUNS;
  const used = process.cpuUsage(cpu);
  console.log(
    `${wall.toFixed(3).padStart(7)}  ${((used.user + used.system) / 1000 / RUNS).toFixed(3).padStart(7)}  ${name}`,
  );
}
