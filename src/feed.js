'use strict';
// Отдаёт интерфейсу только изменившиеся игры вместо всего списка.
function createFeed(now = Date.now) {
  // Номера начинаются со времени запуска, чтобы номер от прежнего аккаунта не подошёл новому.
  const floor = now();
  let seq = floor, rev = null;
  const items = new Map();   // appid -> {key, game, at}
  const gone = new Map();    // appid -> номер, с которым игра пропала

  function update(list) {
    const next = seq + 1;
    const seen = new Set();
    let changed = false;
    for (const game of list) {
      seen.add(game.appid);
      const key = JSON.stringify(game);
      if (items.get(game.appid)?.key === key) continue;
      items.set(game.appid, { key, game, at: next });
      gone.delete(game.appid);
      changed = true;
    }
    for (const id of items.keys()) {
      if (seen.has(id)) continue;
      items.delete(id);
      gone.set(id, next);
      changed = true;
    }
    if (changed) seq = next;
  }

  return {
    /** build вызывается, только если изменилась ревизия. from: номер, который уже есть у интерфейса. */
    since(nextRev, build, from) {
      if (nextRev !== rev) { rev = nextRev; update(build()); }
      if (from === seq) return { seq };
      if (!Number.isInteger(from) || from < floor || from > seq) return { seq, full: [...items.values()].map(i => i.game) };
      return {
        seq,
        changed: [...items.values()].filter(i => i.at > from).map(i => i.game),
        removed: [...gone].filter(([, at]) => at > from).map(([id]) => id),
      };
    },
  };
}

module.exports = { createFeed };
