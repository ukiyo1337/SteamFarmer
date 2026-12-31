'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createCatalog } = require('../src/catalog');

test('цены берутся в выбранной валюте и не смешиваются', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-')), 'cache.json');
  let chosen = 'usd';
  const urls = [];
  const fetchImpl = async url => {
    urls.push(url);
    return { ok: true, json: async () => ({ 440: { data: { price_overview: { initial: 999, currency: url.includes('cc=us') ? 'USD' : 'EUR' } } } }) };
  };
  const client = { steamID: null };
  const catalog = createCatalog({ file, client, log() {}, tr: s => s, fetchImpl, currency: () => chosen });
  await catalog.refresh([440]);
  assert.strictEqual(catalog.price(440).currency, 'USD');
  assert.ok(urls[0].endsWith('appids=440&cc=us'));
  chosen = 'eur';
  assert.strictEqual(catalog.price(440), undefined);
  await catalog.refresh([440]);
  assert.strictEqual(catalog.price(440).currency, 'EUR');
  catalog.flush();
});
