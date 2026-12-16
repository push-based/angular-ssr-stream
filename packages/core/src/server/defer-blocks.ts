import {
  type ApplicationRef,
  type Provider,
  ɵDEFER_BLOCK_CONFIG,
  ɵDeferBlockBehavior,
} from '@angular/core';
import { allDeferBlocksIn, renderDeferBlock } from '../angular/defer-blocks';
import { rootViews } from '../angular/views';

/**
 * Stops `@defer` blocks from rendering on their own, so `ServerDeferBlocks`
 * can do it.
 */
export const MANUAL_DEFER_BLOCKS: Provider = {
  provide: ɵDEFER_BLOCK_CONFIG,
  useValue: { behavior: ɵDeferBlockBehavior.Manual },
};

/**
 * Renders `@defer` blocks with a `hydrate` trigger on the server.
 *
 * Angular does this itself: on the server every hydrate trigger fires the
 * moment its instruction runs. For `hydrate when` that moment is a template
 * update, and once a block's dependencies are loaded — from the second
 * request an isolate serves — the block's view is inserted right there,
 * synchronously. Inserting a view marks the signal queries that could match
 * it as dirty, and writing to a signal while a template renders is NG0600. The
 * insertion is abandoned half way and the render is left corrupt.
 *
 * `hydrate when` is the trigger streamed hydration wants most, so the blocks
 * are rendered from here instead, between change detection passes, the way
 * `DeferBlockFixture` renders them in tests. Requires `MANUAL_DEFER_BLOCKS`.
 */
export class ServerDeferBlocks {
  private readonly rendered = new WeakSet<object>();

  constructor(private readonly appRef: ApplicationRef) {}

  /**
   * Renders every block that has appeared since the last call, including the
   * ones that rendering uncovers, and resolves once the application is stable
   * again.
   */
  async render(): Promise<void> {
    for (;;) {
      const blocks = rootViews(this.appRef)
        .flatMap(allDeferBlocksIn)
        .filter(
          (block) =>
            (block.tDetails.hydrateTriggers?.size ?? 0) > 0 && !this.rendered.has(block.lContainer),
        );
      if (blocks.length === 0) {
        return;
      }

      for (const block of blocks) {
        this.rendered.add(block.lContainer);
        await renderDeferBlock(block);
      }

      // Rendering a block marks its view for refresh without scheduling one.
      this.appRef.tick();
      await this.appRef.whenStable();
    }
  }
}
