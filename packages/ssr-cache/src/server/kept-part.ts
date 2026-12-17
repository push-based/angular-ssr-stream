import { isCaptureEventType } from '@angular/core/primitives/event-dispatch';
import {
  ANCHOR_PREFIX,
  BLOCK_ATTRIBUTE,
  type EventTypes,
  HYDRATION_ATTRIBUTE,
  NGH,
  type ReadyMarkupContext,
  type SerializedView,
} from '@push-based/ngstream-core/server';

/**
 * On a reused component's host: Angular does not look for nodes that were never
 * built. In lower case, as it is serialized.
 */
export const SKIP_HYDRATION = 'ngskiphydration';

/** Where the attribute goes that names the `@defer` block around the part. */
const AROUND = null;

/**
 * A component as it is kept: the markup inside its host and the hydration data
 * that goes with it, without anything a response numbers for itself. Two
 * renders of the same thing are equal in this form.
 */
export interface KeptPart {
  /** The markup, cut wherever a response puts something in: text, or the position of an entry. */
  pieces: ReadonlyArray<string | number | typeof AROUND>;
  /** What the `ngh` attributes point at. The first is the host's own view. */
  entries: ReadonlyArray<{ json: string; value: SerializedView }>;
  /** The event types its elements listen for, for event replay. */
  events: { regular: readonly string[]; capture: readonly string[] };
}

/** Why a component was not kept. */
export class NotKept {
  constructor(readonly reason: string) {}
}

/**
 * Cuts a component out of the document, which an annotation pass has just run
 * over. The document stays as it is.
 *
 * `views` is the list the pass wrote. `keptIn` answers for an element whether
 * it is a kept part itself, which has no nodes in the document: it goes into
 * this one as it was kept.
 */
export function cutPart(
  host: Element,
  views: readonly SerializedView[],
  keptIn: (element: Element) => KeptPart | null,
): KeptPart | NotKept {
  const own = host.getAttribute(HYDRATION_ATTRIBUTE);
  if (own === null || !/^\d+$/.test(own)) {
    return new NotKept('Angular does not hydrate it (ngSkipHydration, or hydration is off)');
  }

  // Stands for what is cut out until the copy is text. New each time, so that
  // no text on the page can pass for one.
  const hole = `ssrc-${Math.random().toString(36).slice(2)}-`;
  const around = `${hole}b;`;

  const entries: Array<{ json: string; value: SerializedView }> = [];
  const byJson = new Map<string, number>();
  const add = (json: string, value: SerializedView): number => {
    let position = byJson.get(json);
    if (position === undefined) {
      position = entries.push({ json, value }) - 1;
      byJson.set(json, position);
    }
    return position;
  };
  const localIndex = (index: string): number => {
    const value = views[Number(index)]!;
    return add(JSON.stringify(value), value);
  };

  const events: EventTypes = { regular: new Set(), capture: new Set() };
  const nested: KeptPart[] = [];
  let refused: NotKept | null = null;

  const visit = (parent: Node): void => {
    for (let node = parent.firstChild; node !== null; node = node.nextSibling) {
      if (node.nodeType === 8) {
        if ((node as Comment).data.startsWith(ANCHOR_PREFIX)) {
          refused = new NotKept(
            'there is a @defer block with a hydrate trigger in it, which has a life of its own',
          );
        }
        continue;
      }
      if (node.nodeType !== 1) {
        continue;
      }

      const element = node as Element;
      const part = keptIn(element);
      if (part !== null) {
        const positions = part.entries.map(({ json, value }) => add(json, value));
        element.removeAttribute(SKIP_HYDRATION);
        element.setAttribute(HYDRATION_ATTRIBUTE, `${hole}${positions[0]};`);
        element.textContent = '';
        element.appendChild(element.ownerDocument.createComment(`${hole}p${nested.length};`));
        nested.push({
          ...part,
          pieces: part.pieces.map((piece) =>
            typeof piece === 'number' ? positions[piece]! : piece,
          ),
        });
        addEvents(part, events);
      }

      const hydration = element.getAttribute(HYDRATION_ATTRIBUTE);
      if (part === null && hydration !== null) {
        // `a|b` when the host is also a view container.
        const local = hydration
          .split('|')
          .map((index) => (index === '' ? index : `${hole}${localIndex(index)};`));
        element.setAttribute(HYDRATION_ATTRIBUTE, local.join('|'));
      }
      const actions = element.getAttribute('jsaction');
      if (actions !== null) {
        for (const action of actions.split(';')) {
          const type = action.split(':')[0]!;
          if (type !== '') {
            (isCaptureEventType(type) ? events.capture : events.regular).add(type);
          }
        }
        // Angular names the block only when there is one, and the next place
        // this is used in may be in a block though this one is not. Put last,
        // so that both come out the same.
        element.removeAttribute(BLOCK_ATTRIBUTE);
        element.setAttribute(BLOCK_ATTRIBUTE, around);
      }
      if (part === null) {
        visit(element);
      }
    }
  };

  // The host's own view is the first entry.
  localIndex(own);
  const copy = host.cloneNode(true) as Element;
  visit(copy);
  if (refused === null && entries.some(({ json }) => json.includes(`"${NGH.blockId}":`))) {
    refused = new NotKept('there is a @defer block with a hydrate trigger in it');
  }
  if (refused !== null) {
    return refused;
  }

  const cuts = new RegExp(`( ${BLOCK_ATTRIBUTE}="${around}"|<!--${hole}p\\d+;-->|${hole}\\d+;)`);
  const pieces = copy.innerHTML.split(cuts).flatMap((text, i): KeptPart['pieces'] => {
    if (i % 2 === 0) {
      return text === '' ? [] : [text];
    }
    if (text.startsWith(' ')) {
      return [AROUND];
    }
    if (text.startsWith('<')) {
      return nested[Number(text.slice(`<!--${hole}p`.length, -';-->'.length))]!.pieces;
    }
    return [Number(text.slice(hole.length, -1))];
  });

  return {
    pieces,
    entries,
    events: { regular: [...events.regular].sort(), capture: [...events.capture].sort() },
  };
}

