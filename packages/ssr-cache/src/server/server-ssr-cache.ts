// From common, not core: Angular 19's core does not export it.
import { DOCUMENT } from '@angular/common';
import {
  APP_ID,
  type Renderer2,
  type RendererFactory2,
  type RendererType2,
  TransferState,
  inject,
} from '@angular/core';
import {
  ANCHOR_PREFIX,
  type EventTypes,
  NGH_DATA_KEY,
  NGH_DEFER_KEY,
  type ReadyMarkup,
  type ReadyMarkupContext,
  type SerializedDeferBlock,
  TEXT_MARKERS,
  isOneComponent,
  rootNodesOf,
} from '@push-based/ngstream-core/server';
import type { SsrCacheHost, SsrCacheRegion } from '../shared/host';
import { ShellEventTypes } from './event-types';
import {
  type KeptPart,
  NotKept,
  SKIP_HYDRATION,
  addEvents,
  cutPart,
  difference,
  writePart,
} from './kept-part';
import { type Nothing, createNullRenderer, isNothing } from './null-renderer';
import type { SsrCacheStore } from './store';

/** A region whose component Angular is about to create. */
interface Entering {
  key: string;
  /** False until it is known that the region is one component. */
  reusable: boolean;
}

/** What became of it, once its component has a renderer. */
interface Entered {
  /** The component and the key: what its markup is kept under. */
  id: string;
  host: Element;
  /** What is kept, if it is being used. */
  reused: KeptPart | null;
  /** What is kept, if it is being checked. */
  expected: KeptPart | null;
}

/** A component that runs without building its markup, and what is kept of it. */
interface Reused {
  part: KeptPart;
  host: Element;
  /** The `@defer` block it is in, as the last annotation pass numbered it. */
  block: string | null;
  /** Its markup in the shell, if it was there by then. */
  shell?: string;
}

/** A component that is rendered, to be kept when the response is complete. */
interface Rendered {
  id: string;
  key: string;
  host: Element;
  region: SsrCacheRegion;
  expected: KeptPart | null;
}

const warned = new Set<string>();

function warnOnce(message: string): void {
  if (!warned.has(message)) {
    warned.add(message);
    console.warn(`[ssr-cache] ${message}`);
  }
}

const tagOf = (element: Element): string => `<${element.nodeName.toLowerCase()}>`;

/**
 * The server's side of `*ssrCache`, for one streamed response.
 *
 * A region that is not in the store is rendered as always. When nothing is in
 * flight any more, its markup and hydration data are cut out of the document
 * and kept.
 *
 * A region that is in the store has its component created too, and it runs, but
 * with a renderer that builds nothing. What the component does besides its
 * markup still happens, and what costs the most does not: on the server,
 * nearly all of a component's work is its DOM. Its host is marked
 * `ngSkipHydration`, so that Angular does not look for the nodes, and holds one
 * comment. In the serialized text, in the shell or in a block, that mark and
 * that comment are replaced by what was kept. The document itself is never
 * changed back, because the streaming renderer annotates it again for each chunk.
 */
export class ServerSsrCache implements SsrCacheHost, ReadyMarkup {
  private readonly doc = inject(DOCUMENT);
  private readonly transferState = inject(TransferState);
  private readonly shellEvents = new ShellEventTypes(this.doc, inject(APP_ID));
  private readonly nullRenderer = createNullRenderer(this.doc);
  /** Where a component's own renderer can put its host attribute, for one that has no host. */
  private readonly scratch = this.doc.createElement('i');

  private readonly marker = `ssrc:${Math.random().toString(36).slice(2)}:`;
  /** The mark on a host, the attributes that came after it, and the comment. */
  private readonly marked = new RegExp(
    ` ${SKIP_HYDRATION}=""((?: [^\\s=>"]+="[^"]*")*)><!--${this.marker}(\\d+)-->`,
    'g',
  );

  private readonly reused: Reused[] = [];
  private readonly rendered = new Set<Rendered>();
  private entering: Entering | null = null;
  private entered: Entered | null = null;

  constructor(
    private readonly store: SsrCacheStore,
    private readonly checkRate: number,
  ) {}

  render(key: string, region: SsrCacheRegion): void {
    const { viewContainer, templateRef } = region;
    if (isNothing(viewContainer.element.nativeElement)) {
      // Inside a part that is being reused, where nothing is built anyway.
      viewContainer.createEmbeddedView(templateRef);
      return;
    }

    this.entering = { key, reusable: isOneComponent(templateRef) === true };
    this.entered = null;
    try {
      viewContainer.createEmbeddedView(templateRef);
    } finally {
      this.entering = null;
    }

    const entered = this.entered as Entered | null;
    this.entered = null;
    if (entered === null || isOneComponent(templateRef) !== true) {
      this.store.counts.rendered++;
      warnOnce(
        `"${key}" is rendered every time: *ssrCache has to be on one component, with nothing ` +
          'between its tags.',
      );
      return;
    }

    const { id, host, reused, expected } = entered;
    if (reused !== null) {
      this.store.counts.reused++;
      host.setAttribute(SKIP_HYDRATION, '');
      host.appendChild(this.doc.createComment(`${this.marker}${this.reused.length}`));
      this.reused.push({ part: reused, host, block: null });
      return;
    }
    this.store.counts.rendered++;
    this.rendered.add({ id, key, host, region, expected });
  }

