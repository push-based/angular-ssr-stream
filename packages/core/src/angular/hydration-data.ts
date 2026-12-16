/**
 * The hydration data Angular writes on the server and reads in the browser: a
 * list of serialized views and one record per `@defer` block, both in transfer
 * state, and the marks in the markup that refer to them.
 *
 * Nothing here is public in Angular. The shapes are those of
 * `ɵannotateForHydration`.
 */

import { makeStateKey } from '@angular/core';

/** A view as Angular's hydration annotation serializes it. */
export type SerializedView = Record<string, unknown>;

/** A `@defer` block as it appears under `__nghDeferData__`. */
export type SerializedDeferBlock = Record<string, unknown>;

/** Keys Angular itself uses inside a serialized view and in transfer state. */
export const NGH = {
  dataKey: '__nghData__',
  deferKey: '__nghDeferData__',
  containers: 'c',
  rootNodes: 'r',
  blockId: 'di',
  parentBlockId: 'p',
  hydrateTriggers: 't',
  /** `DeferBlockTrigger.Viewport`. */
  viewportTrigger: 2,
} as const;

/** Where the serialized views are in transfer state. */
export const NGH_DATA_KEY = makeStateKey<SerializedView[]>(NGH.dataKey);
/** Where the `@defer` blocks' records are in transfer state, by block id. */
export const NGH_DEFER_KEY = makeStateKey<Record<string, SerializedDeferBlock>>(NGH.deferKey);

/** What the comment behind a `@defer` block's root nodes starts with: `<!--ngh=<id>-->`. */
export const ANCHOR_PREFIX = 'ngh=';
/** On an element in a `@defer` block that has listeners: the block's id. */
export const BLOCK_ATTRIBUTE = 'ngb';
/** On a component's host: the position of its view in the list. */
export const HYDRATION_ATTRIBUTE = 'ngh';
/** Comments that stand for an empty text node, and for the seam between two. */
export const TEXT_MARKERS: ReadonlySet<string> = new Set(['ngetn', 'ngtns']);

/** Adds the view of every `@defer` block in `view`, itself included, to `viewsById`. */
export function indexViews(view: SerializedView, viewsById: Map<string, SerializedView>): void {
  const blockId = view[NGH.blockId];
  if (typeof blockId === 'string') {
    viewsById.set(blockId, view);
  }

  const containers = view[NGH.containers];
  if (containers === null || typeof containers !== 'object') {
    return;
  }
  for (const views of Object.values(containers)) {
    if (Array.isArray(views)) {
      for (const child of views) {
        indexViews(child, viewsById);
      }
    }
  }
}

/** How many root nodes a serialized view has. */
export function rootNodesOf(view: SerializedView): number {
  const count = view[NGH.rootNodes];
  return typeof count === 'number' ? count : 0;
}

/** Whether a block hydrates when it comes into view. */
export function usesViewportTrigger(info: SerializedDeferBlock): boolean {
  const triggers = info[NGH.hydrateTriggers];
  return (
    Array.isArray(triggers) &&
    triggers.some(
      (trigger) => trigger === NGH.viewportTrigger || trigger?.trigger === NGH.viewportTrigger,
    )
  );
}
