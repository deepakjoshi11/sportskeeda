import { archives } from '../archives.mjs';
import { entries } from '../editorial.mjs';
export const GET = async () => {
  const posts = await entries();
  const topics = await archives(posts);
  const pages = [
    { path: '/' },
    ...['sports', 'football', 'cricket', 'entertainment', 'celebrity', 'challenges'].map(desk => ({ path: `/desk/${desk}/` })),
    ...posts.filter(post => !post.sourceUrl),
    ...topics.filter(topic => topic.matches.length).map(({ path }) => ({ path })),
  ];
  const xml = value => String(value).replace(/[<>&"']/g, c => ({ '<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&apos;' })[c]);
  const body = pages.map(page => {
    const date = page.modified ?? page.date;
    return `<url><loc>${xml(new URL(page.path, 'https://sportskeeda.co.in').href)}</loc>${Number.isFinite(Date.parse(date)) ? `<lastmod>${new Date(date).toISOString()}</lastmod>` : ''}</url>`;
  }).join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
