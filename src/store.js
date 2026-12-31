'use strict';
const fs = require('fs');
const path = require('path');

/** Чтение с откатом на резервную копию. */
function load(file) {
  for (const f of [file, file + '.bak']) {
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  }
  return null;
}

/** Запись через временный файл: сбой не оставит половину data.json. */
function save(file, data) {
  // Папку удалённого аккаунта запоздавшая запись не должна создавать заново.
  if (!fs.existsSync(path.dirname(file))) return;
  const text = JSON.stringify(data, null, 2);
  for (const f of [file, file + '.bak']) {
    fs.writeFileSync(f + '.tmp', text, { mode: 0o600, flush: true });
    fs.renameSync(f + '.tmp', f);
  }
}

module.exports = { load, save };
