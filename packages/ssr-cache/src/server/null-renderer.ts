import type { Renderer2 } from '@angular/core';

/** Elements that belong in `<head>`: what a component may add outside its own markup. */
const HEAD_ELEMENTS = new Set(['link', 'meta', 'script', 'style', 'title', 'base']);

/**
 * Stands where a node would be. Answers what a directive on the server may ask
 * its element directly, without going through the renderer.
 */
export class Nothing {
  readonly isNothing = true;
  /** Kept for an element that may be put into the real document after all. */
  attributes?: Array<[string, string]>;

  constructor(readonly name?: string) {}

  getAttribute(): null {
    return null;
  }
  hasAttribute(): boolean {
    return false;
  }
  setAttribute(): void {}
  removeAttribute(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

export function isNothing(node: unknown): node is Nothing {
  return typeof node === 'object' && node !== null && 'isNothing' in node;
}

const ignore = (): void => {};
const nothing = (): Nothing => new Nothing();

/**
 * A renderer that builds nothing. The component it is given to runs as it
 * always does, and its markup comes from somewhere else.
 *
 * One exception: a component can reach out of its own markup, as
 * `NgOptimizedImage` does with the preload `<link>` it puts into `<head>` for
 * a priority image. A head element appended to a real node is made after all.
 */
export function createNullRenderer(doc: Document): Renderer2 {
  const append = (parent: Node | Nothing, child: Node | Nothing): void => {
    if (isNothing(parent) || !isNothing(child) || child.name === undefined) {
      return;
    }
    const element = doc.createElement(child.name);
    for (const [name, value] of child.attributes ?? []) {
      element.setAttribute(name, value);
    }
    parent.appendChild(element);
  };

  return {
    data: {},
    destroy: ignore,
    destroyNode: null,
    createElement: (name: string) => new Nothing(HEAD_ELEMENTS.has(name) ? name : undefined),
    createComment: nothing,
    createText: nothing,
    appendChild: append,
    insertBefore: append,
    removeChild: ignore,
    selectRootElement: nothing,
    parentNode: () => null,
    nextSibling: () => null,
    setAttribute: (element: Nothing, name: string, value: string) => {
      if (element.name !== undefined) {
        (element.attributes ??= []).push([name, value]);
      }
    },
    removeAttribute: ignore,
    addClass: ignore,
    removeClass: ignore,
    setStyle: ignore,
    removeStyle: ignore,
    setProperty: ignore,
    setValue: ignore,
    listen: () => ignore,
  };
}
