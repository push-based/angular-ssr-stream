import { isPlatformBrowser } from '@angular/common';
import {
  InjectionToken,
  PLATFORM_ID,
  type PendingTasks,
  TransferState,
  inject,
  makeStateKey,
  ɵJSACTION_EVENT_CONTRACT,
} from '@angular/core';
import { Observable, defer, finalize } from 'rxjs';
import {
  type BlockRegistry,
  type DehydratedBlock,
  asDehydratedViews,
} from '../angular/block-registry';
import type { EventContractDetails } from '../angular/event-contract';
import {
  NGH,
  NGH_DATA_KEY,
  NGH_DEFER_KEY,
  type SerializedDeferBlock,
  type SerializedView,
  indexViews,
  rootNodesOf,
  usesViewportTrigger,
} from '../angular/hydration-data';
import { TRANSFER_CACHE_OPTIONS } from '../angular/transfer-cache';
import type {
  StreamBlock,
  StreamLogEntry,
  StreamRuntime,
  StreamSink,
} from '../shared/stream-protocol';

/**
 * The app's half of streamed hydration.
 *
 * The server sends the shell as soon as the route's structure exists, and the
 * browser starts hydrating it while the response is still open. `@defer`
 * blocks with a `hydrate` trigger are the holes: Angular leaves their markup
 * alone until the trigger fires. Whatever the server renders into such a block
 * afterwards arrives as a chunk, and the inline runtime swaps it in front of
 * the block's anchor comment. This service does the three things that keep
 * Angular in step with that:
 *
 *  - it rewrites the hydration data Angular holds for the block, so hydrating
 *    it later walks the new markup rather than the shell's;
 *  - it holds back each HTTP request the server is already making, and lets it
 *    through once the response is in transfer state. The client then neither
 *    fetches twice nor learns anything before the markup rendered from it is
 *    in the document;
 *  - it keeps blocks whose trigger says nothing about their data — idle,
 *    timer, immediate, viewport — out of Angular's registry until the stream
 *    ends. Such a trigger can fire while the block's content is still on its
 *    way; it then waits the way a nested block waits for its parent, and
 *    resumes by itself on release;
 *  - it keeps event replay going for what is still to hydrate. A chunk names
 *    the event types its blocks listen for, and Angular's event contract is
 *    told to listen for them. A click in a block that is still server markup
 *    then makes Angular hydrate the block and run the listener, instead of
 *    going nowhere.
 *
 * A `hydrate when` block needs no holding back. Its condition turns true off
 * data the stream delivered, and the markup for that data came in the same
 * chunk, so it hydrates as early as it correctly can.
 *
 * Without a runtime on the page — the buffered fallback, a page Angular
 * rendered itself — all of that is inert. What still works there is `join`:
 * markup that came after the page, a fragment's, can have a stream of its own.
 *
 * It carries no decorator, so the package needs no Angular compilation: it is
 * reached through `STREAM_HYDRATION_CLIENT`, a root-provided token.
 */
export class StreamHydrationClient implements StreamSink {
  private readonly transferState = inject(TransferState);
  private readonly eventContract: EventContractDetails | null = inject(ɵJSACTION_EVENT_CONTRACT, {
    optional: true,
  });
  private readonly transferCache =
    TRANSFER_CACHE_OPTIONS === undefined
      ? null
      : inject(TRANSFER_CACHE_OPTIONS, { optional: true });
  private readonly runtime: StreamRuntime | null =
    (globalThis as { __ngs?: StreamRuntime }).__ngs ?? null;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  /** Whether the application has `provideStreamHydration()`, which is what calls `attach`. */
  private provided = false;
  /** From when this attaches until every held request has been let through. */
  private streaming = false;

  /** Angular's own list and record, once they have been asked for: see `hydrationData`. */
  private nghData: SerializedView[] | null = null;
  private deferData: Record<string, SerializedDeferBlock> | null = null;
  /** Every block's view, by id, wherever it sits in the hydration data. */
  private readonly views = new Map<string, SerializedView>();

