'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createService } = require('../src/service');

const vault = { available: () => false };
const make = () => createService({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'sf-')), vault, locale: 'ru' });

test('проверка настроек и перенос через резервную копию', async () => {
  const from = make(), to = make();
  await from.action('settings', { hidden: ['friends', 'home', 'x'], scale: '100', rotateHours: 4, afterFarm: 'shutdown', selected: [5, 5] });
  assert.deepStrictEqual(from.settings.hidden, ['friends'], 'обзор убрать нельзя');
  assert.strictEqual(from.settings.scale, 100, 'строка вместо числа не принимается');
  await from.action('savePreset', { name: 'кооп' });
  await from.action('target', { appid: 5, hours: 10 });
  await from.action('meta', { appid: 5, note: 'пройти', tags: ['a'] });
  const copy = JSON.parse(JSON.stringify(from.backup()));
  assert.ok(!('afterFarm' in copy.settings) && !('mode' in copy.settings));
  assert.strictEqual(await to.restore({ app: 'other' }), false);
  assert.strictEqual(await to.restore(copy), true);
  const s = to.settings;
  assert.deepStrictEqual([s.rotateHours, s.hidden, s.selected, s.targets, s.presets, s.afterFarm],
    [4, ['friends'], [5], { 5: 10 }, [{ name: 'кооп', ids: [5] }], 'none']);
  assert.strictEqual((await to.action('state')).meta[5].note, 'пройти');
  from.stop();
  to.stop();
});
