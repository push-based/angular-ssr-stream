import { type FragmentPayload, NGH } from '../shared/protocol';
import type { FragmentLoader } from './platform-router';

type SerializedView = Record<string, unknown>;
type SerializedDeferBlock = Record<string, unknown>;

/** The outlet's element, after which the router puts the page. */
const OUTLET = 'platform-router-outlet';
/** A `@defer` block's anchor comment: `<!--ngh=d3-->`. */
const BLOCK_ANCHOR = /^\s*ngh=(d\d+)\s*$/;
/** Angular's server renderer marks the stylesheets it adds for components with this attribute. */
const COMPONENT_STYLES = 'style[ng-app-id], link[rel="stylesheet"][ng-app-id]';
/** The scripts a page starts the app with. */
const ENTRY_SCRIPTS = 'script[type="module"][src]';
/** Where Angular writes the transfer state: `<script id="ng-state">`, or the app's id in place of `ng`. */
const STATE_SCRIPT = 'script[type="application/json"][id$="-state"]';

/**
 * How long `fetchFragmentFromPage` waits for the page, in milliseconds. The
 * router holds the navigation while it does; past this, the route is rendered
 * here.
 */
const FETCH_TIMEOUT = 10_000;

/**
 * Takes a page's fragment from the page itself: fetches the document at the
 * page's URL, and cuts out what its root outlet shows. For `FRAGMENT_LOADER`,
 * in an app whose pages are prerendered: their HTML is there as files, and no
 * server has to render anything for a click.
 *
 * ```ts
 * { provide: FRAGMENT_LOADER, useValue: fetchFragmentFromPage }
 * ```
 *
 * Resolves with null, and the browser renders the page, when the answer is not
 * a page the server rendered: a `404`, or the app's empty shell, which a
 * static host sends for a route that was not prerendered.
 */
export const fetchFragmentFromPage: FragmentLoader = async (url, signal) => {
  const response = await fetch(url, {
    headers: { accept: 'text/html' },
    signal: withTimeout(signal, FETCH_TIMEOUT),
  });
  if (response.status !== 200 || !(response.headers.get('content-type') ?? '').includes('html')) {
    return null;
  }
  return fragmentOfPage(await response.text(), url);
};

/** `signal`, aborting after `ms` as well, where the browser can combine the two. */
function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal | undefined {
  if (typeof AbortSignal.timeout !== 'function') {
    return signal;
  }
  const timeout = AbortSignal.timeout(ms);
  if (signal === undefined) {
    return timeout;
  }
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : signal;
}

/**
 * Cuts the fragment for `url` out of the page's document, as the server sent
 * it: the element after `<platform-router-outlet>`, with the part of the
 * page's hydration data it refers to, the page's transfer state, and the
 * components' stylesheets. Null when the document holds no page a server
 * rendered.
 *
 * What it returns is what `renderFragment()` would have, apart from `build`: a
 * page carries no id of the build it is from. What tells a page of another
 * build apart is the scripts it loads: see `fromAnotherBuild`.
 */
export function fragmentOfPage(html: string, url: string): FragmentPayload | null {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const host = page.querySelector(OUTLET)?.nextElementSibling ?? null;
  // Without `ngh`, nothing was rendered into it on a server: the app's shell.
  if (host === null || !host.hasAttribute(NGH.attribute) || fromAnotherBuild(page)) {
    return null;
  }
  let state: Record<string, unknown>;
  try {
    state = JSON.parse(page.querySelector(STATE_SCRIPT)?.textContent ?? '') as Record<
      string,
      unknown
    >;
  } catch {
    return null;
  }
  const views = state === null || typeof state !== 'object' ? null : state[NGH.dataKey];
  if (!Array.isArray(views)) {
    return null;
  }

  // The `ngh` attributes are positions in the page's list. A fragment's count
  // from zero, in a list that holds its own views and no others.
  const elements = [host, ...Array.from(host.querySelectorAll(`[${NGH.attribute}]`))];
  const places = new Map<number, number>();
  const own: SerializedView[] = [];
  for (const element of elements) {
    const positions = element.getAttribute(NGH.attribute) ?? '';
    element.setAttribute(
      NGH.attribute,
      positions
        .split('|')
        .map((part) => {
          if (part === '') {
            return part;
          }
          const position = Number(part);
          let place = places.get(position);
          if (place === undefined) {
            place = own.length;
            places.set(position, place);
            own.push(views[position] as SerializedView);
          }
          return String(place);
        })
        .join('|'),
    );
  }

  // The `@defer` blocks in it, and the blocks those are in.
  const blocks = (state[NGH.deferKey] ?? {}) as Record<string, SerializedDeferBlock>;
  const ownBlocks: Record<string, SerializedDeferBlock> = {};
  const keep = (id: string | null | undefined): void => {
    for (let next = id; typeof next === 'string' && !(next in ownBlocks);) {
      const block = blocks[next];
      if (block === undefined) {
        return;
      }
      ownBlocks[next] = block;
      next = block[NGH.parentBlockId] as string | undefined;
    }
  };
  const events = new Set<string>();
  const walker = page.createTreeWalker(host, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_COMMENT);
  for (let node: Node | null = host; node !== null; node = walker.nextNode()) {
    if (node.nodeType === Node.COMMENT_NODE) {
      keep(BLOCK_ANCHOR.exec((node as Comment).data)?.[1]);
      continue;
    }
    const element = node as Element;
    keep(element.getAttribute(NGH.blockAttribute));
    // Event replay's mark: `click:;keydown:;`.
    for (const listener of (element.getAttribute('jsaction') ?? '').split(';')) {
      const type = listener.split(':', 1)[0]?.trim();
      if (type !== undefined && type !== '') {
        events.add(type);
      }
    }
  }

  return {
    url,
    markup: host.outerHTML,
    state: { ...state, [NGH.dataKey]: own, [NGH.deferKey]: ownBlocks },
    events: [...events],
    styles: Array.from(page.head.querySelectorAll(COMPONENT_STYLES), (style) => style.outerHTML),
  };
}

/**
 * Whether `page` is of another build than the document it is cut for: a tab
 * that was open before a deployment runs the old components, and the new
 * build's HTML is not theirs to hydrate.
 *
 * A build names its script files by their content, so two builds share none of
 * the scripts a page starts with. Where the files are not named that way, as
 * in a dev server, both have the same and nothing is told apart.
 */
function fromAnotherBuild(page: Document): boolean {
  const scripts = (of: Document): Set<string> =>
    new Set(
      Array.from(of.querySelectorAll(ENTRY_SCRIPTS), (script) => script.getAttribute('src') ?? ''),
    );
  const theirs = scripts(page);
  const ours = scripts(document);
  return theirs.size > 0 && ours.size > 0 && ![...theirs].some((script) => ours.has(script));
}