  /** Blocks Angular has created a container for, hydrated or not. */
  private readonly blocks = new Map<string, DehydratedBlock>();
  /** Blocks whose registration is being withheld. */
  private readonly held = new Set<string>();
  /** Those of them that a stream which joined holds, and lets go of itself. */
  private readonly heldByJoined = new Set<string>();
  /** Blocks that were hydrated or destroyed: their markup is Angular's now. */
  private readonly gone = new Set<string>();
  private readonly registered = new Set<string>();
  private register: ((blockId: string, info: DehydratedBlock) => void) | null = null;
  /** Blocks Angular has started hydrating, or will as soon as it can. */
  private triggered: { has(blockId: string): boolean } | null = null;

  /** Requests the server of the page's own stream is still making. */
  private readonly pagePending = new Set<string>();
  /** The same for every open stream: the page's, and those that joined it. */
  private readonly pending = new Set<Set<string>>([this.pagePending]);
  private readonly waiters = new Map<string, Set<() => void>>();
  /** Whether this counts HTTP requests towards stability, in Angular's place. */
  private countsRequests = false;
  /** Runs Angular's own check for whether the event contract is still needed. */
  private retireEventContract: (() => void) | null = null;

  /** Takes over from the inline runtime. Runs before anything hydrates. */
  attach(): void {
    this.provided = true;
    const runtime = this.runtime;
    if (runtime === null) {
      return;
    }

    for (const view of this.hydrationData() ?? []) {
      indexViews(view, this.views);
    }
    this.adopt(this.blockData(), true);
    for (const key of runtime.p) {
      this.pagePending.add(key);
    }

    // Chunks that beat the app here already have their markup in place; only
    // the data is outstanding.
    for (const entry of runtime.log.splice(0)) {
      this.absorb(entry, this.pagePending, true);
    }
    if (runtime.done) {
      this.held.clear();
    } else {
      this.streaming = true;
      this.keepTransferCache();
    }

    runtime.sink = this;
  }

  rootNodes(block: StreamBlock): number | null {
    return this.canFollowViewport(block) ? this.dehydratedRootNodes(block) : null;
  }

  /** How many root nodes a block has while it is still server markup, and null once it is not. */
  private dehydratedRootNodes(block: StreamBlock): number | null {
    const view = this.views.get(block.id);
    if (this.hydrationData() === null || view === undefined) {
      return null;
    }

    const info = this.blocks.get(block.id);
    const dehydrated =
      info === undefined
        ? // The view that declares the block has not hydrated yet.
          !this.gone.has(block.id)
        : asDehydratedViews(info).some((candidate) => candidate.data === view);
    if (!dehydrated) {
      return null;
    }

    return rootNodesOf(view);
  }

  apply(entry: StreamLogEntry): void {
    this.absorb(entry, this.pagePending, true);
    if (entry.chunk.done) {
      // A task later, so the requests released above have reached component
      // state before any block renders from it.
      setTimeout(() => this.release(), 0);
    }
  }

