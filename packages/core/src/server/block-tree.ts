import { deferBlocksIn } from '../angular/defer-blocks';
import { ANCHOR_PREFIX, type SerializedView } from '../angular/hydration-data';
import {
  ANCHOR,
  type LContainer,
  type LView,
  TNODE_ELEMENT_CONTAINER,
  type TNode,
  TVIEW,
  TVIEW_EMBEDDED,
  type TView,
  viewsIn,
} from '../angular/views';
import { isComment } from './dom';

/** A `@defer` block the last annotation pass gave an id to. */
export interface DeferBlock {
  lContainer: LContainer;
  tNode: TNode;
  anchor: Comment;
  /** The id from the latest pass. Passes number blocks from zero each time. */
  passId: string;
  streamable: boolean;
  children: DeferBlock[];
}

/**
 * Whether a block's root nodes can change in number without invalidating
 * hydration data outside the block.
 *
 * Angular finds nodes by counting. A view records how many root nodes it has,
 * and an `<ng-container>` how many nodes it wraps; both counts include a
 * `@defer` block that sits directly inside. The client already has those
 * counts from the shell, so replacing such a block with a different number of
 * nodes would leave its parent pointing at the wrong ones. A block directly
 * inside an element has no such dependents: the element is one node whatever
 * it contains. Projected blocks are left out as well, because the nodes that
 * follow projected content are addressed by sibling position.
 */
function hasIndependentFootprint(hostLView: LView, tNode: TNode): boolean {
  const parent = tNode.parent;
  if (parent === null) {
    return (hostLView[TVIEW] as TView).type !== TVIEW_EMBEDDED;
  }

  return (parent.type & TNODE_ELEMENT_CONTAINER) === 0 && parent.componentOffset === -1;
}

/**
 * Finds the annotated `@defer` blocks under a view, as a tree. Angular's
 * helper stops at each block it finds, so its views are searched separately.
 * A block without an id — no `hydrate` trigger — is not a boundary, and the
 * blocks inside it are reported in its place.
 */
export function collectBlocks(
  lView: LView,
  viewsById: ReadonlyMap<string, SerializedView>,
): DeferBlock[] {
  const out: DeferBlock[] = [];
  for (const { lContainer, lView: hostLView, tNode } of deferBlocksIn(lView)) {
    const children = viewsIn(lContainer).flatMap((view) => collectBlocks(view, viewsById));

    const anchor = lContainer[ANCHOR] as Node | null;
    const passId =
      anchor != null && isComment(anchor) && anchor.data.startsWith(ANCHOR_PREFIX)
        ? anchor.data.slice(ANCHOR_PREFIX.length)
        : null;

    if (passId === null || !viewsById.has(passId)) {
      out.push(...children);
    } else {
      out.push({
        lContainer,
        tNode,
        anchor: anchor as Comment,
        passId,
        streamable: hasIndependentFootprint(hostLView, tNode),
        children,
      });
    }
  }
  return out;
}

/**
 * The outermost blocks that can be replaced on their own. A block that cannot
 * be gives way to the blocks inside it.
 */
export function replaceable(block: DeferBlock): DeferBlock[] {
  return block.streamable ? [block] : block.children.flatMap(replaceable);
}
