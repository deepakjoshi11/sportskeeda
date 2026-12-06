import { readFileSync } from 'node:fs';

const store = process.env.SK_CMS_STORE || new URL('./data/cms.json', import.meta.url);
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
