'use strict';
// «Во что поиграть» и «Желаемое». Использует $, el, api, toast, cover, changed, byId из app.js.
const PLAY_STATUS = { want: 'Хочу пройти', playing: 'Играю', done: 'Пройдено', dropped: 'Брошено' };
let pick = null, dealsShow = 'all', deals = null;

const launch = appid => { window.farmer.action('launch', { appid }); toast(L('Запускаю через Steam')); };
const storePage = appid => window.farmer.action('openStore', { appid });
const playStatus = appid => S.meta[appid]?.status || '';

async function setStatus(appid, status) {
  const info = S.meta[appid];
  await api('meta', { appid, note: info?.note || '', tags: info?.tags || [], status });
}

/** Из чего выбирать: пройденные и брошенные не предлагаем. */
function candidates() {
  const test = {
    any: () => true, never: g => g.minutes === 0, short: g => g.minutes > 0 && g.minutes < 120,
    want: g => playStatus(g.appid) === 'want', fav: g => S.settings.favorites.includes(g.appid),
    unfinished: g => g.ach?.total > 0 && g.ach.done < g.ach.total,
  }[$('pickFrom').value];
  return S.games.filter(g => test(g) && !['done', 'dropped'].includes(playStatus(g.appid)));
}

function roll() {
  const list = candidates().filter(g => g.appid !== pick);
  const pool = list.length ? list : candidates();
  pick = pool.length ? pool[Math.floor(Math.random() * pool.length)].appid : null;
  renderPlay();
}

function renderPick() {
  const g = byId.get(pick);
  if (!changed('pick', [pick, g && playStatus(pick), g?.header, S.settings.lang])) return;
  if (!g) {
    $('pickCard').replaceChildren(el('p', { className: 'mute', textContent: L('Нажмите «Выбрать за меня», и программа предложит игру из вашей библиотеки.') }));
    return;
  }
  const run = el('button', { className: 'primary', textContent: L('Запустить') });
  run.onclick = () => launch(g.appid);
  const page = el('button', { textContent: L('Страница в Steam') });
  page.onclick = () => storePage(g.appid);
  const marks = Object.entries(PLAY_STATUS).map(([value, label]) => {
    const b = el('button', { textContent: L(label), className: playStatus(g.appid) === value ? 'on' : '' });
    b.onclick = () => setStatus(g.appid, playStatus(g.appid) === value ? '' : value);
    return b;
  });
  const facts = [L('{0} ч', (g.minutes / 60).toFixed(1)), g.ach?.total ? L('Достижения: {0}', `${g.ach.done}/${g.ach.total}`) : ''].filter(Boolean).join(', ');
  $('pickCard').replaceChildren(cover(g, true), el('div', {}, el('h2', { textContent: g.name }), el('p', { className: 'mute', textContent: facts }),
    el('div', { className: 'bar' }, run, page), el('div', { className: 'bar' }, ...marks)));
}

function renderPlay() {
  if (!S) return;
  renderPick();
  if (!changed('library', [S.rev, S.meta, S.games.length, S.settings.lang])) return;
  const never = S.games.filter(g => g.minutes === 0);
  const sum = list => Math.round(list.reduce((n, g) => n + (g.price || 0), 0));
  const currency = S.games.find(g => g.price > 0)?.currency || '';
  const figure = (title, value, note) => el('div', {}, el('dt', { textContent: title }), el('dd', { textContent: value }), el('small', { textContent: note }));
  $('libFigures').replaceChildren(
    figure(L('Игр в библиотеке'), number(S.games.length), L('всего наиграно: {0}', L('{0} ч', number(S.games.reduce((n, g) => n + g.minutes, 0) / 60)))),
    figure(L('Ни разу не запускали'), number(never.length), S.games.length ? `${Math.round(never.length / S.games.length * 100)}%` : ''),
    figure(L('Их цена в магазине'), sum(never) ? number(sum(never)) : '–', sum(never) ? currency : L('цены ещё не загружены')),
    figure(L('Отмечено пройденными'), number(S.games.filter(g => playStatus(g.appid) === 'done').length), L('хотите пройти: {0}', S.games.filter(g => playStatus(g.appid) === 'want').length)));
  const top = [...S.games].filter(g => g.minutes > 0).sort((a, b) => b.minutes - a.minutes).slice(0, 8);
  $('topGames').replaceChildren(...top.map(g => {
    const bar = el('i');
    bar.style.width = `${g.minutes / top[0].minutes * 100}%`;
    return el('div', { className: 'topRow' }, el('span', { textContent: g.name, title: g.name }), el('div', {}, bar), el('small', { textContent: L('{0} ч', number(g.minutes / 60)) }));
  }));
  if (!top.length) $('topGames').textContent = L('Пока нет наигранных часов.');
}

