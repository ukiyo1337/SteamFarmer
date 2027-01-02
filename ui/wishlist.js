'use strict';
(function (root) {
  const metrics=typeof module==='object'?require('./metrics'):root.M9;
  const reached = g => g.target > 0 && !g.soon && g.cents != null && g.cents <= Math.round(g.target * 100);
  const historical = g => ['historical','newHistorical'].includes(g.badge);
  const savings = g => g.base && g.cents != null ? Math.max(0,g.base-g.cents) : 0;
  const filters = {
    near:g=>g.near, rare:g=>g.rare, ending:g=>g.saleEnd*1000>Date.now() && g.saleEnd*1000-Date.now()<86400000,
    all: () => true, historical, newHistorical: g => g.badge === 'newHistorical',
    tracked: g => g.cents > 0 && g.cents === g.low && (g.samples > 1 || Boolean(g.badge)),
    dropped: g => g.cents != null && g.previous != null && g.cents < g.previous,
    target: g => g.target > 0, reached, released: g => !g.soon, soon: g => g.soon,
    games: g => !g.dlc, dlc: g => g.dlc,
  };
  function select(items, f) {
    const q = f.query.trim().toLowerCase();
    const result = items.filter(g =>
      (!q || g.name.toLowerCase().includes(q) || String(g.appid) === q) &&
      (f.tab !== 'sale' || g.discount > 0) && (f.tab !== 'pinned' || g.pinned) &&
      g.discount >= Number(f.discount) && (f.budget === '' || (g.cents != null && g.cents <= Math.round(Number(f.budget)*100))) &&
      (filters[f.filter] || filters.all)(g));
    const compare = {
      score: (a,b) => metrics.score(b)-metrics.score(a),
      discount: (a,b) => b.discount-a.discount,
      low: (a,b) => (a.cents ?? Infinity)-(b.cents ?? Infinity),
      high: (a,b) => (b.cents ?? -1)-(a.cents ?? -1),
      savings: (a,b) => savings(b)-savings(a),
      release: (a,b) => b.released-a.released,
      name: () => 0,
    }[f.sort] || (() => 0);
    return result.sort((a,b) => compare(a,b) || a.name.localeCompare(b.name));
  }
  const api = { select, reached, historical, savings };
  if (typeof module === 'object') module.exports = api;
  else root.Wish = api;
})(globalThis);
