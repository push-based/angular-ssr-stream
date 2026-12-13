// A second server side for `*ssrCache`, switched in through the renderer.
//
// `ssr-cache.server.mjs` skips a stored region: its view is never created.
// This one creates it. The components run, with everything they do that is
// not DOM (injection, requests, transfer state, the title), but they are
// given a renderer that builds nothing, and the stored markup goes where
// their nodes would have been.
//
// Angular asks the `RendererFactory2` for a renderer once per component, with
// the component's host element, before the component's template runs. That is
// the switch.
//
// A region here is one component: `<app-card *ssrCache="key" />`.
import { APP_ID, DOCUMENT, RendererFactory2, TransferState, inject } from '@angular/core';
import { isCaptureEventType } from '@angular/core/primitives/event-dispatch';
import { ɵDomRendererFactory2 as DomRendererFactory2 } from '@angular/platform-browser';
import { BEFORE_APP_SERIALIZED } from '@angular/platform-server';
import { SSR_CACHE } from './ssr-cache.mjs';
import {
  HOLE,
  HOLE_PATTERN,
  HydrationData,
  NGH_DATA_KEY,
  SSR_CACHE_REQUEST,
  ServerSsrCache,
  walk,
} from './ssr-cache.server.mjs';

const NGH = 'ngh';
const SKIP_HYDRATION = 'ngskiphydration';

/** A node that is nothing. Marked, so that a component hosted on one is skipped too. */
const stub = () => ({ skipped: true });
const nothing = () => {};

/** Everything Angular asks of a renderer, done to nothing. */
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

/** Has to come before `provideServerRendering()`, as in `ssr-cache.server.mjs`. */
export function provideSsrCache() {
  return [
    { provide: SSR_CACHE, useFactory: () => new RendererSsrCache() },
    {
      provide: RendererFactory2,
      useFactory: () => {
        const dom = inject(DomRendererFactory2);
        const cache = inject(SSR_CACHE);
        return {
          createRenderer: (host, type) => cache.createRenderer(dom, host, type),
          begin: () => dom.begin?.(),
          end: () => dom.end?.(),
        };
      },
    },
    {
      provide: BEFORE_APP_SERIALIZED,
      multi: true,
      useFactory: () => {
        const cache = inject(SSR_CACHE);
        return () => cache.finalize();
      },
    },
  ];
}

class RendererSsrCache {
  doc = inject(DOCUMENT);
  appId = inject(APP_ID);
  transferState = inject(TransferState);
  request = inject(SSR_CACHE_REQUEST);
  regions = new Set();
  contract = this.doc.getElementById('ng-event-dispatch-contract');
  contractHome = this.contract && {
    parent: this.contract.parentNode,
    next: this.contract.nextSibling,
  };
  /** Somewhere for a skipped component's real renderer to put its host attribute. */
  scratch = this.doc.createElement('i');
  /** Set while a stored region's view is created: its component is to build nothing. */
  skipNext = false;
  skippedHost = null;

  createRenderer(dom, host, type) {
    if (host?.skipped) {
      // Inside a stored region. Its real renderer is still asked for, once,
      // because creating it is what adds the component's stylesheet to <head>.
      dom.createRenderer(this.scratch, type);
      return nullRenderer;
    }
    if (this.skipNext && type !== null) {
      this.skipNext = false;
      this.skippedHost = host;
      // The same, and it also marks the host for style encapsulation.
      dom.createRenderer(host, type);
      return nullRenderer;
    }
    return dom.createRenderer(host, type);
  }

  enter(key, directive) {
    const { store, marker, splices } = this.request;
    const viewContainer = directive.viewContainer;
    const anchor = viewContainer.element.nativeElement;
    const fragment = anchor.parentNode === null ? undefined : store.get(key);
    const region = { key, directive, fragment };
    this.regions.add(region);
    directive.region = region;

    if (fragment === undefined) {
      viewContainer.createEmbeddedView(directive.templateRef);
      return;
    }

    // A hit. The view is created and its component runs, with a renderer that
    // builds nothing.
    this.skipNext = true;
    this.skippedHost = null;
    try {
      viewContainer.createEmbeddedView(directive.templateRef);
    } finally {
      this.skipNext = false;
    }
    const host = this.skippedHost;
    if (host === null) {
      throw new Error(`*ssrCache "${key}": the region is not one component`);
    }
    region.host = host;
    region.id = splices.length;
    splices.push('');
    // Angular must not look for nodes that were never built when it annotates
    // the document. To it, this is a component that opted out of hydration.
    host.setAttribute(SKIP_HYDRATION, '');
    host.appendChild(this.doc.createComment(`${marker}${region.id}`));
  }

