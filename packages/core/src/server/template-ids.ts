/**
 * Template ids that do not depend on what a server process rendered before.
 *
 * Angular names a template for hydration the first time a process serializes
 * it: `t0`, `t1`, … from a counter in the module. The browser learns a
 * template's name from the first response that mentions it, and keeps it for
 * the life of the page. One response always agrees with itself. A page from
 * one process and a fragment from another do not, and the fragment's `@if` and
 * `@for` views then fail to match: an assertion in dev mode, and in production
 * the server's markup for them is thrown away and rendered again.
 *
 * Angular only assigns a name where there is none. So this names every
 * template of the views that are about to be serialized first, from two things
 * that are the same in every process: the id of the component whose template
 * declares it (a hash of the component's definition, which hydration already
 * relies on) and the slot it is declared in, through however many templates it
 * is nested in.
 */

import { type ApplicationRef, ɵCONTAINER_HEADER_OFFSET } from '@angular/core';

// Positions in Angular's internal view arrays. They are private to Angular,
// which is one more reason the version is pinned.
const HOST = 0;
const TVIEW = 1;
const CONTEXT = 8;
const TVIEW_ROOT = 0;
const TVIEW_COMPONENT = 1;

type LView = unknown[];

interface TView {
  type: number;
  data: Array<{ tView?: TView | null } | null | undefined>;
  bindingStartIndex: number;
  ssrId: string | null;
}

interface ComponentDefinition {
  id?: unknown;
  decls?: unknown;
}

const isLView = (value: unknown): value is LView =>
  Array.isArray(value) && typeof value[TVIEW] === 'object' && value[TVIEW] !== null;
const isLContainer = (value: unknown): value is unknown[] =>
  Array.isArray(value) && value[TVIEW] === true;

function definitionOf(lView: LView): ComponentDefinition | null {
  const context = lView[CONTEXT] as { constructor?: { ɵcmp?: ComponentDefinition } } | null;
  return context?.constructor?.ɵcmp ?? null;
}

let warned = false;

/**
 * Names the templates of the application's views. Call it once they are
 * stable, before `ɵannotateForHydration`; calling it again later names what
 * has appeared since.
 *
 * It never fails a render. It reads Angular's private view arrays, and if a
 * release of Angular lays them out some other way, the templates keep the
 * names Angular gives them: the page hydrates as it always did, and what goes
 * by stable names (fragment navigation) finds that they are not there.
 */
export function nameTemplates(appRef: ApplicationRef): void {
  try {
    nameTemplatesOf(appRef);
  } catch (error) {
    if (!warned) {
      warned = true;
      console.warn('[ssr] templates keep the ids Angular gives them', error);
    }
  }
}

function nameTemplatesOf(appRef: ApplicationRef): void {
  const viewRefs = (appRef as unknown as { _views: Array<{ _lView?: unknown }> })._views;
  const seen = new Set<LView>();
  // What one pass over the views did: how many templates it named, and whether
  // it met a view whose own template had no name yet.
  let named = 0;
  let unnamedView = false;
  // Where a view's own slots start: the same in every view, and found from the
  // first component view, whose definition says how many it declares.
  let headerOffset: number | null = null;

  const visitSlot = (value: unknown): void => {
    // A slot holds a node, or a node wrapped in the views and containers anchored on it.
    while (Array.isArray(value)) {
      if (isLContainer(value)) {
        for (let index = ɵCONTAINER_HEADER_OFFSET; index < value.length; index++) {
          visit(value[index]);
        }
      } else if (isLView(value)) {
        visit(value);
      }
      value = value[HOST];
    }
  };

  const visit = (value: unknown): void => {
    if (!isLView(value) || seen.has(value)) {
      return;
    }
    seen.add(value);

    const tView = value[TVIEW] as TView;
    let name: string | null = tView.ssrId;
    if (tView.type === TVIEW_COMPONENT) {
      const definition = definitionOf(value);
      name = typeof definition?.id === 'string' ? definition.id : null;
      if (headerOffset === null && typeof definition?.decls === 'number') {
        headerOffset = tView.bindingStartIndex - definition.decls;
      }
    }

    if (tView.type === TVIEW_ROOT) {
      // A root view has one slot of its own: the component it hosts.
      for (const slot of value) {
        if (isLView(slot)) {
          visit(slot);
        }
      }
      return;
    }
    if (headerOffset === null) {
      // No component view met yet, so no way to tell the slots from the header.
      return;
    }

    if (name === null) {
      unnamedView = true;
    } else {
      for (let index = headerOffset; index < tView.bindingStartIndex; index++) {
        const template = tView.data[index]?.tView;
        if (template !== null && template !== undefined && template.ssrId === null) {
          template.ssrId = `${name}.${index - headerOffset}`;
          named++;
        }
      }
    }
    for (let index = headerOffset; index < tView.bindingStartIndex; index++) {
      visitSlot(value[index]);
    }
  };

  // A template is named when the view that declares it is visited. A view made
  // from it can come first, when it was put somewhere outside the declaring
  // view (a template handed to an outlet elsewhere on the page); the templates
  // inside it then get their names on the next pass. Most pages need one.
  do {
    seen.clear();
    named = 0;
    unnamedView = false;
    for (const viewRef of viewRefs) {
      visit(viewRef._lView);
    }
  } while (unnamedView && named > 0);
}
