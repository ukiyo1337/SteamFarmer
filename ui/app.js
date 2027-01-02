'use strict';
const $ = id => document.getElementById(id);
const all = q => [...document.querySelectorAll(q)];
const PAGE = 120;
let byId = new Map(), gamesSeq = 0;
const LOCALES = { ru: 'ru-RU', uk: 'uk-UA', en: 'en-GB' };
// Постоянные подписи из HTML запоминаются до первой отрисовки, чтобы не переводить названия игр.
const translatePage = I18N.collect(document.body);
const L = (text, ...args) => I18N.t(S?.settings.lang, text, ...args);
const locale = () => LOCALES[S?.settings.lang] || 'ru-RU';
let tab = 'home', shownLang = 'ru', started = false;
let S = null, keys = {}, shown = PAGE, chartKind = 'cards', toastTimer, market = { prices: {}, total: 0, known: 0 };
const prefs = { view: 'grid', sort: 'name', filter: 'all' };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('prefs'))); } catch {}
const savePrefs = () => { try { localStorage.setItem('prefs', JSON.stringify(prefs)); } catch {} };

async function api(name, body) {
  const next = await window.farmer.action(name, body, gamesSeq);
  if (next) render(next);
}

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function toast(text) {
  if (!text) return;
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3500);
}

function ask(text, yes, action) {
  $('askText').textContent = text;
  $('askYes').textContent = yes;
  $('ask').returnValue = 'no';
  $('ask').onclose = () => $('ask').returnValue === 'yes' && action();
  $('ask').showModal();
}

