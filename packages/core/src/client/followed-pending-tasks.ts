import { PendingTasks, type Provider, inject } from '@angular/core';
import { SERVER_REQUEST_TRACKER, type ServerRequestTracker } from './server-request-tracker';

/**
 * Angular's `PendingTasks` during a streamed render: a task is followed the
 * way a request is, instead of keeping the application from being stable.
 *
 * `PendingTasks` is how the application says "the server should wait for
 * this": a `resource()` and an `httpResource()` hold a task while they load,
 * and so does `pendingUntilEvent()`, or the application itself with `add()`
 * and `run()`. Left alone, each one holds the shell back until the data is
 * in, and the page goes out in one piece. Here the shell goes out without
 * waiting, and the renderer sends the blocks that changed when the task ends.
 *
 * What still holds the shell is what never went through `PendingTasks`: the
 * router's navigation with its guards and resolvers, lazy routes, and the
 * rendering of the `@defer` blocks themselves.
 */
class FollowedPendingTasks extends PendingTasks {
  constructor(private readonly tracker: ServerRequestTracker) {
    super();
  }

  // `run()` is inherited: it calls this.
  override add(): () => void {
    return this.tracker.trackTask();
  }
}

/**
 * Hands pending tasks to the request tracker when there is one, which is
 * during a streamed render only. In the browser, and in a buffered render on
 * the server, it is Angular's own `PendingTasks`.
 */
export const FOLLOWED_PENDING_TASKS: Provider = {
  provide: PendingTasks,
  useFactory: () => {
    const tracker = inject(SERVER_REQUEST_TRACKER, { optional: true });
    return tracker === null ? new PendingTasks() : new FollowedPendingTasks(tracker);
  },
};
