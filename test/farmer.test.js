const test = require('node:test');
const assert = require('node:assert');
const { Farmer, parseBadges, inSchedule } = require('../src/farmer');

const row = (id, text, name) => `<div class="badge_row is_link"><a class="badge_row_overlay" href="https://steamcommunity.com/id/x/gamecards/${id}/"></a><span class="progress_info_bold">${text}</span><div class="badge_title">\n ${name} &nbsp;</div></div>`;

function make(settings = {}) {
  const sent = [];
  let time = 1e12;
  const client = { gamesPlayed: a => sent.push(a), webLogOn() {}, steamID: { getSteamID64: () => '1' },
    getUserOwnedApps: (_i, _o, cb) => cb(null, { apps: [] }) };
  const f = new Farmer({ client, save() {}, now: () => time,
    settings: { mode: 'off', selected: [], targets: {}, warmHours: 2, idleAfterCards: true, priority: [], blacklist: [], order: 'default', ...settings } });
  f.setOnline(true);
  return { f, sent, pass: ms => { time += ms; } };
}

test('parseBadges', () => {
  const r = parseBadges(row(440, '3 card drops remaining', 'TF &amp; 2') + row(620, 'No card drops remaining', 'P') + '<a href="?p=2">2</a>');
  assert.deepStrictEqual(r.games, [{ appid: 440, drops: 3, name: 'TF & 2' }]);
  assert.strictEqual(r.pages, 2);
  assert.throws(() => parseBadges('<html>Sign In</html>'));
});

test('прогрев вместе, затем по одной, затем часы', () => {
  const { f } = make({ mode: 'cards', selected: [9] });
  f.mergeQueue([{ appid: 1, drops: 2, name: 'a' }, { appid: 2, drops: 1, name: 'b' }]);
  assert.deepStrictEqual(f.playing, [1, 2]);
  f.library.set(2, { minutes: 130 });
  f.apply();
  assert.deepStrictEqual(f.playing, [2]);
  f.mergeQueue([]);
  assert.deepStrictEqual(f.playing, [9]);
});

test('цель по часам и пауза без кика', async () => {
  const { f, sent, pass } = make({ selected: [5], targets: { 5: 1 } });
  f.library.set(5, { appid: 5, minutes: 59 });
  f.setMode('idle');
  const count = sent.length;
  f.setBlocked(true);
  assert.strictEqual(sent.length, count);
  f.setBlocked(false);
  assert.deepStrictEqual(sent.at(-1), [5]);
  for (let i = 0; i < 24; i++) { pass(5000); await f.tick(); }
  assert.deepStrictEqual(sent.at(-1), []);
});

test('сон не засчитывается', async () => {
  const { f, pass } = make({ selected: [5], targets: { 5: 10 } });
  f.library.set(5, { appid: 5, minutes: 0 });
  f.setMode('idle');
  pass(8 * 3600000);
  await f.tick();
  assert.strictEqual(f.minutes(5), 0);
  assert.deepStrictEqual(f.playing, [5]);
});

test('приоритет, чёрный список, порядок', () => {
  const { f } = make({ mode: 'cards', warmHours: 0, order: 'fewest' });
  f.mergeQueue([{ appid: 1, drops: 3, name: 'a' }, { appid: 2, drops: 1, name: 'b' }, { appid: 3, drops: 2, name: 'c' }]);
  assert.deepStrictEqual(f.playing, [2]);
  f.settings.priority = [1]; f.apply();
  assert.deepStrictEqual(f.playing, [1]);
  f.settings.blacklist = [1, 2]; f.apply();
  assert.deepStrictEqual(f.playing, [3]);
});

test('пауза после ошибок растёт', async () => {
  const { f } = make({ mode: 'cards' });
  f.cookies = [];
  f.fetch = async () => ({ ok: false, status: 429 });
  const delays = [];
  for (let i = 0; i < 7; i++) {
    f.cookies = [];
    await f.checkCards();
    delays.push((f.nextCheck - f.now()) / 60000);
  }
  assert.deepStrictEqual(delays, [1, 2, 4, 8, 16, 30, 30]);
});

test('повреждённый файл настроек берётся из копии', () => {
  const fs = require('fs'), path = require('path'), store = require('../src/store');
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'sf-'));
  const file = path.join(dir, 'data.json');
  store.save(file, { token: 'x' });
  fs.writeFileSync(file, '{"tok');
  assert.deepStrictEqual(store.load(file), { token: 'x' });
});

