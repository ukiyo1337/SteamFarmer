'use strict';
// Несколько аккаунтов: у каждого своя папка с токеном, настройками и кэшем.
// Первый аккаунт остаётся в корневой папке, чтобы обновление программы ничего не потеряло.
const fs = require('fs');
const path = require('path');
const store = require('./store');

const MAIN = 'main';
const LIMIT = 10;

function createAccounts(root) {
  fs.mkdirSync(root, { recursive: true });
  const file = path.join(root, 'accounts.json');
  const data = { current: MAIN, list: [], ...store.load(file, v => Array.isArray(v?.list)) };
  const valid = id => id === MAIN || (typeof id === 'string' && /^acc-\d+$/.test(id));
  data.list = data.list.filter((a, i, list) => valid(a?.id) && list.findIndex(b => b?.id === a.id) === i);
  if (!data.list.some(a => a.id === MAIN)) data.list.unshift({ id: MAIN, name: '', avatar: '' });
  if (!data.list.some(a => a.id === data.current)) data.current = MAIN;
  const save = () => store.save(file, data);
  const find = id => data.list.find(a => a.id === id);

  const dir = (id = data.current) => (id === MAIN ? root : path.join(root, 'accounts', id));

  return {
    MAIN,
    dir,
    get queue() { return data.queue === true; },
    setQueue(on) { data.queue = on === true; save(); },
    /** Следующий по кругу аккаунт, в который входили и который ещё не обработан. */
    next(done) {
      const from = data.list.findIndex(a => a.id === data.current);
      for (let k = 1; k < data.list.length; k++) {
        const account = data.list[(from + k) % data.list.length];
        if (account.name && !done.has(account.id)) return account.id;
      }
      return null;
    },
    get current() { return data.current; },
    list: () => data.list.map(a => ({ ...a, current: a.id === data.current })),
    select(id) {
      if (!find(id)) return false;
      fs.mkdirSync(dir(id), { recursive: true });
      const previous = data.current;
      data.current = id;
      try { save(); } catch (error) { data.current = previous; throw error; }
      return true;
    },
    add() {
      // Пустой аккаунт, в который так и не вошли, используем повторно.
      const empty = data.list.find(a => !a.name && a.id !== data.current);
      if (empty) return empty.id;
      if (data.list.length >= LIMIT) return null;
      const next = 1 + Math.max(0, ...data.list.map(a => Number(a.id.slice(4)) || 0));
      const id = `acc-${next}`;
      fs.mkdirSync(dir(id), { recursive: true });
      data.list.push({ id, name: '', avatar: '' });
      save();
      return id;
    },
    remove(id) {
      if (id === MAIN || id === data.current || !find(id)) return false;
      data.list = data.list.filter(a => a.id !== id);
      save();
      fs.rmSync(dir(id), { recursive: true, force: true });
      return true;
    },
    remember(name, avatar) {
      const account = find(data.current);
      if (!name || (account.name === name && account.avatar === avatar)) return;
      Object.assign(account, { name, avatar });
      save();
    },
  };
}

module.exports = { createAccounts, MAIN };
