/**
 * Where things are in Angular's internal view arrays, and what their flags
 * mean. All of it is private to Angular, which is one more reason the version
 * is pinned: when Angular moves a slot, this is the file to change.
 */

import { type ApplicationRef, ɵCONTAINER_HEADER_OFFSET } from '@angular/core';

/** A view: a header, then one slot per node its template declares. */
export type LView = unknown[];
/** A view container: a header, then the views in it. */
export type LContainer = unknown[];

// In both: the host node, or what wraps it.
export const HOST = 0;
// In an `LView`: its `TView`. An `LContainer` has `true` there.
export const TVIEW = 1;
/** In an `LContainer`: the views the server rendered and the browser has not hydrated yet. */
export const DEHYDRATED_VIEWS = 6;
/** In an `LContainer`: its anchor comment. */
export const ANCHOR = 7;
/** In an `LView`: the component instance, or an embedded view's context. */
export const CONTEXT = 8;

// `TView.type`.
export const TVIEW_ROOT = 0;
export const TVIEW_COMPONENT = 1;
export const TVIEW_EMBEDDED = 2;

/** The flag in `TNode.type` for an `<ng-container>`. */
export const TNODE_ELEMENT_CONTAINER = 8;

/** What every view made from one template shares. */
export interface TView {
  type: number;
  data: Array<{ tView?: TView | null } | null | undefined>;
  bindingStartIndex: number;
  ssrId: string | null;
}

/** A node as its template declares it. */
export interface TNode {
  type: number;
  parent: TNode | null;
  componentOffset: number;
}

export function isLView(value: unknown): value is LView {
  return Array.isArray(value) && typeof value[TVIEW] === 'object' && value[TVIEW] !== null;
}

export function isLContainer(value: unknown): value is LContainer {
  return Array.isArray(value) && value[TVIEW] === true;
}

/** The views attached to the application: its root components', usually one. */
export function rootViews(appRef: ApplicationRef): LView[] {
  const viewRefs = (appRef as unknown as { _views: Array<{ _lView?: unknown }> })._views;
  return viewRefs.map((viewRef) => viewRef._lView).filter((lView) => Array.isArray(lView));
}

/** The views in a container, in order. */
export function viewsIn(lContainer: LContainer): LView[] {
  return lContainer.slice(ɵCONTAINER_HEADER_OFFSET) as LView[];
}
