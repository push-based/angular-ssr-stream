// The server's side of `*ssrCache`: what is stored for a region, how a stored
// region is put back without rendering it, and what has to be repaired around
// it so that the browser cannot tell.
//
// Everything marked "private" reads Angular's internal view arrays. The
// positions are those of Angular 22.3.0-rc.0.
import {
  APP_ID,
  DOCUMENT,
  InjectionToken,
  TransferState,
  inject,
  makeStateKey,
  ɵCONTAINER_HEADER_OFFSET as CONTAINER_HEADER_OFFSET,
} from '@angular/core';
import { isCaptureEventType } from '@angular/core/primitives/event-dispatch';
import { BEFORE_APP_SERIALIZED, renderApplication } from '@angular/platform-server';
import { SSR_CACHE } from './ssr-cache.mjs';

// Private: slots of an LView and an LContainer, and TView types.
const HOST = 0;
const TVIEW = 1;
const PARENT = 3;
const T_HOST = 5;
const HEADER_OFFSET = 28;
const TVIEW_COMPONENT = 1;
const TVIEW_EMBEDDED = 2;
const TNODE_ELEMENT_CONTAINER = 8;

export const NGH_DATA_KEY = makeStateKey('__nghData__');
const NGH = 'ngh';
const TEXT_MARKERS = new Set(['ngetn', 'ngtns']);
const CONTRACT_ID = 'ng-event-dispatch-contract';
const BOOTSTRAP_CALL = 'window.__jsaction_bootstrap(';

/** Stands in an `ngh` attribute for "entry number n of this fragment". */
export const HOLE = `ssrc-hole-${Math.random().toString(36).slice(2)}-`;
export const HOLE_PATTERN = new RegExp(`${HOLE}(\\d+);`);

/**
 * What one process has rendered, by key. A fragment is only valid in the
 * process that made it: the template ids in its hydration data (`t0`, `t1`,
 * …) are handed out by a counter in that process.
 */
export class FragmentStore {
  fragments = new Map();
  enabled = true;
  hits = 0;
  misses = 0;
  /** Regions that rendered but could not be stored, by reason. */
  refused = new Map();

  get(key) {
    if (!this.enabled) {
      return undefined;
    }
    const fragment = this.fragments.get(key);
    if (fragment === undefined) {
      this.misses++;
    } else {
      this.hits++;
    }
    return fragment;
  }

  refuse(reason) {
    this.refused.set(reason, (this.refused.get(reason) ?? 0) + 1);
  }
}

/** One request's store and the markup to put where its placeholders are. */
export const SSR_CACHE_REQUEST = new InjectionToken('SSR_CACHE_REQUEST');

/**
 * Has to come before `provideServerRendering()`: both add a
 * `BEFORE_APP_SERIALIZED` callback, they run in the order they were provided,
 * and this one changes the transfer state the other one writes out.
 */
