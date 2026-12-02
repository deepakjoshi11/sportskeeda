import { allowedPath, html, original, save } from './content.mjs';
import { readFile } from 'node:fs/promises';

async function collection(kind) {
  const rows = [];
  for (let page = 1; ; page++) {
    const response = await fetch(original + '/wp-json/wp/v2/' + kind + '?per_page=50&_embed=1&page=' + page,
      { signal: AbortSignal.timeout(20000), redirect: 'error' });
    if (!response.ok) throw Error(kind + ' returned HTTP ' + response.status);
    const batch = await response.json();
    if (!Array.isArray(batch)) throw Error('Unexpected WordPress response');
    rows.push(...batch);
    const total = Number(response.headers.get('x-wp-totalpages'));
    if (!Number.isInteger(total) || total < 0) throw Error('Missing WordPress pagination');
    if (page >= total) return rows;
  }
}
const file = process.argv[2];
const posts = file ? JSON.parse(await readFile(file, 'utf8')) : [
  ...await collection('posts'), ...await collection('pages')
];
const migrated = new Map();
for (const post of posts) {
  if (post.status && post.status !== 'publish') continue;
  const link = new URL(post.link);
  if (link.origin !== original || !allowedPath(link.pathname)) continue;
  migrated.set(link.pathname, {
    path: link.pathname, title: html(post.title.rendered), body: html(post.content.rendered),
    excerpt: html(post.excerpt?.rendered), date: post.date_gmt ? post.date_gmt + 'Z' : post.date,
    author: post._embedded?.author?.[0]?.name,
    image: post._embedded?.['wp:featuredmedia']?.[0]?.source_url,
    categories: (post._embedded?.['wp:term'] ?? []).flat().filter(term => term.taxonomy === 'category').map(term => term.name),
    type: post.type ?? 'post'
  });
}
if (!migrated.size) throw Error('No eligible WordPress articles; existing snapshot preserved');
await save('wordpress.json', [...migrated.values()]);
console.log('Imported public WordPress entries:', migrated.size);
