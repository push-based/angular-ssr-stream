// Compares two responses for the same page as a browser would take them:
// every `ngh` attribute is replaced by the hydration entry it points at, so
// that only the numbering can differ.
//
//   node canonical.mjs a.html b.html
//
// The two have to come from servers that were asked for the same pages in the
// same order: template ids are numbered per process, as each is first rendered.
//
// For a response whose blocks all arrived in the shell. A block that arrived
// as a chunk numbers its entries within the chunk, which this does not read.
import { readFileSync } from 'node:fs';

/**
 * `@defer` blocks renamed in the order the document mentions them. A stored
 * route's blocks have ids of their own (`dc0`), a rendered one's are counted
 * (`d1`).
 */
function renameBlocks(html) {
  const names = new Map();
  for (const [, id] of html.matchAll(/<!--ngh=(dc?\d+)-->/g)) {
    if (!names.has(id)) {
      names.set(id, `B${names.size}`);
    }
  }
  const name = (id) => names.get(id) ?? id;
  return html
    .replace(/<!--ngh=(dc?\d+)-->/g, (_all, id) => `<!--ngh=${name(id)}-->`)
    .replace(/ ngb="(dc?\d+)"/g, (_all, id) => ` ngb="${name(id)}"`)
    .replace(/"(di|p)":"(dc?\d+)"/g, (_all, key, id) => `"${key}":"${name(id)}"`)
    .replace(/"(dc?\d+)":\{/g, (_all, id) => `"${name(id)}":{`);
}

const sorted = (object) =>
  Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : 1)));

function canonical(file) {
  const html = renameBlocks(readFileSync(file, 'utf8'));
  const match = /<script id="ng-state" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  const state = JSON.parse(match[1]);
  const views = state.__nghData__;
  delete state.__nghData__;
  if (state.__nghDeferData__ !== undefined) {
    state.__nghDeferData__ = sorted(state.__nghDeferData__);
  }
  const unfold = (value) => {
    if (Array.isArray(value)) {
      return value.flatMap((entry) => {
        if (entry !== null && typeof entry === 'object' && 'x' in entry) {
          const { x, ...rest } = entry;
          return Array.from({ length: x }, () => unfold(rest));
        }
        return [unfold(entry)];
      });
    }
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, unfold(entry)]));
    }
    return value;
  };
  return (
    html
      .replace(match[0], `<script id="ng-state">${JSON.stringify(state)}</script>`)
      .replace(/ ngh="([^"]*)"/g, (_all, value) => {
        const entries = value
          .split('|')
          .map((part) => (part === '' ? '' : JSON.stringify(unfold(views[Number(part)]))));
        return ` ngh=${entries.join('|')}`;
      })
      // A preload link that a stored region's `NgOptimizedImage` put in <head>
      // has no style scoping attribute: the renderer that adds it built nothing.
      .replace(/<link _ngcontent-[\w-]+=""/g, '<link')
      // The runtime is told how many entries the shell has. A stored region's
      // entries are added without looking for equal ones, so the count differs.
      .replace(/("n":)\d+/, '$1N')
  );
}

const [a, b] = process.argv.slice(2).map(canonical);
if (a === b) {
  console.log('the same, canonically');
} else {
  let at = 0;
  while (at < a.length && a[at] === b[at]) {
    at++;
  }
  console.log(`different at ${at} (lengths ${a.length} and ${b.length}):`);
  console.log(`  ${JSON.stringify(a.slice(Math.max(0, at - 120), at + 200))}`);
  console.log(`  ${JSON.stringify(b.slice(Math.max(0, at - 120), at + 200))}`);
  process.exitCode = 1;
}
