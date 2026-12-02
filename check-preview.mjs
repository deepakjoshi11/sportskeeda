import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { read } from './content.mjs';

const base = 'http://127.0.0.1:3097';
const child = spawn(process.execPath, [new URL('./server.mjs', import.meta.url).pathname
  .replace(/^\/([a-z]:)/i, '$1')], { env: { ...process.env, PORT: '3097', HOST: '127.0.0.1' } });
try {
  const [message] = await once(child.stdout, 'data');
  assert.match(String(message), /Sports Keeda preview/);
  const rows = await read('wordpress.json');
  assert.ok(rows.length > 0);
  for (const post of rows) {
    const response = await fetch(base + post.path);
    assert.equal(response.status, 200, post.path);
    assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
    const body = await response.text();
    assert.ok(body.includes('rel="canonical"'));
    assert.doesNotMatch(body, /<script\b/i);
  }
  for (const path of ['/welcome-to-the-sports-emoji-challenge/', '/can-you-guess-all-3-legends-silhouette-mystery-format/',
    '/can-you-score-10-10-in-our-ultimate-sports-trivia-challenge/']) {
    assert.ok(rows.some(row => row.path === path && row.body));
    const query = '?utm_source=taboola&utm_medium=native&utm_content=test';
    const response = await fetch(base + path.slice(0, -1) + query, { redirect: 'manual' });
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('location'), path + query);
  }
  assert.equal((await fetch(base)).status, 200);
  assert.equal((await fetch(base + '/missing-preview-article/')).status, 404);
  console.log('Passed route, canonical, no-script and campaign redirect checks for', rows.length, 'imported entries.');
} finally { child.kill(); }
