'use strict';
// Связывает Steam, логику фарма, настройки и статистику. Интерфейс общается только с этим модулем.
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const SteamUser = require('steam-user');
const { LoginSession, EAuthTokenPlatformType } = require('steam-session');
const QRCode = require('qrcode');
const { Farmer, inSchedule, MAX_GAMES } = require('./farmer');
const store = require('./store');
const i18n = require('../ui/i18n');
const achievements = require('./achievements');
const achstate = require('./achstate');
const { createDeals } = require('./deals');
const { createFeed } = require('./feed');
const { createMarket } = require('./market');
const { friendsInGame,sharedLibrary } = require('./friends');
const { createCatalog } = require('./catalog');
const { createJobs } = require('./jobs');

const defaults = {
  mode: 'off', selected: [], targets: {}, priority: [], blacklist: [], order: 'default',
  parallel: true, restartMinutes: 10, warmHours: 2, idleAfterCards: true,
  invisible: false, title: '', schedule: false, from: '23:00', to: '08:00',
  notify: true, keepAwake: true, closeToTray: true, autoReply: false,
  replyText: 'Меня сейчас нет за компьютером, отвечу позже.',
  lang: 'ru', theme: 'graphite', accentColor: '#ff6a10', scale: 100, compact: false, animations: true, iconMenu: false,
  startTab: 'home', startMode: 'last', startHidden: false, checkMinutes: 10, maxGames: 32, autoUpdate: true,
  mini: false, miniPos: null, miniOpacity: 100, notifyDrops: true, notifyDone: true, notifyAch: true,
  achOrder: 'natural', achScan: true, achExclude: [], cardSize: 'medium', notifyDeals: true, priceCurrency: 'auto', guideSeen: false, achWindow: false, achFrom: '10:00', achTo: '23:00',
  accent: 'auto', presets: [], stopAt: 0, favorites: [], rotateHours: 2, afterFarm: 'none', hidden: [],
};

// Разделы, которые можно убрать из меню.
const HIDEABLE = ['ach', 'cards', 'play', 'deals', 'friends'];
// Не переносятся в резервную копию: текущее состояние и разовые действия.
const NOT_BACKED_UP = ['mode', 'stopAt', 'miniPos', 'afterFarm'];

const ACCENTS = ['auto', 'sage', 'sand', 'rose', 'lavender', 'sky', 'custom'];
const CHOICES = {
  lang: ['ru', 'uk', 'en'], theme: ['graphite', 'black', 'sand', 'sage', 'mocha', 'plum', 'mist', 'light'],
  startTab: ['home', 'games', 'ach', 'cards', 'play', 'deals', 'friends'], startMode: ['last', 'off', 'cards', 'idle'], achOrder: ['game', 'natural'], cardSize: ['small', 'medium', 'large'], priceCurrency: ['auto', 'usd', 'eur', 'uah', 'kzt', 'pln', 'gbp', 'rub'],
  afterFarm: ['none', 'sleep', 'shutdown'],
};

// Коды EPurchaseResult, которые встречаются при активации ключей.
const KEY_ERRORS = {
  9: 'Этот продукт уже есть на аккаунте', 13: 'Ключ недоступен в вашем регионе', 14: 'Неверный ключ',
  15: 'Ключ уже использован', 24: 'Сначала нужна основная игра', 53: 'Слишком много попыток, подождите около часа',
};

// Русский и украинский по системе, остальным английский.
const systemLang = locale => {
  const code = String(locale).slice(0, 2).toLowerCase();
  return code === 'uk' ? 'uk' : ['ru', 'be', 'kk'].includes(code) ? 'ru' : 'en';
};

const ids = list => [...new Set(list.filter(id => Number.isSafeInteger(id) && id > 0))].slice(0, 5000);
const time = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const checks = {
  hidden: Array.isArray, selected: Array.isArray, priority: Array.isArray, blacklist: Array.isArray, favorites: Array.isArray, achExclude: Array.isArray,
  order: v => ['default', 'fewest'].includes(v), from: time, to: time,
  title: v => typeof v === 'string', replyText: v => typeof v === 'string',
  ...Object.fromEntries(Object.entries(CHOICES).map(([k, list]) => [k, v => list.includes(v)])),
  accentColor: v => /^#[0-9a-f]{6}$/i.test(v), scale: v => v >= 70 && v <= 150, miniOpacity: v => v >= 30 && v <= 100,
  checkMinutes: v => v >= 5 && v <= 120, maxGames: v => Number.isInteger(v) && v >= 1 && v <= 32,
  achFrom: time, achTo: time,
  accent: v => ACCENTS.includes(v),
  warmHours: v => v >= 0 && v <= 10, restartMinutes: v => v >= 0 && v <= 120, rotateHours: v => v >= 0 && v <= 24,
};

const recordObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validSetting = (key, value) => typeof value === typeof defaults[key] &&
  (typeof value !== 'number' || Number.isFinite(value)) && (!checks[key] || checks[key](value));
const validId = key => /^[1-9]\d*$/.test(key) && Number.isSafeInteger(Number(key));
function validBackup(data) {
  if (data?.app !== 'steam-farmer' || data.format !== 1 || !recordObject(data.settings)) return false;
  const { targets, presets } = data.settings;
  if (!recordObject(targets) || !Array.isArray(presets) || !recordObject(data.meta) || !recordObject(data.priceTargets)) return false;
  for (const [key,value] of Object.entries(data.settings)) {
    if (Object.hasOwn(defaults,key) && !NOT_BACKED_UP.includes(key) && !validSetting(key,value)) return false;
  }
  return Object.entries(targets).every(([id,h]) => validId(id) && Number.isFinite(h) && h > 0 && h < 100000) &&
    presets.every(p => typeof p?.name === 'string' && Array.isArray(p.ids) && p.ids.every(Number.isSafeInteger)) &&
    Object.entries(data.meta).every(([id,m]) => validId(id) && recordObject(m) && typeof m.note === 'string' &&
      Array.isArray(m.tags) && m.tags.every(t => typeof t === 'string')) &&
    Object.entries(data.priceTargets).every(([key,v]) => /^[A-Z]{2}:\d+$/.test(key) && Number.isSafeInteger(v) && v > 0);
}

