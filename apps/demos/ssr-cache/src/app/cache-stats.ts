import { Component, afterNextRender, signal } from '@angular/core';
import type { SsrCacheStats } from '@push-based/ngstream-ssr-cache/server';

/** What the server's cache did so far, asked for once the page is there. */
@Component({
  selector: 'demo-cache-stats',
  styles: `
    dl {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4) var(--space-10);
      margin: 0;
    }
    dd {
      margin: 0;
      min-height: 1lh;
      font-family: var(--font-mono);
      font-size: 1.5rem;
      line-height: 2rem;
      color: var(--color-text-heading);
    }
  `,
  template: `
    <dl aria-live="polite">
      <div>
        <dt>Parts rendered</dt>
        <dd data-rendered>{{ stats()?.rendered }}</dd>
      </div>
      <div>
        <dt>Parts reused</dt>
        <dd data-reused>{{ stats()?.reused }}</dd>
      </div>
      <div>
        <dt>Parts kept now</dt>
        <dd>{{ stats()?.entries }}</dd>
      </div>
    </dl>
  `,
})
export class CacheStats {
  protected readonly stats = signal<SsrCacheStats | null>(null);

  constructor() {
    afterNextRender(async () => {
      const response = await fetch('/stats');
      if (response.ok) {
        this.stats.set((await response.json()) as SsrCacheStats);
      }
    });
  }
}
