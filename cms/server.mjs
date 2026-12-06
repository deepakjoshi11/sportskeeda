import { feedSnapshotPath } from '../feed-storage.mjs';
import { openAnalytics, reportDay } from './analytics.mjs';
import { campaignQuizzes } from '../src/campaign-quizzes.mjs';
import { adSettings } from '../ad-settings.mjs';
import { createServer } from 'node:http';
import { randomBytes, randomInt, createHmac, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { ownerRecoveryEmail, recoveryAvailable, sendRecoveryCode } from './recovery.mjs';
import { resolve } from 'node:path';
import { servePreview } from './static-preview.mjs';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { escape as e, html, allowedPath } from '../content.mjs';

const hosted = process.argv.includes('--staging');
const prefix = hosted ? '/cms' : '';
const port = Number((hosted && process.env.PORT) || process.env.SK_CMS_PORT || 4330);
let previewDirectory = resolve('dist');
let buildSlot = 0;
const configuredOrigin = process.env.SK_CMS_ORIGIN;
const origin = configuredOrigin ? new URL(configuredOrigin).origin : `http://127.0.0.1:${port}`;
if (configuredOrigin && (!origin.startsWith('https://') || configuredOrigin !== origin)) {
  throw Error('SK_CMS_ORIGIN must be an HTTPS origin without a path.');
}
if (hosted && !configuredOrigin) throw Error('Set SK_CMS_ORIGIN to the temporary HTTPS address.');
const indexableSite = process.env.SK_INDEXABLE === '1' && origin === 'https://sportskeeda.co.in';
const secureCookie = configuredOrigin ? '; Secure' : '';
const cookiePath = prefix || '/';
const root = new URL('../', import.meta.url);
const store = process.env.SK_CMS_STORE ? pathToFileURL(process.env.SK_CMS_STORE) : new URL('data/cms.json', root);
mkdirSync(new URL('data/', root), { recursive: true });
function read(url, fallback) {
  try { return JSON.parse(readFileSync(url, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}
let analytics;
function usage() { return analytics ??= openAnalytics(store); }
const db = read(store, { users: [], entries: {}, audit: [] });
const originals = new Map(read(new URL('data/wordpress.json', root), []).map(post => [post.path, post]));
const permissions = { create: 'Create drafts', edit: 'Edit drafts', publish: 'Publish or unpublish', delete: 'Trash or restore content', users: 'Manage logins and permissions', build: 'Rebuild the local preview' };
const sessions = new Map();
const resets = new Map();
const recoveryKey = randomBytes(32);
const codeHash = (username, code) => createHmac('sha256', recoveryKey).update(`${username}:${code}`).digest();
let recoveryRequests = [];
const revoke = username => {
  for (const [id, value] of sessions) if (value.username === username) sessions.delete(id);
};
const bootstrapFile = new URL('data/cms-owner-once.txt', root);
const secret = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
function passwordRecord(value) {
  const salt = secret();
  return { salt, hash: scryptSync(value, salt, 64).toString('hex') };
}
function save(actor, action, target, change) {
  const updated = structuredClone(db);
  change(updated);
  updated.audit.unshift({ actor, action, target, at: new Date().toISOString() });
  updated.audit = updated.audit.slice(0, 500);
  const tmp = new URL(`cms-${secret()}.tmp`, store);
  writeFileSync(tmp, JSON.stringify(updated, null, 2), { mode: 0o600, flag: 'wx' });
  renameSync(tmp, store);
  Object.assign(db, updated);
}
const check = (user, action) => Boolean(user?.active && (user.owner || user.permissions.includes(action)));
const field = (name, label, value = '', type = 'text') => {
  const input = `<input name="${name}" type="${type}" value="${e(value)}">`;
  if (type !== 'password') return `<label>${label}${input}</label>`;
  return `<label for="cms-password-${name}">${label}</label><span class="cms-password">${input.replace('<input ', `<input id="cms-password-${name}" `)}<button type="button" data-password-toggle aria-label="Show password" aria-controls="cms-password-${name}" aria-pressed="false" hidden><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/><path class="cms-eye-slash" d="m4 4 16 16"/></svg></button></span>`;
};
const area = (name, label, value = '') => `<label>${label}<textarea name="${name}">${e(value)}</textarea></label>`;
const csrf = session => `<input type="hidden" name="csrf" value="${session.csrf}">`;
const form = (action, body, session) => `<form method="post" action="${action}">${session ? csrf(session) : ''}${body}</form>`;
const button = (text, action = '') => `<button${action ? ` name="action" value="${action}"` : ''}>${text}</button>`;
const accountFields = user => field('username', 'Username', user?.username) + field('password', user ? 'New password (optional, at least 12 characters)' : 'Password (at least 12 characters)', '', 'password');
const validRecoveryEmail = value => typeof value === 'string' && value.length <= 254 &&
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
function passwordValid(value) { return value.length >= 12 && value.length <= 200; }
if (process.argv.includes('--bootstrap-owner')) {
  if (process.env.SK_CMS_TEST_SETUP) throw Error('Bootstrap is unavailable in test setup.');
  const owner = db.users.find(account => account.owner);
  if (owner && !owner.mustChange) throw Error('An owner password is already active. Use the recovery flow.');
  const username = owner && owner.username !== 'sportskeeda-owner' ? owner.username : 'admin@sportskeeda';
  if (db.users.some(account => !account.owner && account.username === username)) throw Error('The owner username is already assigned.');
  const temporary = secret();
  const availableUntil = Date.now() + 60 * 60000;
  const credentials = passwordRecord(temporary);
  try { unlinkSync(bootstrapFile); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  writeFileSync(bootstrapFile, `Username: ${username}\nTemporary password: ${temporary}\nExpires: ${new Date(availableUntil).toISOString()}\n`, { mode: 0o600, flag: 'wx' });
  save(username, 'temporary-owner-issued', username, updated => {
    const account = updated.users.find(user => user.owner);
    const patch = { username, ...credentials, active: true, owner: true, permissions: [], mustChange: true, availableUntil, used: false };
    if (account) Object.assign(account, patch); else updated.users.push(patch);
  });
  console.log('One-time owner login saved to data/cms-owner-once.txt.');
  process.exit(0);
}
const initialPassword = process.env.SK_CMS_SETUP_PASSWORD;
const initialDeadline = Date.parse(process.env.SK_CMS_SETUP_EXPIRES ?? '');
delete process.env.SK_CMS_SETUP_PASSWORD;
delete process.env.SK_CMS_SETUP_EXPIRES;
if (hosted && origin.endsWith('.hostingersite.com') && initialPassword) {
  const username = 'admin@sportskeeda';
  const now = Date.now();
  const owner = db.users.find(account => account.owner);
  const expired = owner?.username === username && owner.active && owner.mustChange &&
    Number.isFinite(owner.availableUntil) && owner.availableUntil <= now;
  if (db.users.length && !expired) {
    console.info('CMS owner bootstrap skipped: an account already exists.');
  } else if (!passwordValid(initialPassword) || !(initialDeadline > now && initialDeadline <= now + 60 * 60000)) {
    console.info('CMS owner bootstrap skipped: password or expiry is invalid.');
  } else {
    const credentials = passwordRecord(initialPassword);
    save(username, 'temporary-owner-issued', username, updated => {
      const account = updated.users.find(user => user.owner);
      const temporary = { username, ...credentials, active: true, owner: true,
        permissions: [], mustChange: true, availableUntil: initialDeadline, used: false };
      if (account) Object.assign(account, temporary);
      else updated.users.push(temporary);
    });
    console.info('CMS one-time owner login is ready.');
  }
}
const missing = 'This account does not have permission for that action.';
let build = 'No preview build run from the CMS yet.';
let building = false;
let rebuildQueued = false;
let attempts = [];
const stagingFeeds = hosted && origin === 'https://hybrid-sienna-aardvark-56.hostingersite.com';
const productionFeeds = hosted && indexableSite && process.env.SK_FEEDS_ENABLED === '1';
const feedsScheduled = stagingFeeds || productionFeeds;
const feedSources = read(new URL('feeds.config.json', root), { sources: [] }).sources;
let publishedFeedSnapshot;
let feedCheckedAt;
let feedResult = 'Waiting for the first check.';
function runPreviewCommand(args, env = process.env) {
  return new Promise(resolveExit => {
    const child = spawn(process.execPath, args, {
      cwd: fileURLToPath(root), env, stdio: 'inherit', windowsHide: true, timeout: 180000,
    });
    child.once('error', () => resolveExit(false));
    child.once('exit', code => resolveExit(code === 0));
  });
}

async function rebuildPreview({ refreshFeeds = false } = {}) {
  if (building) {
    if (!refreshFeeds) rebuildQueued = true;
    return;
  }
  building = true;
  build = 'Building…';
  let feedSnapshot;
  try {
    if (refreshFeeds) {
      const snapshot = feedSnapshotPath(stagingFeeds);
      const refreshed = await runPreviewCommand(stagingFeeds ? ['feeds.mjs', '--preview'] : ['feeds.mjs']);
      feedCheckedAt = new Date();
      feedResult = refreshed ? 'Feed check completed.' : 'Some feeds could not be checked. See runtime logs.';
      const current = read(snapshot, []);
      feedSnapshot = JSON.stringify(current);
      if (current.length === 0 || publishedFeedSnapshot === feedSnapshot) {
        build = refreshed ? 'Feed check completed. No new links.' : 'Feed check incomplete. See runtime logs.';
        console.info(build);
        return;
      }
    }
    const target = hosted ? resolve('data', `staging-build-${buildSlot}`) : resolve('dist');
    const ok = await runPreviewCommand(['node_modules/astro/bin/astro.mjs', 'build', '--outDir', target], {
      ...process.env,
      SK_INDEXABLE: indexableSite ? '1' : '0',
      SK_FEED_PREVIEW: stagingFeeds ? '1' : process.env.SK_FEED_PREVIEW ?? '0',
    });
    if (hosted && ok) {
      previewDirectory = target;
      buildSlot = 1 - buildSlot;
      if (feedSnapshot) {
        publishedFeedSnapshot = feedSnapshot;
        console.info('RSS snapshot published in the current site build.');
      }
    }
    build = ok ? 'Preview rebuilt.' : 'Build failed. See runtime logs.';
  } catch {
    build = 'Preview refresh failed. The last successful build is still being served.';
  } finally {
    building = false;
    if (rebuildQueued) {
      rebuildQueued = false;
      void rebuildPreview();
    }
  }
}

if (feedsScheduled) {
  const refresh = () => void rebuildPreview({ refreshFeeds: true });
  setTimeout(refresh, 3000).unref();
  setInterval(refresh, 60 * 60 * 1000).unref();
}
function page(res, status, title, body, user, session) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  const document = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${e(title)} | Sports Keeda CMS</title><link rel="stylesheet" href="/cms.css"><script src="/password.js" defer></script><body${user ? '' : ' class="cms-auth"'}><header><a href="/">Sports Keeda <b>CMS</b></a>${user ? form('/logout', button('Sign out'), session) : ''}</header><main><h1>${e(title)}</h1>${body}</main></body></html>`;
  res.end(prefix ? document.replace(/\b(href|action|src)="\/(?!\/)/g, '$1="' + prefix + '/') : document);
}
function redirect(res, path) { res.writeHead(303, { Location: prefix + path }); res.end(); }
async function readForm(req, maxBytes = 350000) {
  if (!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) throw new Error('Invalid form.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Form is too large.');
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}
function effective(path) {
  return db.entries[path]?.draft ?? db.entries[path]?.published ?? originals.get(path);
}
function entryState(path) {
  const row = db.entries[path];
  if (row?.deleted) return 'Trash';
  if (row?.draft) return row.published || originals.has(path) && !row.unpublished ? 'Draft changes' : 'Draft';
  return row?.unpublished ? 'Unpublished' : 'Published';
}
function editor(path, user, session) {
  const post = path ? effective(path) : undefined;
  if (path && !post) return '<p>Content unavailable.</p>';
  if (entryState(path) === 'Trash') {
    return check(user, 'delete') ? form('/content', `<input type="hidden" name="original" value="${e(path)}">${button('Restore from trash', 'restore')}`, session) : '<p>In trash.</p>';
  }
  const tools = [
    check(user, path ? 'edit' : 'create') && button('Save draft', 'draft'),
    check(user, 'publish') && check(user, path ? 'edit' : 'create') && button('Publish entered content', 'publish'),
    path && db.entries[path]?.draft && check(user, 'publish') && button('Publish saved draft', 'publish-saved'),
    path && check(user, 'publish') && button('Unpublish', 'unpublish'),
    path && check(user, 'delete') && button('Move to trash', 'delete'),
  ].filter(Boolean).join(' ');
  return form('/content', `<input type="hidden" name="original" value="${e(path)}">
    <input type="hidden" name="revision" value="${db.entries[path]?.revision ?? 0}">
    ${path ? `<p>URL <code>${e(path)}</code> · ${entryState(path)}</p>` : field('path', 'URL path (example /match-report/)')}
    ${field('title', 'Headline', post?.title)}${field('author', 'Writer name', post?.author)}
    <label>Content type<select name="type"><option value="post">Article</option><option value="page"${post?.type === 'page' ? ' selected' : ''}>Page</option></select></label>
    ${field('categories', 'Categories (comma separated)', post?.categories?.join(', '))}
    ${field('image', 'Featured image HTTPS URL', post?.image, 'url')}
    ${area('excerpt', 'Standfirst', post?.excerpt)}${area('seoDescription', 'Search description', post?.seoDescription)}
    ${area('directAnswer', 'At a glance (answer visible on the article)', post?.directAnswer)}
    ${area('body', 'Article body (safe HTML)', post?.body)}
    <div class="actions">${tools}</div>`, session);
}
const passwordScript = readFileSync(new URL('./password.js', import.meta.url));
const stylesheet = readFileSync(new URL('./style.css', import.meta.url));
createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; script-src 'self'; img-src https://sportskeeda.co.in; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  if (configuredOrigin) res.setHeader('Strict-Transport-Security', 'max-age=86400');
  if (req.headers.host !== new URL(origin).host) return page(res, 400, 'Invalid host', '');
  const url = new URL(req.url, origin);
  if (hosted && url.pathname === prefix) {
    return redirect(res, '/');
  }
  if (hosted && !url.pathname.startsWith(prefix + '/')) {
    if (indexableSite) res.removeHeader('X-Robots-Tag');
    try { return await servePreview(req, res, url, previewDirectory); }
    catch { if (!res.headersSent) res.writeHead(400).end('Preview request failed'); return; }
  }
  if (hosted) url.pathname = url.pathname.slice(prefix.length);
  const token = /(?:^|;\s*)sk_cms=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
  const key = token && digest(token);
  const session = key && sessions.get(key);
  const user = session?.expires > Date.now() && db.users.find(item => item.username === session.username && item.active);
  try {
    if (req.method === 'GET' && url.pathname === '/password.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      return res.end(passwordScript);
    }
    if (req.method === 'GET' && url.pathname === '/cms.css') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
      return res.end(stylesheet);
    }
    if (req.method === 'POST') {
      if (req.headers.origin !== origin) return page(res, 403, 'Request rejected', '');
      if (url.pathname === '/metrics') {
        const values = await readForm(req, 512);
        const kind = values.get('kind');
        const path = values.get('path') ?? '';
        const row = db.entries[path];
        const article = !row?.deleted && !row?.unpublished &&
          (row?.published ?? originals.get(path))?.type === 'post';
        const game = Object.hasOwn(campaignQuizzes, path) || ['/game/quick-play/', '/game/dare-to-play/'].includes(path);
        if (kind !== 'view' || !article) {
          if (kind !== 'game' || !game) return res.writeHead(204).end();
        }
        usage().record(kind + ':' + path);
        return res.writeHead(204).end();
      }
      const values = await readForm(req);
      const get = name => values.get(name)?.trim() ?? '';
      const password = values.get('password') ?? '';
      const username = get('username').toLowerCase();
      if (url.pathname === '/setup' && process.env.SK_CMS_TEST_SETUP === '1' && process.env.SK_CMS_STORE && !db.users.length) {
        if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username) || !passwordValid(password)) throw Error('Enter a valid username and a password of 12–200 characters.');
        save(username, 'setup', username, updated => updated.users.push({ username, ...passwordRecord(password), active: true, owner: true, permissions: [] }));
        return redirect(res, '/');
      }
      if (url.pathname === '/forgot') {
        const now = Date.now();
        recoveryRequests = recoveryRequests.filter(at => now - at < 3600000);
        const account = db.users.find(item => item.username === username && item.active);
        const recipient = account?.recoveryEmail || (account?.owner ? ownerRecoveryEmail : undefined);
        if (recoveryAvailable && recoveryRequests.length < 5 && validRecoveryEmail(recipient) && now - (resets.get(username)?.issued ?? 0) > 60000) {
          recoveryRequests.push(now);
          const code = String(randomInt(0, 1000000)).padStart(6, '0');
          const pending = { hash: codeHash(username, code), issued: now, expires: now + 600000, tries: 0 };
          resets.set(username, pending);
          try { await sendRecoveryCode(recipient, username, code); }
          catch { if (resets.get(username) === pending) resets.delete(username); console.error('CMS recovery email delivery failed.'); }
        }
        return redirect(res, '/?reset');
      }
      if (url.pathname === '/reset') {
        const request = resets.get(username);
        const code = get('code');
        if (!passwordValid(password)) throw Error('Choose a password of 12–200 characters.');
        if (!request || request.expires <= Date.now() || request.tries >= 5 || !/^\d{6}$/.test(code)) {
          return page(res, 400, 'Recovery code not accepted', '<a href="/?forgot">Request a new code</a>');
        }
        request.tries++;
        if (!timingSafeEqual(request.hash, codeHash(username, code))) return page(res, 400, 'Recovery code not accepted', '<a href="/?reset">Try again</a>');
        const account = db.users.find(item => item.username === username && item.active);
        if (!account) return page(res, 400, 'Recovery code not accepted', '');
        const credentials = passwordRecord(password);
        save(username, 'password-recovered', username, updated => {
          Object.assign(updated.users.find(item => item.username === username), credentials, { mustChange: false, used: true });
        });
        resets.delete(username);
        revoke(username);
        if (account.owner) { try { unlinkSync(bootstrapFile); } catch {} }
        return redirect(res, '/');
      }
      if (url.pathname === '/login') {
        attempts = attempts.filter(at => Date.now() - at < 60000);
        if (attempts.length >= 8) return page(res, 429, 'Try again in a minute', '');
        attempts.push(Date.now());
        const account = db.users.find(item => item.username === username && item.active);
        const candidate = scryptSync(password.slice(0, 200), account?.salt ?? 'invalid-account-salt', 64);
        if (!account || account.mustChange && (account.used || account.availableUntil <= Date.now()) || password.length > 200 || !timingSafeEqual(candidate, Buffer.from(account.hash, 'hex'))) return page(res, 401, 'Sign-in failed', '<a href="/">Try again</a>');
        if (account.mustChange) {
          save(username, 'temporary-password-used', username, updated => { updated.users.find(item => item.username === username).used = true; });
        }
        attempts = [];
        for (const [id, value] of sessions) if (value.expires <= Date.now()) sessions.delete(id);
        const fresh = secret();
        sessions.set(digest(fresh), { username, csrf: secret(), expires: Date.now() + 8 * 3600000 });
        res.setHeader('Set-Cookie', `sk_cms=${fresh}; Path=${cookiePath}; HttpOnly; SameSite=Strict; Max-Age=28800${secureCookie}`);
        return redirect(res, '/');
      }
      if (!user || get('csrf') !== session.csrf) return page(res, 403, 'Request rejected', '');
      if (url.pathname === '/logout') {
        sessions.delete(key);
        res.setHeader('Set-Cookie', `sk_cms=; Path=${cookiePath}; HttpOnly; SameSite=Strict; Max-Age=0${secureCookie}`);
        return redirect(res, '/');
      }
      if (url.pathname === '/change-password') {
        if (!passwordValid(password) || timingSafeEqual(scryptSync(password, user.salt, 64), Buffer.from(user.hash, 'hex'))) {
          throw Error('Choose a different password of 12–200 characters.');
        }
        if (!user.mustChange) {
          const current = values.get('current') ?? '';
          if (current.length > 200 || !timingSafeEqual(scryptSync(current, user.salt, 64), Buffer.from(user.hash, 'hex'))) throw Error('The current password is incorrect.');
        }
        save(user.username, 'password-changed', user.username, updated => {
          Object.assign(updated.users.find(item => item.username === user.username), passwordRecord(password), { mustChange: false });
        });
        resets.delete(user.username);
        revoke(user.username);
        if (user.owner) { try { unlinkSync(bootstrapFile); } catch {} }
        res.setHeader('Set-Cookie', `sk_cms=; Path=${cookiePath}; HttpOnly; SameSite=Strict; Max-Age=0${secureCookie}`);
        return redirect(res, '/');
      }
      if (user.mustChange) return page(res, 403, 'Change the temporary password first', '<a href="/">Continue</a>');
      if (url.pathname === '/content') {
        const path = get('original') || get('path');
        const action = get('action');
        const existing = effective(path);
        const row = db.entries[path];
        if (!allowedPath(path) || /^\/(?:desk|wire|brand|cms|_astro|category|tag|wp-content)(?:\/|$)/i.test(path)) throw Error('Enter a valid, unused article or page path.');
        if (!get('original') && (existing || path !== path.toLowerCase() || /\./.test(path))) throw Error('Use a unique lowercase URL without dots.');
        if (get('original') && !existing) throw Error('Content unavailable.');
        const need = { draft: existing ? 'edit' : 'create', publish: existing ? 'edit' : 'create', 'publish-saved': 'publish', unpublish: 'publish', delete: 'delete', restore: 'delete' }[action];
        if (!need || !check(user, need) || action === 'publish' && !check(user, 'publish')) return page(res, 403, 'Access denied', missing, user, session);
        if ((row?.revision ?? 0) !== Number(get('revision')) && action !== 'restore') throw Error('This entry changed. Reopen it before saving.');
        if (row?.deleted && action !== 'restore') throw Error('Restore this item before making changes.');
        let post;
        if (action === 'publish-saved') {
          post = row?.draft;
          if (!post) throw Error('No saved draft.');
        }
        if (action === 'draft' || action === 'publish') {
          const title = get('title');
          const body = html(get('body'));
          const image = get('image');
          if (!title || title.length > 240 || !body.trim()) throw Error('Enter a headline and article body.');
          if (image && new URL(image).protocol !== 'https:') throw Error('Use an HTTPS featured image.');
          post = { ...existing, path, title: e(title), body, author: get('author'), image,
            categories: get('categories').split(',').map(item => item.trim()).filter(Boolean),
            type: get('type') === 'page' ? 'page' : 'post', excerpt: get('excerpt'), seoDescription: get('seoDescription'),
            directAnswer: get('directAnswer'), date: existing?.date ?? new Date().toISOString(), modified: new Date().toISOString() };
        }
        save(user.username, action, path, updated => {
          const entry = updated.entries[path] ??= {};
          entry.revision = (entry.revision ?? 0) + 1;
          if (action === 'draft') entry.draft = post;
          if (action.startsWith('publish')) {
            entry.published = post;
            entry.unpublished = false;
            delete entry.draft;
          }
          if (action === 'unpublish') entry.unpublished = true;
          if (action === 'delete') entry.deleted = true;
          if (action === 'restore') { entry.deleted = false; entry.unpublished = true; }
        });
        if (hosted && action !== 'draft') void rebuildPreview();
        return redirect(res, '/?edit=' + encodeURIComponent(path));
      }
      if (url.pathname === '/ads') {
        if (!user.owner) return page(res, 403, 'Access denied', missing, user, session);
        if ((db.ads?.revision ?? 0) !== Number(get('revision'))) throw Error('Ad settings changed. Reopen the form before saving.');
        const taboola = get('taboola');
        const publisher = get('publisher');
        const feedSlot = get('feedSlot');
        if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(taboola) || !/^ca-pub-\d{16}$/.test(publisher) || !/^(?:\d{1,20})?$/.test(feedSlot)) {
          throw Error('Enter a valid Taboola publisher name, AdSense publisher ID, and optional numeric ad unit ID.');
        }
        save(user.username, 'update-ad-settings', 'ads', updated => {
          updated.ads = { taboola, publisher, feedSlot, revision: (updated.ads?.revision ?? 0) + 1 };
        });
        if (hosted) void rebuildPreview();
        return redirect(res, '/?ads');
      }
      if (url.pathname === '/accounts') {
        if (!check(user, 'users')) return page(res, 403, 'Access denied', missing, user, session);
        const account = db.users.find(item => item.username === username);
        if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username) || account?.owner || username === user.username ||
            Boolean(account) !== (get('mode') === 'edit') || ((!account || password) && !passwordValid(password))) throw Error('Check the username and password. The owner and your own permissions cannot be changed here.');
        const recoveryEmail = values.has('recoveryEmail') ? get('recoveryEmail') : account?.recoveryEmail;
        if ((!account || values.has('recoveryEmail')) && !validRecoveryEmail(recoveryEmail)) throw Error('Enter a valid recovery email address.');
        const selected = values.getAll('permissions').filter(permission => Object.hasOwn(permissions, permission) && check(user, permission));
        if (account && !user.owner && account.permissions.some(permission => !check(user, permission))) {
          return page(res, 403, 'Access denied', missing, user, session);
        }
        save(user.username, 'account', username, updated => {
          const record = updated.users.find(item => item.username === username) ?? { username, owner: false };
          if (!account) updated.users.push(record);
          Object.assign(record, { active: values.has('active'), permissions: selected, recoveryEmail: recoveryEmail || undefined }, password ? { ...passwordRecord(password), mustChange: true, used: false, availableUntil: Date.now() + 86400000 } : {});
        });
        revoke(username);
        resets.delete(username);
        return redirect(res, '/?accounts');
      }
      if (url.pathname === '/feeds/refresh') {
        if (!user.owner) return page(res, 403, 'Access denied', missing, user, session);
        if (!feedsScheduled) return page(res, 409, 'Feed publishing is disabled', '<a href="/?feeds">Back to RSS feeds</a>', user, session);
        if (building) return page(res, 409, 'A build is already running', '<a href="/?feeds">Back to RSS feeds</a>', user, session);
        void rebuildPreview({ refreshFeeds: true });
        return redirect(res, '/?feeds');
      }
      if (url.pathname === '/build') {
        if (!check(user, 'build')) return page(res, 403, 'Access denied', missing, user, session);
        void rebuildPreview();
        return redirect(res, '/');
      }
      return page(res, 404, 'Page unavailable', '', user, session);
    }
    if (req.method !== 'GET' || url.pathname !== '/') return page(res, 404, 'Page unavailable', '');
    if (url.searchParams.has('forgot')) return page(res, 200, 'Forgot password',
      recoveryAvailable ? form('/forgot', field('username', 'Username') + button('Email a recovery code'))
        : '<p>Email recovery is unavailable until the CMS operator configures SMTP.</p><a href="/">Back to sign in</a>');
    if (url.searchParams.has('reset')) return page(res, 200, 'Reset password',
      '<p>If the account is eligible and email delivery succeeds, a code will arrive in the recovery inbox.</p>' +
      form('/reset', field('username', 'Username') + field('code', 'Six-digit code') + field('password', 'New password', '', 'password') + button('Set password')));
    if (!user) return page(res, 200, 'Sign in', form('/login', accountFields() + button('Sign in')) + '<a href="/?forgot">Forgot password?</a>');
    if (user.mustChange || url.searchParams.has('password')) return page(res, 200, 'Change password',
      form('/change-password', (user.mustChange ? '<p>Set a permanent password to unlock the CMS.</p>' : field('current', 'Current password', '', 'password')) +
        field('password', 'New password (at least 12 characters)', '', 'password') + button('Set password'), session), user, session);
    const menu = `<nav><a href="/">Content</a><a href="/?password">Change password</a>${check(user, 'create') ? '<a href="/?new">New content</a>' : ''}${check(user, 'users') ? '<a href="/?accounts">Users and permissions</a>' : ''}${user.owner ? '<a href="/?ads">Ad settings</a><a href="/?analytics">Analytics</a><a href="/?feeds">RSS feeds</a>' : ''}</nav>`;
    if (url.searchParams.has('feeds')) {
      if (!user.owner) return page(res, 403, 'Access denied', missing, user, session);
      const snapshot = read(feedSnapshotPath(stagingFeeds), []);
      const shownAt = feedCheckedAt?.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
      const sources = feedSources.filter(source => stagingFeeds ? source.preview : source.approved);
      return page(res, 200, 'RSS feeds', menu + `
        <p class="cms-status" role="status">${feedsScheduled ? 'Automatic checks run hourly while the app is running.' : 'Automatic checks are disabled.'}
          ${shownAt ? 'Last check: ' + e(shownAt) + ' IST. ' + e(feedResult) : ''} ${e(build)}</p>
        ${feedsScheduled && !building ? form('/feeds/refresh', button('Check feeds now'), session) : ''}
        <div class="cms-report-table"><table><caption>Configured sources</caption><thead><tr><th scope="col">Source</th><th scope="col">Saved stories</th></tr></thead><tbody>
          ${sources.map(source => `<tr><th scope="row"><a href="${e(source.url)}">${e(source.name)}</a></th><td>${snapshot.filter(item => item.sourceName === source.name).length}</td></tr>`).join('')}
        </tbody></table></div>
        <h2>Latest imported links</h2>${snapshot.length ? `<ul class="entries">${snapshot.slice(0, 20).map(item =>
          `<li><a href="${e(origin + item.path)}">${html(item.title).replace(/<[^>]*>/g, '')}</a><small>${e(item.sourceName)}</small></li>`).join('')}</ul>` : '<p>No links have been imported yet.</p>'}`, user, session);
    }
    if (url.searchParams.has('analytics')) {
      if (!user.owner) return page(res, 403, 'Access denied', missing, user, session);
      const reports = usage();
      const today = reportDay();
      const days = [today, ...reports.dates().filter(day => day !== today)];
      const requestedDay = url.searchParams.get('day');
      const day = days.includes(requestedDay) ? requestedDay : today;
      const rows = new Map();
      for (const [key, count] of Object.entries(reports.totals(day))) {
        const [kind, path] = key.split(':');
        const row = rows.get(path) ?? { views: 0, games: 0 };
        if (kind === 'view') row.views = count;
        if (kind === 'game') row.games = count;
        rows.set(path, row);
      }
      const titles = { '/game/quick-play/': 'Quick Play', '/game/dare-to-play/': 'Dare to Play' };
      const ordered = [...rows].sort((a, b) => (b[1].views + b[1].games) - (a[1].views + a[1].games));
      const summary = ordered.reduce((totals, [, row]) => ({ views: totals.views + row.views, games: totals.games + row.games }), { views: 0, games: 0 });
      return page(res, 200, 'Content analytics', menu + `
        <form method="get"><input type="hidden" name="analytics" value="1"><label>Reporting day · IST
          <select name="day">${days.map(date => `<option${date === day ? ' selected' : ''}>${e(date)}</option>`).join('')}</select></label><button>View day</button></form>
        <div class="cms-queues"><span>Article views <strong>${summary.views}</strong></span><span>Game clicks <strong>${summary.games}</strong></span></div>
        <p>Counts recorded activity from this deployment. Repeat visits can count again.</p>
        ${ordered.length ? `<div class="cms-report-table"><table><caption>Activity by content</caption><thead><tr><th scope="col">Content</th><th scope="col">Views</th><th scope="col">Game clicks</th></tr></thead><tbody>
          ${ordered.map(([path, row]) => `<tr><th scope="row">${titles[path] || e(path)}</th><td>${row.views}</td><td>${row.games}</td></tr>`).join('')}
        </tbody></table></div>` : '<p>No activity recorded for this day.</p>'}`, user, session);
    }
    if (url.searchParams.has('ads')) {
      if (!user.owner) return page(res, 403, 'Access denied', missing, user, session);
      const ads = adSettings(db.ads);
      return page(res, 200, 'Ad settings', menu + `<p class="cms-status" role="status">${e(build)}</p>` +
        form('/ads', `<input type="hidden" name="revision" value="${db.ads?.revision ?? 0}"><fieldset><legend>Publisher tags</legend>
          ${field('taboola', 'Taboola publisher name', ads.taboola)}
          ${field('publisher', 'AdSense publisher ID', ads.publisher)}
          ${field('feedSlot', 'AdSense homepage feed unit ID (optional)', ads.feedSlot)}
          <p>Leave the feed unit blank to disable its ad rows. Use IDs approved for your site.</p>
        </fieldset>` + button('Save ad settings'), session), user, session);
    }
    if (url.searchParams.has('accounts')) {
      if (!check(user, 'users')) return page(res, 403, 'Access denied', missing, user, session);
      const accounts = db.users.filter(item => !item.owner && item.username !== user.username);
      const editing = accounts.find(item => item.username === url.searchParams.get('user'));
      const boxes = Object.entries(permissions).filter(([name]) => check(user, name)).map(([name, label]) =>
        `<label class="check"><input name="permissions" value="${name}" type="checkbox"${editing?.permissions.includes(name) ? ' checked' : ''}>${label}</label>`).join('');
      return page(res, 200, 'Users and permissions', menu +
        `<ul>${accounts.map(item => `<li><a href="/?accounts&user=${encodeURIComponent(item.username)}">${e(item.username)}</a> · ${item.active ? 'Active' : 'Disabled'}</li>`).join('')}</ul><a href="/?accounts">New login</a>` +
        form('/accounts', `<input type="hidden" name="mode" value="${editing ? 'edit' : 'new'}">` +
          (editing ? `<input type="hidden" name="username" value="${e(editing.username)}"><h2>${e(editing.username)}</h2>` + field('password','New password (optional)', '', 'password') : accountFields()) +
          `<label>Recovery email <input name="recoveryEmail" type="email" maxlength="254" required value="${e(editing?.recoveryEmail ?? '')}"></label><fieldset><legend>Permissions</legend>${boxes}<label class="check"><input type="checkbox" name="active"${!editing || editing.active ? ' checked' : ''}>Login enabled</label></fieldset>` + button('Save login'), session), user, session);
    }
    if (url.searchParams.has('edit') || url.searchParams.has('new')) {
      if (url.searchParams.has('new') && !check(user, 'create')) return page(res, 403, 'Access denied', missing, user, session);
      return page(res, 200, url.searchParams.has('new') ? 'New content' : 'Edit content', menu + editor(url.searchParams.get('edit') ?? '', user, session), user, session);
    }
    const paths = [...new Set([...originals.keys(), ...Object.keys(db.entries)])];
    const queueFor = state => state === 'Draft' || state === 'Draft changes' ? 'Review queue' : state;
    const queues = ['All content', 'Published', 'Review queue', 'Unpublished', 'Trash'];
    const requestedQueue = url.searchParams.get('queue');
    const queue = queues.includes(requestedQueue) ? requestedQueue : queues[0];
    const query = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const stories = paths.map(path => {
      const item = effective(path);
      const title = item?.title ? html(item.title).replace(/<[^>]*>/g, '') : e(path);
      const state = entryState(path);
      return { path, title, state, type: item?.type === 'page' ? 'Page' : 'Article', time: Date.parse(item?.modified ?? item?.date) || 0 };
    }).sort((a, b) => b.time - a.time);
    const counts = new Map(queues.map(name => [name, 0]));
    counts.set(queues[0], stories.length);
    for (const story of stories) {
      const name = queueFor(story.state);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const results = stories.filter(story =>
      (queue === queues[0] || queueFor(story.state) === queue) &&
      (!query || `${story.path} ${story.title}`.toLowerCase().includes(query)));
    const cards = queues.map(name => {
      const params = new URLSearchParams({ queue: name, ...(query ? { q: query } : {}) });
      return `<a href="/?${e(params.toString())}"${queue === name ? ' aria-current="page"' : ''}><span>${e(name)}</span><strong>${counts.get(name)}</strong></a>`;
    }).join('');
    return page(res, 200, 'Editorial desk', menu + `<p class="cms-status" role="status">Signed in as ${e(user.username)}. ${e(build)}</p>
      <div class="cms-queues" aria-label="Editorial queues">${cards}</div>
      <section class="cms-content-panel" aria-labelledby="cms-queue-title">
        <div class="cms-content-tools"><h2 id="cms-queue-title">${e(queue)}</h2>
          <form method="get"><input type="hidden" name="queue" value="${e(queue)}"><label>Search content<input type="search" name="q" value="${e(query)}"></label><button>Search</button></form>
        </div>
        ${results.length ? `<ul class="entries">${results.map(({ path, title, state, type }) =>
          `<li><div><a href="/?edit=${encodeURIComponent(path)}">${title}</a><span class="cms-entry-path">${e(path)}</span></div><span class="cms-entry-meta">${type} <small>${state}</small></span></li>`).join('')}</ul>` : '<p>No content matches this view.</p>'}
      </section>`
      + (check(user, 'build') ? form('/build', button('Rebuild site'), session) : ''), user, session);
  } catch (error) {
    const message = error.code ? 'The CMS could not save this request.' : error.message;
    return page(res, 400, 'Check the request', `<p>${e(message)}</p><a href="/">Return to the editorial desk</a>`, user, session);
  }
}).listen(port, hosted ? '0.0.0.0' : '127.0.0.1', () => console.log(`Sports Keeda CMS · ${origin}`));
