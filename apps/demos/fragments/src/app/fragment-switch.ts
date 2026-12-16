import { Service, inject, signal } from '@angular/core';
import { type FragmentLoader, fetchFragment } from '@push-based/angular-ssr-stream-fragments';

/**
 * The demo's switch: with fragments off, the browser renders every page
 * itself, the way an Angular app does without them. Flip it and repeat a
 * navigation to compare.
 */
@Service()
export class FragmentSwitch {
  readonly on = signal(true);
}

/** `FRAGMENT_LOADER` for the demo: the library's own, behind the switch. */
export function switchedFragmentLoader(): FragmentLoader {
  const fragments = inject(FragmentSwitch);
  return async (url, signal) => (fragments.on() ? fetchFragment(url, signal) : null);
}
