export const GET = () => new Response(process.env.SK_INDEXABLE === '1'
  ? 'User-agent: *\nDisallow: /cms/\nSitemap: https://sportskeeda.co.in/sitemap.xml\n'
  : 'User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
