'use strict';
const fs = require('fs');
const path = require('path');

/** Чтение с откатом на резервную копию. */
function load(file, accept = () => true) {
  for (const f of [file, file + '.bak']) {
    try { const value = JSON.parse(fs.readFileSync(f, 'utf8')); if (accept(value)) return value; } catch {}
  }
  return null;
}

const options = { mode: 0o600, flush: true };
// Папку удалённого аккаунта запоздавшая запись не должна создавать заново.
const gone = file => !fs.existsSync(path.dirname(file));

/** Запись через временный файл: сбой не оставит половину data.json. */
function write(file, text) {
  if (gone(file)) return;
  for (const f of [file, file + '.bak']) {
    fs.writeFileSync(f + '.tmp', text, options);
    fs.renameSync(f + '.tmp', f);
  }
}

const save = (file, data) => write(file, JSON.stringify(data, null, 2));

/* Фоновая запись: ожидание диска не подвешивает окно. */
const waiting = new Map();   // файл -> последний ещё не записанный текст
const running = new Map();   // файл -> обещание текущей записи
let epoch = 0;               // растёт при flush, чтобы фоновая запись не перезаписала более новую

async function drain(file) {
  const started = epoch;
  while (waiting.has(file) && started === epoch) {
    const text = waiting.get(file);
    try {
      for (const target of [file, file + '.bak']) {
        if (gone(file)) break;
        await fs.promises.writeFile(target + '.part', text, options);
        if (started !== epoch) break;
        fs.renameSync(target + '.part', target);
      }
    } catch {}
    if (started === epoch && waiting.get(file) === text) waiting.delete(file);
  }
}

function saveSoon(file, data) {
  waiting.set(file, JSON.stringify(data, null, 2));
  if (!running.has(file)) {
    // A flush may invalidate an in-flight write while a new save is waiting.
    const finish = () => {
      if (waiting.has(file)) return drain(file).then(finish);
      running.delete(file);
    };
    running.set(file, drain(file).then(finish));
  }
  return running.get(file);
}

/** Дописывает всё отложенное немедленно: перед выходом и переключением аккаунта. */
function flush() {
  epoch++;
  for (const [file, text] of waiting) { try { write(file, text); } catch {} }
  waiting.clear();
}

module.exports = { load, save, saveSoon, flush };
