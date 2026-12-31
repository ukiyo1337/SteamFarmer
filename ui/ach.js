'use strict';
// Раздел «Достижения». Использует $, el, api, toast, ask, cover, changed, byId из app.js.
let achGame = null, achData = [], achNote = '', wasBusy = false, achStatus = 'todo', achShow = 'locked';
const marked = new Set(), checked = new Set();

// «Можно открыть» включает и ещё не проверенные игры.
const inTab = (g, tab) => tab === 'all' || (tab === 'todo' ? ['open', 'unknown'].includes(g.ach.status) : g.ach.status === tab);
const withAch = () => S.games.filter(g => g.ach?.total);

function achGames() {
  const q = $('achSearch').value.toLowerCase();
  const ratio = g => g.ach.done / g.ach.total;
  const order = {
    percent: (a, b) => (ratio(a) === 1) - (ratio(b) === 1) || ratio(b) - ratio(a),
    low: (a, b) => ratio(a) - ratio(b),
    left: (a, b) => (b.ach.total - b.ach.done) - (a.ach.total - a.ach.done),
    name: () => 0,
  }[$('achSort').value];
  return withAch().filter(g => inTab(g, achStatus) && g.name.toLowerCase().includes(q))
    .sort((a, b) => order(a, b) || a.name.localeCompare(b.name));
}

function badge(g) {
  const text = { done: '100%', blocked: 'нельзя', excluded: 'скрыта' }[g.ach.status];
  return text ? el('span', { className: 'badge ' + g.ach.status, textContent: text === '100%' ? text : L(text) }) : '';
}

function pickRow(g) {
  const box = el('input', { type: 'checkbox', checked: marked.has(g.appid), ariaLabel: g.name });
  box.onclick = e => { e.stopPropagation(); box.checked ? marked.add(g.appid) : marked.delete(g.appid); renderAchievements(); };
  const row = el('div', { className: 'pickrow' + (g.appid === achGame ? ' on' : ''), tabIndex: 0 }, box, cover(g),
    el('div', {}, el('strong', { textContent: g.name, title: g.name }),
      el('div', { className: 'meta' }, el('progress', { max: g.ach.total, value: g.ach.done }),
        el('span', { textContent: `${g.ach.done}/${g.ach.total}` }), badge(g))));
  row.onclick = () => loadAchievements(g.appid);
  row.onkeydown = e => { if (e.key === 'Enter') loadAchievements(g.appid); };
  return row;
}

async function loadAchievements(appid) {
  achGame = appid;
  achData = [];
  checked.clear();
  achNote = L('Загружаю достижения');
  delete keys.achGames;
  renderAchievements();
  const res = await window.farmer.action('achList', { appid });
  if (achGame !== appid) return;    // пока грузили, выбрали другую игру
  achData = res.list;
  achNote = res.ok ? (res.list.length ? '' : L('У этой игры нет достижений.')) : res.text;
  api('state');
  renderAchievements();
}

// Названия достижений приходят на языке интерфейса, поэтому после смены языка загружаем заново.
function reloadAchievements() {
  if (achGame) setTimeout(() => loadAchievements(achGame));
}

function showAchievements(appid) {
  achStatus = 'all';
  openTab('ach');
  loadAchievements(appid);
}

async function startJob(appids, unlock, ids) {
  const res = await window.farmer.action('achStart', { appids, unlock, ids, minutes: Number($('achSpeed').value) });
  toast(res.text);
  if (res.ok) { wasBusy = true; checked.clear(); marked.clear(); }
  api('state');
}

function confirmJob(appids, unlock, ids) {
  if (!appids.length) return toast(L('Нет игр для обработки'));
  if (ids && !ids.length) return toast(L('Отметьте достижения'));
  const question = ids ? L(unlock ? 'Открыть достижений: {0}?' : 'Закрыть достижений: {0}?', ids.length)
    : L(unlock ? 'Открыть все достижения в играх: {0}?' : 'Закрыть все достижения в играх: {0}?', appids.length);
  ask(`${question} ${L('Это нарушает правила Steam, а время открытия видно в профиле.')}`,
    L(unlock ? 'Открыть' : 'Закрыть'), () => startJob(appids, unlock, ids));
}

// Массовое действие идёт по отмеченным играм, а без отметок по всем доступным в списке.
const bulkTargets = unlock => (marked.size ? [...marked] :
  achGames().filter(g => (unlock ? ['open', 'unknown'].includes(g.ach.status) : g.ach.done > 0 && g.ach.status !== 'excluded')).map(g => g.appid));