/** vault шифрует токен средствами системы (в Windows это DPAPI). */
function createService({ dir, vault, locale = 'ru' }) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'data.json');
  const saved = store.load(file, v => recordObject(v) && (v.settings === undefined || recordObject(v.settings))) || {};
  const settings = { ...structuredClone(defaults), lang: systemLang(locale) };
  for (const [key,value] of Object.entries(saved.settings || {})) {
    if (Object.hasOwn(defaults,key) && validSetting(key,value)) settings[key] = value;
  }
  if (!recordObject(settings.targets)) settings.targets = {};
  settings.hidden = HIDEABLE.filter(tab => settings.hidden.includes(tab));
  for (const key of ['selected','blacklist','priority','favorites','achExclude']) settings[key] = ids(settings[key]);
  settings.selected = settings.selected.slice(0, MAX_GAMES);
  settings.presets = Array.isArray(settings.presets) ? settings.presets.filter(p => typeof p?.name === 'string' && Array.isArray(p.ids)) : [];
  if (!Array.isArray(settings.miniPos) || settings.miniPos.length !== 2 || !settings.miniPos.every(Number.isInteger)) settings.miniPos = null;
  if (!['off','idle','cards'].includes(settings.mode)) settings.mode = 'off';
  // Подсказку для новичков не показываем тем, кто уже пользовался программой.
  if (saved.settings && saved.settings.guideSeen === undefined) settings.guideSeen = true;
  // Цвета и темы прошлого оформления заменяются новыми.
  if (!ACCENTS.includes(settings.accent)) settings.accent = defaults.accent;
  if (!CHOICES.theme.includes(settings.theme)) settings.theme = defaults.theme;
  if (!CHOICES.startTab.includes(settings.startTab)) settings.startTab = defaults.startTab;
  // Выключение компьютера заказывается на один раз и после перезапуска не действует.
  settings.afterFarm = 'none';
  if (settings.startMode !== 'last') settings.mode = settings.startMode;
  const meta = recordObject(saved.meta) ? saved.meta : {};
  for (const [id,m] of Object.entries(meta)) if (!validId(id) || !Array.isArray(m?.tags)) delete meta[id];
  let pendingJob = saved.job || null;
  const tr = (s, ...a) => i18n.t(settings.lang, s, ...a);
  const stats = { cards: 0, hours: 0, days: {}, recent: [], ...saved.stats };
  if (!Array.isArray(stats.recent)) stats.recent = [];
  if (!recordObject(stats.days)) stats.days = {};
  const session = { startedAt: Date.now(), cards: 0, hours: 0 };
  const profile = { name: '', avatar: '', level: null, balance: null, currency: null };
  let token = null;
  try {
    token = saved.secret ? vault.decrypt(saved.secret) : saved.token || null;
  } catch {}

  const events = new EventEmitter();
  let stopped = false;
  const save = () => {
    if (stopped) return;
    const data = { settings, stats, meta, job: pendingJob };
    if (token && vault.available()) {
      try { data.secret = vault.encrypt(token); } catch { /* Keep the token in memory only. */ }
    }
    store.saveSoon(file, data);
  };

  const client = new SteamUser({ autoRelogin: true, renewRefreshTokens: true, dataDirectory: path.join(dir, 'steam-data') });
  const farmer = new Farmer({ client, settings, save });
  let account = null, qr = null, login = null, status = 'logged-out', retry = null;
  const replied = new Set();
  const catalog = createCatalog({ file: path.join(dir, 'cache.json'), client, tr, log: t => farmer.log(t), currency: () => settings.priceCurrency });
  const refreshCatalog = async () => {
    const generation = farmer.session;
    await catalog.refreshArt([...farmer.library.keys()]);
    if (generation !== farmer.session) return;
    await catalog.refreshAdded(client.licenses);
    if (generation !== farmer.session) return;
    await catalog.refresh([...farmer.library.keys()]);
    if (generation === farmer.session && settings.achScan) scanAchievements();
  };
  const achStatus = id => achstate.status(catalog.ach(id), catalog.scan(id), settings.achExclude.includes(id));
  const record = (appid, list, refused = catalog.scan(appid)?.refused || 0) => {
    const info = achstate.analyze(list, refused);
    catalog.setAch(appid, info.done, info.total);
    catalog.setScan(appid, info);
  };

  // Проверка по одной игре в фоне: где после неё остаются только защищённые достижения, те помечаются недоступными.
  let scan = null;
  async function scanAchievements() {
    if (scan || status !== 'online') return;
    const ids = [...farmer.library.keys()].filter(id => achstate.stale(catalog.ach(id), catalog.scan(id)));
    if (!ids.length) return;
    const current = scan = { done: 0, total: ids.length, stopped: false };
    let failures = 0;
    for (const appid of ids) {
      if (current.stopped || status !== 'online' || failures >= 5) break;
      try {
        const game = await achievements.read(client, appid);
        if (current.stopped) break;
        if (game.list.length) record(appid, game.list);
        // Схемы нет: открыть там ничего нельзя.
        else catalog.setScan(appid, { ...catalog.ach(appid), open: 0, protected: 0, refused: 0, rejected: true, at: Date.now() });
        failures = 0;
      } catch { failures++; }
      current.done++;
      await new Promise(r => setTimeout(r, 350));
    }
    if (scan === current) scan = null;
  }
  const stopScan = () => { if (scan) scan.stopped = true; scan = null; };
  const gameName = id => farmer.library.get(id)?.name || String(id);

  const day = () => {
    const d = new Date();
    const key = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    return (stats.days[key] ||= { cards: 0, hours: 0 });
  };
  // Общий выключатель относится к всплывающим окнам, Telegram получает выбранные виды событий всегда.
  const notify = (text, kind) => { if (settings[kind] !== false) events.emit('notify', text, settings.notify); };
  farmer.on('hours', h => { stats.hours += h; session.hours += h; day().hours += h; });
  farmer.on('drop', (name, count) => {
    stats.cards += count;
    session.cards += count;
    stats.recent = [{ t: Date.now(), name, count }, ...stats.recent].slice(0, 30);
    day().cards += count;
    save();
    notify(tr('{0}: получено карточек: {1}', name, count), 'notifyDrops');
  });
  farmer.on('done', () => { notify(tr('Все карточки получены'), 'notifyDone'); events.emit('cardsDone'); });
  farmer.on('nothing', () => events.emit('nothingLeft'));

  const setProfile = user => {
    if (user.player_name) profile.name = user.player_name;
    if (user.avatar_url_full) profile.avatar = user.avatar_url_full;
  };
  const persona = () => client.setPersona(settings.invisible ? SteamUser.EPersonaState.Invisible : SteamUser.EPersonaState.Online);
  const connect = () => {
    clearTimeout(retry);
    status = 'connecting';
    client.logOn({ refreshToken: token, machineName: 'SteamFarmer' });
  };

  const pricesFile = path.join(dir,'price-source.json');
  let priceKey = '';
  try {
    const stored = store.load(pricesFile);
    if (stored?.secret) priceKey = vault.decrypt(stored.secret);
  } catch {}
  const deals = createDeals({
    getKey: () => priceKey,
    file: path.join(dir, 'deals.json'), tr, log: t => farmer.log(t), notify: t => notify(t, 'notifyDeals'),
  });
  // Страна магазина: по выбранной валюте, иначе по валюте кошелька.
  const WALLET_COUNTRY = { UAH: 'UA', RUB: 'RU', KZT: 'KZ', EUR: 'DE', PLN: 'PL', GBP: 'GB', TRY: 'TR' };
  const PRICE_COUNTRY = { usd: 'US', eur: 'DE', uah: 'UA', kzt: 'KZ', pln: 'PL', gbp: 'GB', rub: 'RU' };
  const refreshDeals = (force = false) => {
    if (status !== 'online' || !client.steamID) return;
    return deals.refresh({
      steamid: client.steamID.getSteamID64(), force,
      country: PRICE_COUNTRY[settings.priceCurrency] || WALLET_COUNTRY[profile.currency] || 'US',
      language: { ru: 'russian', uk: 'ukrainian', en: 'english' }[settings.lang],
    });
  };
  const market = createMarket({ file: path.join(dir, 'market.json'), tr, log: t => farmer.log(t) });
  const gameNames = new Map();   // названия игр друзей, которых нет в библиотеке
  let askedFriends = 0;

  /** Названия игр, которых нет в библиотеке, берём из магазина. */
  async function loadNames(ids) {
    for (const id of ids) gameNames.set(id, '');
    const input = { ids: ids.map(appid => ({ appid })), context: { language: 'english', country_code: 'US' } };
    try {
      const res = await fetch(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
        { signal: AbortSignal.timeout(15000) });
      for (const item of (await res.json())?.response?.store_items || []) gameNames.set(item.appid, item.name || '');
    } catch {
      for (const id of ids) gameNames.delete(id);
    }
  }
  const jobs = createJobs({
    client, tr,
    lang: () => settings.lang,
    log: t => farmer.log(t),
    notify: t => notify(t, 'notifyAch'),
    persist: data => { pendingJob = data; save(); },
    window: () => (settings.achWindow ? { from: settings.achFrom, to: settings.achTo } : null),
    async onGame(appid, result) {
      const generation = farmer.session;
      const game = await achievements.read(client, appid);
      if (stopped || generation !== farmer.session) return;
      if (game.list.length) record(appid, game.list, result?.refused || undefined);
    },
    onReject(appid) {
      catalog.setScan(appid, { done: 0, total: 0, open: 0, protected: 0, refused: 0, ...catalog.ach(appid), rejected: true, at: Date.now() });
    },
  });
  client.on('loggedOn', () => {
    if (stopped || !token) { client.logOff(); return; }
    const generation = farmer.session;
    status = 'online';
    persona();
    farmer.log(tr('Подключено к Steam'));
    farmer.setOnline(true);
    const me = client.steamID.getSteamID64();
    client.getPersonas([client.steamID], (err, list) => {
      const user = !err && list?.[me];
      if (user && generation === farmer.session) setProfile(user);
    });
    client.getSteamLevels([client.steamID], (err, levels) => { if (!err && generation === farmer.session) profile.level = levels?.[me] ?? null; });
    farmer.loadLibrary().then(loaded => { if (!loaded || generation !== farmer.session) return; farmer.apply(); refreshCatalog(); jobs.resume(pendingJob); })
      .catch(e => farmer.log(tr('Не удалось получить библиотеку: {0}', e.message)));
  });
  // Профиль может прийти и позже, отдельным событием.
  client.on('user', (id, user) => { if (client.steamID && String(id) === client.steamID.getSteamID64()) setProfile(user); });
  client.on('accountInfo', name => { if (!stopped && token) account = name; });
  client.on('wallet', (has, currency, balance) => {
    if (stopped || !token) return;
    Object.assign(profile, has ? { balance, currency: SteamUser.ECurrencyCode[currency] } : { balance: null });
  });
  client.on('webSession', (_id, cookies) => { if (!stopped && token) farmer.cookies = cookies; });
  client.on('playingState', blocked => farmer.setBlocked(blocked));
  client.on('newItems', () => farmer.newItems());
  client.on('refreshToken', t => { if (!stopped && token) { token = t; save(); } });
  client.on('disconnected', () => {
    if (stopped || !token) return;
    clearTimeout(retry);
    status = 'connecting';
    farmer.setOnline(false);
    farmer.log(tr('Связь со Steam потеряна, переподключаюсь'));
  });
  client.on('error', err => {
    if (stopped || !token) return;
    clearTimeout(retry);
    farmer.setOnline(false);
    farmer.log(tr('Ошибка Steam: {0}', err.message));
    const R = SteamUser.EResult;
    if ([R.InvalidPassword, R.AccessDenied, R.Expired, R.Revoked].includes(err.eresult)) {
      token = null; save(); status = 'logged-out';
      farmer.log(tr('Нужно войти заново'));
      notify(tr('Нужно заново войти в Steam'));
      return;
    }
    status = 'connecting';
    retry = setTimeout(() => { if (token && !client.steamID) connect(); }, 60000);
  });
  client.chat.on('friendMessage', message => {
    const from = String(message.steamid_friend);
    // Не чаще одного ответа каждому собеседнику за запуск.
    if (stopped || !token || !settings.autoReply || !settings.replyText || !farmer.playing.length || replied.has(from)) return;
    replied.add(from);
    client.chat.sendFriendMessage(message.steamid_friend, tr(settings.replyText)).catch(() => replied.delete(from));
    farmer.log(tr('Отправлен автоответ на сообщение'));
  });

  function cancelLogin() {
    if (login) { try { login.cancelLoginAttempt(); } catch {} }
    login = qr = null;
  }

  async function startLogin() {
    cancelLogin();
    const session = login = new LoginSession(EAuthTokenPlatformType.SteamClient);
    session.loginTimeout = 120000;
    const fail = text => { if (login === session) { farmer.log(text); cancelLogin(); } };
    session.on('authenticated', () => {
      if (login !== session) return;
      token = session.refreshToken;
      account = session.accountName;
      login = qr = null;
      save();
      connect();
    });
    session.on('timeout', () => fail(tr('QR-код устарел, запросите новый')));
    session.on('error', e => fail(tr('Ошибка входа: {0}', e.message)));
    try {
      const { qrChallengeUrl } = await session.startWithQR();
      const image = await QRCode.toDataURL(qrChallengeUrl, { margin: 1, width: 260 });
      if (login === session) qr = image;
    } catch (e) {
      fail(tr('Не удалось получить QR-код: {0}', e.message));
    }
  }

  const actions = {
    login: startLogin,
    logout() {
      cancelLogin();
      clearTimeout(retry);
      token = null;
      if (client.steamID || status === 'connecting') { try { client.logOff(); } catch {} }
      jobs.cancel();
      stopScan();
      pendingJob = null;
      catalog.reset();
      deals.reset();
      priceKey = '';
      try { store.save(pricesFile, {}); } catch {}
      market.stop();
      gameNames.clear();
      account = null;
      status = 'logged-out';
      settings.mode = 'off';
      settings.afterFarm = 'none';
      settings.stopAt = 0;
      Object.assign(profile, { name: '', avatar: '', level: null, balance: null });
      replied.clear();
      farmer.reset();
      save();
    },
    mode(body) {
      if (body.mode === 'off') { settings.stopAt = 0; settings.afterFarm = 'none'; }
      farmer.setMode(body.mode);
    },
    timer({ minutes }) {
      if (!Number.isFinite(minutes) || minutes < 0 || minutes > 7 * 24 * 60) return;
      settings.stopAt = minutes ? Date.now() + minutes * 60000 : 0;
      save();
    },
    savePreset({ name }) {
      name = String(name || '').trim().slice(0, 40);
      if (!name || !settings.selected.length) return;
      settings.presets = [...settings.presets.filter(p => p.name !== name), { name, ids: [...settings.selected] }].slice(-20);
      save();
    },
    loadPreset({ name }) {
      const preset = settings.presets.find(p => p.name === name);
      if (preset) actions.settings({ selected: preset.ids });
    },
    deletePreset({ name }) {
      settings.presets = settings.presets.filter(p => p.name !== name);
      save();
    },
    check() { farmer.nextCheck = 0; },
    refreshCatalog() { if (status === 'online') refreshCatalog(); },
    dealsRefresh() { refreshDeals(true); },
    dealPin({appid}) { if (Number.isSafeInteger(appid)) deals.pin(appid); },
    dealsSync() { void deals.sync(true); },
    dealTarget({ appid, price }) { if (Number.isInteger(appid)) deals.setTarget(appid, Number(price)); },
    cardPrices() { market.refresh(farmer.sorted().map(g => g.appid)); },
    scanStart() { scanAchievements(); },
    scanStop() { stopScan(); },
    /** Забыть отказы Steam и проверить игры заново. */
    scanReset({ appid }) {
      const ids = Number.isInteger(appid) ? [appid] : [...farmer.library.keys()];
      for (const id of ids) if (catalog.scan(id)) catalog.setScan(id, undefined);
      scanAchievements();
    },
    jobCancel() { jobs.cancel(); pendingJob = null; save(); },
    meta({ appid, note, tags, status: mark }, batch = false) {
      if (!Number.isInteger(appid)) return;
      const clean = {
        note: String(note || '').slice(0, 1000),
        tags: [...new Set((Array.isArray(tags) ? tags : []).map(t => String(t).trim().slice(0, 30)).filter(Boolean))].slice(0, 10),
        // Без status в запросе прежняя отметка сохраняется.
        status: mark === undefined ? meta[appid]?.status || '' : ['want', 'playing', 'done', 'dropped'].includes(mark) ? mark : '',
      };
      if (clean.note || clean.tags.length || clean.status) meta[appid] = clean; else delete meta[appid];
      if (!batch) save();
    },
    target({ appid, hours }) {
      if (!Number.isInteger(appid)) return;
      if (Number.isFinite(Number(hours)) && hours > 0 && hours < 100000) settings.targets[appid] = Number(hours); else delete settings.targets[appid];
      save();
      farmer.apply();
    },
    pickLeastPlayed() {
      settings.selected = [...farmer.library.values()].sort((a, b) => a.minutes - b.minutes)
        .slice(0, farmer.limit()).map(g => g.appid);
      save();
      farmer.apply();
    },
    settings(body) {
      for (const [key, value] of Object.entries(body)) {
        if (!Object.hasOwn(defaults, key) || ['mode', 'targets', 'presets', 'stopAt', 'miniPos'].includes(key)) continue;
        if (!validSetting(key, value)) continue;
        if (key === 'hidden') settings[key] = HIDEABLE.filter(tab => value.includes(tab));
        else settings[key] = Array.isArray(value) ? ids(value) : value;
      }
      settings.selected = settings.selected.slice(0, MAX_GAMES);
      settings.title = settings.title.slice(0, 64);
      settings.replyText = settings.replyText.slice(0, 500);
      if ('invisible' in body && status === 'online') persona();
      if ('priceCurrency' in body && status === 'online') catalog.refresh([...farmer.library.keys()]);
      if ('priceCurrency' in body || 'lang' in body) refreshDeals();
      save();
      farmer.apply();
    },
  };

  // Список игр большой: интерфейс получает только изменившиеся игры. Раз в минуту обновляются часы.
  const feed = createFeed();
  const revision = () => [catalog.rev, farmer.library.size, Math.floor(Date.now() / 60000), settings.achExclude.join(), settings.priceCurrency].join(':');

  const gameList = () => [...farmer.library.values()].map(g => {
    const price = catalog.price(g.appid);
    const art = catalog.art(g.appid), progress = catalog.ach(g.appid), info = catalog.scan(g.appid);
    return { ...g, minutes: Math.floor(g.minutes), price: price?.value ?? null, currency: price?.currency || '',
      header: art?.header, hero: art?.hero, review: art?.review, coop:art?.coop, capsule: art?.capsule, released: art?.released || null, precision:art?.precision, releaseText:art?.releaseText, soon:art?.soon, original:art?.original, added: catalog.added(g.appid) || null,
      ach: progress ? { ...progress, status: achStatus(g.appid), open: info ? Math.max(0, info.open - info.refused) : null,
        protected: info?.protected || 0 } : null };
  });

  const state = () => ({
    status, account, qr, settings, stats, session, profile, meta,
    blocked: farmer.blocked,
    waiting: settings.mode !== 'off' && !inSchedule(settings, Date.now()),
    playing: farmer.playing,
    queue: farmer.sorted().map(g => ({ appid: g.appid, name: g.name, drops: g.drops })),
    job: jobs.state(), catalogStatus: catalog.status, scan: scan && { done: scan.done, total: scan.total },
    logs: farmer.logs.slice().reverse(),
    max: MAX_GAMES,
  });

  let ticks = 0;
  const timer = setInterval(() => {
    if (settings.stopAt && Date.now() >= settings.stopAt) {
      settings.stopAt = 0;
      farmer.setMode('off');
      notify(tr('Таймер сработал, фарм остановлен'), 'notifyDone');
      events.emit('timerDone');
    }
    farmer.tick().catch(e => farmer.log(e.message));
    refreshDeals();   // сам решает, пора ли
    if (++ticks % 60 === 0) save();   // статистика: раз в 5 минут
  }, 5000);
  if (token) connect();

  return Object.assign(events, {
    state,
    /** Разделы со своими данными запрашивают их сами, только пока открыты. */
    extraRevision: () => [deals.rev,market.rev].join(':'),
    deals: () => deals.state(),
    owner: () => client.steamID?.getSteamID64() || '',
    inventory: (app,context) => require('./insights').inventory(client.steamID?.getSteamID64(),farmer.cookies,undefined,app,context),
    snapshot: gameList,
    restoreStats(value){
      if(!recordObject(value.days)||Object.values(value.days).some(d=>!Number.isFinite(d?.hours)||!Number.isFinite(d.cards))||!Array.isArray(value.recent)||value.recent.some(r=>!Number.isFinite(r?.t)||!Number.isFinite(r.count))||![value.hours,value.cards].every(Number.isFinite))throw Error('statistics');
      Object.assign(stats,{days:value.days,recent:value.recent,hours:value.hours,cards:value.cards});save();
    },
    wishBackup: () => deals.exportData(),
    wishRestore: data => deals.restoreData(data),
    chart: b=>deals.chart(b.appid,b.country,b.points),
    pricePoints: id => Number.isSafeInteger(id) ? deals.points(id) : [],
    setPriceKey(value) {
      const key = String(value || '').trim();
      if (key && !/^[!-~]{8,512}$/.test(key)) return false;
      try {
        store.save(pricesFile, key && vault.available() ? {secret:vault.encrypt(key)} : {});
        priceKey = key;
        deals.sourceChanged();
        return true;
      } catch { return false; }
    },
    dealPrice({appid, price, country, kind} = {}) {
      if (!Number.isSafeInteger(appid) || !Number.isFinite(price) || typeof country !== 'string') return false;
      return kind === 'ref' ? deals.setReference(appid,price,country) : deals.setTarget(appid,price,country);
    },
    market: () => market.state(farmer.sorted()),
    async compareFriend(id,awards){
      if(status!=='online')return null;
      const gen=farmer.session;
      const shared=await sharedLibrary(client,id,farmer.library,awards?achievements.progress:null);
      return gen===farmer.session?shared:null;
    },
    async friends() {
      // Статусы друзей обычно приходят сами; на случай пропуска изредка просим.
      let data = friendsInGame(client);
      if (status === 'online' && data.ids.length && Date.now() - askedFriends > 60000) {
        askedFriends = Date.now();
        await new Promise(resolve => {
          const give = setTimeout(resolve, 5000);
          client.getPersonas(data.ids.slice(0, 500), () => { clearTimeout(give); resolve(); });
        });
        data = friendsInGame(client);
      }
      const unknown = [...new Set(data.playing.filter(f => f.appid && !f.game && !farmer.library.has(f.appid) && !gameNames.has(f.appid)).map(f => f.appid))];
      if (unknown.length) await loadNames(unknown.slice(0, 50));
      return {
        contacts:data.ids.map(id=>({id,name:client.users?.[id]?.player_name||id})).sort((a,b)=>a.name.localeCompare(b.name)),
        online: status === 'online', total: data.total, friendsOnline: data.online,
        playing: data.playing.map(f => ({ ...f, owned: farmer.library.has(f.appid),
          game: farmer.library.get(f.appid)?.name || f.game || gameNames.get(f.appid) || '' })),
      };
    },
    settings,
    farming: () => farmer.playing.length > 0,
    /** Список достижений игры. */
    log: text => farmer.log(text),
    setMiniPos(pos) { settings.miniPos = pos; save(); },
    /** Только то, что показывает мини-окно. */
    miniState: () => ({
      lang: settings.lang, theme: settings.theme, accent: settings.accent, accentColor: settings.accentColor, opacity: settings.miniOpacity,
      mode: settings.mode, status, blocked: farmer.blocked, waiting: settings.mode !== 'off' && !inSchedule(settings, Date.now()),
      playing: farmer.playing.length, name: farmer.playing.length === 1 ? gameName(farmer.playing[0]) : '',
      left: farmer.queue.filter(g => !settings.blacklist.includes(g.appid)).reduce((n, g) => n + g.drops, 0),
      cards: session.cards, hours: Math.floor(session.hours), job: jobs.state(),
    }),
    async achList(appid) {
      try {
        if (!Number.isInteger(appid) || status !== 'online') throw new Error('Нет подключения к Steam');
        const generation = farmer.session;
        const game = await achievements.read(client, appid, settings.lang);
        if (generation !== farmer.session) return { ok: false, text: tr('Нет подключения к Steam'), list: [] };
        if (game.list.length) record(appid, game.list);
        return { ok: true, list: game.list };
      } catch (e) {
        return { ok: false, text: tr(e.message), list: [] };
      }
    },
    /** appids: игры; ids: конкретные достижения (только для одной игры), иначе все; minutes > 0 — по одному. */
    achStart({ appids, ids, unlock, minutes } = {}) {
      if (status !== 'online') return { ok: false, text: tr('Нет подключения к Steam') };
      const asked = (Array.isArray(appids) ? appids : []).filter(id => farmer.library.has(id));
      // Одну выбранную игру и отдельные достижения не отсеиваем: пользователь указал их сам.
      const single = asked.length === 1;
      let complete = 0, blocked = 0;
      const list = asked.filter(id => {
        if (single) return true;
        const what = achStatus(id), progress = catalog.ach(id);
        if (unlock === true ? what === 'done' : progress && !progress.done) { complete++; return false; }
        if (what === 'excluded' || (unlock === true && what === 'blocked')) { blocked++; return false; }
        return true;
      });
      const games = list.map(appid => ({ appid, name: gameName(appid), ids: single && Array.isArray(ids) ? ids.map(String) : null }));
      const { ok, text } = jobs.start(games, unlock === true, Math.min(1440, Math.max(0, Number(minutes) || 0)), settings.achOrder);
      const skipped = ok && (complete || blocked) ? '. ' + tr('Пропущено: уже готовых {0}, недоступных {1}', complete, blocked) : '';
      return { ok, text: text + skipped };
    },
    libraryCsv: () => '\ufeff' + tr('Игра;AppID;Часы;Цена;Валюта;Достижения;Всего') + '\n' + [...farmer.library.values()].map(g => {
      const p = catalog.price(g.appid), a = catalog.ach(g.appid);
      // Название, начинающееся с = + - @, Excel принял бы за формулу.
      const name = /^[=+\-@]/.test(g.name) ? `'${g.name}` : g.name;
      return [`"${name.replace(/"/g, '""')}"`, g.appid, (g.minutes / 60).toFixed(1).replace('.', ','), p?.value ?? '', p?.currency || '', a?.done ?? '', a?.total ?? ''].join(';');
    }).join('\n'),
    /** Активация ключа. Возвращает текст для пользователя. */
    async redeem(key) {
      key = String(key || '').trim().toUpperCase();
      if (status !== 'online') return { ok: false, text: tr('Нет подключения к Steam') };
      if (!/^[A-Z0-9]{5}(-[A-Z0-9]{5}){2,4}$/.test(key)) return { ok: false, text: tr('Ключ имеет вид XXXXX-XXXXX-XXXXX') };
      try {
        const res = await client.redeemKey(key);
        const names = Object.values(res.packageList || {}).join(', ');
        farmer.log(tr('Активирован ключ: {0}', names));
        farmer.loadLibrary().catch(() => {});
        farmer.nextCheck = 0;
        return { ok: true, text: tr('Добавлено: {0}', names) };
      } catch (e) {
        const known = KEY_ERRORS[e.purchaseResultDetails];
        return { ok: false, limited: e.purchaseResultDetails === 53, text: known ? tr(known) : tr('Не удалось активировать: {0}', e.message) };
      }
    },
    csv: () => '\ufeff' + tr('День;Карточки;Часы') + '\n' + Object.entries(stats.days).sort()
      .map(([d, v]) => `${d};${v.cards};${v.hours.toFixed(1).replace('.', ',')}`).join('\n'),
    async action(name, body = {}, seq) {
      if (Object.hasOwn(actions, name)) await actions[name](body);
      return { ...state(), feed: feed.since(revision(), gameList, seq) };
    },
    /** Меняется, когда в интерфейсе есть что перерисовать. */
    pulse: () => JSON.stringify([status, qr?.length, settings, farmer.playing, farmer.blocked, farmer.queue.map(g => g.drops),
      farmer.logs.length, farmer.logs.at(-1)?.t, catalog.rev, catalog.status, farmer.library.size, scan?.done, jobs.state(),
      stats.cards, session.cards, Math.floor(session.hours), profile, deals.rev, market.rev, Math.floor(Date.now() / 60000)]),
    loggedIn: () => Boolean(token),
    jobRunning: () => Boolean(jobs.state()),
    /** Всё настроенное руками, без токена входа. */
    backup: () => ({
      app: 'steam-farmer', format: 1, meta: structuredClone(meta), priceTargets: deals.targets(),
      settings: structuredClone(Object.fromEntries(Object.entries(settings).filter(([key]) => !NOT_BACKED_UP.includes(key)))),
    }),
    async restore(data) {
      if (!validBackup(data)) return false;
      data = structuredClone(data);
      const { targets, presets, ...rest } = data.settings;
      for (const key of NOT_BACKED_UP) delete rest[key];
      for (const id of Object.keys(meta)) delete meta[id];
      settings.targets = targets;
      settings.presets = (Array.isArray(presets) ? presets : []).filter(p => typeof p?.name === 'string' && Array.isArray(p.ids))
        .map(p => ({ name: p.name.slice(0, 40), ids: ids(p.ids).slice(0, MAX_GAMES) })).slice(-20);
      for (const [appid, info] of Object.entries(data.meta || {})) {
        actions.meta({ appid: Number(appid), note: info?.note, tags: info?.tags, status: info?.status }, true);
      }
      deals.importTargets(data.priceTargets);
      actions.settings(rest);
      return true;
    },
    stop() {
      if (stopped) return;
      farmer.reset();
      deals.stop();
      market.stop();
      clearInterval(timer);
      clearTimeout(retry);
      cancelLogin();
      stopScan();
      jobs.suspend();
      catalog.stop();
      save();
      store.flush();
      stopped = true;
      events.removeAllListeners();
      // Останавливаем и незавершённое подключение: иначе прежний аккаунт вошёл бы после переключения.
      if (client.steamID || status === 'connecting') { try { client.logOff(); } catch {} }
    },
  });
}

module.exports = { createService };
