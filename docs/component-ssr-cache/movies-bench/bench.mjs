// Starts the movie browser's Node server in each configuration, loads one
// page, and prints what came out.
//
//   (cd ../../../apps/demos/movies && pnpm exec vp build -c vite.node.config.ts)
//   node bench.mjs
//   PAGE=/list/category/top_rated SECONDS=20 node bench.mjs
//   ONLY='no cache,whole' DELAYS=0 node bench.mjs
//
// TMDB is answered from memory after the first request (TMDB_REPLAY), so the
// first request of each run needs the network. `api` is how many requests the
// application made to it during the run, `regions` and `routes` are hits out
// of tries.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(
  new URL('../../../apps/demos/movies/dist/node/server/server.node.js', import.meta.url),
);
const load = fileURLToPath(new URL('./load.mjs', import.meta.url));
const PAGE = process.env.PAGE ?? '/list/category/popular';
const PORT = 4330;

function run(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: { ...process.env, ...env } });
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => process.stderr.write(chunk));
    child.on('exit', (code) => (code === 0 ? resolve(out) : reject(new Error(`exit ${code}`))));
  });
}

async function measure(name, env) {
  const child = spawn('node', [server], {
    env: { ...process.env, PORT: String(PORT), TMDB_REPLAY: 'on', ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve) => child.stdout.once('data', resolve));
  const rows = [];
  for (const connections of [1, 8, 32]) {
    const out = await run('node', [load, `http://localhost:${PORT}${PAGE}`], {
      CONNECTIONS: String(connections),
    });
    rows.push(JSON.parse(out.trim().split('\n').at(-1)));
  }
  const cache = await (await fetch(`http://localhost:${PORT}/__ssr-cache`)).json();
  child.kill('SIGTERM');
  await new Promise((resolve) => child.once('exit', resolve));
  for (const row of rows) {
    console.log(
      `${name.padEnd(34)} ${String(row.connections).padStart(2)} ${String(row.perSecond).padStart(7)} ` +
        `${String(row.firstByteMs.p50).padStart(6)} ${String(row.lastByteMs.p50).padStart(6)} ` +
        `${String(row.lastByteMs.p99).padStart(6)} ${String(row.bytes).padStart(7)} ` +
        `${row.failed === 0 ? '' : `${row.failed} failed `}` +
        `regions ${cache.hits}/${cache.hits + cache.misses} routes ${cache.routeHits}/${cache.routeHits + cache.routeMisses} ` +
        `markup ${cache.routeMarkupHits}/${cache.routeMarkupHits + cache.routeMarkupMisses} api ${cache.requestsMade}`,
    );
  }
  return rows;
}

console.log(`${PAGE}\n`);
console.log(
  `${''.padEnd(34)} ${'c'.padStart(2)} ${'req/s'.padStart(7)} ${'first'.padStart(6)} ${'last'.padStart(6)} ${'p99'.padStart(6)} ${'bytes'.padStart(7)}`,
);
const MODES = [
  ['no cache', {}],
  ['the list stored', { SSR_CACHE: 'regions' }],
  ["and the route's data", { SSR_CACHE: 'data' }],
  ["and the route's markup", { SSR_CACHE: 'on' }],
  // §16: the list's first page fetched by a route resolver, which holds the
  // first byte, and the route reused while what the resolver returns is equal.
  ['resolver, no cache', { LIST_RESOLVER: 'on' }],
  ['resolver, reused while equal', { LIST_RESOLVER: 'on', SSR_CACHE: 'values' }],
  ['resolver, equal, and data kept', { LIST_RESOLVER: 'on', SSR_CACHE: 'values+age' }],
  // Not the cache this is about: the response kept whole, by URL, and sent
  // without Angular. Where everything above stops being needed.
  ['the whole response, by URL', { PAGE_CACHE: '300' }],
].filter(([name]) => (process.env.ONLY ?? '').split(',').some((part) => name.includes(part)));
// `ONLY` is a list of parts of names. Unset, it matches every row.
// How long TMDB takes to answer. 0 puts the list in the shell.
const DELAYS = (process.env.DELAYS ?? '0,70').split(',');

for (const delay of DELAYS) {
  console.log(`\nTMDB answers after ${delay} ms`);
  let base;
  for (const [name, env] of MODES) {
    const rows = await measure(name, { TMDB_DELAY: delay, ...env });
    base ??= rows;
    if (rows !== base) {
      console.log(
        `${''.padEnd(34)} ${rows.map((row, i) => `${(row.perSecond / base[i].perSecond).toFixed(2)}x at ${row.connections}`).join(', ')}`,
      );
    }
  }
}
