export interface OpenBodyDocument {
  shell: string;
  tail: string;
}

/**
 * Splits the serialized document at the closing `</body>`, so the first flush
 * can leave the body open for chunks to be appended into.
 *
 * The tag is found in the document itself, case-insensitively, and not by an
 * index into `document.toLowerCase()`: lowercasing can change a string's
 * length (`İ`, U+0130, becomes two code units), and an index from the
 * lowercased copy would then cut the original in the wrong place.
 */
export function splitOpenBodyDocument(document: string): OpenBodyDocument {
  let terminalBodyIndex = -1;
  for (const match of document.matchAll(/<\/body>/gi)) {
    terminalBodyIndex = match.index;
  }

  if (terminalBodyIndex === -1) {
    throw new Error('Rendered document is missing a terminal </body></html> tail');
  }

  const tail = document.slice(terminalBodyIndex);
  if (!/^<\/body>\s*<\/html>\s*$/i.test(tail)) {
    throw new Error('Rendered document has a malformed terminal </body></html> tail');
  }

  return { shell: document.slice(0, terminalBodyIndex), tail };
}

/**
 * Removes the application's module scripts from the document and returns them
 * as markup for the end of the shell, marked `async`.
 *
 * A module script is deferred by default: it does not run until the parser
 * has finished, and here the parser does not finish until the last chunk has
 * arrived. `async` makes it run as soon as it has loaded instead. Moving it
 * to the end of the shell is what guarantees `<app-root>` and transfer state
 * have been parsed by then — an async script in `<head>` could run first.
 */
export function takeEntryScripts(document: Document): string {
  let markup = '';
  for (const script of Array.from(document.querySelectorAll('script[type="module"]'))) {
    script.setAttribute('async', '');
    markup += script.outerHTML;
    script.remove();
  }

  return markup;
}
