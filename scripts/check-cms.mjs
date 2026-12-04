import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
const dir = await mkdtemp(join(tmpdir(), 'sk-cms-'));
const store = join(dir, 'cms.json');
const port = 4391;
const hosted = process.argv.includes('--staging');
const local = 'http://127.0.0.1:' + port;
const origin = hosted ? local.replace('http:', 'https:') : local;
const prefix = hosted ? '/cms' : '';
const cms = spawn(process.execPath, ['cms/server.mjs', ...(hosted ? ['--staging'] : [])], { env: { ...process.env, SK_CMS_STORE: store, SK_CMS_PORT: String(port), SK_CMS_TEST_SETUP: "1", SK_CMS_ORIGIN: hosted ? origin : "" }, stdio: ['ignore','pipe','inherit'] });
const password = randomBytes(20).toString('hex');
try {
  await Promise.race([once(cms.stdout,'data'), once(cms,'exit').then(() => { throw Error('CMS did not start'); })]);
  async function request(path='/', body, cookie) {
    const headers = { host: new URL(origin).host, ...(cookie ? { cookie } : {}) };
    if (body) Object.assign(headers, {origin, 'content-type':'application/x-www-form-urlencoded'});
    return fetch(local + prefix + path, {headers, method: body ? 'POST' : 'GET', body: body ? new URLSearchParams(body) : undefined, redirect:'manual'});
  }
  async function login(username, credential = password) {
    const res = await request('/login',{username,password:credential});
    assert.equal(res.status,303);
    if (hosted) assert.match(res.headers.get('set-cookie'), /Path=\/cms;.*Secure/);
    const cookie = res.headers.get('set-cookie').split(';')[0];
    const home = await (await request('/',null,cookie)).text();
    const csrf = /name="csrf" value="([^"]+)"/.exec(home)[1];
    return { cookie, csrf };
  }
  async function action(user,path,body,expected=303) {
    const res = await request(path,{...body,csrf:user.csrf},user.cookie);
    assert.equal(res.status,expected,await res.text());
  }
  assert.equal((await request('/setup',{username:'owner',password})).status,303);
  const owner=await login('owner');
  await action(owner,'/accounts',{username:'writer',password,active:'on',permissions:'create'},400);
  await action(owner,'/accounts',{username:'writer',password,active:'on',permissions:'create',recoveryEmail:'writer@example.com'});
  assert.equal(JSON.parse(await readFile(store,'utf8')).users.find(user => user.username === 'writer').recoveryEmail, 'writer@example.com');
  const temporary=await login('writer');
  assert.equal((await request('/login',{username:'writer', password})).status,401);
  const permanent = randomBytes(20).toString('hex');
  await action(temporary,'/content',{path:'/blocked/',action:'draft'},403);
  await action(temporary,'/change-password',{password:permanent});
  const writer=await login('writer',permanent);
  assert.equal((await request('/reset',{username:'writer',code:'000000',password:permanent})).status,400);
  const article={path:'/cms-smoke-story/',revision:'0',title:'CMS smoke story',body:'<p>Article body</p><script>removed()</script>',directAnswer:'A direct answer.'};
  await action(writer,'/content',{...article,action:'publish'},403);
  await action(writer,'/content',{...article,action:'draft'});
  await action(owner,'/content',{original:article.path,revision:'1',action:'publish-saved'});
  if (hosted) {
    await action(owner, '/build', {});
    const path = local + article.path;
    let page;
    for (let count = 0; count < 240; count++) {
      page = await fetch(path, { headers: { host: new URL(origin).host } });
      if (page.ok) break;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.equal(page.status, 200);
    const rendered = await page.text();
    assert.match(rendered, /A direct answer/);
    assert.match(rendered, /rel="canonical" href="https:\/\/sportskeeda\.co\.in\/cms-smoke-story\/"/);
    assert.match(rendered, /name="robots" content="noindex,nofollow"/);
    assert.match(rendered, /"@type":"NewsArticle"/);
    const sitemap = await fetch(local + '/sitemap.xml', { headers: { host: new URL(origin).host } });
    assert.equal(sitemap.status, 200);
    assert.match(await sitemap.text(), /https:\/\/sportskeeda\.co\.in\/cms-smoke-story\//);
    const privateStore = await fetch(local + '/data/cms.json', { headers: { host: new URL(origin).host } });
    assert.equal(privateStore.status, 404);
  }
  let record = JSON.parse(await readFile(store,'utf8')).entries[article.path];
  assert.equal(record.published.body,'<p>Article body</p>');
  await action(owner,'/content',{original:article.path,revision:'2',action:'delete'});
  await action(owner,'/content',{original:article.path,action:'restore'});
  record = JSON.parse(await readFile(store,'utf8')).entries[article.path];
  assert.equal(record.deleted,false);
  assert.equal(record.unpublished,true);
  await action(owner,'/accounts',{username:'writer',mode:'edit'});
  assert.equal((await request('/content',{...article,csrf:writer.csrf,action:'draft'},writer.cookie)).status,403);
  console.log('Verified setup, login, restricted writer, approval, HTML sanitization, trash, restore and session revocation.');
} finally {
  if (cms.exitCode === null) { cms.kill(); await once(cms,'exit'); }
  await rm(dir,{recursive:true,force:true});
}
