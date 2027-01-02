'use strict';
// Цены из магазина и прогресс достижений для библиотеки. Кэшируются на диске.
const store = require('./store');
const achievements = require('./achievements');

const DAY = 24 * 60 * 60 * 1000;
const pause = ms => new Promise(r => setTimeout(r, ms));

const ASSETS = 'https://shared.akamai.steamstatic.com/store_item_assets/';

function artOf(assets) {
  const format = assets?.asset_url_format;
  if (!format) return {};
  const url = name => (name ? ASSETS + format.replace('${FILENAME}', name) : undefined);
  return { header: url(assets.header), capsule: url(assets.small_capsule), hero: url(assets.library_hero) };
}

// Use the Steam date on cards. Preserve the original date separately for reissues.
function releaseInfo(r){
  const soon=!!r?.is_coming_soon, display=r?.coming_soon_display||'';
  const released=Number(r?.steam_release_date || (!soon&&r?.original_release_date))||0;
  const precision=soon&&display.startsWith('text_')?'unknown':r?.is_abridged_release_date&&(!display||display==='date_full')?'date_month':display||'date_full';
  return {released:precision==='unknown'?0:released,precision,soon,releaseText:String(r?.custom_release_date_message||'').slice(0,100),
    original:!soon&&Number(r?.original_release_date)!==released?Number(r?.original_release_date)||0:0};
}
const releasedOf = release => Number(release?.original_release_date || release?.steam_release_date) || 0;

/** Когда игра появилась в библиотеке: самая ранняя лицензия, в пакет которой она входит. */
function addedDates(licenses, packages) {
  const out = {};
  for (const license of licenses) {
    const time = Number(license.time_created) || 0;
    for (const appid of Object.values(packages[license.package_id]?.packageinfo?.appids || {})) {
      if (time && !(out[appid] <= time)) out[appid] = time;
    }
  }
  return out;
}

// Страна магазина задаёт валюту; пустая строка означает валюту аккаунта.
const STORE_COUNTRY = { auto: '', usd: 'us', eur: 'de', uah: 'ua', kzt: 'kz', pln: 'pl', gbp: 'gb', rub: 'ru' };

