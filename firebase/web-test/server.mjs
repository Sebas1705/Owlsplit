// Serves firebase/hosting like Hosting does (cleanUrls, rewrites and headers from firebase.json) for
// the browser tests. The only difference: the Content Security Policy also lets the page reach and
// frame the local emulators.
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const firebase = resolve(fileURLToPath(new URL('..', import.meta.url)));
const { hosting } = JSON.parse(readFileSync(join(firebase, 'firebase.json'), 'utf8'));
const root = join(firebase, hosting.public);
const port = Number(process.env.PORT ?? 5055);
const EMULATORS = 'http://127.0.0.1:9099 http://127.0.0.1:8080';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf',
};

const matches = (source, path) => source === '**' || (source.endsWith('/**') ? path.startsWith(source.slice(0, -2)) : source === path);
const isFile = (file) => {
  try { return statSync(file).isFile(); } catch { return false; }
};
function find(path) {
  const file = normalize(join(root, path === '/' ? 'index.html' : path));
  if (!file.startsWith(root + sep)) return null;
  if (isFile(file)) return file;
  if (isFile(`${file}.html`)) return `${file}.html`;
  const rewrite = (hosting.rewrites ?? []).find((r) => matches(r.source, path));
  return rewrite ? join(root, rewrite.destination) : null;
}

createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = find(path);
  if (!file) {
    response.writeHead(404, { 'Content-Type': 'text/plain' });
    response.end('Not found');
    return;
  }
  const headers = { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' };
  for (const rule of hosting.headers.filter((r) => matches(r.source, path))) {
    for (const { key, value } of rule.headers) headers[key] = value;
  }
  const csp = headers['Content-Security-Policy'];
  if (csp) {
    headers['Content-Security-Policy'] = csp.replace("connect-src 'self'", `connect-src 'self' ${EMULATORS}`)
      .replace("frame-src 'self'", "frame-src 'self' http://127.0.0.1:9099");
  }
  response.writeHead(200, headers);
  response.end(readFileSync(file));
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
