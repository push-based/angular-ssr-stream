```ts
import { platformRouterBuild } from '@push-based/ngstream-platform-router/vite';
```

```ts title="Signature"
function platformRouterBuild(): Plugin;
```

It has no options.

## Usage

### Add it to the build

```ts title="vite.config.ts"
import { platformRouterBuild } from '@push-based/ngstream-platform-router/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    // … the plugins your app has
    platformRouterBuild(),
  ],
});
```

### Build the two bundles in two processes

The id is made up for each build. Two processes would make up two, so set it for both:

```bash
export PLATFORM_ROUTER_BUILD=$(git rev-parse HEAD)
npm run build:browser
npm run build:server
```

## What it prevents

A tab that was open before a deployment still runs the old components. If it hydrated
HTML rendered from the new ones, the page could break. With the plugin, the browser
sends its id with each request for a fragment. A server of another build answers `204`,
and the tab renders its pages itself until it is reloaded.

## Good to know

- **The Angular CLI has no such plugin.** Nothing is compared there, so after a
  deployment that changes components an old tab can break until it is reloaded.
- **In development the id is always the same**, since both sides run the same source.

## See also

- [Give the build an id](../platform-router/setup.md#4-give-the-build-an-id)
