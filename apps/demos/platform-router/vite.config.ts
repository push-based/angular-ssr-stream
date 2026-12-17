import { platformRouterBuild } from '@push-based/ngstream-platform-router/vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import { ngp } from '@push-based/vite-plugin-ngp';
import { defineConfig, lazyPlugins } from 'vite-plus';

export default defineConfig({
  optimizeDeps: { entries: ['index.html'] },
  plugins: lazyPlugins(() => [
    ngp({
      entries: ['src/main.ts', 'src/worker.ts'],
      budgets: [
        { type: 'initial', maximumWarning: '500kB', maximumError: '1MB' },
        { type: 'anyComponentStyle', maximumWarning: '4kB', maximumError: '8kB' },
      ],
    }),
    cloudflare({ viteEnvironment: { name: 'ssr' } }),
    // One id for the browser bundle and the Worker, so a tab from before a
    // deployment is not handed fragments of the new build.
    platformRouterBuild(),
  ]),
});
