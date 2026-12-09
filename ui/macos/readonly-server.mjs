import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const parent = process.ppid;
const root = fileURLToPath(new URL('./site/', import.meta.url));
const routes = JSON.parse(await readFile(new URL('./snapshot.json', import.meta.url), 'utf8'));
const mime = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript'], ['.css', 'text/css'],
  ['.webp', 'image/webp'], ['.svg', 'image/svg+xml'], ['.png', 'image/png'],
  ['.ico', 'image/x-icon'], ['.woff2', 'font/woff2'],
]);

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'");
  if (request.headers.host !== `127.0.0.1:${server.address().port}`) {
    return response.writeHead(421).end();
  }
  if (!['GET', 'HEAD'].includes(request.method)) {
    return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
  }

  let url;
  try {
    url = new URL(request.url, 'http://127.0.0.1');
  } catch {
    return response.writeHead(400).end();
  }
  const send = (type, value) => response.writeHead(200, { 'Content-Type': type })
    .end(request.method === 'HEAD' ? undefined : value);
  if (url.pathname.startsWith('/api/')) {
    if (!Object.hasOwn(routes, url.pathname) || url.searchParams.has('bundle')) {
      return response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
        .end(JSON.stringify({ error: '此内容未包含在只读看板中。' }));
    }
    const value = routes[url.pathname];
    if (url.searchParams.get('download') === '1' && typeof value.text === 'string') {
      response.setHeader('Content-Disposition', 'attachment');
      return send('text/plain; charset=utf-8', value.text);
    }
    return send('application/json; charset=utf-8', JSON.stringify(value));
  }
  // The bundle is created from the build output. Serve only its known asset types.
  const target = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
  const type = mime.get(path.extname(target));
  if (!target.startsWith(root) || !type) return response.writeHead(404).end();
  let content;
  try {
    content = await readFile(target);
  } catch {
    return response.writeHead(404).end();
  }
  return send(type, content);
});
server.listen(0, '127.0.0.1', () => {
  process.stdout.write(`http://127.0.0.1:${server.address().port}\n`);
});
setInterval(() => {
  if (process.ppid !== parent) process.exit();
}, 1000).unref();
