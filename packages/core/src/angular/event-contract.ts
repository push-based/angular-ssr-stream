/** Angular's event contract: what queues a page's events until Angular can replay them. */

/** The id Angular looks its event dispatch contract script up by. */
export const EVENT_DISPATCH_CONTRACT_ID = 'ng-event-dispatch-contract';

/**
 * What `ɵJSACTION_EVENT_CONTRACT` holds. `instance` is set once Angular has
 * taken the page's events over from the early contract, and gone again after
 * `cleanUp()`, which cannot be undone.
 */
export interface EventContractDetails {
  instance?: { addEvent(type: string): void };
}
