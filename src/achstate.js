'use strict';
// Где достижения можно открыть, а где нет. Чистые функции: сеть и диск снаружи.
const DAY = 24 * 60 * 60 * 1000;
const RECHECK = 7 * DAY;       // защита и набор достижений меняются редко
const REJECTED = 14 * DAY;     // после отказа Steam пробуем снова не раньше

/** Что осталось в игре по списку достижений из схемы. */
function analyze(list, refused = 0, now = Date.now()) {
  const locked = list.filter(a => !a.unlocked);
  return {
    done: list.length - locked.length, total: list.length,
    open: locked.filter(a => !a.protected && !a.archived).length,
    protected: locked.filter(a => a.protected).length,
    refused, rejected: false, at: now,
  };
}

const rejectedNow = (scan, now) => Boolean(scan?.rejected) && now - scan.at < REJECTED;

/** none | done | excluded | blocked | open | unknown */
function status(progress, scan, excluded = false, now = Date.now()) {
  if (!progress?.total) return 'none';
  if (progress.done >= progress.total) return 'done';
  if (excluded) return 'excluded';
  if (rejectedNow(scan, now)) return 'blocked';
  if (!scan || scan.total !== progress.total || scan.done !== progress.done) return 'unknown';
  return scan.open - scan.refused > 0 ? 'open' : 'blocked';
}

/** Нужно ли заново читать схему игры. */
function stale(progress, scan, now = Date.now()) {
  if (!progress?.total || progress.done >= progress.total || rejectedNow(scan, now)) return false;
  return !scan || scan.total !== progress.total || scan.done !== progress.done || now - scan.at > RECHECK;
}

module.exports = { analyze, status, stale };