test('все сразу, перезапуск, свой статус', async () => {
  const { f, sent, pass } = make({ mode: 'cards', parallel: true, restartMinutes: 1, title: 'сплю' });
  f.cookies = null;
  f.mergeQueue(Array.from({ length: 40 }, (_, i) => ({ appid: i + 1, drops: 1, name: 'g' + i })));
  assert.strictEqual(f.playing.length, 31);
  assert.strictEqual(sent.at(-1)[0], 'сплю');
  for (let i = 0; i < 12; i++) { pass(5000); await f.tick(); }
  assert.deepStrictEqual(sent.at(-1), []);
  pass(5000); await f.tick();
  assert.strictEqual(sent.at(-1).length, 32);
});

test('события выпадения и расписание', () => {
  const { f } = make({ mode: 'cards' });
  const drops = []; let done = 0;
  f.on('drop', (_n, c) => drops.push(c));
  f.on('done', () => done++);
  f.mergeQueue([{ appid: 1, drops: 3, name: 'a' }]);
  f.mergeQueue([{ appid: 1, drops: 1, name: 'a' }]);
  f.mergeQueue([]);
  assert.deepStrictEqual(drops, [2, 1]);
  assert.strictEqual(done, 1);
  const at = h => new Date(2026, 0, 1, h).getTime();
  const night = { schedule: true, from: '23:00', to: '07:00' };
  assert.deepStrictEqual([23, 3, 12].map(h => inSchedule(night, at(h))), [true, true, false]);
});

/** Идём мелкими шагами: большой разрыв считается сном компьютера. */
async function run({ f, pass }, minutes) {
  for (let i = 0; i < minutes * 2; i++) { pass(30000); await f.tick(); }
}
const games = n => Array.from({ length: n }, (_, i) => ({ appid: i + 1, drops: 2, name: 'g' + (i + 1) }));

test('игры без карточек сменяются по кругу', async () => {
  const env = make({ mode: 'cards', parallel: true, maxGames: 2, warmHours: 0, rotateHours: 0.1 });
  const { f } = env;
  f.mergeQueue(games(5));
  const seen = [];
  for (let i = 0; i < 4; i++) {
    seen.push(f.playing.join());
    await run(env, 7);
    f.mergeQueue(games(5));
    await run(env, 0.5);
  }
  assert.deepStrictEqual(seen.slice(0, 3), ['1,2', '3,4', '5,1']);
  assert.notStrictEqual(seen[3], seen[2]);
});

test('игра с выпадением остаётся, без выпадения уходит', async () => {
  const env = make({ mode: 'cards', parallel: true, maxGames: 2, warmHours: 0, rotateHours: 0.1 });
  const { f } = env;
  f.mergeQueue(games(3));
  await run(env, 7);
  f.mergeQueue([{ appid: 1, drops: 1, name: 'g1' }, ...games(3).slice(1)]);
  await run(env, 0.5);
  assert.deepStrictEqual(f.playing, [1, 3]);
});

test('все сразу ничего не дают и менять не на что: по одной по кругу', async () => {
  const env = make({ mode: 'cards', parallel: true, warmHours: 0, rotateHours: 0.1 });
  const { f } = env;
  f.mergeQueue(games(3));
  const step = async () => { await run(env, 7); f.mergeQueue(games(3)); await run(env, 0.5); return f.playing.join(); };
  assert.deepStrictEqual([await step(), await step(), await step(), await step()], ['1', '2', '3', '1']);
});

test('прогрев не считается временем без карточек', async () => {
  const env = make({ mode: 'cards', parallel: true, maxGames: 2, warmHours: 2, rotateHours: 0.1 });
  const { f } = env;
  f.mergeQueue(games(3));
  await run(env, 30);
  f.mergeQueue(games(3));
  await run(env, 0.5);
  assert.deepStrictEqual(f.playing, [1, 2]);
});

test('чёрный список не мешает окончанию фарма', () => {
  const { f } = make({ mode: 'cards', blacklist: [2] });
  const events = [];
  f.on('done', () => events.push('done'));
  f.on('nothing', () => events.push('nothing'));
  f.mergeQueue(games(2));
  f.mergeQueue(games(2).slice(1));
  f.mergeQueue(games(2).slice(1));
  assert.deepStrictEqual(events, ['done', 'nothing', 'nothing']);
});
