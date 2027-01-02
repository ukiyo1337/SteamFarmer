'use strict';
// Друзья в игре, стоимость карточек, аккаунты и картинка библиотеки. Использует $, el, api, ask, toast, cover из app.js.
let friends = null, friendsAt = 0, marketAt = 0, friendsBusy = false;

async function loadMarket() {
  if (Date.now() - marketAt > 30000) { marketAt = Date.now(); window.farmer.action('cardPrices'); }
  market = await window.farmer.action('market');
  renderCardValue();
  renderQueue();
}

function renderCardValue() {
  const box = $('cardValue');
  const left = S.queue.reduce((n, g) => n + g.drops, 0);
  box.hidden = !left;
  if (!changed('value', [market.total, market.known, market.busy, market.limited, left, S.settings.lang])) return;
  const note = market.limited ? 'Торговая площадка временно не отвечает, попробую позже.' : market.busy ? 'Ещё считаю: площадка отвечает медленно.' : '';
  box.replaceChildren(market.known ? el('strong', { textContent: `≈ $${market.total.toFixed(2)}` }) : '',
    el('span', { textContent: market.known ? L('можно выручить за {0} из {1} оставшихся карточек', market.known, left) : L('Оцениваю стоимость оставшихся карточек') }),
    el('small', { className: 'mute', textContent: ' ' + (note ? L(note) : L('По средним ценам торговой площадки за вычетом комиссии. Это оценка.')) }));
}

async function loadFriends() {
  if (friendsBusy || (friends && Date.now() - friendsAt < 10000)) return renderFriends();
  friendsBusy = true;
  try {
    friends = await window.farmer.action('friends');
    friendsAt = Date.now();
  } finally { friendsBusy = false; }
  renderFriends();
}

function friendRow(f) {
  const avatar = el('span', { className: 'avatar' });
  if (f.avatar) avatar.append(el('img', { src: f.avatar, alt: '' }));
  const buttons = [];
  if (f.appid && f.owned) {
    const run = el('button', { className: 'primary', textContent: L('Запустить') });
    run.onclick = () => launch(f.appid);
    buttons.push(run);
  }
  if (f.appid) {
    const page = el('button', { textContent: L('Открыть в магазине') });
    page.onclick = () => storePage(f.appid);
    buttons.push(page);
  }
  return el('div', { className: 'row' }, avatar,
    el('div', { className: 'sub' }, el('strong', { textContent: f.name }), el('small', { textContent: f.game || L('Неизвестная игра') })),
    f.owned ? el('span', { className: 'badge done', textContent: L('есть у вас') }) : '',
    f.appid ? cover({ appid: f.appid, name: f.game }) : '', ...buttons);
}

function renderFriends() {
  if (!friends) return;
  $('friendsInfo').textContent = friends.online ? L('Друзей: {0}, в сети: {1}, играют: {2}', friends.total, friends.friendsOnline, friends.playing.length) : L('Подключение…');
  if (!changed('friends', [friends.playing, friends.online, S.settings.lang])) return;
  // Сначала те, с кем можно поиграть прямо сейчас.
  const list = [...friends.playing].sort((a, b) => b.owned - a.owned || a.game.localeCompare(b.game) || a.name.localeCompare(b.name));
  $('friendsList').replaceChildren(...list.map(friendRow));
  if (!list.length && friends.online) $('friendsList').append(emptyNote(L('Сейчас никто из друзей не играет.')));
}

/* аккаунты: после переключения страница загружается заново, чтобы не осталось чужих данных */
async function switchTo(name, body) {
  $('accounts').close();
  toast(L('Переключаю аккаунт'));
  await window.farmer.action(name, body);
  location.reload();
}

