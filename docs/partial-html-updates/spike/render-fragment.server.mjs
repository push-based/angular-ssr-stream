// The server half of a fragment, as one function: a component rendered on a
// host element in an otherwise empty document, annotated for hydration, and
// only that element serialized. Used by `serve.mjs`; `fragment-render.mjs`
// has the same steps inline, timed.
import {
  APP_ID,
  DOCUMENT,
  TransferState,
  createComponent,
  inputBinding,
  mergeApplicationConfig,
  ɵannotateForHydration,
} from '@angular/core';
import {
  createApplication,
  provideClientHydration,
  withEventReplay,
} from '@angular/platform-browser';
import { INITIAL_CONFIG, platformServer, provideServerRendering } from '@angular/platform-server';
import { nameTemplates } from './template-ids.server.mjs';

const EMPTY_DOCUMENT = '<html><head></head><body></body></html>';

/**
 * @returns `markup`: the host element. `state`: the transfer state, with the hydration data the
 * markup's `ngh` attributes point into. `styles`: the component stylesheets the markup needs.
 * `events`: the event types its listeners wait for.
 */
export async function renderFragment(
  component,
  { appId, selector, inputs = {}, url, stableTemplateIds = false },
) {
  const platformRef = platformServer([
    { provide: INITIAL_CONFIG, useValue: { document: EMPTY_DOCUMENT, url } },
  ]);
  try {
    const appRef = await createApplication(
      mergeApplicationConfig(
        { providers: [provideClientHydration(withEventReplay())] },
        { providers: [provideServerRendering(), { provide: APP_ID, useValue: appId }] },
      ),
      { platformRef },
    );
    const doc = platformRef.injector.get(DOCUMENT);
    const host = doc.body.appendChild(doc.createElement(selector));
    const ref = createComponent(component, {
      environmentInjector: appRef.injector,
      hostElement: host,
      bindings: Object.entries(inputs).map(([name, value]) => inputBinding(name, () => value)),
    });
    appRef.attachView(ref.hostView);
    await appRef.whenStable();
    if (stableTemplateIds) {
      nameTemplates(appRef._views);
    }
    const events = ɵannotateForHydration(appRef, doc);
    return {
      markup: host.outerHTML,
      state: JSON.parse(appRef.injector.get(TransferState).toJson()),
      styles: Array.from(doc.head.querySelectorAll('style'), (style) => style.outerHTML).join(''),
      events: { regular: [...events.regular], capture: [...events.capture] },
    };
  } finally {
    platformRef.destroy();
  }
}
