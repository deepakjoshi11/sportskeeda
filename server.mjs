import { createServer } from 'node:http';
import { allowedPath, escape as e, html, original, read } from './content.mjs';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('./style.css', import.meta.url));
const port = Number(process.env.PORT ?? 3090);
const preview = process.env.HOST ?? '127.0.0.1';
const image = (post, lazy = true) => /^https?:\/\//.test(post.image ?? '')
  ? '<img alt="" ' + (lazy ? 'loading="lazy" ' : '') + 'src="' + e(post.image) + '">' : '';
const title = post => html(post.title).replace(/<[^>]*>/g, '');
const displayDate = post => Number.isFinite(Date.parse(post.date))
  ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(post.date)) : '';
const previewSlot = name => '<aside class="placement" aria-label="Local ad placeholder" data-ad-placement="' + name + '">Ad placement preview</aside>';
const card = (post, lazy = true) => '<article class="card"><a href="' + e(post.path) + '">' +
  image(post, lazy) + '<div class="card-copy"><span class="label">' + e(post.categories?.[0] ?? 'Latest') +
  '</span><h2>' + title(post) + '</h2><time>' + displayDate(post) + '</time></div></a></article>';
function shell(heading, path, body) {
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + heading + ' | Sports Keeda</title><meta name="robots" content="noindex,nofollow">' +
    '<link rel="canonical" href="' + e(original + path) + '"><link rel="stylesheet" href="/style.css">' +
    '<a class="skip" href="#content">Skip to content</a><header><a class="brand" href="/">SPORTS<span>KEEDA</span></a><nav aria-label="News sections"><a href="/">Latest</a>' +
    '<a href="/?section=Sports%20News">Sports</a><a href="/?section=Entertainment%20News">Entertainment</a>' +
    '<a href="/?section=Celebrity%20News">Celebrity</a></nav></header><main id="content">' + body +
    '</main><footer>Sports Keeda · Local migration preview</footer></html>';
}
createServer(async (req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; img-src 'self' https: http:; base-uri 'none'; frame-ancestors 'none'");
  const send = (status, type, content) => {
    res.writeHead(status, { 'Content-Type': type });
    res.end(req.method === 'HEAD' ? undefined : content);
  };
  try {
    if (!['GET', 'HEAD'].includes(req.method)) return send(405, 'text/plain', 'Method not allowed');
    const url = new URL(req.url, original);
    if (url.pathname === '/style.css') return send(200, 'text/css', css);
    if (url.pathname === '/robots.txt') return send(200, 'text/plain', 'User-agent: *\nDisallow: /\n');
    const records = [...await read('wordpress.json'), ...await read('feeds.json')].sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
    const posts = records.filter(item => item.type === 'post');
    if (url.pathname === '/') {
      const section = url.searchParams.get('section');
      const stories = section ? posts.filter(post => post.categories?.includes(section)) : posts;
      const page = Math.max(1, Number.parseInt(url.searchParams.get('page'), 10) || 1);
      const slice = stories.slice((page - 1) * 12, page * 12);
      const next = new URLSearchParams({ page: String(page + 1) });
      if (section) next.set('section', section);
      return send(200, 'text/html; charset=utf-8', shell('Sports, entertainment and culture', '/',
        '<section class="intro"><span class="label">INDEPENDENT SPORTS & CULTURE</span><h1>' +
        e(section ?? 'The stories behind the game.') + '</h1></section>' +
        (slice[0] ? '<section class="edition" aria-label="Top stories"><div class="lead">' + card(slice[0], false) +
          '</div><div class="dispatch"><h2>Also in the news</h2><ol>' + slice.slice(1, 4).map(item =>
            '<li><a href="' + e(item.path) + '"><span class="label">' + e(item.categories?.[0] ?? 'Latest') +
            '</span><strong>' + title(item) + '</strong></a></li>').join('') +
          '</ol></div></section><section aria-labelledby="latest"><h2 class="section-title" id="latest">More stories</h2><div class="grid">' +
          slice.slice(4).map(item => card(item)).join('') + '</div></section>' : '<p>No imported stories in this section.</p>') +
        (stories.length > page * 12 ? '<p><a href="/?' + e(next) + '">Next page →</a></p>' : '')));
    }
    const path = url.pathname.endsWith('/') ? url.pathname : url.pathname + '/';
    const post = allowedPath(path) && records.find(item => item.path === path);
    if (!post) return send(404, 'text/html; charset=utf-8', shell('Page unavailable', '/', '<h1>Page unavailable in this preview</h1>'));
    if (path !== url.pathname) { res.writeHead(308, { Location: path + url.search }); return res.end(); }
    return send(200, 'text/html; charset=utf-8', shell(title(post), path,
      '<article class="story"><span class="label">' + e(post.categories?.[0] ?? '') + '</span><h1>' + title(post) +
      '</h1><p class="byline">' + e(post.author) + ' · ' + displayDate(post) + '</p>' + image(post, false) +
      '<div class="body">' + html(post.body) + '</div>' +
      (post.type === 'post' && !post.sourceUrl ? previewSlot('below-article') : '') + '</article>' +
      (post.type === 'post' ? '<section class="related" aria-labelledby="read-next"><h2 class="section-title" id="read-next">Read next</h2><div class="grid">' +
        posts.filter(item => item.path !== path && item.categories?.some(category => post.categories?.includes(category)))
          .slice(0, 3).map(item => card(item)).join('') + '</div></section>' : '')));
  } catch {
    send(500, 'text/plain', 'Preview temporarily unavailable');
  }
}).listen(port, preview, () => console.log('Sports Keeda preview at http://' + preview + ':' + port));
