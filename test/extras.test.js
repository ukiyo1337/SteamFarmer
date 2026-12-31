'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createMarket, average } = require('../src/market');
const { friendsInGame } = require('../src/friends');

test('цены карточек: средняя, комиссия и пауза после отказа', async () => {
  assert.strictEqual(average({ results: [{ sell_price: 10, sell_price_text: '$0.10' }, { sell_price: 20, sell_price_text: '$0.20' }] }), 15);
  assert.strictEqual(average({ results: [{ sell_price: 500, sell_price_text: '5,00₴' }] }), 0);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-')), 'market.json');
  let calls = 0;
  const fetchImpl = async () => (++calls > 1 ? { ok: false, status: 429 } :
    { ok: true, json: async () => ({ results: [{ sell_price: 115, sell_price_text: '$1.15' }] }) });
  const market = createMarket({ file, log() {}, tr: s => s, fetchImpl, delay: 0 });
  await market.refresh([1, 2, 3]);
  await market.refresh([2]);
  assert.strictEqual(calls, 2, 'после отказа не долбим площадку');
  const state = market.state([{ appid: 1, drops: 3 }, { appid: 2, drops: 5 }]);
  assert.strictEqual(state.total, 3);
  assert.strictEqual(state.known, 3);
  assert.strictEqual(state.limited, true);
});

test('друзья в игре: только друзья и только играющие', () => {
  const client = {
    myFriends: { a: 3, b: 3, c: 3, d: 2 },
    users: { a: { player_name: 'A', persona_state: 1, gameid: '440' }, b: { player_name: 'B', persona_state: 1, gameid: '0' },
      c: { player_name: 'C', persona_state: 0 }, d: { player_name: 'D', persona_state: 1, gameid: '440' } },
  };
  const data = friendsInGame(client);
  assert.deepStrictEqual(data.playing.map(f => [f.name, f.appid]), [['A', 440]]);
  assert.deepStrictEqual([data.total, data.online], [3, 2]);
});