function renderAccounts() {
  $('accountQueue').checked = S.accountQueue === true;
  $('accountList').replaceChildren(...(S.accountList || []).map(a => {
    const avatar = el('span', { className: 'avatar' });
    if (a.avatar) avatar.append(el('img', { src: a.avatar, alt: '' }));
    const buttons = [];
    if (!a.current) {
      const use = el('button', { textContent: L('Переключиться') });
      use.onclick = () => switchTo('accountSwitch', { id: a.id });
      buttons.push(use);
    }
    if (!a.current && a.id !== 'main') {
      const del = el('button', { textContent: '✕', title: L('Удалить аккаунт из программы') });
      del.onclick = () => {
        $('accounts').close();
        ask(L('Удалить этот аккаунт из программы вместе с его настройками?'), L('Удалить'), () => api('accountRemove', { id: a.id }));
      };
      buttons.push(del);
    }
    return el('div', { className: 'row' }, avatar, el('strong', { textContent: a.name || L('Новый аккаунт') }),
      a.current ? el('span', { className: 'badge done', textContent: L('сейчас') }) : '', ...buttons);
  }));
}

/* картинка библиотеки: рисуется из цветов темы, без чужих картинок */
function drawShare() {
  const canvas = $('shareCanvas'), g = canvas.getContext('2d');
  const style = getComputedStyle(document.documentElement);
  const color = name => style.getPropertyValue(name).trim();
  const text = (value, x, y, size, fill, weight = 400, max) => {
    g.font = `${weight} ${size}px Onest, "Segoe UI", sans-serif`;
    g.fillStyle = color(fill);
    let out = String(value);
    if (max) while (out.length > 1 && g.measureText(out).width > max) out = out.slice(0, -2) + '…';
    g.fillText(out, x, y);
  };
  const box = (x, y, w, h, fill, r = 16) => { g.fillStyle = color(fill); g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const played = S.games.filter(x => x.minutes > 0);
  const hours = S.games.reduce((n, x) => n + x.minutes, 0) / 60;
  const withAch = S.games.filter(x => x.ach?.total);
  const top = [...played].sort((a, b) => b.minutes - a.minutes).slice(0, 5);

  g.fillStyle = color('--bg');
  g.fillRect(0, 0, 1200, 630);
  text(S.profile.name || S.account || 'Steam', 60, 92, 52, '--text', 600, 760);
  text(S.profile.level == null ? L('Моя библиотека Steam') : L('Моя библиотека Steam, уровень {0}', S.profile.level), 60, 132, 24, '--mute');
  [[number(S.games.length), L('игр')], [number(hours), L('часов наиграно')],
    [number(withAch.reduce((n, x) => n + x.ach.done, 0)), L('достижений')], [number(withAch.filter(x => x.ach.done === x.ach.total).length), L('игр на 100%')]]
    .forEach(([value, label], i) => {
      const x = 60 + i * 274;
      box(x, 166, 258, 124, '--surface');
      text(value, x + 22, 230, 46, '--accent', 600, 220);
      text(label, x + 22, 266, 20, '--mute', 400, 220);
    });
  text(L('Больше всего наиграно'), 60, 346, 24, '--text', 600);
  top.forEach((x, i) => {
    const y = 388 + i * 42;
    text(x.name, 60, y, 21, '--text', 400, 390);
    box(470, y - 14, 560, 14, '--surface', 7);
    box(470, y - 14, Math.max(14, 560 * x.minutes / top[0].minutes), 14, '--accent', 7);
    text(L('{0} ч', number(x.minutes / 60)), 1048, y, 19, '--mute', 400, 100);
  });
  text('SteamFarmer', 1010, 604, 18, '--mute');
}

$('shareBtn').onclick = async () => {
  await document.fonts.ready;
  drawShare();
  $('share').showModal();
};
const shareImage = async name => toast((await window.farmer.action(name, { image: $('shareCanvas').toDataURL('image/png') })).text);
$('shareSave').onclick = () => shareImage('saveImage');
$('shareCopy').onclick = () => shareImage('copyImage');
$('accountQueue').onchange = e => api('accountQueue', { on: e.target.checked });

/* Telegram, разделы меню и резервная копия */
function renderTelegram() {
  const t = S.telegram || { connected: false };
  $('tgSetup').hidden = t.connected;
  $('tgDone').hidden = !t.connected;
  $('tgName').textContent = t.connected ? L('Подключено: {0}', t.name || 'Telegram') : '';
}
const request = async (name, body) => {
  const res = await window.farmer.action(name, body);
  toast(res.text);
  return res;
};
$('tgConnect').onclick = async () => {
  if (!$('tgToken').value.trim()) return toast(L('Вставьте ключ бота'));
  $('tgConnect').disabled = true;
  const res = await request('telegramConnect', { token: $('tgToken').value });
  $('tgConnect').disabled = false;
  if (res.ok) $('tgToken').value = '';
  api('state');
};
$('tgTest').onclick = () => request('telegramTest');
$('tgOff').onclick = () => api('telegramOff');
for (const box of all('[data-section]')) {
  box.onchange = () => api('settings', { hidden: all('[data-section]').filter(x => !x.checked).map(x => x.dataset.section) });
}
$('backupSave').onclick = () => request('exportBackup');
$('backupLoad').onclick = () => ask(L('Заменить текущие настройки настройками из копии?'), L('Восстановить'), async () => {
  const res = await request('importBackup');
  if (res.ok) location.reload();
});

/* быстрый поиск по Ctrl+K: игры и разделы */
let quickItems = [], quickAt = 0;

function quickMatches(query) {
  const q = query.trim().toLowerCase();
  const sections = all('[data-tab]').filter(b => !b.hidden && q && b.textContent.toLowerCase().includes(q))
    .map(b => ({ name: b.textContent.trim(), section: b.dataset.tab }));
  // Сначала названия, начинающиеся с запроса, затем по наигранному.
  const starts = g => (g.name.toLowerCase().startsWith(q) ? 0 : 1);
  const games = S.games.filter(g => g.name.toLowerCase().includes(q))
    .sort((a, b) => starts(a) - starts(b) || b.minutes - a.minutes || a.name.localeCompare(b.name));
  return [...sections, ...games.slice(0, 8 - sections.length)];
}

function quickRun(item) {
  $('quick').close();
  if (item.section) openTab(item.section); else launch(item.appid);
}

function renderQuick() {
  $('quickList').replaceChildren(...quickItems.map((item, i) => {
    const row = el('div', { className: 'row' + (i === quickAt ? ' on' : '') },
      item.section ? '' : cover(item), el('strong', { textContent: item.name }));
    row.onclick = () => quickRun(item);
    if (item.section) return row;
    const action = (label, run) => {
      const b = el('button', { textContent: L(label) });
      b.onclick = e => { e.stopPropagation(); run(); };
      return b;
    };
    const picked = S.settings.selected.includes(item.appid);
    row.append(action(picked ? 'Убрать из часов' : 'В часы', async () => { await toggleGame(item.appid); renderQuick(); }));
    if (item.ach?.total && !S.settings.hidden.includes('ach')) {
      row.append(action('Достижения', () => { $('quick').close(); showAchievements(item.appid); }));
    }
    row.append(action('Запустить', () => quickRun(item)));
    return row;
  }));
  if (!quickItems.length) $('quickList').textContent = L('Ничего не найдено.');
}

function openQuick() {
  if (!S || S.status === 'logged-out' || $('quick').open) return;
  $('quickInput').value = '';
  quickAt = 0;
  quickItems = quickMatches('');
  renderQuick();
  $('quick').showModal();
  $('quickInput').focus();
}

$('quickInput').oninput = () => { quickAt = 0; quickItems = quickMatches($('quickInput').value); renderQuick(); };
$('quickInput').onkeydown = e => {
  if (e.key === 'Enter' && quickItems[quickAt]) { e.preventDefault(); quickRun(quickItems[quickAt]); }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  if (!quickItems.length) return;
  quickAt = (quickAt + (e.key === 'ArrowDown' ? 1 : -1) + quickItems.length) % quickItems.length;
  renderQuick();
};
$('quickBtn').onclick = openQuick;

$('accountBtn').onclick = () => { renderAccounts(); $('accounts').showModal(); };
$('accountAdd').onclick = () => {
  if ((S.accountList || []).length >= 10) return toast(L('Можно добавить не больше 10 аккаунтов'));
  switchTo('accountAdd');
};
