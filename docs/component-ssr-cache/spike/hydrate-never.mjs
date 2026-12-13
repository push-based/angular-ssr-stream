// What Angular writes for a `@defer (hydrate never)` block: is there anything
// inside it that is numbered per response?
//
//   node hydrate-never.mjs
globalThis.ngDevMode = false;
globalThis.ngServerMode = true;

await import('@angular/compiler');
const { Component, mergeApplicationConfig } = await import('@angular/core');
const { bootstrapApplication, provideClientHydration, withIncrementalHydration } =
  await import('@angular/platform-browser');
const { provideServerRendering, renderApplication } = await import('@angular/platform-server');
const { Card, makeItems } = await import('./app.mjs');

class Page {
  item = makeItems(1)[0];
}
Component({
  selector: 'app-root',
  imports: [Card],
  template: `
    <section class="never">
      @defer (hydrate never) {
        <app-card [item]="item" />
      }
    </section>
    <section class="hydrated"><app-card [item]="item" /></section>
  `,
})(Page);

const config = mergeApplicationConfig(
  { providers: [provideClientHydration(withIncrementalHydration())] },
  { providers: [provideServerRendering()] },
);
const html = await renderApplication((context) => bootstrapApplication(Page, config, context), {
  document: '<html><head></head><body><app-root></app-root></body></html>',
  url: 'http://localhost/',
  allowedHosts: ['localhost'],
});

const section = (name) =>
  new RegExp(`<section class="${name}">([\\s\\S]*?)</section>`).exec(html)[1];
for (const name of ['never', 'hydrated']) {
  const markup = section(name);
  console.log(
    `${name.padEnd(9)} ngh attributes: ${(markup.match(/ ngh="/g) ?? []).length}, ` +
      `jsaction attributes: ${(markup.match(/ jsaction="/g) ?? []).length}, ` +
      `block anchor: ${/<!--ngh=d\d+-->/.exec(markup)?.[0] ?? 'none'}`,
  );
}
console.log(/<script id="ng-state"[^>]*>([\s\S]*?)<\/script>/.exec(html)[1]);
