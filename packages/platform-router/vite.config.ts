import { defineConfig } from 'vite-plus';

const entry = (extension: string) => ({
  index: `out-tsc/client/index${extension}`,
  server: `out-tsc/server/index${extension}`,
  vite: `out-tsc/vite${extension}`,
});

// `vp pack` builds the published package; see packages/core/vite.config.ts.
// `<platform-router-outlet />` is a directive, so Angular's compiler goes first: `ngc`
// writes partially compiled JavaScript and its typings to `out-tsc/`, and this
// bundles those instead of the source, the one and then the other.
export default defineConfig({
  pack: [
    { entry: entry('.js'), platform: 'neutral', dts: false, sourcemap: true },
    {
      entry: entry('.d.ts'),
      platform: 'neutral',
      dts: { dtsInput: true, emitDtsOnly: true },
      clean: false,
    },
  ],
});
