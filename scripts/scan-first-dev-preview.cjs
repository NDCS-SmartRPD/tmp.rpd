// Local dev preview: fixed dev API, no production connections, no deployment.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const api = 'https://api.smartrpdai.com/api/smartrpd';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
http.createServer((request, response) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
  catch { response.writeHead(400).end(); return; }
  if (pathname === '/') pathname = '/index.html';
  const target = path.resolve(root, '.' + pathname);
  if (!target.startsWith(root + path.sep) || pathname.split('/').some(part => part.startsWith('.'))
    || pathname.split('/').includes('node_modules') || !mime[path.extname(target)]) {
    response.writeHead(403).end(); return;
  }
  fs.readFile(target, (error, bytes) => {
    response.writeHead(error ? 404 : 200, {
      'Content-Type': mime[path.extname(target)], 'Cache-Control': 'no-store',
      'Content-Security-Policy': "connect-src 'self' https://api.smartrpdai.com",
    });
    if (error) { response.end(); return; }
    response.end(path.extname(target) === '.html'
      ? bytes.toString('utf8').replace(/<head([^>]*)>/i,
        `<head$1><script>window.SMARTRPD_API_BASE=${JSON.stringify(api)};</script>`)
      : bytes);
  });
}).listen(8090, '127.0.0.1', () => console.log('Dev preview: http://127.0.0.1:8090 (dev API only)'));
