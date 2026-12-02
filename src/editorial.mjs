import sanitize from 'sanitize-html';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodeXML } from 'entities';
export const plain = value => decodeXML(sanitize(value ?? '', { allowedTags: [], allowedAttributes: {} })).trim();
export const entries = async () => {
  const rows = JSON.parse(await readFile(resolve('data/wordpress.json'), 'utf8'));
  if (!rows.length) throw new Error('Import WordPress content before building.');
  let wire = [];
  if (process.env.SK_FEED_PREVIEW === '1') {
    try {
      wire = JSON.parse(await readFile(resolve('data/feeds-preview.json'), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return [...rows, ...wire].sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
};
export const desks = {
  coverage: { title: 'All coverage' },
  challenges: { title: 'Sports challenges', match: post => /quiz|challenge|riddle|guess|puzzle/i.test(post.path) },
  sports: { title: 'Sports News', categories: ['Sports News', 'Sports', 'Sports Analysis', 'WNBA', 'Football', 'Cricket'] },
  football: { title: 'Football', categories: ['Football'] },
  cricket: { title: 'Cricket', categories: ['Cricket'] },
  entertainment: { title: 'Entertainment News', categories: ['Entertainment News'] },
  celebrity: { title: 'Celebrity News', categories: ['Celebrity News'] }
};



