import { InjectionToken } from '@angular/core';

/**
 * Follows the work a streamed server render is waiting for: its HTTP requests,
 * and the tasks the application holds in Angular's `PendingTasks`, which is
 * what a `resource()` does while it loads.
 *
 * The streaming renderer takes both out of Angular's own stability tracking,
 * so that `whenStable()` means "the route and its `@defer` blocks are in
 * place" rather than "every TMDB call has answered". That lets the shell go
 * out while data is still loading. This tracker is what the renderer waits on
 * instead, and what tells the client which requests are worth waiting for.
 */
export interface ServerRequestTracker {
  /**
   * Marks one request as started; the returned function marks it finished.
   * The browser is told the key, and holds back its own request with that key
   * until the server's has been answered.
   */
  track(key: string): () => void;
  /**
   * Marks a task as started; the returned function marks it finished. The
   * renderer waits for it as it does for a request, but the browser is not
   * told about it: a task has no key the browser could match.
   */
  trackTask(): () => void;
}

/** Only the streaming renderer provides this. */
export const SERVER_REQUEST_TRACKER = new InjectionToken<ServerRequestTracker>(
  'SERVER_REQUEST_TRACKER',
);
