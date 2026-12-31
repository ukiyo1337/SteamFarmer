'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { analyze, status, stale } = require('../src/achstate');
const { artOf, releasedOf, addedDates } = require('../src/catalog');

const ach = (unlocked, extra = {}) => ({ unlocked, protected: false, archived: false, ...extra });

test('игра только с защищёнными достижениями считается недоступной', () => {
  const scan = analyze([ach(true), ach(false, { protected: true }), ach(false, { archived: true })]);
  assert.strictEqual(scan.open, 0);
  assert.strictEqual(status({ done: 1, total: 3 }, scan), 'blocked');
});

test('пройденные, исключённые и непроверенные игры различаются', () => {
  const scan = analyze([ach(true), ach(false)]);
  assert.strictEqual(status({ done: 2, total: 2 }, scan), 'done');
  assert.strictEqual(status({ done: 1, total: 2 }, scan), 'open');
  assert.strictEqual(status({ done: 1, total: 2 }, scan, true), 'excluded');
  assert.strictEqual(status({ done: 1, total: 2 }, undefined), 'unknown');
  assert.strictEqual(status({ done: 0, total: 0 }, undefined), 'none');
});

test('отказ Steam помнится две недели, потом игра проверяется снова', () => {
  const scan = { done: 0, total: 2, open: 2, refused: 0, rejected: true, at: 0 };
  const day = 24 * 60 * 60 * 1000;
  assert.strictEqual(status({ done: 0, total: 2 }, scan, false, day), 'blocked');
  assert.strictEqual(stale({ done: 0, total: 2 }, scan, day), false);
  assert.strictEqual(stale({ done: 0, total: 2 }, scan, 15 * day), true);
});

test('после достижений чужого DLC остаются недоступные', () => {
  const scan = analyze([ach(true), ach(false)], 1);
  assert.strictEqual(status({ done: 1, total: 2 }, scan), 'blocked');
});

test('адреса обложек строятся по формату из магазина', () => {
  const art = artOf({ asset_url_format: 'steam/apps/5/${FILENAME}?t=1', header: 'abc/header.jpg' });
  assert.strictEqual(art.header, 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/5/abc/header.jpg?t=1');
  assert.strictEqual(art.capsule, undefined);
  assert.deepStrictEqual(artOf(undefined), {});
});

test('даты выхода и добавления в библиотеку', () => {
  assert.strictEqual(releasedOf({ steam_release_date: 20, original_release_date: 10 }), 10);
  assert.strictEqual(releasedOf(undefined), 0);
  const packages = { 1: { packageinfo: { appids: { 0: 440 } } }, 2: { packageinfo: { appids: { 0: 440, 1: 570 } } } };
  const licenses = [{ package_id: 1, time_created: 200 }, { package_id: 2, time_created: 100 }, { package_id: 3, time_created: 50 }];
  assert.deepStrictEqual(addedDates(licenses, packages), { 440: 100, 570: 100 });
});
