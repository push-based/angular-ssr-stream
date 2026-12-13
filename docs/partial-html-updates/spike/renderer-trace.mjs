// In what order does Angular ask the renderer for things?
//
// A server renderer that writes text as it goes, with no tree kept, would need
// each element's attributes and text before its children and its later
// siblings are started. This prints the calls Angular makes for one card, in
// order, to show where that does not hold.
//
//   node renderer-trace.mjs
globalThis.ngDevMode = false;
globalThis.ngServerMode = true;

await import('@angular/compiler');
const {
  DOCUMENT,
  RendererFactory2,
  createComponent,
  inject,
  inputBinding,
  mergeApplicationConfig,
} = await import('@angular/core');
const { createApplication, ɵDomRendererFactory2 } = await import('@angular/platform-browser');
const { INITIAL_CONFIG, platformServer, provideServerRendering } =
  await import('@angular/platform-server');
const { Card, makeItems } = await import('./app.mjs');

const calls = [];
const names = new WeakMap();
let counter = 0;
const name = (node) => {
  if (node === null || node === undefined) {
    return String(node);
  }
  if (!names.has(node)) {
    const label =
      node.nodeType === 1
        ? node.localName
        : node.nodeType === 3
          ? 'text'
          : node.nodeType === 8
            ? 'comment'
            : 'node';
    names.set(node, `${label}#${++counter}`);
  }
  return names.get(node);
};

const traced = {
  provide: RendererFactory2,
  useFactory: () => {
    const dom = inject(ɵDomRendererFactory2);
    const wrap = (renderer) =>
      new Proxy(renderer, {
        get(target, member) {
          const value = target[member];
          if (typeof value !== 'function' || member === 'destroy') {
            return value;
          }
          return (...args) => {
            const result = value.apply(target, args);
            const shown = args
              .slice(0, 3)
              .map((arg) =>
                typeof arg === 'object' && arg !== null ? name(arg) : JSON.stringify(arg),
              );
            const made =
              typeof result === 'object' && result !== null && result.nodeType
                ? ` -> ${name(result)}`
                : '';
            calls.push(`${String(member)}(${shown.join(', ')})${made}`);
            return result;
          };
        },
      });
    return {
      createRenderer: (host, type) => wrap(dom.createRenderer(host, type)),
      begin: () => dom.begin?.(),
      end: () => dom.end?.(),
    };
  },
};

const platformRef = platformServer([
  {
    provide: INITIAL_CONFIG,
    useValue: { document: '<html><head></head><body></body></html>', url: 'http://localhost/' },
  },
]);
const appRef = await createApplication(
  mergeApplicationConfig({ providers: [] }, { providers: [provideServerRendering(), traced] }),
  { platformRef },
);
const doc = platformRef.injector.get(DOCUMENT);
const host = doc.body.appendChild(doc.createElement('app-card'));
const item = { ...makeItems(1)[0], tags: ['a'], facts: [{ name: 'Year', value: '1990' }] };
const ref = createComponent(Card, {
  environmentInjector: appRef.injector,
  hostElement: host,
  bindings: [inputBinding('item', () => item)],
});
calls.push('--- createComponent() has returned; change detection has not run ---');
appRef.attachView(ref.hostView);
await appRef.whenStable();
calls.push('--- stable ---');

calls.forEach((call, index) => console.log(String(index + 1).padStart(3), call));
console.log(`\n${host.outerHTML}`);
platformRef.destroy();