  /**
   * Opens a stream beside the page's own, for markup that came after the page
   * and whose `@defer` blocks its server is still rendering: a fragment's.
   *
   * `views` is that markup's hydration data, which the caller has put on the
   * end of Angular's list, and `pending` the requests its server is still
   * making. A request the application makes with one of those keys is held
   * back from here on, as it is for the page's own stream.
   *
   * The caller is to these chunks what the inline runtime is to the page's.
   * For each block it asks the returned stream for `rootNodes`, replaces that
   * many nodes in front of the block's anchor with the chunk's markup, moved
   * up by the length of Angular's list as it was, and hands the result to
   * `apply`. A chunk with `done` ends the stream; one has to come, with
   * `aborted` when the server's did not, or the requests stay held. `leave`
   * is for when the markup itself is gone.
   *
   * Every block of the markup is held back until a chunk brings it, or the
   * stream ends, whatever its trigger. A page load starts with nothing, so a
   * `hydrate when` there turns true off what the stream delivers. This markup
   * comes to an application that is running: a store can still have what the
   * last page left in it, the condition is true at once, and Angular would
   * hydrate what the block shows meanwhile and render the rest itself.
   *
   * Block ids are the caller's to keep apart from the page's.
   *
   * Returns null where chunks cannot be followed: on the server, and in an
   * application without `provideStreamHydration()`.
   */
  join(views: readonly SerializedView[], pending: readonly string[]): JoinedStream | null {
    // Not by whether Angular's registry has gone through `gate`: Angular
    // creates it once a template with a `hydrate` trigger has run, which on a
    // page without one is when this markup's component is created, after this.
    if (!this.provided || !this.isBrowser) {
      return null;
    }

    const requests = new Set(pending);
    this.pending.add(requests);
    /** Every block the stream has brought, and those of them it still holds. */
    const known = new Set<string>();
    const own = new Set<string>();
    const hold = (blockId: string): void => {
      if (!known.has(blockId)) {
        known.add(blockId);
        own.add(blockId);
        this.held.add(blockId);
        this.heldByJoined.add(blockId);
      }
    };
    const index = new Map<string, SerializedView>();
    for (const view of views) {
      indexViews(view, index);
    }
    for (const [blockId, view] of index) {
      this.views.set(blockId, view);
      hold(blockId);
    }
    const end = (): boolean => this.pending.delete(requests);

    return {
      rootNodes: (block) => this.dehydratedRootNodes(block),
      apply: (entry) => {
        if (!this.pending.has(requests)) {
          return;
        }
        const { chunk } = entry;
        const brought: string[] = [];
        for (const block of chunk.b) {
          // The page's runtime counts Angular's list too, for its own chunks.
          if (this.runtime !== null) {
            this.runtime.n += block.n.length;
          }
          // What is nested in the block may be waiting for a chunk of its own.
          for (const blockId of Object.keys(block.d)) {
            hold(blockId);
          }
          brought.push(block.id);
        }
        if (chunk.done) {
          end();
        }
        this.absorb(entry, requests, false);

        // A task later, so the requests let through above have reached
        // component state before a block renders from it.
        const free = chunk.done ? [...own] : brought;
        for (const blockId of free) {
          own.delete(blockId);
        }
        setTimeout(() => this.letGo(free), 0);
      },
      leave: () => {
        if (!end()) {
          return;
        }
        // Its blocks went with the markup: there is nothing to hand to Angular.
        for (const blockId of own) {
          this.held.delete(blockId);
          this.heldByJoined.delete(blockId);
          this.blocks.delete(blockId);
        }
        own.clear();
        this.resumeReleased();
        this.retireEventContractIfDone();
      },
    };
  }

  /** Angular's list of serialized views, which positions in markup refer to; null without hydration. */
  private hydrationData(): SerializedView[] | null {
    this.nghData ??= this.transferState.get(NGH_DATA_KEY, null);
    return this.nghData;
  }

  /** Angular's record of `@defer` blocks, by id. It reads the same object. */
  private blockData(): Record<string, SerializedDeferBlock> {
    if (this.deferData === null) {
      this.deferData = this.transferState.get(NGH_DEFER_KEY, null) ?? {};
      this.transferState.set(NGH_DEFER_KEY, this.deferData);
    }
    return this.deferData;
  }

  /**
   * Takes over counting HTTP requests towards the application's stability, on
   * a streamed page in the browser. Returns whether it did.
   *
   * Angular counts a request from the moment it is made, and a request held
   * back here is made long before it is let through. Counted that way, the
   * application is not stable until the slowest request the shell made has
   * been answered, and stability is what Angular waits for before it replays
   * the events queued so far and starts listening for itself. The shell has
   * hydrated by then, and so has every block whose data came in. So Angular is
   * told not to count requests, and `counted` counts each one from the moment
   * it is let through.
   *
   * Angular's transfer cache goes by the same moment: it stops answering once
   * the application is stable. See `keepTransferCache`.
   */
  countRequests(): boolean {
    this.countsRequests = this.runtime !== null;
    return this.countsRequests;
  }

  /** `request`, counted towards stability while it runs if that is left to this. */
  counted<T>(pendingTasks: PendingTasks, request: () => Observable<T>): Observable<T> {
    if (!this.countsRequests) {
      return request();
    }

    return defer(() => {
      const done = pendingTasks.add();
      return request().pipe(finalize(done));
    });
  }

  /**
   * Keeps Angular's HTTP transfer cache answering for as long as the stream is
   * open. Angular turns it off when the application is first stable, which no
   * longer waits for the held requests: one let through after that would miss
   * the response the stream has just put in transfer state, and go to the
   * network for it.
   */
  private keepTransferCache(): void {
    const options = this.transferCache;
    if (options === null) {
      return;
    }

    let active = options.isCacheActive;
    Object.defineProperty(options, 'isCacheActive', {
      configurable: true,
      enumerable: true,
      get: () => active || this.streaming,
      set: (value: boolean) => {
        active = value;
      },
    });
  }

