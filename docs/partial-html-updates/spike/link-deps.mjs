// Links the workspace's Angular into ./node_modules, so the spike runs without
// being a workspace package: `node link-deps.mjs`, once, after `pnpm install`.
import { mkdirSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const store = join(here, '../../../node_modules/.pnpm');
const wanted = [
  '@angular/common',
  '@angular/compiler',
  '@angular/core',
  '@angular/platform-browser',
  '@angular/platform-server',
  '@angular/router',
  'esbuild',
  'rxjs',
  'tslib',
];

const folders = readdirSync(store);
for (const name of wanted) {
  const prefix = `${name.replace('/', '+')}@`;
  const folder = folders.find((entry) => entry.startsWith(prefix));
  if (folder === undefined) {
    throw new Error(`${name} is not installed in the workspace`);
  }
  const target = join(store, folder, 'node_modules', name);
  const link = join(here, 'node_modules', name);
  mkdirSync(dirname(link), { recursive: true });
  rmSync(link, { force: true, recursive: true });
  symlinkSync(target, link, 'dir');
  console.log(`${name} -> ${folder}`);
}
