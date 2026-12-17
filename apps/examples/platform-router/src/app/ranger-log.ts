import { InjectionToken } from '@angular/core';
import type { RangerNote } from '../trails';

/** What the rangers wrote down about the trails. */
export interface RangerLog {
  /** The latest note about a trail; null when there is none. */
  latest(trail: string): Promise<RangerNote | null>;
}

/**
 * Where the log is read. Only the server's config provides it: the browser has
 * no way to the log, and none of the code that reads it.
 */
export const RANGER_LOG = new InjectionToken<RangerLog>('RANGER_LOG');