  /**
   * An observable that completes once the server has answered `key`, or null
   * when the server is not making that request.
   */
  released(key: string): Observable<void> | null {
    if (!this.isPending(key)) {
      return null;
    }

    return new Observable<void>((subscriber) => {
      const resume = () => {
        subscriber.next();
        subscriber.complete();
      };
      const waiting = this.waiters.get(key) ?? new Set();
      this.waiters.set(key, waiting.add(resume));

      return () => waiting.delete(resume);
    });
  }

  /**
   * Wraps Angular's registry so held blocks stay out of it.
   *
   * Angular treats a block that is missing from the registry as one whose
   * parent has not hydrated yet: a trigger for it parks a callback that runs
   * when the block is added. Holding a block is leaving it out, and releasing
   * it is adding it.
   *
   * On a page without a runtime nothing is ever held, and all this does is
   * keep track of the blocks, for a stream that joins later.
   */
  gate<T>(registry: T): T {
    if (registry === null || !this.isBrowser) {
      return registry;
    }

    const target = registry as unknown as BlockRegistry;
    const add = target.add.bind(target);
    const get = target.get.bind(target);
    const cleanup = target.cleanup.bind(target);

    this.triggered = target.hydrating;
    this.register = (blockId, info) => {
      this.registered.add(blockId);
      add(blockId, info);
    };
    target.add = (blockId, info) => {
      this.blocks.set(blockId, info);
      if (!this.held.has(blockId)) {
        this.register?.(blockId, info);
        return;
      }

      // A trigger for a missing block walks up its parents to find where
      // hydration has to start, and silently drops the trigger if it meets
      // one that is still marked as hydrating — which a parent stays until
      // the application is next stable. This block's parent has rendered, or
      // the block would not be here, so the walk can stop at the block.
      delete this.blockData()[blockId]?.[NGH.parentBlockId];
    };
    target.get = (blockId) => {
      // Angular only looks a block up when it is about to hydrate it, for
      // instance because a block nested in it was triggered. The markup and
      // the data agree at every moment, so going early is safe; it only gives
      // up on later markup for this block.
      const info = this.blocks.get(blockId);
      if (info !== undefined && this.held.delete(blockId)) {
        this.register?.(blockId, info);
      }
      return get(blockId);
    };
    target.cleanup = (blockIds) => {
      for (const blockId of blockIds) {
        this.blocks.delete(blockId);
        this.held.delete(blockId);
        this.gone.add(blockId);
      }

      // With no block left in it, the registry ends event replay for good:
      // `cleanUp()` on the event contract. A held block is not in it, and is
      // still server markup with listeners to replay. Angular finds no
      // contract to end while there is one; `release` asks again.
      const contract = this.eventContract;
      const instance = contract?.instance;
      if (contract === null || instance === undefined || this.held.size === 0) {
        cleanup(blockIds);
        return;
      }

      contract.instance = undefined;
      try {
        cleanup(blockIds);
      } finally {
        contract.instance = instance;
      }
      this.retireEventContract = () => cleanup([]);
    };

    return registry;
  }

  /**
   * Folds a chunk's data into what Angular will hydrate from. `pending` is the
   * requests of the stream the chunk is from, and `hold` whether its blocks'
   * own triggers are held back: see `adopt`.
   */
  private absorb({ chunk, swapped }: StreamLogEntry, pending: Set<string>, hold: boolean): void {
    // Before Angular has taken the page's events over there is no instance,
    // and the inline runtime has added the types to the early contract, which
    // Angular reads them from. Angular skips a type it listens for already.
    const contract = this.eventContract?.instance;
    for (const type of [...(chunk.e ?? []), ...(chunk.ec ?? [])]) {
      contract?.addEvent(type);
    }

    for (const block of chunk.b) {
      // Always appended, even for a block that was not replaced: positions in
      // this list are what later chunks' markup refers to.
      this.hydrationData()?.push(...block.n);

      const swap = swapped[block.id];
      const view = this.views.get(block.id);
      if (swap === undefined || view === undefined) {
        continue;
      }

      // In place: Angular may already hold this very object as the data of a
      // dehydrated view, and has to see the new shape through it.
      for (const key of Object.keys(view)) {
        delete view[key];
      }
      Object.assign(view, block.v);
      indexViews(view, this.views);
      for (const entry of block.n) {
        indexViews(entry, this.views);
      }
      this.adopt(block.d, hold);

      const info = this.blocks.get(block.id);
      const target = info && asDehydratedViews(info).find((candidate) => candidate.data === view);
      if (target) {
        target.firstChild = swap.first;
      }
    }

    for (const [key, value] of Object.entries(chunk.s)) {
      this.transferState.set(makeStateKey<unknown>(key), value);
    }

    pending.clear();
    for (const key of chunk.p) {
      pending.add(key);
    }
    this.resumeReleased();
  }

