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
const inventory = file ? {} : Object.fromEntries(await Promise.all(
  ['media', 'categories', 'tags', 'comments'].map(async kind => [kind, await collection(kind)]),
));
const migrated = new Map();
for (const post of posts) {
  if (post.status && post.status !== 'publish') continue;
  const link = new URL(post.link);
  if (link.origin !== original || !allowedPath(link.pathname)) continue;
  migrated.set(link.pathname, {
    wordpressId: post.id, path: link.pathname, title: html(post.title.rendered), body: html(post.content.rendered),
    excerpt: html(post.excerpt?.rendered), date: post.date_gmt ? post.date_gmt + 'Z' : post.date,
    author: post._embedded?.author?.[0]?.name,
    image: post._embedded?.['wp:featuredmedia']?.[0]?.source_url,
    categories: (post._embedded?.['wp:term'] ?? []).flat().filter(term => term.taxonomy === 'category').map(term => term.name),
    tags: (post._embedded?.['wp:term'] ?? []).flat().filter(term => term.taxonomy === 'post_tag').map(term => term.name),
    comments: (inventory.comments ?? []).filter(comment => comment.post === post.id).map(comment => ({
      id: comment.id, parent: comment.parent, author: comment.author_name,
      date: comment.date_gmt ? comment.date_gmt + 'Z' : comment.date, body: html(comment.content?.rendered),
    })),
    type: post.type ?? 'post'
  });
}
if (!migrated.size) throw Error('No eligible WordPress articles; existing snapshot preserved');
if (!file && migrated.size !== posts.length) throw Error('Public post/page count mismatch; existing snapshot preserved.');
if (!file) {
  const { media, categories, tags, comments } = inventory;
  await save('wordpress-inventory.json', {
    fetchedAt: new Date().toISOString(),
    counts: { posts: posts.filter(post => post.type === 'post').length, pages: posts.filter(post => post.type === 'page').length,
      media: media.length, categories: categories.length, tags: tags.length, comments: comments.length },
    media: media.map(item => ({ id: item.id, parent: item.post, url: item.source_url, mimeType: item.mime_type, alt: item.alt_text })),
    categories: categories.map(({ id, name, slug, parent, link }) => ({ id, name, slug, parent, link })),
    tags: tags.map(({ id, name, slug, link }) => ({ id, name, slug, link })),
    comments: comments.map(({ id, post, parent }) => ({ id, post, parent })),
  });
}
await save('wordpress.json', [...migrated.values()]);
console.log('Imported public WordPress entries:', migrated.size);
