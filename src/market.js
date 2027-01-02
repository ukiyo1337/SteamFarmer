'use strict';
// Примерная стоимость карточек: цены торговой площадки Steam в долларах.
// Площадка строго ограничивает частоту запросов, поэтому игры проверяются по одной с паузой.
const store = require('./store');

const HOUR = 60 * 60 * 1000;
const FEE = 1.15;   // комиссия Steam и издателя
const pause = ms => new Promise(r => setTimeout(r, ms));

const url = appid => 'https://steamcommunity.com/market/search/render/?norender=1&count=30&appid=753' +
  `&category_753_Game%5B%5D=tag_app_${appid}&category_753_item_class%5B%5D=tag_item_class_2&category_753_cardborder%5B%5D=tag_cardborder_0`;

/** Средняя цена обычной карточки в центах; 0, если цен в долларах нет. */
function average(json) {
  const prices = (json?.results || []).filter(r => r.sell_price > 0 && String(r.sell_price_text).includes('$')).map(r => r.sell_price);
  return prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : 0;
}

function createMarket({ file, log, tr, fetchImpl = fetch, now = Date.now, delay = 5000 }) {
  const cache = { prices: {}, ...store.load(file) };
  let busy = false, stopped = false, waitUntil = 0, rev = 0;

  return {
    get rev() { return rev; },
    /** drops: очередь [{appid, drops}]. Возвращает цены и общую оценку того, что можно выручить. */
    state(queue) {
      let total = 0, known = 0;
      const prices = {};
      for (const { appid, drops } of queue) {
        const avg = cache.prices[appid]?.avg;
        if (!avg) continue;
        prices[appid] = avg / 100;
        total += avg * drops / FEE;
        known += drops;
      }
      return { prices, total: Math.round(total) / 100, known, busy, limited: now() < waitUntil };
    },
    async refresh(appids) {
      if (busy || now() < waitUntil) return;
      const stale = appids.filter(id => !(now() - cache.prices[id]?.at < 24 * HOUR));
      if (!stale.length) return;
      busy = true;
      stopped = false;
      try {
        for (const appid of stale) {
          if (stopped) break;
          const res = await fetchImpl(url(appid), { signal: AbortSignal.timeout(30000) });
          if (!res.ok) throw new Error(tr('торговая площадка ответила {0}', res.status));
          const avg = average(await res.json());
          if (stopped) break;
          cache.prices[appid] = { at: now(), avg };
          store.saveSoon(file, cache);
          rev++;
          await pause(delay);
        }
      } catch (e) {
        waitUntil = now() + HOUR / 6;
        log(tr('Не удалось получить цены карточек: {0}', e.message));
      }
      busy = false;
      rev++;
    },
    stop() { stopped = true; },
  };
}

module.exports = { createMarket, average };
