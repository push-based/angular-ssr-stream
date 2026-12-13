// Shows why a fragment is only valid in the process that stored it: the
// template ids in its hydration data depend on what that process rendered
// before.
//
//   node template-ids.mjs                 the page, first thing
//   node template-ids.mjs --other-first   after another page has rendered
globalThis.ngDevMode = false;
globalThis.ngServerMode = true;
globalThis.__spikeItems = 3;

await import('@angular/compiler');
const { Component, mergeApplicationConfig } = await import('@angular/core');
const { bootstrapApplication, provideClientHydration } = await import('@angular/platform-browser');
const { provideServerRendering } = await import('@angular/platform-server');
const { App } = await import('./app.mjs');
const { FragmentStore, provideSsrCache, renderWithCache } = await import('./ssr-cache.server.mjs');

class Other {
  shown = true;
}
Component({
  selector: 'app-root',
  template: `@if (shown) { <p>one</p> } @if (shown) { <p>two</p> }`,
})(Other);

const config = mergeApplicationConfig(
  { providers: [provideClientHydration()] },
  { providers: [provideSsrCache(), provideServerRendering()] },
);
const store = new FragmentStore();
const render = (component) =>
  renderWithCache((context) => bootstrapApplication(component, config, context), {
    document: '<html><head></head><body><app-root></app-root></body></html>',
    url: 'http://localhost/',
    store,
  });

if (process.argv.includes('--other-first')) {
  await render(Other);
}
await render(App);

const fragment = store.fragments.get('list:0');
console.log('the region itself:', fragment.view.i);
console.log('the templates inside it:', JSON.stringify(fragment.entries.map((entry) => entry.t)));
