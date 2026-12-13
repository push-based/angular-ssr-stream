// Template ids that do not depend on what a server process rendered before.
//
// Angular names a template for hydration the first time a process serializes
// it: `t0`, `t1`, ... from a counter in the module (`getSsrId`, core.mjs). The
// browser learns a template's name from the first response that mentions it
// and keeps it. One response is always consistent. A page from one process and
// a fragment from another are not, and the fragment's views then fail to match.
//
// Angular only assigns a name where there is none. So this walks the views
// that are about to be serialized and names every template first, from things
// that are the same in every process: the id of the component whose template
// declares it (a hash of the component's definition) and the slot it is
// declared in, through however many templates it is nested in.
//
// Positions in Angular's internal arrays, for 22.3.0-rc.0.
const HOST = 0;
const TVIEW = 1;
const CONTEXT = 8;
const HEADER_OFFSET = 28;
const CONTAINER_HEADER_OFFSET = 10;
const TVIEW_ROOT = 0;
const TVIEW_COMPONENT = 1;

const isLView = (value) => Array.isArray(value) && typeof value[TVIEW] === 'object';
const isLContainer = (value) => Array.isArray(value) && value[TVIEW] === true;

function visit(lView, seen) {
  if (seen.has(lView)) {
    return;
  }
  seen.add(lView);
  const tView = lView[TVIEW];
  if (tView.type === TVIEW_ROOT) {
    visitSlot(lView[HEADER_OFFSET], seen);
    return;
  }
  const name = tView.type === TVIEW_COMPONENT ? lView[CONTEXT].constructor.ɵcmp.id : tView.ssrId;
  for (let index = HEADER_OFFSET; index < tView.bindingStartIndex; index++) {
    const template = tView.data[index]?.tView;
    if (template !== null && template !== undefined && name !== null) {
      template.ssrId = `${name}.${index - HEADER_OFFSET}`;
    }
  }
  for (let index = HEADER_OFFSET; index < tView.bindingStartIndex; index++) {
    visitSlot(lView[index], seen);
  }
}

/** A slot holds a node, or a node wrapped in the views and containers anchored on it. */
function visitSlot(value, seen) {
  while (Array.isArray(value)) {
    if (isLContainer(value)) {
      for (let index = CONTAINER_HEADER_OFFSET; index < value.length; index++) {
        visit(value[index], seen);
      }
    } else if (isLView(value)) {
      visit(value, seen);
    }
    value = value[HOST];
  }
}

/** Call with the application once it is stable, before it is annotated. */
export function nameTemplates(viewRefs) {
  const seen = new Set();
  for (const viewRef of viewRefs) {
    if (Array.isArray(viewRef._lView)) {
      visit(viewRef._lView, seen);
    }
  }
}