// Обложка: пробуем адреса по очереди, под картинкой всегда есть название.
const badArt = new Set();
function cover(game, wide = false) {
  const g = byId.get(game.appid) || game;
  const old = file => `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appid}/${file}`;
  const shared = file => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${g.appid}/${file}`;
  const urls = [...(wide ? [g.header, g.capsule] : [g.capsule, g.header]), shared('header.jpg'), old('header.jpg'), old('capsule_231x87.jpg')]
    .filter(url => url && !badArt.has(url));
  const box = el('div', { className: 'cover', title: g.name }, el('span', { textContent: g.name }));
  if (urls.length) {
    const img = el('img', { src: urls.shift(), loading: 'lazy', alt: '' });
    img.onerror = () => {
      badArt.add(img.src);
      if (urls.length) img.src = urls.shift(); else img.remove();
    };
    box.append(img);
  }
  return box;
}

function changed(name, value) {
  const key = JSON.stringify(value);
  if (keys[name] === key) return false;
  keys[name] = key;
  return true;
}

const number = n => Math.floor(n).toLocaleString(locale());
const duration = minutes => (minutes >= 60 ? L('{0} ч', Math.floor(minutes / 60)) + ' ' : '') + L('{0} мин', Math.floor(minutes % 60));

function toggleGame(appid) {
  const sel = S.settings.selected;
  if (sel.includes(appid)) return api('settings', { selected: sel.filter(i => i !== appid) });
  if (sel.length >= S.max) return toast(L('Можно выбрать не больше {0} игр', S.max));
  return api('settings', { selected: [...sel, appid] });
}

function filtered() {
  const q = $('search').value.toLowerCase();
  const sel = new Set(S.settings.selected);
  const fav = new Set(S.settings.favorites);
  const drops = new Map(S.queue.map(g => [g.appid, g.drops]));
  const mark = appid => S.meta[appid]?.status;
  const test = { 's-want': g => mark(g.appid) === 'want', 's-playing': g => mark(g.appid) === 'playing', 's-done': g => mark(g.appid) === 'done',
    's-dropped': g => mark(g.appid) === 'dropped', all: () => true, selected: g => sel.has(g.appid), new: g => g.minutes === 0, low: g => g.minutes < 120,
    fav: g => fav.has(g.appid), hasAch: g => g.ach?.total > 0, partial: g => g.ach?.total > 0 && g.ach.done < g.ach.total,
    perfect: g => g.ach?.total > 0 && g.ach.done === g.ach.total, cards: g => drops.has(g.appid), paid: g => g.price > 0 }[prefs.filter] || (() => true);
  // Значение для сортировки; null (нет данных) всегда в конце списка.
  const percent = g => (g.ach?.total ? g.ach.done / g.ach.total : null);
  const key = { least: g => g.minutes, most: g => -g.minutes, recent: g => -g.last || null,
    addedNew: g => (g.added ? -g.added : null), addedOld: g => g.added, releaseNew: g => (g.released ? -g.released : null), releaseOld: g => g.released,
    expensive: g => (g.price == null ? null : -g.price), cheap: g => g.price,
    perHour: g => (g.price == null ? null : -g.price / Math.max(1, g.minutes / 60)),
    achPercent: g => (percent(g) == null ? null : -percent(g)), achTotal: g => (g.ach?.total ? -g.ach.total : null),
    achLeft: g => (g.ach?.total ? g.ach.done - g.ach.total : null), drops: g => -(drops.get(g.appid) || 0) }[prefs.sort] || (() => 0);
  const tag = $('tag').value;
  const note = g => S.meta[g.appid];
  const match = g => (g.name + ' ' + (note(g)?.note || '')).toLowerCase().includes(q) &&
    (!tag || note(g)?.tags.includes(tag)) && (prefs.filter !== 'noted' || Boolean(note(g)?.note));
  return S.games.filter(g => match(g) && test(g) && (window.Studio?.match(g) ?? true))
    .sort((a, b) => (key(a) ?? Infinity) - (key(b) ?? Infinity) || a.name.localeCompare(b.name));
}

function gameCard(g) {
  const picked = S.settings.selected.includes(g.appid);
  const art = cover(g, prefs.view === 'grid');
  const box = el('input', { type: 'checkbox', checked: picked, title: L('Фармить часы') });
  art.onclick = box.onchange = () => toggleGame(g.appid);
  const target = el('input', { type: 'number', min: 0, placeholder: L('цель'), title: L('Цель в часах'), value: S.settings.targets[g.appid] || '' });
  target.onchange = () => api('target', { appid: g.appid, hours: Number(target.value) });
  const favorites = S.settings.favorites;
  const fav = favorites.includes(g.appid);
  const star = el('button', { textContent: fav ? '★' : '☆', title: L('Избранное'), className: 'mini' });
  star.onclick = () => api('settings', { favorites: fav ? favorites.filter(i => i !== g.appid) : [...favorites, g.appid] });
  const trophy = el('button', { className: 'mini', title: L('Открыть достижения'), hidden: !g.ach?.total,
    textContent: g.ach?.total ? `🏆 ${g.ach.done}/${g.ach.total}` : '' });
  trophy.onclick = () => showAchievements(g.appid);
  const info = S.meta[g.appid];
  const edit = el('button', { textContent: '✎', title: info?.note || L('Заметка и категории'), className: 'mini' + (info ? ' on' : '') });
  edit.onclick = () => editMeta(g);
  // Keep release and acquisition dates separate.
  const date = seconds => new Date(seconds * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
  const when = prefs.sort.startsWith('added') && g.added ? L('добавлена {0}', date(g.added)) :
    '';
  const facts = [L('{0} ч', (g.minutes / 60).toFixed(1)), when, g.price ? `${g.price.toLocaleString(locale())} ${g.currency}` : '', info?.status ? L(PLAY_STATUS[info.status]) : '', ...(info?.tags || [])].filter(Boolean).join(', ');
  return el('div', { className: 'game' + (picked ? ' picked' : '') + (S.playing.includes(g.appid) ? ' running' : '') },
    art, el('div', { className: 'info' }, box, el('strong', { textContent: g.name, title: g.name }),
      el('small', { textContent: facts, title: facts }), el('span',{className:'released91',textContent:Studio.release(g),title:Studio.release(g)}), trophy, star, edit, target, window.Studio?.card(g)||''));
}

// Неизменившиеся карточки не пересоздаются: картинки не мигают и не грузятся заново.
const cards = new Map();
function cachedCard(g) {
  const s = S.settings;
  const key = JSON.stringify([window.Studio?.revision, prefs.view, prefs.sort, s.lang, g, s.selected.includes(g.appid), s.targets[g.appid],
    s.favorites.includes(g.appid), S.playing.includes(g.appid), S.meta[g.appid]]);
  let card = cards.get(g.appid);
  if (card?.key !== key) cards.set(g.appid, card = { key, node: gameCard(g) });
  return card.node;
}

function renderGames() {
  if (document.activeElement?.type === 'number') return;
  const games = filtered();
  const visible = games.slice(0, shown);
  $('more').hidden = games.length <= shown;
  const priced = S.games.filter(g => g.price > 0);
  const total = Math.round(priced.reduce((n, g) => n + g.price, 0));
  $('libInfo').textContent = S.catalogStatus || (priced.length ?
    L('Игр: {0}. Цена библиотеки по магазину без скидок: {1}', number(S.games.length), `${number(total)} ${priced[0].currency}`) : L('Игр: {0}', number(S.games.length)));
  if (!changed('games', [prefs.view, prefs.sort, visible.map(g => [g.appid, Math.floor(g.minutes / 6), g.price, g.ach?.done, g.ach?.total, g.header, g.added, g.released, g.precision,g.releaseText, g.soon]), S.settings.selected, S.settings.targets, S.settings.favorites, S.playing, S.meta])) return;
  $('games').className = prefs.view;
  const ids=new Set(visible.map(g=>g.appid));
  for(const id of cards.keys())if(!ids.has(id))cards.delete(id);
  $('games').replaceChildren(...visible.map(cachedCard));
  if (!games.length) $('games').textContent = L(S.games.length ? 'Под этот фильтр игр нет. Измените поиск или фильтр.' : 'Загружаю библиотеку…');
}

function queueRow(g) {
  const { priority, blacklist } = S.settings;
  const top = priority.includes(g.appid), skip = blacklist.includes(g.appid);
  const toggle = (key, list) => api('settings', { [key]: list.includes(g.appid) ? list.filter(i => i !== g.appid) : [...list, g.appid] });
  const star = el('button', { textContent: '★', title: L('Фармить первой'), className: top ? 'on' : '' });
  const ban = el('button', { textContent: '✕', title: L(skip ? 'Вернуть в очередь' : 'Не фармить'), className: skip ? 'on' : '' });
  star.onclick = () => toggle('priority', priority);
  ban.onclick = () => toggle('blacklist', blacklist);
  const price = market.prices[g.appid];
  return el('div', { className: 'row' + (skip ? ' skip' : '') + (S.playing.includes(g.appid) ? ' running' : '') },
    cover(g), el('strong', { textContent: g.name }), el('span', { className: 'mute price', textContent: price ? `≈ $${(price * g.drops / 1.15).toFixed(2)}` : '' }),
    el('span', { className: 'mute', textContent: L('карт: {0}', g.drops) }), star, ban);
}

const line = (left, right) => el('div', { className: 'line' }, el('span', { textContent: left }), el('span', { className: 'mute', textContent: right }));

/** Нижняя панель видна во всех разделах. */
function renderDock() {
  const { settings, playing } = S;
  const mode = settings.mode;
  const paused = S.blocked || S.waiting;
  $('heroTitle').textContent = S.blocked ? L('Пауза: вы играете сами') : S.waiting ? L('Ждём времени по расписанию') :
    playing.length ? L('Фармится игр: {0} из {1}', playing.length, S.max) : L(mode === 'off' ? 'Фарм остановлен' : 'Пока нечего запускать');
  const first = playing.length ? byId.get(playing[0])?.name || '' : '';
  $('heroText').textContent = paused ? L('Фарм продолжится сам.') : playing.length ? first :
    L(mode === 'off' ? 'Выберите «Карточки» или «Часы»' : mode === 'idle' ? 'Отметьте игры в библиотеке.' : 'Проверяю очередь или карточек не осталось.');
  if (changed('dockArt', [playing.slice(0, 3), S.rev])) {
    $('dockArt').replaceChildren(...playing.slice(0, 3).map(appid => cover(byId.get(appid) || { appid, name: '' })));
  }
  if (changed('rack', playing.length)) {
    $('rack').replaceChildren(...Array.from({ length: S.max }, (_, i) => el('i', { className: i < playing.length ? 'on' : '' })));
  }
  $('timeLeft').textContent = settings.stopAt ? L('осталось {0}', duration(Math.max(0, (settings.stopAt - Date.now()) / 60000))) : '';
  if (document.activeElement !== $('timer')) {
    if (!settings.stopAt) $('timer').value = '0';
    else if ($('timer').value === '0') $('timer').value = '';
  }
}

function renderHome() {
  const { settings, playing, session, stats, profile } = S;
  $('guide').hidden = settings.guideSeen;
  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Доброй ночи, {0}' : hour < 12 ? 'Доброе утро, {0}' : hour < 18 ? 'Добрый день, {0}' : 'Добрый вечер, {0}';
  $('helloName').textContent = L(greeting, profile.name || S.account || 'Steam');
  $('helloText').textContent = L('Игр в библиотеке: {0}, всего наиграно: {1}', number(S.games.length), L('{0} ч', number(S.games.reduce((n, g) => n + g.minutes, 0) / 60)));
  $('hint').textContent = !playing.length ? L(settings.mode === 'idle' ? 'Отметьте игры в библиотеке.' : 'Выберите «Карточки» или «Часы» внизу.') :
    settings.mode === 'cards' && settings.parallel ?
      L('Когда запущено несколько игр сразу, карточки выпадают намного хуже. Если долго ничего нет, выключите «Все игры сразу».') : '';
  if (changed('shelf', [playing, byId.size, S.rev])) {
    $('shelf').replaceChildren(...playing.map(appid => cover(byId.get(appid) || { appid, name: String(appid) }, true)));
  }

  const left = S.queue.filter(g => !settings.blacklist.includes(g.appid)).reduce((n, g) => n + g.drops, 0);
  $('fLeft').textContent = number(left);
  // Оценка из расчёта 30 минут на карточку при фарме по одной; в режиме «все сразу» срок непредсказуем.
  $('fEta').textContent = left && !settings.parallel ? L('примерно {0}', duration(left * 30)) : left ? L('срок не предсказать') : '';
  $('fCards').textContent = number(session.cards);
  $('fCardsAll').textContent = L('всего {0}', number(stats.cards));
  $('fHours').textContent = number(session.hours);
  $('fHoursAll').textContent = L('всего {0}', number(stats.hours));
  $('fLevel').textContent = profile.level ?? '–';
  $('fWallet').textContent = profile.balance == null ? '' : L('кошелёк: {0}', `${profile.balance.toLocaleString(locale())} ${profile.currency || ''}`);

  if (changed('recent', stats.recent)) {
    $('recent').replaceChildren(...stats.recent.slice(0, 6).map(r => line(r.name,
      `+${r.count}, ${new Date(r.t).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`)));
    if (!stats.recent.length) $('recent').textContent = L('Здесь появятся выпавшие карточки.');
  }
  const next = S.queue.filter(g => !settings.blacklist.includes(g.appid) && !playing.includes(g.appid)).slice(0, 6);
  if (changed('next', next)) {
    $('next').replaceChildren(...next.map(g => line(g.name, L('карт: {0}', g.drops))));
    if (!next.length) $('next').textContent = L('Очередь появится после запуска фарма карточек.');
  }
}

function renderChart() {
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    days.push({ day: d.getDate(), value: Math.round(S.stats.days[key]?.[chartKind] || 0) });
  }
  if (!changed('chart', [chartKind, days])) return;
  const max = Math.max(1, ...days.map(d => d.value));
  $('chart').replaceChildren(...days.map(d => {
    const bar = el('i');
    bar.style.height = `${(d.value / max) * 100}%`;
    return el('div', { className: 'col' }, el('span', { textContent: d.value || '' }), el('div', {}, bar), el('span', { textContent: d.day }));
  }));
}

/** Приходят только изменившиеся игры; целиком список нужен лишь в первый раз. */
function applyGames(state) {
  const feed = state.feed;
  if (!feed) { state.games ||= S?.games || []; return; }
  if (feed.full) byId = new Map(feed.full.map(g => [g.appid, g]));
  for (const g of feed.changed || []) byId.set(g.appid, g);
  for (const appid of feed.removed || []) byId.delete(appid);
  state.games = feed.full || feed.changed || feed.removed ? [...byId.values()] : S?.games || [];
  state.rev = gamesSeq = feed.seq;
}

function render(state) {
  applyGames(state);
  if(state.profileKey!==S?.profileKey){cards.clear();keys={};$('games').replaceChildren();}
  S = state;
  const { settings, profile } = S;
  const logged = S.status !== 'logged-out';
  if (shownLang !== settings.lang) {
    shownLang = document.documentElement.lang = settings.lang;
    translatePage(settings.lang);
    keys = {};
    viewLabel();
    reloadAchievements();
    $('title').textContent = document.querySelector(`[data-tab="${tab}"]`).textContent.trim();
  }
  document.body.dataset.cards = settings.cardSize;
  applyTheme(settings);
  document.body.classList.toggle('compact', settings.compact);
  document.body.classList.toggle('still', !settings.animations);
  document.body.classList.toggle('icons', settings.iconMenu);
  $('login').hidden = logged;
  $('app').hidden = !logged;
  $('dock').hidden = !logged;
  document.querySelector('.side nav').hidden = !logged;
  $('qr').hidden = !S.qr;
  if (S.qr) $('qr').src = S.qr;
  $('getqr').textContent = L(S.qr ? 'Новый QR-код' : 'Показать QR-код');
  $('loginError').textContent = logged ? '' : S.logs[0]?.text || '';
  $('name').textContent = logged ? profile.name || S.account || 'Steam' : L('Не выполнен вход');
  $('status').textContent = logged ? L(S.status === 'connecting' ? 'Подключение…' : settings.invisible ? 'Невидимка' : 'В сети') : '';
  $('avatar').hidden = !logged || !profile.avatar;
  if (profile.avatar && $('avatar').src !== profile.avatar) $('avatar').src = profile.avatar;

  all('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === settings.mode));
  for (const input of all('[data-set]')) {
    if (input === document.activeElement && input.type !== 'checkbox') continue;
    input[input.type === 'checkbox' ? 'checked' : 'value'] = settings[input.dataset.set];
  }
  $('autostartBox').hidden = S.autostart === null;
  $('autostart').checked = S.autostart === true;
  renderUpdate();
  $('miniToggle').classList.toggle('on', settings.mini);
  window.Studio?.draw(logged);
  if (!logged) return;
  if (!started) { started = true; openTab(settings.startTab); }
  for (const b of all('[data-tab]')) b.hidden = settings.hidden.includes(b.dataset.tab);
  for (const box of all('[data-section]')) box.checked = !settings.hidden.includes(box.dataset.section);
  if (settings.hidden.includes(tab)) return openTab('home');
  $('powerBox').hidden = !S.canPower;
  renderTelegram();

  // Отрисовываем только открытый раздел: большие списки не тратят ресурсы в фоне.
  renderDock();
  if (tab === 'home') { renderHome(); renderChart(); }
  $('count').textContent = L('Выбрано {0} из {1}', settings.selected.length, S.max);
  renderTags();
  if (changed('presets', settings.presets)) {
    $('presets').replaceChildren(...settings.presets.map(({ name }) => {
      const load = el('button', { textContent: name, title: L('Выбрать игры из набора') });
      const del = el('button', { textContent: '✕', title: L('Удалить набор') });
      load.onclick = () => api('loadPreset', { name });
      del.onclick = () => ask(L('Удалить набор «{0}»?', name), L('Удалить'), () => api('deletePreset', { name }));
      return el('span', { className: 'chip' }, load, del);
    }));
  }
  if (tab === 'games') renderGames();
  if (tab === 'ach') renderAchievements();
  if (tab === 'cards') { loadMarket(); renderQueue(); }
  if (tab === 'play') renderPlay();
  if (tab === 'deals') loadDeals();
  if (tab === 'friends') loadFriends();
  if (tab === 'settings' && changed('log', S.logs.length + (S.logs[0]?.t || 0))) {
    $('log').replaceChildren(...S.logs.map(l => line(l.text, new Date(l.t).toLocaleTimeString(locale()))));
  }
}

function renderQueue() {
  const { priority, blacklist } = S.settings;
  if (!changed('queue', [S.queue, S.rev, S.playing, priority, blacklist, market.prices])) return;
  $('queue').replaceChildren(...S.queue.map(queueRow));
  if (!S.queue.length) $('queue').textContent = L('Очередь пуста. Нажмите «Карточки» внизу, и она заполнится.');
}

function renderTags() {
  const tags = [...new Set(Object.values(S.meta).flatMap(m => m.tags))].sort();
  if (!changed('tags', tags)) return;
  const current = $('tag').value;
  $('tag').replaceChildren(el('option', { value: '', textContent: L('Все категории') }), ...tags.map(t => el('option', { value: t, textContent: t })));
  $('tag').value = tags.includes(current) ? current : '';
}

function editMeta(g) {
  const info = S.meta[g.appid];
  $('metaTitle').textContent = g.name;
  $('metaTags').value = info?.tags.join(', ') || '';
  $('metaNote').value = info?.note || '';
  $('metaStatus').value = info?.status || '';
  $('meta').returnValue = 'no';
  $('meta').onclose = () => $('meta').returnValue === 'yes' &&
    api('meta', { appid: g.appid, note: $('metaNote').value, tags: $('metaTags').value.split(','), status: $('metaStatus').value });
  $('meta').showModal();
}

function renderUpdate() {
  const u = S.update || { status: 'unavailable' };
  const text = {
    noPrevious: 'Нет предыдущей версии', available: 'Доступна версия {0}', unavailable: 'Обновления работают в установленной версии', idle: '', checking: 'Проверяю обновления…', latest: 'У вас последняя версия',
    downloading: 'Скачиваю версию {0}: {1}%', ready: 'Версия {0} готова к установке', error: 'Не удалось проверить обновления',
  }[u.status];
  $('updateText').textContent = L('Версия {0}', S.appVersion || '') + (text ? '. ' + L(text, u.version, u.percent) : '');
  $('updateCheck').hidden = u.status === 'unavailable';
  $('updateInstall').hidden = !['ready', 'available'].includes(u.status);
  $('updateInstall').textContent = u.rollback&&u.status==='ready'?({ru:"Откатить до ",en:"Roll back to ",uk:"Відкотити до "}[S.settings.lang]+u.version):L(u.status === 'available' ? 'Открыть релиз на GitHub' : 'Перезапустить и обновить');
}

function openTab(name) {
  const button = document.querySelector(`[data-tab="${name}"]`) || document.querySelector('[data-tab]');
  name = button.dataset.tab;
  all('[data-tab]').forEach(x => x.classList.toggle('on', x === button));
  all('[data-page]').forEach(p => { p.hidden = p.dataset.page !== name; });
  $('title').textContent = button.textContent.trim();
  document.querySelector('main').scrollTop = 0;
  tab = name;
  if (S) render(S);
}

all('[data-tab]').forEach(b => b.onclick = () => openTab(b.dataset.tab));
all('[data-mode]').forEach(b => b.onclick = () => api('mode', { mode: b.dataset.mode }));
all('[data-set]').forEach(input => input.onchange = () => api('settings', {
  [input.dataset.set]: input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value,
}));
all('[data-chart]').forEach(b => b.onclick = () => {
  chartKind = b.dataset.chart;
  all('[data-chart]').forEach(x => x.classList.toggle('on', x === b));
  renderChart();
});
document.addEventListener('keydown', e => {
  if (!e.ctrlKey || !S || S.status === 'logged-out') return;
  const tabs = all('[data-tab]').filter(b => !b.hidden);
  if (tabs[e.key - 1]) openTab(tabs[e.key - 1].dataset.tab);
  if (e.code === 'KeyK') { e.preventDefault(); openQuick(); }
  if (e.code === 'KeyF') { openTab('games'); $('search').focus(); }
});

for (const id of ['sort', 'filter']) {
  $(id).value = prefs[id];
  $(id).onchange = () => { prefs[id] = $(id).value; shown = PAGE; savePrefs(); renderGames(); };
}
function viewLabel() { $('view').textContent = L(prefs.view === 'grid' ? 'Списком' : 'Обложками'); }
viewLabel();
$('view').onclick = () => { prefs.view = prefs.view === 'grid' ? 'list' : 'grid'; savePrefs(); viewLabel(); renderGames(); };
$('search').oninput = () => { shown = PAGE; if (S) renderGames(); };
$('more').onclick = () => { shown += PAGE; renderGames(); };
$('pickShown').onclick = () => {
  const ids = [...new Set([...S.settings.selected, ...filtered().map(g => g.appid)])];
  if (ids.length > S.max) toast(L('Выбраны первые {0} игр', S.max));
  api('settings', { selected: ids.slice(0, S.max) });
};
$('least').onclick = () => api('pickLeastPlayed');
$('clear').onclick = () => api('settings', { selected: [] });
$('savePreset').onclick = async () => {
  if (!$('presetName').value.trim() || !S.settings.selected.length) return toast(L('Отметьте игры и введите название набора'));
  await api('savePreset', { name: $('presetName').value });
  $('presetName').value = '';
  toast(L('Набор сохранён'));
};
$('timer').onchange = () => { api('timer', { minutes: Number($('timer').value) }); $('timer').blur(); };
$('check').onclick = () => { api('check'); toast(L('Проверка начнётся в течение нескольких секунд')); };
$('refreshCatalog').onclick = () => { api('refreshCatalog'); toast(L('Обновляю цены и достижения')); };
$('exportLibrary').onclick = async () => toast((await window.farmer.action('exportLibrary')).text);
$('keysOpen').onclick = () => { $('keyResult').replaceChildren(); $('keysDlg').showModal(); };
$('export').onclick = async () => toast((await window.farmer.action('exportCsv')).text);
$('redeem').onclick = async () => {
  const list = $('keys').value.split(/\s+/).filter(Boolean).slice(0, 10);
  if (!list.length) return toast(L('Вставьте хотя бы один ключ'));
  $('redeem').disabled = true;
  $('keyResult').replaceChildren();
  for (const key of list) {
    const res = await window.farmer.action('redeem', { key });
    $('keyResult').append(line(key, res.text));
    if (res.limited) break;
  }
  $('redeem').disabled = false;
};
$('getqr').onclick = () => api('login');
$('logout').onclick = () => ask(L('Выйти из аккаунта Steam?'), L('Выйти'), () => api('logout'));
$('quit').onclick = () => ask(L('Остановить фарм и закрыть приложение?'), L('Закрыть приложение'), () => api('quit'));
$('tag').onchange = () => { shown = PAGE; renderGames(); };
$('scanReset').onclick = () => { api('scanReset', {}); toast(L('Проверяю игры заново')); };
$('guideClose').onclick = () => api('settings', { guideSeen: true });
$('miniToggle').onclick = () => api('settings', { mini: !S.settings.mini });
$('updateCheck').onclick = () => api('updateCheck');
$('updateInstall').onclick = () => api('updateInstall');
// Меню «Ещё» закрывается после выбора и по щелчку мимо него.
document.addEventListener('click', e => all('details.menu[open]').forEach(d => {
  if (!d.contains(e.target) || e.target.tagName === 'BUTTON') d.open = false;
}));
$('autostart').onchange = e => api('autostart', { on: e.target.checked });
window.addEventListener('DOMContentLoaded',()=>api('state'));
// Окно обновляется по сигналу программы; редкий опрос нужен на случай пропущенного сигнала.
const update = () => { if (!document.hidden) api('state'); };
window.farmer.onChange(update);
setInterval(update, 30000);
setInterval(() => { if (!document.hidden && S && tab === 'friends') loadFriends(); }, 10000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) api('state'); });
