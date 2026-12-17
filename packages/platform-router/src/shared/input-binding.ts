import type { ComponentRef, InjectionToken, Injector } from '@angular/core';
import { type ActivatedRoute, withComponentInputBinding } from '@angular/router';

/** What Angular's binder reads off an outlet. */
export interface BindableOutlet {
  readonly isActivated: boolean;
  readonly activatedComponentRef: ComponentRef<unknown> | null;
  readonly activatedRoute: ActivatedRoute | null;
}

/**
 * What `withComponentInputBinding()` provides: it sets the routed component's
 * inputs from the query parameters, the route's parameters and its data, and
 * sets them again when one of those changes.
 */
export interface InputBinder {
  /** Angular 21 takes no injector. */
  bindActivatedRouteToOutletComponent(outlet: BindableOutlet, injector: Injector): void;
  unsubscribeFromRouteData(outlet: BindableOutlet): void;
}

/**
 * The token Angular keeps its binder under. It is not exported, so it is read
 * off the providers of the feature; they are not run. Angular 21 lists the
 * binder's class in front of it.
 */
export const INPUT_BINDER = (
  withComponentInputBinding() as unknown as { ɵproviders?: Array<{ provide?: unknown }> }
).ɵproviders?.find((provider) => provider.provide !== undefined)?.provide as
  | InjectionToken<InputBinder>
  | undefined;
