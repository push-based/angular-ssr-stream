// Replaced by run.mjs where fragment navigation is not supported, like
// app/navigation.ts.
import { createFragmentHandler } from '@push-based/ngstream-fragments/server';
import { config } from './app/app.config.server';

export const fragments = createFragmentHandler({ config, allowedHosts: ['localhost'] });