  /** Lets through every request that no open stream's server is making any more. */
  private resumeReleased(): void {
    for (const [key, waiting] of this.waiters) {
      if (!this.isPending(key)) {
        this.waiters.delete(key);
        for (const resume of waiting) {
          resume();
        }
      }
    }
  }

  /**
   * Takes in defer info for blocks the document has just gained, and withholds
   * the ones whose triggers fire on their own schedule. Those are exactly the
   * triggers Angular serializes: idle, immediate, viewport and timer. Without
   * `hold` none is withheld.
   */
  private adopt(blocks: Record<string, SerializedDeferBlock>, hold: boolean): void {
    const deferData = this.blockData();
    for (const [blockId, info] of Object.entries(blocks)) {
      deferData[blockId] = info;

      if (this.blocks.has(blockId)) {
        // Already rendered into by its parent; see `gate`.
        delete info[NGH.parentBlockId];
        continue;
      }

      const triggers = info[NGH.hydrateTriggers];
      if (hold && !this.runtime?.done && Array.isArray(triggers) && triggers.length > 0) {
        this.held.add(blockId);
      }
    }
  }

  /** Whether the server of any open stream is still making the request. */
  private isPending(key: string): boolean {
    for (const requests of this.pending) {
      if (requests.has(key)) {
        return true;
      }
    }
    return false;
  }

  /** The page's stream is over: hand every block it held to Angular. */
  private release(): void {
    // Every held request was let through with the last chunk, a task ago.
    this.streaming = false;
    this.letGo([...this.held].filter((blockId) => !this.heldByJoined.has(blockId)));
  }

  /** Hands held blocks to Angular: those of them it has created a container for. */
  private letGo(blockIds: readonly string[]): void {
    for (const blockId of blockIds) {
      this.heldByJoined.delete(blockId);
      const info = this.blocks.get(blockId);
      if (this.held.delete(blockId) && info !== undefined && !this.registered.has(blockId)) {
        this.register?.(blockId, info);
      }
    }
    this.retireEventContractIfDone();
  }

  /**
   * Event replay was kept from ending while blocks were held; see `gate`. If
   * none of them made it into the registry, nothing else will end it.
   */
  private retireEventContractIfDone(): void {
    if (this.held.size === 0) {
      this.retireEventContract?.();
      this.retireEventContract = null;
    }
  }

  /**
   * A viewport trigger observes the elements it was set up with, and Angular
   * offers no way to move it onto replacement nodes. So once the application
   * is running, a block with one can only be replaced after the trigger has
   * fired, and a chunk cannot bring in new blocks that would need one.
   */
  private canFollowViewport(block: StreamBlock): boolean {
    return Object.entries(block.d).every(
      ([blockId, info]) =>
        !usesViewportTrigger(info) ||
        (blockId === block.id && this.triggered?.has(blockId) === true),
    );
  }
}

/** A stream beside the page's own; see `StreamHydrationClient.join`. */
export interface JoinedStream extends StreamSink {
  /**
   * Ends the stream because its markup is gone: the component it belonged to
   * was destroyed. Its requests are let through, and its blocks forgotten.
   */
  leave(): void;
}

/** The application's one `StreamHydrationClient`. */
export const STREAM_HYDRATION_CLIENT = new InjectionToken<StreamHydrationClient>(
  'STREAM_HYDRATION_CLIENT',
  { providedIn: 'root', factory: () => new StreamHydrationClient() },
);
