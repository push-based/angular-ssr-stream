import { type Observable, scan } from 'rxjs';
import { WithContext } from './context.interface';

/**
 * Merges one emission of a keyed fetch into its `WithContext` slice: the
 * loading flags are replaced, the `value` dictionary is merged so entries
 * fetched earlier under other keys are kept.
 *
 * Both sides are routinely absent. The slice is undefined until its first
 * emission, and `withLoadingEmission()` opens with `{ loading: true }` and no
 * `value`. `patch` from `@rx-angular/cdk` handles that, but warns on every
 * non-object it is given, which logged three warnings on every first fetch,
 * so on every server-rendered request.
 */
export function mergeKeyedContext<T>(
  current: WithContext<Record<string, T>> | undefined,
  update: Partial<WithContext<Record<string, T>>>,
): WithContext<Record<string, T>> {
  const next = { ...current, ...update } as WithContext<Record<string, T>>;

  if (next.value !== undefined) {
    next.value = { ...current?.value, ...next.value };
  }

  return next;
}

/**
 * `mergeKeyedContext` over every emission of a keyed fetch: what a store
 * connects as the slice.
 *
 * The merging is done here, in the stream, and not in a projection given to
 * `connect()`. A projection is handed the store's state, and the store applies
 * what it is given on a queue: when a response arrives in the same turn as the
 * action that asked for it, the three emissions of `withLoadingEmission()` are
 * all projected from the state as it was before the first, and the last of
 * them, `{ loading: false }`, replaces the value. That is how responses arrive
 * from Angular's HTTP transfer cache, which answers synchronously.
 */
export function accumulateKeyedContext<T>(seed?: WithContext<Record<string, T>>) {
  return (
    updates$: Observable<Partial<WithContext<Record<string, T>>>>,
  ): Observable<WithContext<Record<string, T>>> =>
    updates$.pipe(
      scan(
        (slice, update) => mergeKeyedContext(slice, update),
        seed as WithContext<Record<string, T>>,
      ),
    );
}
