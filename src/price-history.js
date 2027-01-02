'use strict';

const CURRENCY = { US: 'USD', UA: 'UAH', DE: 'EUR', PL: 'PLN', GB: 'GBP', RU: 'RUB', KZ: 'KZT', TR: 'USD' };
const positive = n => Number.isSafeInteger(n) && n > 0;

// Preserve the all-time observed low even when old chart points roll off.
function observe(h, cents, at) {
  if (!positive(cents)) { h.newObserved = false; return; }
  const last = h.points.at(-1);
  if (last?.[1] === cents) return;
  const old = h.low;
  h.newObserved = positive(old) && cents < old;
  h.previous = last?.[1] ?? null;
  h.low = positive(old) ? Math.min(old, cents) : cents;
  h.points.push([at, cents]);
  if (h.points.length > 120) h.points.shift();
}

function priceState(h, cents) {
  const source = h.manual ? 'manual' : h.external ? 'ITAD' : '';
  const reference = h.manual || h.external || null;
  const valid = positive(cents);
  const previousRecord = h.record;
  const lowest = reference && positive(h.low) ? Math.min(reference, h.low) : reference;
  let badge = '';
  if (valid && reference && cents === lowest) {
    const fresh = (h.newObserved && cents < reference) ||
      (!h.previous && cents < reference && !h.previousLow) ||
      (!h.manual && previousRecord === cents);
    badge = fresh ? 'newHistorical' : 'historical';
  } else if (valid && !reference && cents === h.low) {
    if (h.newObserved) badge = 'newLocal';
    else if (h.points.length > 1 || h.previousLow) badge = 'local';
  }
  return { badge, reference, source, lowest, low: h.low ?? null, previous: h.previous ?? null,
    externalAt: h.externalAt, manual: h.manual ?? null, since: h.since, samples: h.points.length };
}

// Steam is shop 61. Never substitute an offer from a different store or currency.
async function storeLows(appids, country, key, fetchImpl = fetch) {
  if (!CURRENCY[country] || !key || !appids.length) return {};
  async function post(endpoint, body) {
    const response = await fetchImpl('https://api.isthereanydeal.com/' + endpoint, {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', 'ITAD-API-Key': key },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error('ITAD ' + response.status);
    return response.json();
  }
  const ids = await post('lookup/id/shop/61/v1', appids.map(id => 'app/' + id));
  const mapped = appids.map(id => [id, ids['app/' + id]]).filter(([,gid]) => typeof gid === 'string' && gid);
  if (!mapped.length) return {};
  const rows = await post('games/storelow/v2?country=' + country + '&shops=61', [...new Set(mapped.map(([,gid]) => gid))]);
  const lows = {};
  for (const row of rows) {
    const offer = row.lows?.find(l => l.shop?.id === 61 && l.price?.currency === CURRENCY[country]);
    if (!positive(offer?.price?.amountInt)) continue;
    for (const [appid, gid] of mapped) if (gid === row.id) lows[appid] = offer.price.amountInt;
  }
  return lows;
}

module.exports = { observe, priceState, storeLows, positive, CURRENCY };