/**
 * What goes behind the host's other attributes: its `ngh`, the end of its tag
 * and everything in it. `block` is the `@defer` block the host is in, as the
 * client knows it.
 */
export function writePart(
  part: KeptPart,
  block: string | null,
  context: Pick<ReadyMarkupContext, 'number'>,
): string {
  const numbers = part.entries.map(({ value, json }) => context.number(value, json));
  let html = ` ${HYDRATION_ATTRIBUTE}="${numbers[0]}">`;
  for (const piece of part.pieces) {
    if (typeof piece === 'string') {
      html += piece;
    } else if (piece === AROUND) {
      html += block === null ? '' : ` ${BLOCK_ATTRIBUTE}="${block}"`;
    } else {
      html += numbers[piece];
    }
  }
  return html;
}

export function addEvents(part: KeptPart, events: EventTypes): void {
  for (const type of part.events.regular) {
    events.regular.add(type);
  }
  for (const type of part.events.capture) {
    events.capture.add(type);
  }
}

/** Where two renders of a part first differ, with some of what is around it. Null when they are equal. */
export function difference(
  kept: KeptPart,
  fresh: KeptPart,
): { kept: string; fresh: string } | null {
  for (const form of [markupOf, dataOf]) {
    const [a, b] = [form(kept), form(fresh)];
    if (a !== b) {
      let at = 0;
      while (a[at] === b[at]) {
        at++;
      }
      const from = Math.max(0, at - 60);
      return { kept: a.slice(from, at + 60), fresh: b.slice(from, at + 60) };
    }
  }
  return null;
}

function markupOf({ pieces }: KeptPart): string {
  return pieces.map((piece) => (typeof piece === 'number' ? `#${piece}` : (piece ?? ''))).join('');
}

function dataOf({ entries, events }: KeptPart): string {
  return JSON.stringify([entries.map(({ json }) => json), events]);
}
