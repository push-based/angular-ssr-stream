import type { KeptPart } from './kept-part';

export interface SsrCacheStoreOptions {
  /**
   * How many parts are kept. When there is one more, the one that was not used
   * for the longest time goes. Default: 500.
   */
  maxEntries?: number;
}

/** Counted since the store was made. */
export interface SsrCacheStats {
  /** Parts written from the store instead of being rendered. */
  reused: number;
  /** Parts rendered, because the store had none or to check the one it had. */
  rendered: number;
  /** Parts rendered although the store had them, to compare the two. */
  checked: number;
  /** Of those, how many were not the same. Anything but 0 is a key that says too little. */
  different: number;
  /** Parts in the store now. */
  entries: number;
}

/**
 * What the server has rendered, in this process's memory. One store belongs to
 * one build of the application: its markup is only right for the components it
 * was rendered by.
 */
export class SsrCacheStore {
  private readonly parts = new Map<string, KeptPart>();
  private readonly maxEntries: number;
  /** @internal */
  readonly counts = { reused: 0, rendered: 0, checked: 0, different: 0 };

  constructor(options: SsrCacheStoreOptions = {}) {
    this.maxEntries = options.maxEntries ?? 500;
  }

  stats(): SsrCacheStats {
    return { ...this.counts, entries: this.parts.size };
  }

  /** Forgets every part, so that each is rendered again the next time. */
  clear(): void {
    this.parts.clear();
  }

  /** @internal */
  get(id: string): KeptPart | undefined {
    const part = this.parts.get(id);
    if (part !== undefined) {
      // To the end: a `Map` keeps the order things were put in.
      this.parts.delete(id);
      this.parts.set(id, part);
    }
    return part;
  }

  /** @internal */
  set(id: string, part: KeptPart): void {
    this.parts.delete(id);
    this.parts.set(id, part);
    for (const oldest of this.parts.keys()) {
      if (this.parts.size <= this.maxEntries) {
        break;
      }
      this.parts.delete(oldest);
    }
  }

  /** @internal */
  delete(id: string): void {
    this.parts.delete(id);
  }
}
