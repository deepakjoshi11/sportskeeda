import { resolve } from 'node:path';

export function feedSnapshotPath(preview, store = process.env.SK_CMS_STORE) {
  const name = preview ? 'feeds-preview.json' : 'feeds.json';
  return store ? resolve(store + '.' + name) : resolve('data', name);
}
