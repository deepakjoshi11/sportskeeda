import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { original } from '../content.mjs';
import { plain } from './editorial.mjs';

export async function archives(posts) {
  let inventory;
  try {
    inventory = JSON.parse(await readFile(resolve('data/wordpress-inventory.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const published = posts.filter(post => post.type === 'post' && !post.sourceUrl);
  return [['category', 'categories'], ['tag', 'tags']].flatMap(([taxonomy, field]) =>
    inventory[field].flatMap(term => {
      const url = new URL(term.link);
      if (url.origin !== original || !url.pathname.startsWith('/' + taxonomy + '/')) return [];
      const slug = decodeURI(url.pathname.slice(taxonomy.length + 2, -1));
      if (!slug) return [];
      const title = plain(term.name);
      const matches = published.filter(post => post[field]?.some(name => plain(name) === title));
      return [{ path: url.pathname, taxonomy, slug, title, matches }];
    }));
}
