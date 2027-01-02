'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const store = require('../src/store');
const { createAccounts } = require('../src/accounts');
const { createService } = require('../src/service');
const { createTelegram } = require('../src/telegram');
const { createDeals } = require('../src/deals');
const { Farmer, parseBadges } = require('../src/farmer');

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'steamfarmer-test-'));
  // Let pending file handles close before Windows retries temporary directory removal.
  t.after(() => fs.promises.rm(dir, { force: true, recursive: true, maxRetries: 4 }));
  return dir;
}
function service(t) {
  const app = createService({ dir: temp(t), vault: { available: () => false } });
  t.after(() => app.stop());
  return app;
}
test('hour targets are isolated between new profiles', async t => {
  const a = service(t), b = service(t);
  await a.action('target', { appid: 501, hours: 42 });
  assert.equal(b.settings.targets[501], undefined);
});
test('malformed backups are rejected before changing settings', async t => {
  const a = service(t);
  const before = structuredClone(a.backup());
  for (const patch of [{ format: 2 }, { settings: [] }, { settings: { lang: 'en', hidden: {} } },
    { settings: { ...before.settings, targets: { 5: '12' } } }, { meta: { 7: { tags: {} } } }]) {
    assert.equal(await a.restore({ ...before, ...patch }), false);
    assert.deepEqual(a.backup(), before);
  }
});
test('restore replaces old notes and wishlist targets', async t => {
  const a = service(t), clean = structuredClone(a.backup());
  await a.action('meta', { appid: 12, note: 'old', tags: ['old'] });
  await a.restore({ ...clean, priceTargets: { 'US:12': 123 } });
  await a.restore(clean);
  assert.deepEqual(a.backup(), clean);
});
test('a structurally broken profile index uses its backup', t => {
  const dir = temp(t), a = createAccounts(dir);
  a.remember('one', '');
  a.select(a.add());
  fs.writeFileSync(path.join(dir,'accounts.json'), '{"list":null}');
  assert.equal(createAccounts(dir).current, a.current);
});
test('a write immediately after flush is not lost', async t => {
  const file = path.join(temp(t),'one.json');
  const old = store.saveSoon(file, { v: 1 });
  store.flush();
  await Promise.all([old, store.saveSoon(file, { v: 2 })]);
  assert.equal(store.load(file).v, 2);
  assert.equal(store.load(file+'.bak').v, 2);
});
test('a profile header alone is not evidence of an empty badge list', () => {
  assert.throws(() => parseBadges('<div class="profile_small_header"></div>'));
  assert.throws(() => parseBadges('<script>g_steamID=false;</script><div class="badges_sheet">'));
});
function makeFarmer() {
  const f = new Farmer({ settings: { mode:'cards', priority:[], blacklist:[], selected:[], targets:{} },
    client: { gamesPlayed() {}, getUserOwnedApps: (_,opts,cb) => cb(null, { apps: [] }) }, save() {} });
  f.setOnline(true);
  f.cookies = [];
  return f;
}
test('a late card response cannot finish a manually stopped session', async () => {
  const f = makeFarmer();
  f.mergeQueue([{ appid: 1, drops: 3 }]);
  let done = 0;
  f.on('done', () => done++);
  f.page = async () => ({ pages: 1, games: [] });
  const check = f.checkCards();
  f.setMode('off');
  await check;
  assert.equal(done, 0);
  assert.equal(f.queue.length, 1);
});
test('late library response cannot refill a logged-out profile', async () => {
  const f = makeFarmer();
  let finish;
  f.client.getUserOwnedApps = (_,opts,cb) => { finish = cb; };
  const pending = f.loadLibrary();
  f.reset();
  finish(null, { apps: [{appid: 8, name: 'other profile'}] });
  await pending;
  assert.equal(f.library.size, 0);
});
test('wishlist ignores a response after reset', async t => {
  const d = createDeals({file:path.join(temp(t),'deals.json'), log() {}, tr:s=>s,
    fetchImpl: async () => ({ok:true, json:async () => ({response:{}})})});
  const result = d.refresh({steamid:'123',force:true});
  d.reset();
  await result;
  assert.equal(d.state().at,0);
});
test('Telegram reports failed delivery and does not persist unencrypted keys', async t => {
  let failed = false;
  const file = path.join(temp(t), 'tg.json'), key = '123456:'+'a'.repeat(30);
  const tg = createTelegram({file, vault:{available:()=>false}, fetchImpl:async()=>({
    status:failed?403:200,json:async()=>({ok:!failed,result:[{message:{chat:{id:1,type:'private'}}}]})
  })});
  assert.equal((await tg.connect(key,'hello')).ok, true);
  assert.ok(!fs.readFileSync(file,'utf8').includes(key));
  failed = true;
  tg.send('test');
  assert.equal(await tg.flush(),false);
});

test('invalid menu state does not hide the home page after restart', t => {
  const dir = temp(t);
  store.save(path.join(dir, 'data.json'), {settings:{hidden:['home','games','cards'],selected:null,scale:0}});
  const s = createService({dir,vault:{available:()=>false}});
  t.after(()=>s.stop());
  assert.deepEqual(s.settings.hidden,['cards']);
  assert.deepEqual(s.settings.selected,[]);
  assert.equal(s.settings.scale,100);
});

test('manual stop clears the timer and pending power action', async t => {
  const s = service(t);
  await s.action('settings',{afterFarm:'shutdown'});
  await s.action('timer',{minutes:20});
  await s.action('mode',{mode:'off'});
  assert.equal(s.settings.stopAt,0);
  assert.equal(s.settings.afterFarm,'none');
});

test('late license data is ignored after catalog reset', async t => {
  const { createCatalog } = require('../src/catalog');
  const c = createCatalog({file:path.join(temp(t),'cache.json'),tr:s=>s,log(){},
    client:{getProductInfo:async()=>({packages:{1:{packageinfo:{appids:[21]}}}})}});
  const request = c.refreshAdded([{package_id:1,time_created:555}]);
  c.reset();
  await request;
  assert.equal(c.added(21),undefined);
});

test('reset during an automatic switch cannot restart a stopped queue', async () => {
  const {createAutopilot} = require('../src/autopilot');
  const accounts = {current:'main', queue:true, next:()=> 'acc-1'};
  const events = [];
  const pilot = createAutopilot({accounts, delay:1, finished:()=>events.push('done'),
    service:()=>({settings:{mode:'cards'},jobRunning:()=>false,loggedIn:()=>true,action:name=>events.push(name)}),
    switchTo:async id=>{accounts.current=id;pilot.reset();}});
  pilot.nothingLeft();
  await new Promise(r=>setTimeout(r,25));
  assert.equal(accounts.current,'acc-1');
  assert.deepEqual(events,[]);
});