export function provideSsrCache() {
  return [
    { provide: SSR_CACHE, useFactory: () => new ServerSsrCache() },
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

/** `renderApplication`, with the stored regions written into its result. */
export async function renderWithCache(bootstrap, { document, url, store, splice = 'text' }) {
  const request = {
    store,
    // 'dom' parses a stored region back into the server's document instead of
    // writing it into the response: what is left of the gain with no access
    // to the rendered string.
    splice,
    marker: `ssrc:${Math.random().toString(36).slice(2)}:`,
    splices: [],
  };
  const html = await renderApplication(bootstrap, {
    document,
    url,
    allowedHosts: [new URL(url).hostname],
    platformProviders: [{ provide: SSR_CACHE_REQUEST, useValue: request }],
  });
  if (request.splices.length === 0 || splice === 'dom') {
    return html;
  }
  // A stored region never becomes DOM again. It goes from the store into the
  // response as text.
  const run = new RegExp(`(?:<!--${request.marker}(\\d+)-->)+`, 'g');
  return html.replace(run, (_match, id) => request.splices[Number(id)]);
}

export class ServerSsrCache {
  doc = inject(DOCUMENT);
  appId = inject(APP_ID);
  transferState = inject(TransferState);
  request = inject(SSR_CACHE_REQUEST);
  regions = new Set();
  // Angular removes the contract when the page it rendered has no listener.
  // A stored region can be the only thing on the page that has one.
  contract = this.doc.getElementById(CONTRACT_ID);
  contractHome = this.contract && {
    parent: this.contract.parentNode,
    next: this.contract.nextSibling,
  };

  enter(key, directive) {
    const { store, marker, splices } = this.request;
    const viewContainer = directive.viewContainer;
    const anchor = viewContainer.element.nativeElement;
    // Private: the view the directive's template is declared in, and where.
    const counted = countedBy(viewContainer._hostLView, viewContainer._hostTNode);
    if (counted === null) {
      // Its nodes are counted somewhere this cannot correct. Always render.
      store.refuse('projected into a component');
      viewContainer.createEmbeddedView(directive.templateRef);
      return;
    }

    const fragment = anchor.parentNode === null ? undefined : store.get(key);
    const region = { key, directive, fragment, counted, placeholders: [] };
    this.regions.add(region);
    directive.region = region;

    if (fragment === undefined) {
      viewContainer.createEmbeddedView(directive.templateRef);
      return;
    }

    // A hit. Nothing is rendered: no view, no component, no bindings. What
    // stands in is one comment per root node the region had, because Angular
    // finds some nodes by counting siblings, and the count has to be right
    // when it annotates the document.
    region.id = splices.length;
    splices.push('');
    for (let i = 0; i < fragment.rootNodes; i++) {
      const placeholder = this.doc.createComment(`${marker}${region.id}`);
      anchor.parentNode.insertBefore(placeholder, anchor);
      region.placeholders.push(placeholder);
    }
  }

  leave(directive) {
    const region = directive.region;
    if (region !== undefined) {
      this.regions.delete(region);
      for (const placeholder of region.placeholders) {
        placeholder.remove();
      }
    }
  }

  /**
   * Runs when Angular has annotated the document for hydration and before it
   * writes transfer state into it.
   */
  finalize() {
    const views = this.transferState.get(NGH_DATA_KEY, null);
    if (views === null) {
      throw new Error('*ssrCache needs provideClientHydration()');
    }
    const data = new HydrationData(views);
    const events = { regular: new Set(), capture: new Set() };
    const styles = new Set();

    for (const region of this.regions) {
      if (region.fragment !== undefined) {
        this.replay(region, data, events, styles);
      }
    }
    for (const region of this.regions) {
      if (region.fragment === undefined && this.request.store.enabled) {
        this.capture(region, data);
      }
    }

    data.fold();
    this.transferState.set(NGH_DATA_KEY, views);
    this.addStyles(styles);
    this.addEventTypes(events);
  }

  /** Stores what a region rendered, with the hydration data that goes with it. */
  capture(region, data) {
    const { store } = this.request;
    const viewContainer = region.directive.viewContainer;
    const parent = data.resolve(viewContainer._hostLView, false);
    const list = parent?.c?.[viewContainer._hostTNode.index - HEADER_OFFSET];
    const view = list?.length === 1 ? list[0] : undefined;
    if (view === undefined || (view.r ?? 0) === 0) {
      return store.refuse('no hydration data for the region');
    }

    const holder = this.doc.createElement('div');
    for (const node of rootNodesBefore(viewContainer.element.nativeElement, view.r)) {
      holder.appendChild(node.cloneNode(true));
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
      return `${HOLE}${position};`;
    };

    const events = { regular: new Set(), capture: new Set() };
    const scopes = new Set();
    let refusal;
    walk(holder, (node) => {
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
          // `a|b` when the host is also a view container.
          const parts = value.split('|').map((part) => (part === '' ? part : local(part)));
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
        } else if (name.startsWith('_ngcontent-') || name.startsWith('_nghost-')) {
          scopes.add(`[${name}]`);
        }
      }
    });
    if (refusal !== undefined) {
      return store.refuse(refusal);
    }

    // The stylesheets of the components in the region. Angular adds one to
    // <head> when a component first renders, and on a hit none of them does.
    const styles = [];
    for (const style of this.doc.head.querySelectorAll('style[ng-app-id]')) {
      const css = style.textContent ?? '';
      for (const scope of scopes) {
        if (css.includes(scope)) {
          styles.push(css);
          break;
        }
      }
    }

    store.fragments.set(region.key, {
      // What the place the region stands in says about it: its template, how
      // many root nodes it has and the paths to the nodes inside it.
      view,
      rootNodes: view.r,
      // Markup, cut at every `ngh` attribute: [text, entry, text, entry, …].
      chunks: holder.innerHTML.split(HOLE_PATTERN),
      // What those attributes point at, and each as the text Angular
      // deduplicates by.
      entries,
      entryKeys: entries.map((entry) => JSON.stringify(entry)),
      events: { regular: [...events.regular], capture: [...events.capture] },
      styles,
    });
  }

  /** Puts a stored region where its placeholders are. */
  replay(region, data, events, styles) {
    const { fragment } = region;
    const viewContainer = region.directive.viewContainer;

    // The view the region sits in recorded an empty container. Say what a
    // render would have said.
    const parent = data.resolve(viewContainer._hostLView, true);
    if (parent !== null) {
      parent.c ??= {};
      parent.c[viewContainer._hostTNode.index - HEADER_OFFSET] = [fragment.view];
    }
    // And every count that includes the region's nodes was taken without them.
    for (const { lView, elementContainer } of region.counted) {
      const view = data.resolve(lView, true);
      if (view === null) {
        continue;
      }
      if (elementContainer === undefined) {
        view.r += fragment.rootNodes;
      } else {
        view.e[elementContainer] += fragment.rootNodes;
      }
    }

    // Number the region's entries for this response, and write the numbers
    // into its markup.
    let html = '';
    for (let i = 0; i < fragment.chunks.length; i++) {
      html +=
        i % 2 === 0
          ? fragment.chunks[i]
          : data.add(
              fragment.entries[Number(fragment.chunks[i])],
              fragment.entryKeys[Number(fragment.chunks[i])],
            );
    }
    if (this.request.splice === 'dom') {
      const holder = this.doc.createElement('div');
      holder.innerHTML = html;
      region.placeholders[0].before(...Array.from(holder.childNodes));
      for (const placeholder of region.placeholders) {
        placeholder.remove();
      }
      region.placeholders = [];
    } else {
      this.request.splices[region.id] = html;
    }

    for (const type of fragment.events.regular) {
      events.regular.add(type);
    }
    for (const type of fragment.events.capture) {
      events.capture.add(type);
    }
    for (const css of fragment.styles) {
      styles.add(css);
    }
  }

  addStyles(styles) {
    if (styles.size === 0) {
      return;
    }
    for (const style of this.doc.head.querySelectorAll('style[ng-app-id]')) {
      styles.delete(style.textContent ?? '');
    }
    for (const css of styles) {
      const style = this.doc.createElement('style');
      style.setAttribute('ng-app-id', this.appId);
      style.textContent = css;
      this.doc.head.appendChild(style);
    }
  }

  /**
   * Event replay only queues the event types the page's bootstrap call names,
   * and Angular wrote that call from the listeners it rendered.
   */
  addEventTypes(events) {
    if (
      this.contract === null ||
      events.regular.size + events.capture.size === 0 ||
      // For serve.mjs, to show what is lost without this.
      globalThis.__spikeSkipEventRepair
    ) {
      return;
    }
    if (this.contract.parentNode === null) {
      this.contractHome.parent.insertBefore(this.contract, this.contractHome.next);
    }

    let script = this.contract.nextSibling;
    if (script?.nodeName !== 'SCRIPT' || !script.textContent.startsWith(BOOTSTRAP_CALL)) {
      script = this.doc.createElement('script');
      const nonce = this.contract.getAttribute('nonce');
      if (nonce !== null) {
        script.setAttribute('nonce', nonce);
      }
      this.contract.after(script);
    } else {
      // The types Angular named, first and in its order.
      const [, regular, capture] = /(\[[^\]]*\]),(\[[^\]]*\])\);$/.exec(script.textContent);
      events = {
        regular: new Set([...JSON.parse(regular), ...events.regular]),
        capture: new Set([...JSON.parse(capture), ...events.capture]),
      };
    }
    script.textContent =
      `${BOOTSTRAP_CALL}document.body,"${this.appId}",` +
      `${JSON.stringify([...events.regular])},${JSON.stringify([...events.capture])});`;
  }
}

