// A small load generator: a fixed number of connections, each asking for the
// same page again as soon as it has the whole response.
//
//   node load.mjs http://localhost:4320/list/category/popular
//   CONNECTIONS=8 SECONDS=20 WARMUP=5 node load.mjs <url>
//
// Prints requests per second and latency percentiles, to the first byte and
// to the last, and one line of JSON with the same numbers.
import { Agent, get } from 'node:http';

const url = process.argv[2];
if (url === undefined) {
  throw new Error('usage: node load.mjs <url>');
}
const CONNECTIONS = Number(process.env.CONNECTIONS ?? 8);
const SECONDS = Number(process.env.SECONDS ?? 15);
const WARMUP = Number(process.env.WARMUP ?? 5);

const agent = new Agent({ keepAlive: true, maxSockets: CONNECTIONS });

function once() {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    get(url, { agent }, (response) => {
      let first;
      let bytes = 0;
      response.on('data', (chunk) => {
        first ??= performance.now() - start;
        bytes += chunk.length;
      });
      response.on('end', () =>
        resolve({ status: response.statusCode, first, total: performance.now() - start, bytes }),
      );
      response.on('error', reject);
    }).on('error', reject);
  });
}

async function run(seconds, samples) {
  const end = performance.now() + seconds * 1000;
  await Promise.all(
    Array.from({ length: CONNECTIONS }, async () => {
      while (performance.now() < end) {
        samples.push(await once());
      }
    }),
  );
}

const percentile = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

await run(WARMUP, []);
const samples = [];
const started = performance.now();
await run(SECONDS, samples);
const elapsed = (performance.now() - started) / 1000;
agent.destroy();

const failed = samples.filter((sample) => sample.status !== 200).length;
const total = samples.map((sample) => sample.total).sort((a, b) => a - b);
const first = samples.map((sample) => sample.first).sort((a, b) => a - b);
const result = {
  connections: CONNECTIONS,
  seconds: Number(elapsed.toFixed(1)),
  requests: samples.length,
  failed,
  perSecond: Number((samples.length / elapsed).toFixed(1)),
  bytes: samples[0]?.bytes,
  firstByteMs: {
    p50: Number(percentile(first, 0.5).toFixed(1)),
    p95: Number(percentile(first, 0.95).toFixed(1)),
    p99: Number(percentile(first, 0.99).toFixed(1)),
  },
  lastByteMs: {
    p50: Number(percentile(total, 0.5).toFixed(1)),
    p95: Number(percentile(total, 0.95).toFixed(1)),
    p99: Number(percentile(total, 0.99).toFixed(1)),
  },
};
console.log(
  `${result.perSecond} req/s over ${result.seconds}s with ${CONNECTIONS} connections, ${failed} failed, ${result.bytes} bytes\n` +
    `first byte p50 ${result.firstByteMs.p50} p95 ${result.firstByteMs.p95} p99 ${result.firstByteMs.p99} ms\n` +
    `last byte  p50 ${result.lastByteMs.p50} p95 ${result.lastByteMs.p95} p99 ${result.lastByteMs.p99} ms`,
);
console.log(JSON.stringify(result));
