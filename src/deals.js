'use strict';
// Список желаемого: скидки, цели по цене, самая низкая замеченная цена и даты выхода.
// Оба запроса к Steam работают без ключа, список должен быть открыт.
const store = require('./store');
const { artOf } = require('./catalog');

const HOUR = 60 * 60 * 1000;
const API = 'https://api.steampowered.com';

function parseItem(item) {
  const offer = item?.best_purchase_option;
  const release = item?.release || {};
  return {
    appid: item.appid, name: item.name || String(item.appid), ...artOf(item.assets),
    discount: Number(offer?.discount_pct) || 0,
    price: offer?.formatted_final_price || '', was: offer?.formatted_original_price || '',
    cents: offer ? Number(offer.final_price_in_cents) : null,
    released: Number(release.steam_release_date || release.original_release_date) || 0,
    soon: release.is_coming_soon === true,
  };
}

function createDeals({ file, log, tr, notify = () => {}, fetchImpl = fetch, now = Date.now }) {
  // seen: о какой скидке уже уведомляли; targets и low привязаны к стране, потому что валюты разные.
  const empty = () => ({ at: 0, key: '', country: '', items: [], seen: {}, targets: {}, low: {}, hit: {} });
  const cache = { ...empty(), ...store.load(file) };
  let busy = false, error = '', rev = 0, failedAt = 0;

  const get = async url => {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(tr('магазин ответил {0}', res.status));
    return (await res.json())?.response || {};
  };

  async function load(steamid, country, language) {
    const wishlist = (await get(`${API}/IWishlistService/GetWishlist/v1/?steamid=${steamid}`)).items || [];
    const ids = wishlist.map(w => w.appid);
    const items = [];
    for (let i = 0; i < ids.length; i += 50) {
      const input = { ids: ids.slice(i, i + 50).map(appid => ({ appid })), context: { language, country_code: country }, data_request: { include_assets: true, include_release: true } };
      const found = (await get(`${API}/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`)).store_items || [];
      items.push(...found.filter(item => item.name).map(parseItem));
    }
    return items.sort((a, b) => b.discount - a.discount || a.name.localeCompare(b.name));
  }

  const slot = appid => `${cache.country}:${appid}`;

  /** Уведомляет о достигнутых целях. Повторно только если цена стала ещё ниже. */
  function checkTargets() {
    for (const game of cache.items) {
      const target = cache.targets[slot(game.appid)];
      if (!target || game.cents == null || game.soon) continue;
      if (game.cents > target) { delete cache.hit[slot(game.appid)]; continue; }
      if (cache.hit[slot(game.appid)] <= game.cents) continue;
      cache.hit[slot(game.appid)] = game.cents;
      notify(tr('{0} теперь стоит {1}: это не дороже вашей цели', game.name, game.price));
    }
  }

  return {
    get rev() { return rev; },
    state: () => ({
      at: cache.at, busy, error,
      items: cache.items.map(g => ({ ...g, target: (cache.targets[slot(g.appid)] || 0) / 100, low: cache.low[slot(g.appid)] ?? null })),
    }),
    /** value: цена в валюте магазина, 0 снимает цель. */
    setTarget(appid, value) {
      if (!cache.items.some(g => g.appid === appid)) return;
      delete cache.hit[slot(appid)];
      if (value > 0 && value < 100000) cache.targets[slot(appid)] = Math.round(value * 100);
      else delete cache.targets[slot(appid)];
      checkTargets();
      store.save(file, cache);
      rev++;
    },
    /** Обновляет не чаще раза в 6 часов, если не просят принудительно. */
    async refresh({ steamid, country = 'US', language = 'english', force = false }) {
      const key = `${steamid}:${country}:${language}`;
      if (busy || (!force && ((cache.key === key && now() - cache.at < 6 * HOUR) || now() - failedAt < HOUR))) return;
      busy = true;
      error = '';
      rev++;
      try {
        const items = await load(steamid, country, language);
        const waited = new Set(cache.items.filter(g => g.soon).map(g => g.appid));
        Object.assign(cache, { items, at: now(), key, country });
        for (const g of items) if (g.cents > 0 && !(cache.low[slot(g.appid)] <= g.cents)) cache.low[slot(g.appid)] = g.cents;
        const fresh = items.filter(g => g.discount > 0 && cache.seen[g.appid] !== g.discount);
        cache.seen = Object.fromEntries(items.filter(g => g.discount > 0).map(g => [g.appid, g.discount]));
        for (const g of items) if (!g.soon && waited.has(g.appid)) notify(tr('Вышла игра из списка желаемого: {0}', g.name));
        checkTargets();
        store.save(file, cache);
        if (fresh.length) notify(tr('Скидки из списка желаемого: {0}. Например, {1} −{2}%', fresh.length, fresh[0].name, fresh[0].discount));
      } catch (e) {
        failedAt = now();
        error = tr('Не удалось получить скидки: {0}', e.message);
        log(error);
      }
      busy = false;
      rev++;
    },
    reset() {
      Object.assign(cache, empty());
      store.save(file, cache);
      rev++;
    },
  };
}

module.exports = { createDeals, parseItem };
