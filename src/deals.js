'use strict';
// Список желаемого: скидки, цели по цене, самая низкая замеченная цена и даты выхода.
// Оба запроса к Steam работают без ключа, список должен быть открыт.
const store = require('./store');
const { steamHistory,observe, priceState, storeLows, positive, CURRENCY } = require('./price-history');
const { artOf, releaseInfo } = require('./catalog');

const HOUR = 60 * 60 * 1000;
const API = 'https://api.steampowered.com';

function parseItem(item) {
  const offer = item?.best_purchase_option;
  const release = item?.release || {};
  return {
    appid: item.appid, name: item.name || String(item.appid), ...artOf(item.assets),
    discount: Number(offer?.discount_pct) || 0,
    price: offer?.formatted_final_price || '', was: offer?.formatted_original_price || '',
    cents: offer && offer.final_price_in_cents != null && String(offer.final_price_in_cents).trim() && Number.isSafeInteger(Number(offer.final_price_in_cents)) && Number(offer.final_price_in_cents) >= 0 ? Number(offer.final_price_in_cents) : null,
    base: Number(offer?.original_price_in_cents) || null, dlc: item.type === 4 || item.is_dlc === true || item.item_type === 'dlc',
    saleEnd: Number(offer?.active_discounts?.[0]?.discount_end_date || offer?.discount_end_date || 0),
    ...releaseInfo(release),
  };
}