/**
 * The list of serialized views Angular put in transfer state: one entry per
 * component view, which the component's host element names by position in
 * its `ngh` attribute. Embedded views are not entries. Each is written inside
 * the view its container is in.
 */
export class HydrationData {
  owned = new WeakMap();
  /** Lists unfolded to be written to, outermost first, and where each is. */
  unfolded = new Map();
  index;

  constructor(views) {
    this.views = views;
  }

  /** Adds an entry unless an equal one is there, as Angular does. */
  add(entry, key) {
    if (this.index === undefined) {
      this.index = new Map();
      this.views.forEach((view, position) => {
        const text = JSON.stringify(view);
        if (!this.index.has(text)) {
          this.index.set(text, position);
        }
      });
    }
    let position = this.index.get(key);
    if (position === undefined) {
      position = this.views.length;
      this.views.push(entry);
      this.index.set(key, position);
    }
    return position;
  }

  /**
   * Folds equal views that follow each other back into one with a count, as
   * Angular wrote them. Innermost lists first, so that views that differed
   * only in how they were folded inside are equal again.
   */
  fold() {
    for (const [list, { parent, slot }] of [...this.unfolded].reverse()) {
      const folded = [];
      let last;
      for (const view of list) {
        const text = JSON.stringify(view);
        if (text === last) {
          const previous = folded[folded.length - 1];
          previous.x = (previous.x ?? 1) + 1;
        } else {
          last = text;
          folded.push(view);
        }
      }
      parent.c[slot] = folded;
    }
    this.unfolded.clear();
  }

