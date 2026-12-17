// A static host: files, a directory's index.html, and the app's empty shell for everything else.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const [root, port = '4313'] = process.argv.slice(2);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};
createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
  for (const candidate of [
    join(root, path),
    join(root, path, 'index.html'),
    join(root, 'index.csr.html'),
  ]) {
    try {
      if ((await stat(candidate)).isFile()) {
        response.writeHead(200, {
          'content-type': TYPES[extname(candidate)] ?? 'application/octet-stream',
        });
        response.end(await readFile(candidate));
        return;
      }
    } catch {}
  }
  response.writeHead(404).end('Not found');
}).listen(Number(port), () => console.log(`static on ${port}`));
