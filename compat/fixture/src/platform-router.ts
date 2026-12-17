// Replaced by run.mjs where the platform router is not supported, like
// app/navigation.ts.
import { createPlatformRouterHandler } from '@push-based/ngstream-platform-router/server';
import { config } from './app/app.config.server';

export const fragments = createPlatformRouterHandler({ config, allowedHosts: ['localhost'] });
