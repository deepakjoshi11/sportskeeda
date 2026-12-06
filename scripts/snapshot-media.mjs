import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { original } from '../content.mjs';

const [inventory, posts] = await Promise.all(['wordpress-inventory', 'wordpress'].map(async name =>
  JSON.parse(await readFile(new URL(`../data/${name}.json`, import.meta.url), 'utf8'))));
const uploads = resolve('data/release-media');
const types = new Map([
  ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.png', 'image/png'],
  ['.webp', 'image/webp'], ['.gif', 'image/gif'], ['.avif', 'image/avif'], ['.pdf', 'application/pdf'],
]);
const candidates = [
  ...inventory.media.filter(item => item.mimeType.startsWith('image/')).map(item => item.url),
  ...posts.flatMap(post => [post.image, ...post.body.matchAll(/https:\/\/sportskeeda\.co\.in\/wp-content\/uploads\/[^"'\s<>]+/gi)].map(value => typeof value === 'string' ? value : value?.[0])),
];
const urls = new Map();
for (const candidate of candidates) {
  if (!candidate) continue;
  const url = new URL(candidate);
  const path = decodeURIComponent(url.pathname);
  const type = types.get(path.slice(path.lastIndexOf('.')).toLowerCase());
  if (url.origin !== original || !type || !/^\/wp-content\/uploads\/(?:[\w-]+\/)+[\w .()-]+$/u.test(path)) continue;
  const target = resolve(uploads, '.' + path);
  if (target.startsWith(uploads + sep)) urls.set(target, { url, type });
}
const queue = [...urls];
const failures = [];
let ready = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const [target, { url, type }] = queue.shift();
    try {
      if (await access(target).then(() => true, () => false)) { ready++; continue; }
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) });
      if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== type) throw Error(`HTTP ${response.status} or unexpected content type`);
      let size = 0;
      const parts = [];
      for await (const part of response.body) {
        size += part.length;
        if (size > 20_000_000) throw Error('Image exceeds size limit');
        parts.push(part);
      }
      if (!size) throw Error('Empty image');
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, Buffer.concat(parts));
      ready++;
    } catch (error) { failures.push({ path: url.pathname, reason: error.message }); }
  }
}));
await writeFile('data/wordpress-media-report.json', JSON.stringify({ ready, total: urls.size, failures }, null, 2));
console.log(`Copied ${ready} of ${urls.size} eligible public image and document URLs. Failures: ${failures.length}.`);
if (failures.length) process.exitCode = 1;
