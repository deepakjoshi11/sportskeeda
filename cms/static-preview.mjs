import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.avif': 'image/avif', '.pdf': 'application/pdf', '.webp': 'image/webp', '.woff2': 'font/woff2',
};
export async function servePreview(req, res, url, directory) {
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
  const path = decodeURIComponent(url.pathname);
  const parts = path.split('/').filter(Boolean);
  if (parts.some(part => part.startsWith('.') || part.includes('\\') || part.includes(':') || part.includes('\0'))) {
    res.writeHead(404).end(); return;
  }
  const relative = extname(path) && !path.endsWith('/') ? parts.join('/') : [...parts, 'index.html'].join('/');
  const target = resolve(directory, relative);
  if (!target.startsWith(directory + sep) || !mime[extname(target)]) { res.writeHead(404).end(); return; }
  let file;
  try { file = await open(target, 'r'); } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    res.writeHead(404).end('Page unavailable'); return;
  }
  try {
    res.setHeader('Content-Type', mime[extname(target)]);
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
    if (req.method === 'HEAD') { res.writeHead(200).end(); return; }
    await pipeline(createReadStream(target, { fd: file.fd, autoClose: false }), res);
  } finally { await file.close(); }
}
