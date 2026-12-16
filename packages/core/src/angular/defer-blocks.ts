/** Angular's own helpers for `@defer` blocks, which it exports but does not type. */

import {
  ɵDeferBlockState,
  ɵgetDeferBlocks,
  ɵrenderDeferBlockState,
  ɵtriggerResourceLoading,
} from '@angular/core';
import { type LContainer, type LView, type TNode, viewsIn } from './views';

/** A `@defer` block as Angular's own helper reports it. */
export interface DeferBlockDetails {
  lContainer: LContainer;
  /** The view that declares the block. */
  lView: LView;
  tNode: TNode;
  tDetails: { hydrateTriggers: Map<number, unknown> | null };
}

/** The outermost `@defer` blocks under a view: the search stops at each one it finds. */
export function deferBlocksIn(lView: LView): DeferBlockDetails[] {
  const found: DeferBlockDetails[] = [];
  (ɵgetDeferBlocks as (lView: LView, blocks: unknown[]) => void)(lView, found);
  return found;
}

/** Every `@defer` block under a view, outermost first. */
export function allDeferBlocksIn(lView: LView): DeferBlockDetails[] {
  return deferBlocksIn(lView).flatMap((block) => [
    block,
    ...viewsIn(block.lContainer).flatMap(allDeferBlocksIn),
  ]);
}

/** Loads what a block depends on, then renders its content. Change detection is up to the caller. */
export async function renderDeferBlock(block: DeferBlockDetails): Promise<void> {
  await (ɵtriggerResourceLoading as (...args: unknown[]) => Promise<unknown>)(
    block.tDetails,
    block.lView,
    block.tNode,
  );
  (ɵrenderDeferBlockState as (...args: unknown[]) => void)(
    ɵDeferBlockState.Complete,
    block.tNode,
    block.lContainer,
  );
}
