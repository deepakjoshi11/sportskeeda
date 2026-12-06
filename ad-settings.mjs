import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const store = process.env.SK_CMS_STORE || resolve('data/cms.json');
export function adSettings(saved = {}) {
  return {
    taboola: saved.taboola ?? 'cloudmedia-network',
    publisher: saved.publisher ?? 'ca-pub-6869087048261072',
    feedSlot: saved.feedSlot ?? process.env.SK_FEED_ADSENSE_SLOT ?? '',
  };
}

export function loadAdSettings() {
  try {
    return adSettings(JSON.parse(readFileSync(store, 'utf8')).ads);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return adSettings();
  }
}
