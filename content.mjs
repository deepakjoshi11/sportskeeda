import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import sanitize from 'sanitize-html';
import { randomUUID } from 'node:crypto';
export const data = new URL('./data/', import.meta.url);
export const original = 'https://sportskeeda.co.in';
export const allowedPath = path => /^\/(?:[a-z0-9_%.-]+\/)+$/i.test(path) && !path.split('/').some(part => part === '.' || part === '..');
export const html = content => sanitize(content || '', {
  allowedTags: [...sanitize.defaults.allowedTags, 'img', 'figure', 'figcaption'],
  allowedAttributes: { a: ['href'], img: ['src', 'alt', 'width', 'height', 'loading'] },
  allowedSchemes: ['https', 'http', 'mailto'], allowProtocolRelative: false
});
export const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function read(name) {
  try { return JSON.parse(await readFile(new URL(name, data), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
export async function save(name, rows) {
  await mkdir(data, { recursive: true });
  const tmp = new URL(randomUUID() + '.tmp', data);
  await writeFile(tmp, JSON.stringify(rows, null, 2));
  await rename(tmp, new URL(name, data));
}
