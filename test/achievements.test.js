const test = require('node:test');
const assert = require('node:assert');
const ach = require('../src/achievements');
const { createJobs } = require('../src/jobs');

// Мини-кодировщик бинарных KeyValues, в котором Steam присылает схему.
function kv(obj) {
  const out = [];
  for (const [key, value] of Object.entries(obj)) {
    const type = typeof value === 'object' ? 0 : typeof value === 'number' ? 2 : 1;
    out.push(Buffer.from([type]), Buffer.from(key + '\0'));
    if (type === 0) out.push(kv(value));
    else if (type === 1) out.push(Buffer.from(value + '\0'));
    else { const b = Buffer.alloc(4); b.writeInt32LE(value); out.push(b); }
  }
  out.push(Buffer.from([8]));
  return Buffer.concat(out);
}

const bit = (name, extra = {}) => ({ name, display: { name: { english: 'E ' + name, russian: 'Р ' + name }, desc: { english: 'd' } }, ...extra });
const schema = kv({ 440: { stats: {
  1: { type: 'ACHIEVEMENTS', bits: { 0: bit('A'), 1: bit('B', { permission: 2 }), 31: bit('C') } },
  2: { type: 1, name: 'kills' },
} } });

/** Поддельный Steam: хранит значения статов и отвечает настоящими protobuf-сообщениями. */
function fake() {
  const values = new Map([[1, 0]]);
  const client = {
    steamID: { getSteamID64: () => '76561198000000000' }, writes: 0,
    _send(header, body, cb) {
      if (header.msg === 818) {
        cb(ach.encode('GetStatsResponse', { game_id: 440, eresult: 1, crc_stats: 7, schema,
          stats: [...values].map(([stat_id, stat_value]) => ({ stat_id, stat_value })) }));
      } else {
        const req = ach.decode('Store', body);
        assert.strictEqual(req.crc_stats, 7);
        for (const s of req.stats) values.set(s.stat_id, s.stat_value);
        client.writes++;
        cb(ach.encode('StoreResponse', { eresult: 1 }));
      }
    },
  };
  return { client, values };
}

test('разбор схемы', () => {
  const list = ach.parseSchema(schema);
  assert.deepStrictEqual(list.map(a => [a.id, a.bit, a.protected]), [['A', 0, false], ['B', 1, true], ['C', 31, false]]);
  assert.strictEqual(list[0].name, 'Р A');
});

test('открыть всё и закрыть одно, защищённые не трогаются', async () => {
  const { client, values } = fake();
  assert.deepStrictEqual(await ach.change(client, 440, null, true), { changed: 2, skipped: 1, refused: 0 });
  assert.strictEqual(values.get(1), 0x80000001);
  await ach.change(client, 440, ['C'], false);
  assert.strictEqual(values.get(1), 1);
  assert.deepStrictEqual((await ach.read(client, 440)).list.map(a => a.unlocked), [true, false, false]);
});

test('постепенный режим и отмена', async () => {
  const { client } = fake();
  const logs = [];
  let waits = 0;
  const jobs = createJobs({ client, onGame: async () => {}, log: t => logs.push(t), notify() {}, sleep: async () => { waits++; } });
  await jobs.start([{ appid: 440, ids: null, name: 'TF' }], true, 5).promise;
  assert.strictEqual(client.writes, 2);
  assert.strictEqual(waits, 1);
  assert.match(logs.at(-1), /Открыто достижений: 2/);
  assert.strictEqual(jobs.state(), null);
});

test('естественный порядок: частые первыми', async () => {
  const { client, values } = fake();
  const seen = [];
  const fetchImpl = async () => ({ ok: true, json: async () => ({ achievementpercentages: { achievements: [{ name: 'A', percent: '3.5' }, { name: 'C', percent: '80' }] } }) });
  const jobs = createJobs({ client, fetchImpl, onGame: async () => seen.push(values.get(1)), log() {}, notify() {}, sleep: async () => {} });
  await jobs.start([{ appid: 440, ids: null, name: 'TF' }], true, 1, 'natural').promise;
  assert.deepStrictEqual(seen, [0x80000000, 0x80000001]);
});

test('очередь переживает выход и продолжается', async () => {
  const { client, values } = fake();
  let saved = null, release;
  const make = sleep => createJobs({ client, onGame: async () => {}, log() {}, notify() {}, sleep,
    persist: d => { saved = d && JSON.parse(JSON.stringify(d)); } });
  const first = make(() => new Promise(r => { release = r; }));
  const run = first.start([{ appid: 440, ids: null, name: 'TF' }], true, 10).promise;
  while (!release) await new Promise(r => setImmediate(r));
  first.suspend(); release(); await run;
  assert.strictEqual(saved.index, 0);
  assert.strictEqual(saved.changed, 1);
  saved.nextAt = 0;
  await make(async () => {}).resume(saved);
  assert.strictEqual(saved, null);
  assert.strictEqual(values.get(1), 0x80000001);
});
