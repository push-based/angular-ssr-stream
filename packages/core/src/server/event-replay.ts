import { EVENT_DISPATCH_CONTRACT_ID } from '../angular/event-contract';

/**
 * `document` with the event dispatch contract in a script right after
 * `<body>`, where the Angular CLI puts it, so it runs before anything a user
 * could click exists. Unchanged without a contract, without a `<body>` tag, or
 * when the template has the script already.
 */
export function withEventDispatchContract(document: string, contract: string | undefined): string {
  if (!contract || document.includes(`id="${EVENT_DISPATCH_CONTRACT_ID}"`)) {
    return document;
  }

  // Looked for after `</head>`, so `<body` in a head script's text isn't taken for the tag.
  const from = Math.max(0, document.search(/<\/head\s*>/i));
  const match = /<body\b[^>]*>/i.exec(document.slice(from));
  if (match === null) {
    return document;
  }

  const at = from + match.index + match[0].length;
  return (
    document.slice(0, at) +
    `<script type="text/javascript" id="${EVENT_DISPATCH_CONTRACT_ID}">${contract}</script>` +
    document.slice(at)
  );
}

let warnedAboutEventReplay = false;

/**
 * `withEventReplay()` marks the page's listeners with `jsaction`, but only
 * queues early clicks if the template carried the event dispatch contract.
 * Angular says nothing when it didn't, so say it here, once. Asked again after
 * every flush: a block can bring the page's first listener.
 */
export function warnIfEventReplayIsLost(document: Document, templateHasContract: boolean): void {
  if (
    warnedAboutEventReplay ||
    templateHasContract ||
    document.querySelector('[jsaction]') === null
  ) {
    return;
  }

  warnedAboutEventReplay = true;
  console.warn(
    '[ssr] withEventReplay() is on, but the template has no event dispatch contract, so ' +
      'clicks made before hydration are lost. Pass `eventDispatchContract` (the contents of ' +
      "'@angular/core/event-dispatch-contract.min.js') to the handler.",
  );
}