  leave(directive) {
    if (directive.region !== undefined) {
      this.regions.delete(directive.region);
    }
  }

  finalize() {
    const views = this.transferState.get(NGH_DATA_KEY, null);
    if (views === null) {
      throw new Error('*ssrCache needs provideClientHydration()');
    }
    const data = new HydrationData(views);
    const events = { regular: new Set(), capture: new Set() };

    for (const region of this.regions) {
      if (region.fragment !== undefined) {
        this.replay(region, data, events);
      } else if (this.request.store.enabled) {
        this.capture(region, data);
      }
    }

    this.transferState.set(NGH_DATA_KEY, views);
    ServerSsrCache.prototype.addEventTypes.call(this, events);
  }

  /** Stores what the region's component rendered, and its hydration data. */
  capture(region, data) {
    const { store } = this.request;
    const host = region.directive.viewContainer.element.nativeElement.previousSibling;
    const own = host?.nodeType === 1 ? host.getAttribute(NGH) : null;
    if (own === null || own === '' || own.includes('|')) {
      return store.refuse('the region is not one hydrated component');
    }

    const entries = [];
    const positions = new Map();
    const local = (index) => {
      let position = positions.get(index);
      if (position === undefined) {
        position = entries.length;
        positions.set(index, position);
        entries.push(data.views[Number(index)]);
      }
      return position;
    };
    // The component's own view first: entry 0 is what its host points at.
    local(own);

    const copy = host.cloneNode(true);
    const events = { regular: new Set(), capture: new Set() };
    let refusal;
    walk(copy, (node) => {
      if (node.nodeType === 8) {
        if (node.data.startsWith('ssrc:')) {
          refusal = 'a stored region inside it';
        } else if (node.data.startsWith('ngh=')) {
          refusal = 'a @defer block with a hydrate trigger inside it';
        }
        return;
      }
      if (node.nodeType !== 1) {
        return;
      }
      for (const { name, value } of Array.from(node.attributes)) {
        if (name === NGH) {
          const parts = value
            .split('|')
            .map((part) => (part === '' ? part : `${HOLE}${local(part)};`));
          node.setAttribute(NGH, parts.join('|'));
        } else if (name === 'ngb') {
          refusal = 'a @defer block with a hydrate trigger inside it';
        } else if (name === 'jsaction') {
          for (const action of value.split(';')) {
            const type = action.split(':')[0];
            if (type !== '') {
              (isCaptureEventType(type) ? events.capture : events.regular).add(type);
            }
          }
        }
      }
    });
    if (refusal !== undefined) {
      return store.refuse(refusal);
    }

    store.fragments.set(region.key, {
      // What is inside the host. The host itself is rendered on a hit too.
      chunks: copy.innerHTML.split(HOLE_PATTERN),
      entries,
      entryKeys: entries.map((entry) => JSON.stringify(entry)),
      events: { regular: [...events.regular], capture: [...events.capture] },
    });
  }

  /**
   * Puts the stored markup inside the host. Nothing around it needs repair:
   * the view the region sits in was really created, so what Angular recorded
   * for it is what a render records.
   */
  replay(region, data, events) {
    const { fragment, host } = region;
    const numbers = fragment.entries.map((entry, i) => data.add(entry, fragment.entryKeys[i]));
    host.removeAttribute(SKIP_HYDRATION);
    host.setAttribute(NGH, String(numbers[0]));

    let html = '';
    for (let i = 0; i < fragment.chunks.length; i++) {
      html += i % 2 === 0 ? fragment.chunks[i] : numbers[Number(fragment.chunks[i])];
    }
    this.request.splices[region.id] = html;

    for (const type of fragment.events.regular) {
      events.regular.add(type);
    }
    for (const type of fragment.events.capture) {
      events.capture.add(type);
    }
  }
}