function createCatalog({ file, client, log, tr, fetchImpl = fetch, currency = () => 'auto' }) {
  const country = () => STORE_COUNTRY[currency()] || '';
  const cache = { prices: {}, ach: {}, scan: {}, art: {}, added: {}, api: {}, ...store.load(file) };
  let busy = false, again = null, status = '';
  let rev = 0, saving = null, generation = 0;
  const invalidate = () => { generation++; again = null; busy = false; status = ''; };
  const write = () => { clearTimeout(saving); saving = null; store.saveSoon(file, cache); };
  // При проверке сотен игр не переписываем файл на каждую.
  const save = () => { rev++; saving ||= setTimeout(write, 2000); };

  async function loadPrices(ids, request) {
    const cc = country();
    const stale = ids.filter(id => !(Date.now() - cache.prices[id]?.at < DAY) || (cache.prices[id].cc || '') !== cc);
    for (let i = 0; request === generation && i < stale.length; i += 100) {
      status = tr('Загружаю цены: {0} из {1}', i, stale.length);
      const part = stale.slice(i, i + 100);
      const res = await fetchImpl(`https://store.steampowered.com/api/appdetails?filters=price_overview&appids=${part.join(',')}${cc ? `&cc=${cc}` : ''}`,
        { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(tr('магазин ответил {0}', res.status));
      const json = await res.json();
      if (request !== generation) return;
      for (const id of part) {
        const p = json?.[id]?.data?.price_overview;
        // value = null: бесплатная или не продаётся.
        cache.prices[id] = { at: Date.now(), cc, value: p ? p.initial / 100 : null, currency: p?.currency || '' };
      }
      save();
      await pause(1500);
    }
  }

  /** Настоящие адреса обложек: у новых игр Steam хранит картинки в папках с хэшем. */
  async function loadArt(ids, request) {
    const stale = ids.filter(id => !(Date.now() - cache.art[id]?.at < 7 * DAY) || !cache.art[id].precision);
    for (let i = 0; request === generation && i < stale.length; i += 100) {
      status = tr('Загружаю обложки: {0} из {1}', i, stale.length);
      const part = stale.slice(i, i + 100);
      const input = { ids: part.map(appid => ({ appid })), context: { language: 'english', country_code: 'US' }, data_request: { include_assets: true, include_release: true, include_reviews: true, include_categories: true } };
      const res = await fetchImpl(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
        { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(tr('магазин ответил {0}', res.status));
      const items = (await res.json())?.response?.store_items || [];
      if (request !== generation) return;
      const found = new Map(items.map(item => [item.appid, { ...artOf(item.assets), coop:item.categories?.supported_player_categoryids?.some(id=>[9,38,39,49].includes(id)), review: item.reviews?.summary_filtered?.percent_positive ?? item.reviews?.summary_unfiltered?.percent_positive, ...releaseInfo(item.release) }]));
      for (const id of part) cache.art[id] = { at: Date.now(), released: 0, ...found.get(id) };
      save();
      await pause(500);
    }
  }

  return {
    get rev() { return rev; },
    art: id => cache.art[id],
    added: id => cache.added[id],
    async refreshAdded(licenses) {
      if (!licenses?.length) return;
      const request = generation;
      status = tr('Узнаю даты добавления игр');
      try {
        const packages = {};
        for (let i = 0; i < licenses.length; i += 200) {
          const part = licenses.slice(i, i + 200).map(l => ({ packageid: l.package_id, access_token: l.access_token }));
          Object.assign(packages, (await client.getProductInfo([], part)).packages);
          if (request !== generation) return;
        }
        Object.assign(cache.added, addedDates(licenses, packages));
        save();
      } catch (e) { log(tr('Не удалось получить даты добавления: {0}', e.message)); }
      if (request !== generation) return;
      status = '';
    },
    scan: id => cache.scan[id],
    setScan(id, value) { cache.scan[id] = value; save(); },
    flush() { if (saving) write(); },
    stop() { invalidate(); if (saving) write(); },
    async refreshArt(ids) {
      const request = generation;
      try { await loadArt(ids, request); } catch (e) { log(tr('Не удалось получить обложки: {0}', e.message)); }
      if (request !== generation) return;
      status = '';
      rev++;
    },
    get status() { return status; },
    // Цены в другой валюте не показываем, чтобы не смешивать их в сумме.
    price: id => ((cache.prices[id]?.cc || '') === country() ? cache.prices[id] : undefined),
    ach: id => cache.ach[id],
    setAch(id, done, total) { cache.ach[id] = { done, total }; save(); },
    reset() { invalidate(); cache.ach = {}; cache.scan = {}; cache.added = {}; cache.api = {}; write(); rev++; },
    async refresh(ids) {
      // Во время загрузки могли сменить валюту: запомним и повторим после.
      if (busy) { again = ids; return; }
      if (!ids.length) return;
      const request = generation;
      busy = true;
      try {
        status = tr('Загружаю достижения');
        const found = await achievements.progress(client, ids);
        if (request !== generation) return;
        for (const id of ids) {
          const next = found.get(id) || { done: 0, total: 0 }, last = cache.api[id];
          // Проверка по схеме точнее: заменяем её числа, только когда у Steam что-то изменилось.
          if (!(cache.scan[id] && last?.done === next.done && last?.total === next.total)) cache.ach[id] = next;
          cache.api[id] = next;
        }
        save();
      } catch (e) { log(tr('Не удалось получить прогресс достижений: {0}', tr(e.message))); }
      if (request !== generation) return;
      try { await loadPrices(ids, request); } catch (e) { log(tr('Не удалось получить цены: {0}. Повторю при следующем обновлении', e.message)); }
      if (request !== generation) return;
      status = '';
      busy = false;
      if (again) { const next = again; again = null; await this.refresh(next); }
    },
  };
}

module.exports = { createCatalog, artOf, releasedOf, addedDates, releaseInfo };