  /**
   * The serialized form of a live view. To write to it, it has to be this
   * view's alone, and as serialized it is not: Angular gives equal entries
   * one position and folds equal views that follow each other into one with
   * a count. So on the way down, an entry is copied to a position of its own
   * and a folded list is unfolded.
   */
  resolve(lView, writable) {
    const type = lView[TVIEW].type;
    if (type === TVIEW_EMBEDDED) {
      const lContainer = lView[PARENT];
      const parent = this.resolve(lContainer[PARENT], writable);
      const slot = lContainer[T_HOST].index - HEADER_OFFSET;
      let list = parent?.c?.[slot];
      if (list === undefined) {
        return null;
      }
      const position = lContainer.indexOf(lView, CONTAINER_HEADER_OFFSET) - CONTAINER_HEADER_OFFSET;
      if (writable) {
        if (!this.unfolded.has(list)) {
          list = parent.c[slot] = list.flatMap(({ x = 1, ...view }) =>
            Array.from({ length: x }, () => structuredClone(view)),
          );
          this.unfolded.set(list, { parent, slot });
        }
        return list[position] ?? null;
      }
      let end = 0;
      for (const view of list) {
        end += view.x ?? 1;
        if (position < end) {
          return view;
        }
      }
      return null;
    }

    if (type === TVIEW_COMPONENT) {
      const host = lView[HOST];
      const [own, ...rest] = (host?.getAttribute?.(NGH) ?? '').split('|');
      if (own === '') {
        return null;
      }
      if (!writable) {
        return this.views[Number(own)];
      }
      let copy = this.owned.get(host);
      if (copy === undefined) {
        copy = structuredClone(this.views[Number(own)]);
        this.owned.set(host, copy);
        host.setAttribute(NGH, [this.views.push(copy) - 1, ...rest].join('|'));
      }
      return copy;
    }

    // A root view: a component created with `createComponent`. Not handled.
    return null;
  }
}

/**
 * Every count in the hydration data that includes the nodes of the container
 * at `tNode` in `lView`, or null if one of them is out of reach.
 *
 * Angular finds nodes by counting. An embedded view records how many root
 * nodes it has, and an `<ng-container>` how many nodes it wraps. A container
 * that sits directly in either adds its views' nodes to that count, and so on
 * upwards until an element is reached: an element is one node whatever is in
 * it. Content projected into a component is counted inside that component's
 * views, wherever its `<ng-content>` happens to be, and is left alone.
 */
function countedBy(lView, tNode) {
  const counts = [];
  for (;;) {
    let parent = tNode.parent;
    while (parent !== null && (parent.type & TNODE_ELEMENT_CONTAINER) !== 0) {
      counts.push({ lView, elementContainer: parent.index - HEADER_OFFSET });
      parent = parent.parent;
    }
    if (parent !== null) {
      return parent.componentOffset === -1 ? counts : null;
    }
    if (lView[TVIEW].type !== TVIEW_EMBEDDED) {
      return counts;
    }
    counts.push({ lView });
    const lContainer = lView[PARENT];
    tNode = lContainer[T_HOST];
    lView = lContainer[PARENT];
  }
}

/**
 * The `count` root nodes in front of a container's anchor. Text markers sit
 * after the node they describe and are not counted as nodes.
 */
function rootNodesBefore(anchor, count) {
  const nodes = [];
  let node = anchor.previousSibling;
  while (count > 0 && node !== null) {
    if (!(node.nodeType === 8 && TEXT_MARKERS.has(node.data))) {
      count--;
    }
    nodes.unshift(node);
    node = node.previousSibling;
  }
  return nodes;
}

export function walk(node, visit) {
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    visit(child);
    walk(child, visit);
  }
}
