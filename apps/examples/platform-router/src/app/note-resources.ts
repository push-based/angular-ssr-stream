import { inject, resource } from '@angular/core';
import type { ResourceContext } from '@angular/router';
import { transferResources } from '@push-based/ngstream-platform-router';
import { RANGER_LOG } from './ranger-log';

/**
 * What the trail's "About" page loads: the rangers' latest note. The log is
 * only on the server, so the resource loads there and nowhere else: that is
 * `loadOn: 'server'`. The browser never runs this function. It gets the value
 * with the server's HTML, and asks the server for it when it needs a new one.
 */
export const noteResources = transferResources(
  (ctx: ResourceContext) => {
    const log = inject(RANGER_LOG);

    return {
      note: resource({
        params: () => ctx.params()['id'] as string,
        loader: ({ params: id }) => log.latest(id),
      }),
    };
  },
  { loadOn: 'server' },
);
