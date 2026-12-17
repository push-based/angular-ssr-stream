// Types only: an app that uses this plugin has Vite.
import type { Plugin } from 'vite';

/**
 * Gives the build an id and compiles it into the browser bundle and the server
 * bundle alike, as `FRAGMENT_BUILD`.
 *
 * ```ts
 * // vite.config.ts
 * plugins: [ngp(), platformRouterBuild()]
 * ```
 *
 * With it, a browser says which build it is running when it asks for a
 * fragment, and a server of another build answers that it has none. That is
 * what happens to a tab that was open across a deployment: it goes on
 * rendering its routes itself, instead of hydrating markup that was rendered
 * from newer components than the ones it has.
 *
 * The dev server uses one fixed id: there the browser and the server always
 * run the same source. A build takes its id from the environment variable
 * `PLATFORM_ROUTER_BUILD` when that is set (a commit hash, say), and makes one up
 * otherwise.
 *
 * This module imports nothing at runtime, so Vite's config loader can load it
 * from source.
 */
export function platformRouterBuild(): Plugin {
  return {
    name: 'ngstream-platform-router-build',
    config(_config, { command }) {
      return {
        define: {
          __PLATFORM_ROUTER_BUILD__: JSON.stringify(command === 'build' ? buildId() : 'dev'),
        },
      };
    },
  };
}

const VARIABLE = 'PLATFORM_ROUTER_BUILD';

/**
 * One id for the whole build. Vite makes the plugins once for each environment
 * it builds, the browser's and the server's, so the id cannot live in the
 * plugin: it is kept in the process's environment, where both find it.
 */
function buildId(): string {
  const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process
    ?.env;
  if (env === undefined) {
    return globalThis.crypto.randomUUID();
  }
  return (env[VARIABLE] ||= globalThis.crypto.randomUUID());
}
