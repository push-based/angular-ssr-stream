/**
 * Angular's registry of `@defer` blocks that are still server markup: where a
 * hydrate trigger looks its block up.
 */

import { ɵDEHYDRATED_BLOCK_REGISTRY, ɵwithIncrementalHydration } from '@angular/core';
import type { SerializedView } from './hydration-data';
import { DEHYDRATED_VIEWS, type LContainer } from './views';

/** What Angular's registry keeps for a block that is still server markup. */
export interface DehydratedBlock {
  lContainer: LContainer;
}

export interface DehydratedContainerView {
  data: SerializedView;
  firstChild: Node | null;
}

/** The parts of Angular's `DehydratedBlockRegistry` that `StreamHydrationClient` wraps. */
export interface BlockRegistry {
  add(blockId: string, info: DehydratedBlock): void;
  get(blockId: string): DehydratedBlock | null;
  cleanup(blockIds: string[]): void;
  hydrating: Map<string, unknown>;
}

/** The views of a block that are still server markup. */
export function asDehydratedViews(block: DehydratedBlock): DehydratedContainerView[] {
  const views = block.lContainer[DEHYDRATED_VIEWS];
  return Array.isArray(views) ? views : [];
}

/**
 * Angular's own factory for the dehydrated block registry. The token is public
 * enough to override but the factory behind it is not exported, so it is read
 * back out of the providers that install it.
 */
export function findRegistryFactory(): (() => unknown) | null {
  const queue: unknown[] = [ɵwithIncrementalHydration()];
  while (queue.length > 0) {
    const candidate = queue.pop();
    if (Array.isArray(candidate)) {
      queue.push(...candidate);
    } else if (
      (candidate as { provide?: unknown } | null)?.provide === ɵDEHYDRATED_BLOCK_REGISTRY
    ) {
      // A factory from Angular 22, a class before; both run in an injection context here.
      const provider = candidate as { useFactory?: () => unknown; useClass?: new () => unknown };
      if (provider.useFactory !== undefined) {
        return provider.useFactory;
      }
      const RegistryClass = provider.useClass;
      return RegistryClass === undefined ? null : () => new RegistryClass();
    }
  }

  return null;
}
