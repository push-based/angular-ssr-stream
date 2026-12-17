/** What a template makes, read from what Angular keeps about it once it has made a view. */

import type { TemplateRef } from '@angular/core';

interface TemplateNode {
  next: unknown;
  child: unknown;
  componentOffset: number;
}

/**
 * Whether a template is exactly one component, with nothing passed into it as
 * content. Null until a view has been made from the template: Angular only
 * learns what is in one by running it.
 */
export function isOneComponent(template: TemplateRef<unknown>): boolean | null {
  const { _declarationTContainer: container } = template as unknown as {
    _declarationTContainer?: { tView?: { firstChild?: TemplateNode | null } | null };
  };
  const node = container?.tView?.firstChild;
  if (node === null || node === undefined) {
    return null;
  }
  return node.next === null && node.child === null && node.componentOffset > -1;
}
