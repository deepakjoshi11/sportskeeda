import Parser from 'rss-parser';
import { readFile, mkdir, open, unlink, rename, stat, writeFile } from 'node:fs/promises';
import { escape, html } from './content.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { feedSnapshotPath } from './feed-storage.mjs';
const settings = JSON.parse(await readFile(new URL('./feeds.config.json', import.meta.url)));
const preview = process.argv.includes('--preview');
if (!preview && !settings.enabled && process.env.SK_FEEDS_ENABLED !== '1') { console.log('RSS publishing disabled'); process.exit(0); }
const parser = new Parser({ customFields: { item: ['media:thumbnail', 'media:content'] } });
const output = feedSnapshotPath(preview);
await mkdir(dirname(output), { recursive: true });
const lock = output + '.lock';
try {
  const metadata = await stat(lock);
  if (Date.now() - metadata.mtimeMs > 10 * 60 * 1000) await unlink(lock);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const handle = await open(lock, 'wx');
try {
  const rows = await readFile(output, 'utf8').then(JSON.parse, error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const existing = new Map(rows.map(item => [item.path, item]));
  let failed = false;
  for (const source of settings.sources) {
    if ((preview ? !source.preview : source.approved !== true) || source.policy !== 'headline-and-link') continue;
    try {
      const url = new URL(source.url);
      if (url.protocol !== 'https:' || url.username || url.password) throw Error('Expected approved HTTPS feed');
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw Error('HTTP ' + response.status);
      let size = 0;
      const parts = [];
      for await (const part of response.body) {
        size += part.length;
        if (size > 1500000) throw Error('Feed exceeds size limit');
        parts.push(part);
      }
      const xml = Buffer.concat(parts).toString('utf8');
      if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('DTD and entities are disabled');
      const feed = await parser.parseString(xml);
      let added = 0;
      for (const item of feed.items.slice(0, 50)) {
        const date = Date.parse(item.isoDate ?? item.pubDate);
        if (!item.title || !item.link || !Number.isFinite(date) || date > Date.now() || Date.now() - date > 14 * 86400000) continue;
        let link;
        try { link = new URL(item.link); } catch { continue; }
        if (link.protocol !== 'https:' || link.hostname !== source.articleHost || link.username || link.password) continue;
        if (source.pathPattern && !new RegExp(source.pathPattern, 'i').test(link.pathname)) continue;
        link.hash = '';
        for (const key of [...link.searchParams.keys()]) {
          if (/^(utm_|fbclid$|gclid$)/i.test(key)) link.searchParams.delete(key);
        }
        const path = '/wire/' + createHash('sha256').update(link.href).digest('hex').slice(0, 24) + '/';
        if (existing.has(path)) continue;
        const candidateImage = item['media:thumbnail']?.$?.url ?? item['media:content']?.$?.url;
        let image;
        if (source.imageHost && candidateImage) {
          try {
            const media = new URL(candidateImage);
            if (media.protocol === 'https:' && media.hostname === source.imageHost && !media.username && !media.password) image = media.href;
          } catch {}
        }
        existing.set(path, { image, path, title: html(item.title), date: new Date(date).toISOString(),
          body: '<p>Source: ' + escape(source.name) + '</p><p><a href="' + escape(link.href) + '">Read the original story</a></p>',
          type: 'post', categories: [source.category ?? 'Wire'], sourceName: source.name, sourceUrl: link.href });
        added++;
      }
      console.log(source.name + ': ' + added + ' new links');
    } catch (error) { failed = true; console.error('Feed failed:', source.name, error.message); }
  }
  const next = [...existing.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 200);
  const temporary = output + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify(next, null, 2), { mode: 0o600 });
    await rename(temporary, output);
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
  if (failed) process.exitCode = 1;
} finally {
  await handle.close();
  await unlink(lock);
}
