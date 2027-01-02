'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createFeed } = require('../src/feed');
const { createTelegram } = require('../src/telegram');
const store = require('../src/store');

const temp = name => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-')), name);

test('интерфейс получает только изменившиеся игры', () => {
  const feed = createFeed(() => 1000);
  let list = [{ appid: 1, minutes: 1 }, { appid: 2, minutes: 5 }];
  const first = feed.since('a', () => list);
  assert.strictEqual(first.full.length, 2);
  assert.deepStrictEqual(feed.since('a', () => assert.fail('не пересчитывать'), first.seq), { seq: first.seq });
  list = [{ appid: 1, minutes: 2 }];
  const next = feed.since('b', () => list, first.seq);
  assert.deepStrictEqual([next.changed, next.removed], [[{ appid: 1, minutes: 2 }], [2]]);
  assert.ok(feed.since('b', () => list, 5).full, 'номер от прежнего аккаунта не подходит');
});

test('фоновая запись: сохраняется последнее, flush дописывает сразу', async () => {
  const file = temp('cache.json');
  store.saveSoon(file, { n: 1 });
  await store.saveSoon(file, { n: 2 });
  assert.deepStrictEqual(store.load(file), { n: 2 });
  const pending = store.saveSoon(file, { n: 3 });
  store.saveSoon(file, { n: 4 });
  store.flush();
  assert.deepStrictEqual(store.load(file), { n: 4 });
  await pending;
  assert.deepStrictEqual(store.load(file), { n: 4 });
});

test('Telegram: подключение, склейка сообщений, ключ не хранится открыто', async () => {
  const sent = [];
  const fetchImpl = async (url, options) => ({ status: 200, json: async () => {
    if (url.endsWith('/getUpdates')) return { ok: true, result: [{ message: { chat: { id: 7, type: 'private', first_name: 'Ann' } } }] };
    sent.push(JSON.parse(options.body));
    return { ok: true, result: {} };
  } });
  const vault = { available: () => true, encrypt: s => Buffer.from(s).toString('base64'), decrypt: s => Buffer.from(s, 'base64').toString() };
  const file = temp('telegram.json');
  const telegram = createTelegram({ file, vault, fetchImpl });
  assert.strictEqual((await telegram.connect('bad', 'hi')).error, 'token');
  const token = '123456:' + 'a'.repeat(35);
  assert.deepStrictEqual(await telegram.connect(token, 'hi'), { ok: true, name: 'Ann' });
  telegram.send('one');
  telegram.send('two');
  await telegram.flush();
  assert.deepStrictEqual(sent.map(m => m.text), ['hi', 'one\ntwo']);
  assert.ok(!fs.readFileSync(file, 'utf8').includes(token));
  assert.strictEqual(createTelegram({ file, vault }).state().connected, true);
  telegram.disconnect();
  assert.strictEqual(createTelegram({ file, vault }).state().connected, false);
});
