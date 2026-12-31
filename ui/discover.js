'use strict';
// «Во что поиграть» и «Желаемое». Использует $, el, api, toast, cover, changed, byId из app.js.
const PLAY_STATUS = { want: 'Хочу пройти', playing: 'Играю', done: 'Пройдено', dropped: 'Брошено' };
let pick = null, dealsShow = 'sale', deals = null;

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
/** Цена из копеек в том же виде, что и у магазина: берём его подпись и меняем число. */
function money(cents, sample) {
  const number = (cents / 100).toFixed(2);
  const found = String(sample).match(/\d[\d\s.,]*\d|\d/);
  return found ? sample.replace(found[0], found[0].includes(',') ? number.replace('.', ',') : number) : number;
}

function dealRow(g) {
  const open = el('button', { textContent: L('Открыть в магазине') });
  open.onclick = () => storePage(g.appid);
  const art = el('div', { className: 'cover' }, el('span', { textContent: g.name }));
  if (g.capsule || g.header) {
    const img = el('img', { src: g.header || g.capsule, loading: 'lazy', alt: '' });
    img.onerror = () => img.remove();
    art.append(img);
  }
  const notes = [];
  if (g.soon) notes.push(g.released ? L('выйдет {0}', shortDate(g.released)) : L('дата выхода не объявлена'));
  else if (dealsShow === 'calendar' && g.released) notes.push(L('вышла {0}', shortDate(g.released)));
  if (g.low != null && g.cents != null) notes.push(g.cents <= g.low ? L('сейчас самая низкая цена из замеченных') : L('самая низкая из замеченных: {0}', money(g.low, g.price)));
  const reached = g.target > 0 && g.cents != null && !g.soon && g.cents <= g.target * 100;
  const target = el('input', { type: 'number', min: 0, step: 'any', value: g.target || '', placeholder: L('цель по цене'), title: L('Уведомить, когда цена станет не выше указанной') });
  target.onchange = async () => {
    await api('dealTarget', { appid: g.appid, price: Number(target.value) });
    target.blur();
    toast(L(Number(target.value) > 0 ? 'Сообщу, когда цена дойдёт до цели' : 'Цель снята'));
    keys.deals = '';
    loadDeals();
  };
  return el('div', { className: 'row' + (reached ? ' reached' : '') }, art,
    el('div', { className: 'sub' }, el('strong', { textContent: g.name, title: g.name }), el('small', { textContent: notes.join('. '), title: notes.join('. ') })),
    g.discount ? el('span', { className: 'badge done', textContent: `−${g.discount}%` }) : '',
    el('s', { className: 'mute', textContent: g.discount ? g.was : '' }),
    el('span', { className: 'price', textContent: g.price || L(g.soon ? 'скоро' : 'нет цены') }), target, open);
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
  deals = await window.farmer.action('deals');
  renderDeals();
}

function renderDeals() {
  if (!deals) return;
  const { items, at, busy, error } = deals;
  const sale = items.filter(g => g.discount > 0);
  $('dealsInfo').textContent = busy ? L('Загружаю список желаемого') : error ||
    (at ? L('В списке желаемого: {0}, со скидкой: {1}. Обновлено {2}', items.length, sale.length, new Date(at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : '');
  $('dealsRefresh').disabled = busy;
  // Пока вводят цель, список не перерисовываем.
  if ($('dealsList').contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  if (!changed('deals', [dealsShow, busy, S.settings.lang, items])) return;
  const rows = dealsShow === 'calendar' ? calendar(items) : (dealsShow === 'sale' ? sale : items).map(dealRow);
  $('dealsList').replaceChildren(...rows);
  if (rows.length || busy) return;
  $('dealsList').append(emptyNote(L(!items.length ? 'Список пуст или закрыт. Откройте в Steam: Профиль → Редактировать → Приватность → «Доступ к игровой информации» для всех.' :
    dealsShow === 'calendar' ? 'Ближайших выходов и недавних новинок в списке нет.' : 'Сейчас скидок нет.')));
}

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
