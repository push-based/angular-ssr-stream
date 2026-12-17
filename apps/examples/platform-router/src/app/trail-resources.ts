import { DOCUMENT } from '@angular/common';
import { inject, resource } from '@angular/core';
import type { ResourceContext } from '@angular/router';
import { transferResources } from '@push-based/ngstream-platform-router';
import type { Conditions } from '../trails';

/**
 * What the `trail/:id` route loads before its page is shown: how the trail is
 * today. It asks with `fetch`, which nothing answers for the browser, so the
 * value travels with the server's HTML: that is `transferResources()`.
 */
export const trailResources = transferResources((ctx: ResourceContext) => {
  // On the server `fetch` wants the whole URL. The document has the origin on both sides.
  const origin = inject(DOCUMENT).location.origin;

  return {
    conditions: resource({
      params: () => ctx.params()['id'] as string,
      loader: async ({ params: id, abortSignal }) => {
        const response = await fetch(`${origin}/api/trails/${id}/conditions`, {
          signal: abortSignal,
        });
        return (await response.json()) as Conditions;
      },
    }),
  };
});
