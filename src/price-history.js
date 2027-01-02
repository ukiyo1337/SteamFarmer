'use strict';

const CURRENCY = { US: 'USD', UA: 'UAH', DE: 'EUR', PL: 'PLN', GB: 'GBP', RU: 'RUB', KZ: 'KZT', TR: 'USD' };
const positive = n => Number.isSafeInteger(n) && n > 0;

// Preserve the all-time observed low even when old chart points roll off.
function observe(h, cents, at, discount = 0) {
  if (positive(cents)) {
    const d = Math.floor(at/86400000);
    h.daily ||= [];
    if(h.daily.at(-1)?.[0]===d) h.daily.pop();
    h.daily.push([d,cents,discount]);
    h.daily=h.daily.filter(p=>p[0]>d-365);
    h.maxDiscount = Math.max(h.maxDiscount||0, discount);
    if(!positive(h.low) || cents <= h.low) h.lowAt = at;
  }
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
  const daily=h.daily || [];
  const discounted=daily.filter(p=>p[2]>0).length;
  const near = Boolean(valid && lowest && cents>lowest && cents<=lowest*1.1);
  const rare = Boolean(daily.length>=30 && daily.at(-1)[2]>0 && discounted/daily.length<=.1);
  const average = daily.length ? Math.round(daily.reduce((sum,p)=>sum+p[1],0)/daily.length) : null;
  return { near, rare, maxDiscount:h.maxDiscount||0, lowAt:h.lowAt, average, days:daily.length, badge, reference, source, lowest, low: h.low ?? null, previous: h.previous ?? null,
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

async function steamHistory(app,country,key,fetchImpl=fetch,now=Date.now()){
  if(!key||!positive(app)||!CURRENCY[country])return [];
  const options={headers:{'ITAD-API-Key':key,'Content-Type':'application/json'},redirect:'error'};
  const api='https://api.isthereanydeal.com/';
  const ids=await fetchImpl(api+'lookup/id/shop/61/v1',{...options,method:'POST',body:JSON.stringify(['app/'+app]),signal:AbortSignal.timeout(15000)});
  if(!ids.ok)throw Error('lookup');
  const id=(await ids.json())?.['app/'+app];
  if(!id||!/^[-a-fA-F0-9]{36}$/.test(id))return [];
  const start=now-365*86400000;
  const query=new URLSearchParams({id,country,shops:'61',since:new Date(start).toISOString()});
  const response=await fetchImpl(api+'games/history/v2?'+query,{...options,signal:AbortSignal.timeout(18000)});
  if(!response.ok)throw Error('history');
  const points=[];
  for(const entry of await response.json()){
    const price=entry.deal?.price,at=Date.parse(entry.timestamp);
    if(entry.shop?.id===61&&price?.currency===CURRENCY[country]&&positive(price.amountInt)&&at>=start&&at<=now)points.push([at,price.amountInt]);
  }
  return points.sort((a,b)=>a[0]-b[0]).slice(-2000);
}
module.exports = { steamHistory,observe, priceState, storeLows, positive, CURRENCY };
