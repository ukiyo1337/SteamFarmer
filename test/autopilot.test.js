'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createAccounts } = require('../src/accounts');
const { createAutopilot } = require('../src/autopilot');

const wait = () => new Promise(r => setTimeout(r, 20));

test('очередь аккаунтов проходит каждый один раз и пропускает без входа', async () => {
  const accounts = createAccounts(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-')));
  accounts.remember('one', '');
  for (const name of ['two', 'three']) {
    const id = accounts.add();
    accounts.select(id);
    accounts.remember(name, '');
  }
  accounts.select('main');
  accounts.setQueue(true);
  const visited = [], ends = [];
  const services = {
    main: true, 'acc-1': false, 'acc-2': true,   // во втором аккаунте вход устарел
  };
  const service = () => ({
    settings: { mode: 'cards', stopAt: 0 }, jobRunning: () => false, loggedIn: () => services[accounts.current],
    action: async name => visited.push(`${accounts.current}:${name}`),
  });
  const pilot = createAutopilot({ accounts, service, switchTo: async id => accounts.select(id), finished: f => ends.push(f), delay: 1 });
  pilot.cardsDone();
  pilot.nothingLeft();
  await wait();
  assert.deepStrictEqual(visited, ['acc-2:mode']);
  assert.deepStrictEqual(ends, []);
  pilot.nothingLeft();
  await wait();
  pilot.nothingLeft();
  await wait();
  assert.deepStrictEqual(ends, [true], 'круг закончен один раз');
  assert.strictEqual(accounts.current, 'acc-2');
});

test('без очереди конец фарма сообщается сразу', () => {
  const ends = [];
  const pilot = createAutopilot({ accounts: { queue: false }, service: () => null, switchTo() {}, finished: f => ends.push(f) });
  pilot.cardsDone();
  pilot.nothingLeft();
  assert.deepStrictEqual(ends, [true]);
});
