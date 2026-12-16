import { ɵREQUESTS_CONTRIBUTE_TO_STABILITY } from '@angular/common/http';
import {
  type EnvironmentProviders,
  type Provider,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
  ɵDEFER_BLOCK_CONFIG,
  ɵDEHYDRATED_BLOCK_REGISTRY,
  ɵDeferBlockBehavior,
  ɵIS_INCREMENTAL_HYDRATION_ENABLED,
} from '@angular/core';
import { findRegistryFactory } from '../angular/block-registry';
import { FOLLOWED_PENDING_TASKS } from '../shared/followed-pending-tasks';
import { SERVER_REQUEST_TRACKER } from '../shared/server-request-tracker';
import { STREAM_HYDRATION_CLIENT } from './stream-hydration-client';

/**
 * What a streamed render needs from the application's own injector. The
 * streaming renderer provides `SERVER_REQUEST_TRACKER` on the platform, so
 * these only change anything there; everywhere else, including a buffered
 * render on the server, they give what would be there without them.
 */
const STREAMED_RENDER_PROVIDERS: Provider[] = [
  // HTTP leaves `whenStable()` to the tracker, so the shell doesn't wait for data.
  // On a streamed page in the browser it leaves it to the interceptor, which
  // only counts a request once it is let through: see `countRequests`.
  {
    provide: ɵREQUESTS_CONTRIBUTE_TO_STABILITY,
    useFactory: () =>
      inject(SERVER_REQUEST_TRACKER, { optional: true }) === null &&
      (inject(ɵREQUESTS_CONTRIBUTE_TO_STABILITY, { skipSelf: true, optional: true }) ?? true) &&
      !inject(STREAM_HYDRATION_CLIENT).countRequests(),
  },
  // So do pending tasks, which is what a `resource()` holds while it loads.
  FOLLOWED_PENDING_TASKS,
  // `@defer` blocks are rendered by the renderer, between change detection passes.
  {
    provide: ɵDEFER_BLOCK_CONFIG,
    useFactory: () =>
      inject(SERVER_REQUEST_TRACKER, { optional: true }) === null
        ? inject(ɵDEFER_BLOCK_CONFIG, { skipSelf: true, optional: true })
        : { behavior: ɵDeferBlockBehavior.Manual },
  },
];

let warnedAboutIncrementalHydration = false;

/**
 * Without incremental hydration, the server renders no `@defer` block with a
 * `hydrate` trigger, so nothing streams, and nothing says so. Angular 22 turns
 * it on by default; 19 to 21 need `withIncrementalHydration()`. Checked during
 * a streamed render only: the buffered fallback turns it off on purpose.
 */
function warnIfIncrementalHydrationIsOff(): void {
  if (
    warnedAboutIncrementalHydration ||
    inject(SERVER_REQUEST_TRACKER, { optional: true }) === null ||
    inject(ɵIS_INCREMENTAL_HYDRATION_ENABLED, { optional: true }) === true
  ) {
    return;
  }

  warnedAboutIncrementalHydration = true;
  console.warn(
    '[ssr] Incremental hydration is off, so no @defer block is streamed. Add ' +
      'withIncrementalHydration() to provideClientHydration(): Angular 19 to 21 need it, ' +
      '22 turns it on by default.',
  );
}

/**
 * Lets `@defer` blocks with a `hydrate` trigger receive server-rendered
 * content after the shell. Must come after `provideClientHydration()`, whose
 * registry provider this replaces.
 *
 * On the server, it also brings what the streaming renderer needs from the
 * application's injector, so an application bootstrapped by a function of its
 * own (an Angular CLI app's `main.server.ts`) streams as well.
 */
export function provideStreamHydration(): EnvironmentProviders {
  const providers: Array<Provider | EnvironmentProviders> = [
    provideEnvironmentInitializer(() => {
      warnIfIncrementalHydrationIsOff();
      inject(STREAM_HYDRATION_CLIENT).attach();
    }),
    ...STREAMED_RENDER_PROVIDERS,
  ];

  const createRegistry = findRegistryFactory();
  if (createRegistry !== null) {
    providers.push({
      provide: ɵDEHYDRATED_BLOCK_REGISTRY,
      useFactory: () => inject(STREAM_HYDRATION_CLIENT).gate(createRegistry()),
    });
  }

  return makeEnvironmentProviders(providers);
}
