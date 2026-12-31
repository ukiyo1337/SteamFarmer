const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { t, dict } = require('../ui/i18n');

const root = path.join(__dirname, '..');
const cyrillic = /[А-Яа-яЁё]/;

test('переведены все строки из кода и разметки', () => {
  const used = new Set();
  for (const dir of ['src', 'ui']) {
    for (const name of fs.readdirSync(path.join(root, dir))) {
      if (!/\.(js|html)$/.test(name)) continue;
      const text = fs.readFileSync(path.join(root, dir, name), 'utf8');
      if (name.endsWith('.js') && name !== 'i18n.js') {
        for (const m of text.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) used.add(m[1].trim());
      } else if (name.endsWith('.html')) {
        for (const m of text.matchAll(/>([^<>]+)</g)) used.add(m[1].trim());
        for (const m of text.matchAll(/(?:title|placeholder|alt|aria-label)="([^"]+)"/g)) used.add(m[1].trim());
      }
    }
  }
  for (const lang of ['uk', 'en']) {
    const missing = [...used].filter(s => cyrillic.test(s) && !(s in dict[lang]));
    assert.deepStrictEqual(missing, [], lang);
  }
});

test('подстановка значений', () => {
  assert.strictEqual(t('en', 'Выбрано {0} из {1}', 3, 32), 'Selected 3 of 32');
  assert.strictEqual(t('ru', 'Выбрано {0} из {1}', 3, 32), 'Выбрано 3 из 32');
  assert.strictEqual(t('en', ' (остановлено)'), ' (stopped)');
});
