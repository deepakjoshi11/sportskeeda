import { access } from 'node:fs/promises';
const snapshot = new URL('../data/wordpress.json', import.meta.url);
try {
  await access(snapshot);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  await import('../import-wordpress.mjs');
}