function createDeals({ file, log, tr, notify = () => {}, fetchImpl = fetch, now = Date.now, getKey = () => null }) {
  // seen: о какой скидке уже уведомляли; targets и low привязаны к стране, потому что валюты разные.
  const empty = () => ({ at: 0, key: '', country: '', items: [], pins: {}, tracking: {}, seen: {}, targets: {}, low: {}, hit: {} });
  const cache = { ...empty(), ...store.load(file) };
  let busy = false, error = '', rev = 0, failedAt = 0;

  let generation = 0, syncId = 0, syncing = false, syncError = false, lastAttempt = 0;
  const history = id => {
    const k = slot(id);
    const prev = cache.low[k];
    return cache.tracking[k] ||= { points: [], since: cache.at, low: prev, previousLow: positive(prev) };
  };
  const persist = () => { store.saveSoon(file, cache); rev++; };
  async function sync(force = false) {
    const key = getKey();
    if (!key || syncing || !cache.country || busy || (!force && lastAttempt && now() - lastAttempt < 6 * HOUR)) return;
    const request = ++syncId, country = cache.country;
    const appids = cache.items.filter(g => positive(g.cents)).map(g => g.appid);
    syncing = true; syncError = false; lastAttempt = now(); rev++;
    try {
      for (let i = 0; i < appids.length; i += 150) {
        const results = await storeLows(appids.slice(i,i+150),country,key,fetchImpl);
        if (request !== syncId || key !== getKey() || country !== cache.country) return;
        for (const [id,cents] of Object.entries(results)) {
          const h = history(id);
          if (positive(h.external) && cents < h.external && h.points.at(-1)?.[1] === cents && h.newObserved) h.record = cents;
          h.external = positive(h.external) ? Math.min(h.external,cents) : cents;
          h.externalAt = now();
        }
        persist();
        if (i+150 < appids.length) await new Promise(r => setTimeout(r,1200));
        if (request !== syncId || key !== getKey() || country !== cache.country) return;
      }
    } catch { if (request === syncId) syncError = true; }
    finally { if (request === syncId) { syncing = false; rev++; } }
  }

  const get = async url => {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(tr('магазин ответил {0}', res.status));
    const response = (await res.json())?.response;
    if (!response || typeof response !== 'object') throw new Error('Steam API');
    return response;
  };

  async function load(steamid, country, language) {
    const wishlist = (await get(`${API}/IWishlistService/GetWishlist/v1/?steamid=${steamid}`)).items || [];
    const ids = [...new Set(wishlist.map(w => w.appid).filter(positive))];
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
      at: cache.at, busy, error, syncing, syncError, connected: Boolean(getKey()), country: cache.country, currency: CURRENCY[cache.country] || '',
      items: cache.items.map(g => ({ ...g, pinned: cache.pins[g.appid] === true, target: (cache.targets[slot(g.appid)] || 0) / 100, ...priceState(history(g.appid),g.cents),remote:history(g.appid).remote?.length||0,imported:history(g.appid).imported?.length||0 })),
    }),
    /** value: цена в валюте магазина, 0 снимает цель. */
    exportData(){return structuredClone({pins:cache.pins,tracking:cache.tracking,low:cache.low});},
    restoreData(data){
      if (![data?.pins,data?.tracking,data?.low].every(v=>v&&typeof v==='object'&&!Array.isArray(v))) throw Error('wishlist');
      if (!Object.values(data.tracking).every(h=>h && Array.isArray(h.points) && (!h.daily||Array.isArray(h.daily)) &&
          [h.remote,h.imported].every(v=>!v||Array.isArray(v)&&v.length<=2000)&&
          [...h.points,...(h.daily||[]),...(h.remote||[]),...(h.imported||[])].every(p=>Array.isArray(p)&&p.length>=2&&p.every(Number.isFinite)))) throw Error('wishlist');
      Object.assign(cache,structuredClone({pins:data.pins,tracking:data.tracking,low:data.low}));persist();
    },
    async chart(appid,country,points){
      if(cache.country!==country||!cache.items.some(x=>x.appid===appid))return null;
      const h=history(appid);
      if(points){
        if(!Array.isArray(points)||points.length>2000||!points.every(p=>Array.isArray(p)&&p.length===2&&positive(p[0])&&p[0]<=now()&&positive(p[1])))return null;
        h.imported=points;
      }else{
        const key=getKey();if(!key)return null;
        const changes=await steamHistory(appid,country,key,fetchImpl,now());
        if(cache.country!==country||getKey()!==key||history(appid)!==h)return null;
        if(changes.length)h.remote=changes;
      }
      persist();return this.points(appid);
    },
    points(appid) {
      if (!cache.items.some(g=>g.appid===appid))return [];
      const h=history(appid);
      const saved=[...(h.remote||[]),...(h.imported||[])];
      const map=new Map(h.points.map(([t,c])=>[Math.floor(t/86400000),[t,c]]));
      for(const [d,c] of h.daily||[])if(!map.has(d))map.set(d,[d*86400000,c]);
      for(const [t,c] of saved)if(!map.has(Math.floor(t/86400000)))map.set(Math.floor(t/86400000),[t,c]);
      return [...map.values()].sort((a,b)=>a[0]-b[0]);
    },
    sync,
    sourceChanged() {
      syncId++;
      syncing = syncError = false;
      lastAttempt = 0;
      rev++;
      if (getKey()) void sync(true);
    },
    pin(appid) {
      if (!cache.items.some(g => g.appid === appid)) return;
      if (cache.pins[appid]) delete cache.pins[appid]; else cache.pins[appid] = true;
      persist();
    },
    setReference(appid, value, country) {
      if (country !== cache.country || !cache.items.some(g => g.appid === appid)) return false;
      if (!Number.isFinite(value)) return false;
      const cents = Math.round(value * 100);
      if (value === 0) delete history(appid).manual;
      else if (positive(cents) && cents <= 1e9) history(appid).manual = cents;
      else return false;
      persist();
      return true;
    },
    setTarget(appid, value, country = cache.country) {
      if (country !== cache.country || !Number.isFinite(value) || value < 0 || value >= 100000 || (value > 0 && value < 0.01)) return false;
      if (!cache.items.some(g => g.appid === appid)) return false;
      delete cache.hit[slot(appid)];
      if (value > 0 && value < 100000) cache.targets[slot(appid)] = Math.round(value * 100);
      else delete cache.targets[slot(appid)];
      checkTargets();
      store.saveSoon(file, cache);
      rev++;
      return true;
    },
    /** Цели по цене для резервной копии. */
    targets: () => ({ ...cache.targets }),
    importTargets(targets) {
      cache.targets = {};
      cache.hit = {};
      for (const [key, cents] of Object.entries(targets || {})) {
        if (/^[A-Z]{2}:\d+$/.test(key) && Number.isInteger(cents) && cents > 0) cache.targets[key] = cents;
      }
      store.saveSoon(file, cache);
      rev++;
    },
    /** Обновляет не чаще раза в 6 часов, если не просят принудительно. */
    async refresh({ steamid, country = 'US', language = 'english', force = false }) {
      const key = `${steamid}:${country}:${language}`;
      if (cache.key && cache.key.split(':')[0] !== String(steamid)) this.reset();
      if (busy || (!force && ((cache.key === key && now() - cache.at < 6 * HOUR) || (failedAt && now() - failedAt < HOUR)))) return;
      const request = generation;
      busy = true;
      error = '';
      rev++;
      try {
        const items = await load(steamid, country, language);
        if (request !== generation) return;
        const waited = new Set(cache.items.filter(g => g.soon).map(g => g.appid));
        if (cache.country !== country) { syncId++; syncing = syncError = false; lastAttempt = 0; }
        Object.assign(cache, { items, at: now(), key, country });
        failedAt = 0;
        for (const g of items) {
          const h = history(g.appid);
          if (h.record !== g.cents) delete h.record;
          observe(h,g.cents,cache.at,g.discount);
          const badge=priceState(h,g.cents).badge;
          if (badge==='newHistorical' && h.notified!==g.cents) {
            h.notified=g.cents;
            notify(tr('Новый исторический минимум')+' · '+g.name+' · '+g.price);
          } else if (badge!=='newHistorical') delete h.notified;
        }
        for (const g of items) if (g.cents > 0 && !(cache.low[slot(g.appid)] <= g.cents)) cache.low[slot(g.appid)] = g.cents;
        const fresh = items.filter(g => g.discount > 0 && cache.seen[g.appid] !== g.discount);
        cache.seen = Object.fromEntries(items.filter(g => g.discount > 0).map(g => [g.appid, g.discount]));
        for (const g of items) if (!g.soon && waited.has(g.appid)) notify(tr('Вышла игра из списка желаемого: {0}', g.name));
        checkTargets();
        store.saveSoon(file, cache);
        if (fresh.length) notify(tr('Скидки из списка желаемого: {0}. Например, {1} −{2}%', fresh.length, fresh[0].name, fresh[0].discount));
      } catch (e) {
        if (request !== generation) return;
        failedAt = now();
        error = tr('Не удалось получить скидки: {0}', e.message);
        log(error);
      }
      busy = false;
      rev++;
      if (!error) void sync();
    },
    stop() { generation++; syncId++; busy = syncing = false; },
    reset() {
      generation++; syncId++;
      syncing = syncError = false;
      lastAttempt = 0;
      busy = false;
      failedAt = 0;
      error = '';
      Object.assign(cache, empty());
      store.saveSoon(file, cache);
      rev++;
    },
  };
}

module.exports = { createDeals, parseItem };