  /**
   * Angular asks for a component's renderer before it runs the component's
   * template. That is where a component is kept from building anything.
   */
  createRenderer(
    dom: RendererFactory2,
    host: Element | Nothing | null,
    type: RendererType2 | null,
  ): Renderer2 {
    if (isNothing(host)) {
      // Inside a part that is being reused. The real renderer is still asked
      // for: that is what adds the component's stylesheet to the page.
      dom.createRenderer(this.scratch, type);
      return this.nullRenderer;
    }

    const { entering } = this;
    if (entering === null || host === null || type === null) {
      return dom.createRenderer(host, type);
    }

    // The region's own component: the first to be created in its view. Its id
    // is a hash of its definition, so two components never share a key.
    this.entering = null;
    const id = `${type.id}:${entering.key}`;
    const kept = entering.reusable ? (this.store.get(id) ?? null) : null;
    const check = kept !== null && Math.random() < this.checkRate;
    this.entered = {
      id,
      host,
      reused: check ? null : kept,
      expected: check ? kept : null,
    };
    // Asked for either way: it also marks the host for style encapsulation.
    const renderer = dom.createRenderer(host, type);
    return this.entered.reused === null ? renderer : this.nullRenderer;
  }

  /**
   * The shell has been annotated and is about to be serialized: adds the
   * hydration data and the event types of what is reused in it. Returns whether
   * there was any.
   */
  beforeShell(): boolean {
    const views = this.transferState.get(NGH_DATA_KEY, null);
    if (this.reused.length === 0 || views === null) {
      return false;
    }

    this.locate();
    const positions = new Map<string, number>();
    const events: EventTypes = { regular: new Set(), capture: new Set() };
    for (const reused of this.reused) {
      // In the shell, the ids of this pass are the ones the client gets.
      reused.shell = writePart(reused.part, reused.block, {
        number: (entry, key) => {
          let position = positions.get(key);
          if (position === undefined) {
            position = views.push(entry) - 1;
            positions.set(key, position);
          }
          return position;
        },
      });
      addEvents(reused.part, events);
    }
    this.transferState.set(NGH_DATA_KEY, views);
    this.shellEvents.add(events);
    return true;
  }

  shell(document: string): string {
    return this.reused.length === 0
      ? document
      : document.replace(
          this.marked,
          (_match, attributes: string, index: string) =>
            attributes + (this.reused[Number(index)]!.shell ?? '>'),
        );
  }

  block(markup: string, context: ReadyMarkupContext): string {
    return this.reused.length === 0
      ? markup
      : markup.replace(this.marked, (_match, attributes: string, index: string) => {
          const { part, block } = this.reused[Number(index)]!;
          return (
            attributes + writePart(part, block === null ? null : context.blockId(block), context)
          );
        });
  }

  annotated(events: EventTypes, done: boolean): void {
    this.locate();
    for (const { part } of this.reused) {
      addEvents(part, events);
    }
    if (done) {
      // Not before: until then, a part can still be waiting for something.
      for (const rendered of this.rendered) {
        this.keep(rendered);
      }
      this.rendered.clear();
    }
  }

  private keep({ id, key, host, region, expected }: Rendered): void {
    if (!isInDocument(host) || region.key() !== key) {
      // Gone, or on its way to another key.
      return;
    }

    const part = cutPart(host, this.transferState.get(NGH_DATA_KEY, []), (element) =>
      this.partIn(element),
    );
    if (part instanceof NotKept) {
      warnOnce(`${tagOf(host)} is rendered every time: ${part.reason}.`);
      return;
    }
    if (expected === null) {
      this.store.set(id, part);
      return;
    }

    this.store.counts.checked++;
    const found = difference(expected, part);
    if (found !== null) {
      this.store.counts.different++;
      this.store.delete(id);
      console.error(
        `[ssr-cache] ${tagOf(host)} was rendered twice for the key "${key}", and not the same. ` +
          'It shows something its key does not say, so one visitor could be shown what was ' +
          `rendered for another.\n  before: ${found.kept}\n  now:    ${found.fresh}`,
      );
    }
  }

  /** What is reused in an element of the document, or of a copy of it. */
  private partIn(element: Element): KeptPart | null {
    const comment = element.hasAttribute(SKIP_HYDRATION) ? element.firstChild : null;
    const data = comment?.nodeType === 8 ? (comment as Comment).data : '';
    return data.startsWith(this.marker)
      ? this.reused[Number(data.slice(this.marker.length))]!.part
      : null;
  }

  /** Finds the `@defer` block each reused part is in, from the pass that has just run. */
  private locate(): void {
    const blocks = this.transferState.get(NGH_DEFER_KEY, {});
    for (const reused of this.reused) {
      reused.block = enclosingBlock(reused.host, blocks);
    }
  }
}

function isInDocument(node: Node): boolean {
  let root: Node = node;
  while (root.parentNode !== null) {
    root = root.parentNode;
  }
  return root.nodeType === 9;
}

/**
 * The `@defer` block a node is in. A block's anchor comes after its content
 * and says how many nodes before it are the block's: so, the nearest anchor
 * after the node, or after something around it, that reaches back to it.
 */
function enclosingBlock(from: Node, blocks: Record<string, SerializedDeferBlock>): string | null {
  for (let node: Node | null = from; node !== null; node = node.parentNode) {
    let distance = 1;
    for (let next = node.nextSibling; next !== null; next = next.nextSibling) {
      if (next.nodeType === 8) {
        const { data } = next as Comment;
        if (data.startsWith(ANCHOR_PREFIX)) {
          const id = data.slice(ANCHOR_PREFIX.length);
          if (rootNodesOf(blocks[id] ?? {}) >= distance) {
            return id;
          }
          break;
        }
        if (TEXT_MARKERS.has(data)) {
          continue;
        }
      }
      distance++;
    }
  }
  return null;
}
