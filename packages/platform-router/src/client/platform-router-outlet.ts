import {
  ApplicationRef,
  ChangeDetectorRef,
  type ComponentRef,
  Directive,
  type EnvironmentInjector,
  Injector,
  type OnDestroy,
  type OnInit,
  type Type,
  ViewContainerRef,
  createComponent,
  inject,
} from '@angular/core';
import {
  ActivatedRoute,
  ChildrenOutletContexts,
  type Data,
  PRIMARY_OUTLET,
  type RouterOutletContract,
} from '@angular/router';
import { type AdoptedFragment, PLATFORM_ROUTER } from './platform-router';
import type { FragmentPayload } from '../shared/protocol';

/**
 * The application's root outlet, in place of `<router-outlet />`.
 *
 * It is an outlet of its own, on the contract the router publishes for that,
 * and does what `RouterOutlet` does: the component is created in a view
 * container after this element, with the route's injectors. The one
 * difference is where the component's DOM comes from. When a fragment was
 * fetched for the navigation, its markup is put in the document and the
 * component is created on it, which makes Angular hydrate it: the nodes the
 * server rendered are kept, and listeners and bindings are attached to them.
 *
 * Without a fragment — the page load, a route the router reuses, a server that
 * did not answer — the component is created the way `RouterOutlet` creates it.
 *
 * Outlets inside the routed component stay `<router-outlet />`.
 */
@Directive({ selector: 'platform-router-outlet' })
export class PlatformRouterOutlet implements RouterOutletContract, OnInit, OnDestroy {
  private readonly location = inject(ViewContainerRef);
  private readonly contexts = inject(ChildrenOutletContexts);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly fragments = inject(PLATFORM_ROUTER);
  /** A fragment is what the root outlet shows; an outlet further down never takes one. */
  private readonly isRoot =
    this.contexts === inject(ApplicationRef).injector.get(ChildrenOutletContexts);

  private activated: ComponentRef<unknown> | null = null;
  private route: ActivatedRoute | null = null;

  get isActivated(): boolean {
    return this.activated !== null;
  }

  get component(): object | null {
    return (this.activated?.instance as object | undefined) ?? null;
  }

  get activatedRoute(): ActivatedRoute | null {
    return this.route;
  }

  get activatedRouteData(): Data {
    return this.route?.snapshot.data ?? {};
  }

  ngOnInit(): void {
    this.contexts.onChildOutletCreated(PRIMARY_OUTLET, this);
    // The router may have settled on a route before this outlet existed.
    const context = this.contexts.getContext(PRIMARY_OUTLET);
    if (this.activated !== null || context === null || context.route === null) {
      return;
    }
    if (context.attachRef !== null) {
      this.attach(context.attachRef, context.route);
    } else {
      this.activateWith(context.route, context.injector);
    }
  }

  ngOnDestroy(): void {
    if (this.contexts.getContext(PRIMARY_OUTLET)?.outlet === this) {
      this.contexts.onChildOutletDestroyed(PRIMARY_OUTLET);
    }
  }

  activateWith(activatedRoute: ActivatedRoute, environmentInjector: EnvironmentInjector): void {
    if (this.activated !== null) {
      throw new Error('[platform-router] the outlet is already showing a component');
    }
    const component = activatedRoute.snapshot.component;
    if (component === null) {
      throw new Error('[platform-router] the route to show has no component');
    }

    this.route = activatedRoute;
    // What `RouterOutlet` gives the component it creates.
    const injector = Injector.create({
      providers: [
        { provide: ActivatedRoute, useValue: activatedRoute },
        {
          provide: ChildrenOutletContexts,
          useValue: this.contexts.getOrCreateContext(PRIMARY_OUTLET).children,
        },
      ],
      parent: this.location.injector,
    });

    const fragment = this.isRoot ? this.fragments.take() : null;
    this.activated =
      (fragment === null
        ? null
        : this.hydrate(fragment, component, injector, environmentInjector)) ??
      this.location.createComponent(component, {
        index: this.location.length,
        injector,
        environmentInjector,
      });
    this.changeDetector.markForCheck();
  }

  deactivate(): void {
    const activated = this.activated;
    if (activated === null) {
      return;
    }

    this.activated = null;
    this.route = null;
    activated.destroy();
  }

  detach(): ComponentRef<unknown> {
    const activated = this.activated;
    if (activated === null) {
      throw new Error('[platform-router] the outlet is showing no component to detach');
    }

    this.location.detach();
    this.activated = null;
    this.route = null;
    return activated;
  }

  attach(ref: ComponentRef<unknown>, activatedRoute: ActivatedRoute): void {
    this.activated = ref;
    this.route = activatedRoute;
    this.location.insert(ref.hostView);
  }

  /**
   * Creates the component on the fragment's markup. Returns null when that is
   * not possible, and leaves the document as it was.
   */
  private hydrate(
    payload: FragmentPayload,
    component: Type<unknown>,
    elementInjector: Injector,
    environmentInjector: EnvironmentInjector,
  ): ComponentRef<unknown> | null {
    let fragment: AdoptedFragment | null = null;
    try {
      fragment = this.fragments.adopt(payload, component);
    } catch (error) {
      // A Trusted Types policy that refuses the markup, for one.
      console.error(
        '[platform-router] the fragment could not be taken in, rendering the route',
        error,
      );
    }
    if (fragment === null) {
      return null;
    }

    // Where the view container puts a view: after this element, in front of
    // the container's anchor. Angular only hydrates an element that is in the
    // document.
    (this.location.element.nativeElement as ChildNode).after(fragment.host);
    let created: ComponentRef<unknown> | null = null;
    try {
      created = createComponent(component, {
        hostElement: fragment.host,
        environmentInjector,
        elementInjector,
      });
      this.location.insert(created.hostView);
    } catch (error) {
      console.error(
        '[platform-router] the fragment could not be hydrated, rendering the route',
        error,
      );
      created?.destroy();
      created = null;
      fragment.host.remove();
    }

    fragment.settle(created !== null);
    return created;
  }
}
