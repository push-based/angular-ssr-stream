import { EVENT_DISPATCH_CONTRACT_ID, type EventTypes } from '@push-based/ngstream-core/server';

/** How the script starts that Angular puts behind its event dispatch contract. */
const BOOTSTRAP_CALL = 'window.__jsaction_bootstrap(';

/**
 * The event types the shell names for event replay. Angular writes them from
 * the listeners it rendered, and a reused part's were not rendered: left out,
 * a click before hydration would be lost, without a message.
 */
export class ShellEventTypes {
  /** Looked up before the render: Angular takes it out of a page that has no listener. */
  private readonly contract: HTMLElement | null;
  private readonly parent: Node | null;
  private readonly next: Node | null;

  constructor(
    private readonly doc: Document,
    private readonly appId: string,
  ) {
    this.contract = doc.getElementById(EVENT_DISPATCH_CONTRACT_ID);
    this.parent = this.contract?.parentNode ?? null;
    this.next = this.contract?.nextSibling ?? null;
  }

  add(events: EventTypes): void {
    const { contract } = this;
    if (contract === null || events.regular.size + events.capture.size === 0) {
      return;
    }
    if (contract.parentNode === null) {
      this.parent?.insertBefore(contract, this.next);
    }

    let script = contract.nextSibling as HTMLScriptElement | null;
    let named: [string[], string[]] = [[], []];
    if (script?.nodeName === 'SCRIPT' && script.textContent?.startsWith(BOOTSTRAP_CALL)) {
      const types = /(\[[^\]]*\]),(\[[^\]]*\])\);?$/.exec(script.textContent);
      if (types !== null) {
        named = [JSON.parse(types[1]!) as string[], JSON.parse(types[2]!) as string[]];
      }
    } else {
      script = this.doc.createElement('script');
      const nonce = contract.getAttribute('nonce');
      if (nonce !== null) {
        script.setAttribute('nonce', nonce);
      }
      contract.parentNode?.insertBefore(script, contract.nextSibling);
    }

    const all = (own: string[], more: Set<string>) =>
      JSON.stringify([...new Set([...own, ...more])]);
    script.textContent =
      `${BOOTSTRAP_CALL}document.body,${JSON.stringify(this.appId)},` +
      `${all(named[0], events.regular)},${all(named[1], events.capture)});`;
  }
}
