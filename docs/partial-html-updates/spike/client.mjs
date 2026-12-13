// The browser's entry. It hydrates the host page, then waits to be told how
// to take a fragment in: `window.__spike.run(way, origin)`.
//
//   own-root      a second application for the fragment (what Analog's Astro integration does)
//   join          a component of the running application, with the fragment's hydration data
//                 in a TransferState of its own on a child injector
//   join-outlet   the same, and its view inserted into a ViewContainerRef of the host page
//   join-merged   the fragment's hydration data appended to the running application's own,
//                 and the markup's `ngh` numbers moved up to match
//   control       the markup with its `ngh` attributes removed: what no hydration looks like
import '@angular/compiler';
import {
  APP_ID,
  TransferState,
  createComponent,
  createEnvironmentInjector,
  inputBinding,
  makeStateKey,
  provideZonelessChangeDetection,
} from '@angular/core';
import {
  bootstrapApplication,
  createApplication,
  provideClientHydration,
  withEventReplay,
} from '@angular/platform-browser';
import { Widget } from './app.mjs';
import { HostApp, SlotAnchor } from './host-app.mjs';

const NGH_DATA = makeStateKey('__nghData__');

function stateFrom(entries) {
  const state = new TransferState();
  for (const [key, value] of Object.entries(entries)) {
    state.set(makeStateKey(key), value);
  }
  return state;
}

async function run(way, origin, appRef) {
  const appId = way === 'own-root' ? 'f1' : 'ng';
  const response = await fetch(`${origin}/fragment?appId=${appId}&count=5`);
  const fragment = await response.json();

  // In: the markup in front of the outlet's anchor, its stylesheets in <head>.
  const slot = document.querySelector('#slot');
  slot.insertBefore(
    document.createRange().createContextualFragment(fragment.markup),
    slot.lastChild,
  );
  document.head.insertAdjacentHTML('beforeend', fragment.styles);
  const host = slot.querySelector('app-widget');
  const fromServer = [host, ...host.querySelectorAll('*')];
  for (const element of fromServer) {
    element.__fromServer = true;
  }
  const counters = () => ({
    hydratedComponents: ngDevMode.hydratedComponents,
    hydratedNodes: ngDevMode.hydratedNodes,
    componentsSkippedHydration: ngDevMode.componentsSkippedHydration,
    dehydratedViewsRemoved: ngDevMode.dehydratedViewsRemoved,
  });
  const before = counters();
  const bindings = [inputBinding('count', () => 5)];
  let application = appRef;

  if (way === 'own-root') {
    const script = document.createElement('script');
    script.id = `${appId}-state`;
    script.type = 'application/json';
    script.textContent = JSON.stringify(fragment.state);
    document.body.appendChild(script);
    application = await createApplication({
      providers: [
        provideZonelessChangeDetection(),
        provideClientHydration(withEventReplay()),
        { provide: APP_ID, useValue: appId },
      ],
    });
    const ref = createComponent(Widget, {
      environmentInjector: application.injector,
      hostElement: host,
      bindings,
    });
    application.attachView(ref.hostView);
  } else if (way === 'join' || way === 'join-outlet') {
    const injector = createEnvironmentInjector(
      [{ provide: TransferState, useValue: stateFrom(fragment.state) }],
      appRef.injector,
    );
    const ref = createComponent(Widget, {
      environmentInjector: injector,
      hostElement: host,
      bindings,
    });
    if (way === 'join') {
      appRef.attachView(ref.hostView);
    } else {
      SlotAnchor.container.insert(ref.hostView);
    }
  } else if (way === 'join-merged') {
    const views = appRef.injector.get(TransferState).get(NGH_DATA, null);
    const offset = views.length;
    views.push(...fragment.state.__nghData__);
    for (const element of fromServer) {
      const value = element.getAttribute('ngh');
      if (value !== null) {
        element.setAttribute(
          'ngh',
          value
            .split('|')
            .map((part) => (part === '' ? '' : String(Number(part) + offset)))
            .join('|'),
        );
      }
    }
    const ref = createComponent(Widget, {
      environmentInjector: appRef.injector,
      hostElement: host,
      bindings,
    });
    appRef.attachView(ref.hostView);
  } else {
    for (const element of fromServer) {
      element.removeAttribute('ngh');
    }
    const ref = createComponent(Widget, {
      environmentInjector: appRef.injector,
      hostElement: host,
      bindings,
    });
    appRef.attachView(ref.hostView);
  }

  application.tick();
  await application.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 300));

  const after = counters();
  const now = [host, ...host.querySelectorAll('*')];
  const button = host.querySelector('app-card button');
  button.click();
  await new Promise((resolve) => setTimeout(resolve, 50));
  return {
    way,
    origin,
    elementsFromServer: fromServer.length,
    elementsNow: now.length,
    keptFromServer: now.filter((element) => element.__fromServer).length,
    hostStillInSlot: host.parentNode === slot && host.isConnected,
    angular: Object.fromEntries(
      Object.entries(after).map(([key, value]) => [key, value - before[key]]),
    ),
    nghLeft: host.parentNode?.querySelectorAll('[ngh]').length ?? null,
    clickAfterHydration: host.querySelector('app-card button')?.textContent.trim(),
    cardBorder: getComputedStyle(host.querySelector('app-card article')).borderTopStyle,
  };
}

bootstrapApplication(HostApp, { providers: [provideClientHydration(withEventReplay())] }).then(
  async (appRef) => {
    await appRef.whenStable();
    window.__spike = { run: (way, origin = location.origin) => run(way, origin, appRef) };
    window.__hydrated = true;
  },
  (error) => {
    console.error(error);
    window.__hydrated = false;
  },
);