const shortDate = seconds => new Date(seconds * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
const wishLabels = { historical: 'Исторический минимум', newHistorical: 'Новый исторический минимум',
  local: 'Минимум за время наблюдения', newLocal: 'Новый минимум за время наблюдения' };
const wishAmount = cents => cents == null ? '—' : (cents / 100).toLocaleString(locale(), { maximumFractionDigits: 2 }) + ' ' + deals.currency;

function dealRow(g) {
  const pin = el('button', { className: 'wishPin' + (g.pinned ? ' pinned' : ''), textContent: g.pinned ? '★' : '☆',
    title: L(g.pinned ? 'Убрать из избранного' : 'В избранное') });
  pin.onclick = () => api('dealPin', { appid: g.appid });
  const art = el('div', { className: 'cover' }, el('span', { textContent: g.name }));
  if (g.capsule || g.header) {
    const img = el('img', { src: g.header || g.capsule, loading: 'lazy', alt: '' });
    img.onerror = () => img.remove();
    art.append(img);
  }
  const notes = [];
  window.Studio?.dealNotes(g,notes);
  notes.unshift(Studio.release(g));
  if (g.target) notes.push(Wish.reached(g) ? L('Цель достигнута') : L('Цель по цене') + ' ' + wishAmount(Math.round(g.target*100)));
  if (g.dlc) notes.push('DLC');
  const info = el('div', { className: 'sub' }, el('strong', { textContent: g.name, title: g.name }));
  if (g.badge) info.append(el('span', {className: 'wishBadge ' + g.badge, textContent: L(wishLabels[g.badge]),
    title: g.source === 'manual' ? L('Вручную') : g.source || L('Минимум за время наблюдения') }));
  if (notes.length) info.append(el('small', { textContent: notes.join(' · '), title: notes.join(' · ') }));
  const price = el('button', {className: 'wishPrice', title: L('История цен')},
    el('strong', {textContent: g.price || (g.cents != null ? wishAmount(g.cents) : L(g.soon ? 'скоро' : 'нет цены'))}),
    el('s', {className: 'mute', textContent: g.discount ? g.was : ''}));
  const detail = el('button', { textContent: L('Подробнее') });
  price.onclick = detail.onclick = () => wishDetail(g);
  const store = el('button', { textContent: 'Steam ↗', title: L('Открыть в магазине') });
  store.onclick = () => storePage(g.appid);
  return el('div', { className: 'row wishRow' + (Wish.reached(g) ? ' reached' : '') }, pin, art, info,
    g.discount ? el('span', { className: 'badge done', textContent: '−' + g.discount + '%' }) : '', price, detail, store);
}

async function wishDetail(g) {
  if(!deals)return;
  const {country} = deals, appid = g.appid, owner=S.profileKey;
  const points = await window.farmer.action('pricePoints', {appid});
  if (!points || owner!==S.profileKey || country !== deals?.country || $('wishDetail').open) return;
  $('wishName').textContent = g.name;
  const details = [country + ' · ' + (g.price || wishAmount(g.cents)),Studio.release(g)];
  if (g.badge) details.push(L(wishLabels[g.badge]));
  if (g.previous != null) details.push(L('Предыдущая цена') + ' ' + wishAmount(g.previous));
  if (Wish.savings(g)) details.push(L('Экономия') + ' ' + wishAmount(Wish.savings(g)));
  if (g.low) details.push(L('Минимум за время наблюдения') + ' ' + wishAmount(g.low));
  if (g.reference) details.push((g.source === 'manual' ? L('Вручную') :
    'IsThereAnyDeal · ' + new Date(g.externalAt).toLocaleDateString(locale())) + ' · ' + wishAmount(g.reference));
  $('wishSummary').textContent = details.join('\n');
  window.Studio?.price(g,points.slice());
  const max = Math.max(1,...points.map(p=>p[1]));
  $('wishChart').replaceChildren(...points.reverse().map(([date,cents]) =>
    el('div', {}, el('span', { textContent: new Date(date).toLocaleDateString(locale()) }),
      el('progress', { value:cents, max }), el('strong',{textContent:wishAmount(cents)}))));
  const goal = $('wishGoal'), ref = $('wishReference');
  goal.value = g.target || '';
  ref.value = g.manual ? g.manual / 100 : '';
  $('wishHistory').onclick = () => window.farmer.action('openPriceHistory', {appid});
  $('wishSteam').onclick = () => storePage(appid);
  $('wishSave').onclick = async () => {
    if (!goal.reportValidity() || !ref.reportValidity()) return;
    for (const [kind,field,old] of [['target',goal,g.target],['ref',ref,g.manual / 100]]) {
      const price = Number(field.value);
      if (price !== old && !await window.farmer.action('dealPrice', {appid,price,country,kind})) {
        $('wishDetail').close();
        toast(L('Не удалось сохранить изменения'));
        return loadDeals();
      }
    }
    $('wishDetail').close();
    await loadDeals();
  };
  $('wishDetail').showModal();
}

/** Календарь: что скоро выйдет и что вышло за последние три месяца. */
function calendar(items) {
  const since = Date.now() / 1000 - 90 * 86400;
  const soon = items.filter(g => g.soon).sort((a, b) => (a.released || Infinity) - (b.released || Infinity) || a.name.localeCompare(b.name));
  const recent = items.filter(g => !g.soon && g.released > since).sort((a, b) => b.released - a.released);
  const group = (title, list) => (list.length ? [el('h3', { className: 'group', textContent: L(title) }), ...list.map(dealRow)] : []);
  return [...group('Скоро выйдут', soon), ...group('Недавно вышли', recent)];
}

const emptyNote = text => el('div', { className: 'empty-note' }, el('p', { textContent: text }));

async function loadDeals() {
  const owner=S.profileKey, data=await window.farmer.action('deals');
  if(!data||S.profileKey!==owner)return;
  deals=data;window.Studio?.onDeals(data);
  renderDeals();
}

function renderDeals() {
  if (!deals) return;
  const { items, at, busy, error, currency, connected, syncing, syncError } = deals;
  if ($('wishUnit').textContent !== currency) $('wishBudget').value = '';
  $('wishUnit').textContent = currency;
  $('dealsRefresh').disabled = busy || syncing;
  $('wishRemoveKey').hidden = $('wishSync').hidden = !connected;
  $('wishSync').disabled = $('wishSaveKey').disabled = busy || syncing;
  $('wishSyncStatus').textContent = !connected ? '' : L(syncing ? 'Синхронизация…' :
    syncError ? 'Не удалось получить данные. Проверьте ключ и соединение.' : 'Ключ подключён');
  $('wishSort').disabled = dealsShow === 'calendar';
  const f = { tab:dealsShow, query:$('wishQuery').value, filter:$('wishFilter').value,
    sort:$('wishSort').value, discount:$('wishDiscount').value, budget:$('wishBudget').value };
  if (!changed('deals', [f, busy, at, error, currency, S.settings.lang, items, Math.floor(Date.now()/60000)])) return;
  const found = Wish.select(items, f);
  window.Studio?.deals(found);
  const rows = dealsShow === 'calendar' ? calendar(found) : found.map(dealRow);
  const count = rows.filter(r => r.classList.contains('row')).length;
  const info = [count + ' / ' + items.length, L('Со скидкой') + ' ' + items.filter(g => g.discount).length,
    L('Исторический минимум') + ' ' + items.filter(Wish.historical).length];
  if (at) info.push(new Date(at).toLocaleString(locale(), {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}));
  $('dealsInfo').textContent = busy ? L('Загружаю список желаемого') : error || info.join('   ·   ');
  $('dealsList').replaceChildren(...rows);
  if (rows.length || busy || error) return;
  $('dealsList').append(emptyNote(L(!items.length ? 'Список пуст или закрыт. Откройте в Steam: Профиль → Редактировать → Приватность → «Доступ к игровой информации» для всех.' :
    dealsShow === 'calendar' ? 'Ближайших выходов и недавних новинок в списке нет.' : 'Ничего не найдено. Измените фильтры.')));
}

$('testNotification').onclick = async () => {
  if (!await window.farmer.action('testNotification')) toast(L('Не удалось показать уведомление'));
};
$('dealsSource').onclick = () => $('wishSource').showModal();
$('wishSourceClose').onclick = () => $('wishSource').close();
$('wishSource').onclose = () => { $('wishKey').value = ''; };
$('wishClose').onclick = () => $('wishDetail').close();
$('wishSync').onclick = () => api('dealsSync');
async function wishKey(key) {
  if (await window.farmer.action('priceKey', {key})) {
    $('wishKey').value = '';
    await loadDeals();
  } else $('wishSyncStatus').textContent = L('Не удалось сохранить изменения');
}
$('wishSaveKey').onclick = () => {
  const key = $('wishKey').value.trim();
  if (key) wishKey(key);
  else $('wishKey').focus();
};
$('wishRemoveKey').onclick = () => wishKey('');
for (const input of all('.wishControls input, .wishControls select')) input.oninput = renderDeals;
$('wishReset').onclick = () => {
  for (const input of all('.wishControls input')) input.value = '';
  for (const select of all('.wishControls select')) select.selectedIndex = 0;
  $('dealsShow').firstElementChild.click();
};

$('pickRoll').onclick = roll;
$('pickFrom').onchange = () => { pick = null; roll(); };
$('dealsRefresh').onclick = () => api('dealsRefresh');
for (const b of $('dealsShow').children) {
  b.onclick = () => {
    dealsShow = b.dataset.show;
    for (const x of $('dealsShow').children) x.classList.toggle('on', x === b);
    renderDeals();
  };
}
