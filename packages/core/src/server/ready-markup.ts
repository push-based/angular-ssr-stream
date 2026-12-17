import { InjectionToken } from '@angular/core';
import type { SerializedView } from '../angular/hydration-data';

/** The event types a document's listeners need replayed, bubbling and capturing. */
export interface EventTypes {
  regular: Set<string>;
  capture: Set<string>;
}

/** What a block's markup is numbered with: see `ReadyMarkup.block`. */
export interface ReadyMarkupContext {
  /**
   * Adds an entry to the hydration data the markup is sent with and returns
   * its position there, which is what an `ngh` attribute in the markup has to
   * hold. `key` identifies the entry: equal entries get one position.
   */
  number(entry: SerializedView, key: string): number;
  /**
   * Turns the id the last annotation pass gave a `@defer` block into the id
   * the client knows it by.
   */
  blockId(passId: string): string;
}

/**
 * Markup that is already there as text, with hydration data of its own, and
 * goes into the response in place of a marker left in the document: a
 * component an earlier request rendered, for instance.
 */
export interface ReadyMarkup {
  /**
   * Called after every annotation pass that follows the shell's, before
   * anything is read from the document. `events` holds the event types the
   * pass found listeners for; add those of markup that is not in the document.
   * `done` says that nothing is in flight any more: this is the document's
   * last state.
   */
  annotated(events: EventTypes, done: boolean): void;
  /** The serialized shell, with its hydration data already written into it. */
  shell(document: string): string;
  /** The markup of one `@defer` block. */
  block(markup: string, context: ReadyMarkupContext): string;
}

/** Where the application puts its `ReadyMarkup`, before the shell is rendered. */
export interface ReadyMarkupSlot {
  source: ReadyMarkup | null;
}

/**
 * Only the streaming renderer provides this, on the platform. Where it is
 * missing (a buffered render, a fragment, the browser) nothing would put the
 * markup in, so a marker must not be left in the document there.
 */
export const READY_MARKUP = new InjectionToken<ReadyMarkupSlot>('READY_MARKUP');