function achCard(a) {
  const icon = a.unlocked ? a.icon : a.gray || a.icon;
  const art = el('div', { className: 'cover' }, el('span', { textContent: '★' }));
  if (icon) {
    const img = el('img', { src: `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${achGame}/${icon}`, loading: 'lazy', alt: '' });
    img.onerror = () => img.remove();
    art.append(img);
  }
  const state = a.protected ? L('Защищено: выдаёт только сервер игры') :
    a.time ? L('Открыто {0}', new Date(a.time * 1000).toLocaleString(locale())) : '';
  // Вся карточка выбирает достижение.
  const card = el('button', { type: 'button', className: 'ach', disabled: a.protected }, art,
    el('div', {}, el('strong', { textContent: a.name }), el('small', { textContent: a.desc || (a.hidden ? L('Скрытое достижение') : '') }),
      el('small', { className: a.unlocked ? 'got' : '', textContent: state })));
  card.setAttribute('aria-pressed', checked.has(a.id));
  card.onclick = () => {
    checked.has(a.id) ? checked.delete(a.id) : checked.add(a.id);
    card.setAttribute('aria-pressed', checked.has(a.id));
    renderSelection();
  };
  return card;
}

function renderSelection() {
  const picked = achData.filter(a => checked.has(a.id));
  $('achBar').hidden = !achData.length;
  $('achSel').textContent = L('Выбрано: {0}', picked.length);
  $('achUnlockSel').disabled = !picked.some(a => !a.unlocked);
  $('achLockSel').disabled = !picked.some(a => a.unlocked);
  $('achDrop').disabled = !picked.length;
}

function renderHead(game) {
  if (!changed('achHead', [game?.appid, game?.ach, game?.header, S.settings.lang])) return;
  if (!game?.ach) {
    $('achHead').replaceChildren(el('div', {}), el('div', {}, el('h2', { textContent: L('Выберите игру слева') }),
      el('p', { className: 'mute', textContent: L('Или нажмите большую кнопку под списком, чтобы открыть всё доступное.') })));
    return;
  }
  const { done, total, status, protected: locked } = game.ach;
  const note = status === 'done' ? L('Всё открыто.') : status === 'blocked' ? L('Здесь открыть нечего: достижения защищены или Steam отклоняет запись.') :
    status === 'excluded' ? L('Игра скрыта из массовых действий.') : locked ? L('Защищённых: {0}, они будут пропущены.', locked) : '';
  const unlock = el('button', { className: 'primary', textContent: L('Открыть все'), disabled: status === 'done' || status === 'blocked' });
  const lock = el('button', { textContent: L('Закрыть все'), disabled: !done });
  const hidden = S.settings.achExclude.includes(game.appid);
  const hide = el('button', { textContent: L(hidden ? 'Вернуть в список' : 'Скрыть игру') });
  unlock.onclick = () => confirmJob([game.appid], true);
  lock.onclick = () => confirmJob([game.appid], false);
  hide.onclick = () => {
    marked.delete(game.appid);
    api('settings', { achExclude: hidden ? S.settings.achExclude.filter(i => i !== game.appid) : [...S.settings.achExclude, game.appid] });
  };
  const retry = el('button', { textContent: L('Проверить снова'), hidden: status !== 'blocked' });
  retry.onclick = async () => { await api('scanReset', { appid: game.appid }); loadAchievements(game.appid); };
  const page = el('button', { textContent: L('Страница в Steam') });
  page.onclick = () => window.farmer.action('openStore', { appid: game.appid });
  $('achHead').replaceChildren(cover(game, true), el('div', {}, el('h2', { textContent: game.name }),
    el('div', { className: 'meta' }, el('progress', { max: total, value: done }), el('span', { textContent: `${done}/${total}` })),
    el('small', { className: 'mute', textContent: note }), el('div', { className: 'acts' }, unlock, lock, hide, retry, page)));
}

