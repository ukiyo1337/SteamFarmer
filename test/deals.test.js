'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createDeals } = require('../src/deals');

test('скидки сортируются, о каждой уведомляем один раз', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-')), 'deals.json');
  const item = (appid, pct) => ({ appid, name: 'G' + appid, best_purchase_option: { discount_pct: pct, formatted_final_price: '$1', final_price_in_cents: '100' } });
  const fetchImpl = async url => ({ ok: true, json: async () => ({ response: url.includes('GetWishlist') ?
    { items: [{ appid: 1 }, { appid: 2 }] } : { store_items: [item(1, 0), item(2, 50)] } }) });
  const notes = [];
  const deals = createDeals({ file, log() {}, tr: (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i]), notify: t => notes.push(t), fetchImpl });
  await deals.refresh({ steamid: '1' });
  await deals.refresh({ steamid: '1', force: true });
  assert.deepStrictEqual(deals.state().items.map(g => g.appid), [2, 1]);
  assert.strictEqual(notes.length, 1);
  assert.match(notes[0], /G2 −50%/);
});

test('цель по цене, самая низкая цена и выход игры', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-')), 'deals.json');
  let cents = 1500, soon = true;
  const fetchImpl = async url => ({ ok: true, json: async () => ({ response: url.includes('GetWishlist') ? { items: [{ appid: 7 }] } :
    { store_items: [{ appid: 7, name: 'Seven', release: { is_coming_soon: soon }, best_purchase_option: { final_price_in_cents: String(cents), formatted_final_price: `$${cents / 100}` } }] } }) });
  const notes = [];
  const deals = createDeals({ file, log() {}, tr: (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i]), notify: t => notes.push(t), fetchImpl });
  const refresh = () => deals.refresh({ steamid: '1', force: true });
  await refresh();
  deals.setTarget(7, 10);
  assert.strictEqual(deals.state().items[0].target, 10);
  soon = false;
  await refresh();
  assert.deepStrictEqual(notes, ['Вышла игра из списка желаемого: Seven']);
  cents = 999;
  await refresh();
  await refresh();
  assert.strictEqual(notes.length, 2);
  assert.match(notes[1], /Seven теперь стоит \$9\.99/);
  cents = 2000;
  await refresh();
  assert.strictEqual(deals.state().items[0].low, 999);
});
