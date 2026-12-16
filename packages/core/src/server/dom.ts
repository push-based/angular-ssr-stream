import { TEXT_MARKERS } from '../angular/hydration-data';

/**
 * The `count` root nodes in front of a block's anchor, in document order.
 * Text markers sit after the node they describe and are not root nodes
 * themselves, so they are collected without being counted.
 */
export function rootNodesBefore(anchor: Node, count: number): Node[] {
  const nodes: Node[] = [];
  let node = anchor.previousSibling;
  while (count > 0 && node !== null) {
    if (!(isComment(node) && TEXT_MARKERS.has(node.data))) {
      count--;
    }
    nodes.unshift(node);
    node = node.previousSibling;
  }

  if (count > 0) {
    throw new Error('A @defer block has fewer root nodes than its hydration data says');
  }

  return nodes;
}

export function walk(node: Node, visit: (node: Node) => void): void {
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    visit(child);
    walk(child, visit);
  }
}

export function isComment(node: Node): node is Comment {
  return node.nodeType === 8;
}

export function isElement(node: Node): node is Element {
  return node.nodeType === 1;
}