function renderAchievements() {
  if (!S) return;
  const job = S.job;
  $('job').hidden = !job;
  if (job) {
    $('jobText').textContent = L(job.unlock ? 'Открываю: {0} ({1} из {2} игр)' : 'Закрываю: {0} ({1} из {2} игр)', job.label, job.done, job.total) +
      (job.paused ? '. ' + L('Жду разрешённых часов или связи') : '');
    $('jobBar').max = job.total;
    $('jobBar').value = job.done;
    wasBusy = true;
  } else if (wasBusy) {
    wasBusy = false;
    if (achGame) loadAchievements(achGame);
  }

  const every = withAch();
  for (const b of $('achTabs').children) {
    b.classList.toggle('on', b.dataset.status === achStatus);
    b.querySelector('b').textContent = every.filter(g => inTab(g, b.dataset.status)).length;
  }
  const scan = S.scan;
  const unknown = every.filter(g => g.ach.status === 'unknown').length;
  $('scanLine').hidden = !scan && !unknown;
  $('scanText').textContent = scan ? L('Проверяю, где можно открыть: {0} из {1}', scan.done, scan.total) : L('Ещё не проверено игр: {0}', unknown);
  $('scanToggle').textContent = L(scan ? 'Остановить' : 'Проверить');

  const games = achGames();
  if (changed('achGames', [games.map(g => [g.appid, g.ach.done, g.ach.total, g.ach.status, g.header]), achGame, [...marked], S.settings.lang])) {
    const top = $('achGames').scrollTop;
    $('achGames').replaceChildren(...games.map(pickRow));
    if (!games.length) $('achGames').textContent = S.catalogStatus || L(every.length ? 'В этом списке игр нет.' : 'Игр с достижениями пока нет. Обновите их в библиотеке.');
    $('achGames').scrollTop = top;
  }
  const targets = bulkTargets(true);
  $('bulkUnlock').textContent = marked.size ? L('Открыть в отмеченных: {0}', marked.size) : L('Открыть всё доступное: {0}', targets.length);
  $('bulkUnlock').disabled = !targets.length || Boolean(job);
  $('bulkLock').disabled = Boolean(job);

  renderHead(byId.get(achGame));
  $('achTools').hidden = !achData.length;
  for (const b of $('achShow').children) b.classList.toggle('on', b.dataset.show === achShow);
  const q = $('achFind').value.toLowerCase();
  const list = achData.filter(a => (a.name + ' ' + a.desc).toLowerCase().includes(q) &&
    (achShow === 'all' || a.unlocked === (achShow === 'unlocked')));
  if (changed('achList', [achGame, achNote, achShow, list.map(a => [a.id, a.unlocked]), S.settings.lang])) {
    $('achList').replaceChildren(...list.map(achCard));
    const empty = achNote || (!list.length && achData.length ? L('Здесь пусто. Переключите «Закрытые», «Открытые» или «Все».') : '');
    if (empty) $('achList').replaceChildren(el('div', { className: 'empty', textContent: empty }));
  }
  for (const card of $('achList').querySelectorAll('.ach')) if (!checked.size) card.setAttribute('aria-pressed', 'false');
  renderSelection();
}

/** Отмеченные на экране достижения: при поиске не трогаем скрытые. */
const shownCards = () => {
  const q = $('achFind').value.toLowerCase();
  return achData.filter(a => !a.protected && (a.name + ' ' + a.desc).toLowerCase().includes(q) &&
    (achShow === 'all' || a.unlocked === (achShow === 'unlocked')));
};
const redraw = () => { delete keys.achList; renderAchievements(); };
const selected = unlocked => achData.filter(a => checked.has(a.id) && a.unlocked === unlocked).map(a => a.id);

for (const id of ['achSearch', 'achSort', 'achFind']) $(id).oninput = renderAchievements;
for (const b of $('achTabs').children) b.onclick = () => { achStatus = b.dataset.status; marked.clear(); $('achGames').scrollTop = 0; renderAchievements(); };
for (const b of $('achShow').children) b.onclick = () => { achShow = b.dataset.show; renderAchievements(); };
$('achMark').onclick = () => { achGames().forEach(g => marked.add(g.appid)); renderAchievements(); };
$('achUnmark').onclick = () => { marked.clear(); renderAchievements(); };
$('bulkUnlock').onclick = () => confirmJob(bulkTargets(true), true);
$('bulkLock').onclick = () => confirmJob(bulkTargets(false), false);
$('achPick').onclick = () => { shownCards().forEach(a => checked.add(a.id)); redraw(); };
$('achDrop').onclick = () => { checked.clear(); redraw(); };
$('achUnlockSel').onclick = () => confirmJob([achGame], true, selected(false));
$('achLockSel').onclick = () => confirmJob([achGame], false, selected(true));
$('jobCancel').onclick = () => api('jobCancel');
$('scanToggle').onclick = () => api(S.scan ? 'scanStop' : 'scanStart');
