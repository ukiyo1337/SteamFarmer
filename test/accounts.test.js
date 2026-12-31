'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createAccounts } = require('../src/accounts');
const store = require('../src/store');

test('аккаунты: добавление, переключение, удаление вместе с папкой', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-'));
  const accounts = createAccounts(root);
  assert.strictEqual(accounts.dir(), root);
  accounts.remember('first', '');
  const id = accounts.add();
  assert.strictEqual(accounts.add(), id, 'пустой аккаунт используется повторно');
  accounts.select(id);
  accounts.remember('second', '');
  const dir = accounts.dir();
  store.save(path.join(dir, 'data.json'), { token: 'x' });
  assert.strictEqual(accounts.remove(id), false, 'текущий удалить нельзя');
  assert.strictEqual(createAccounts(root).current, id);
  accounts.select('main');
  assert.strictEqual(accounts.remove('main'), false);
  assert.strictEqual(accounts.remove(id), true);
  store.save(path.join(dir, 'data.json'), { token: 'x' });
  assert.strictEqual(fs.existsSync(dir), false, 'запоздавшая запись не возвращает папку');
});
