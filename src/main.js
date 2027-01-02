'use strict';
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { app, BrowserWindow, Tray, Menu, Notification, clipboard, dialog, ipcMain, nativeImage, shell, powerSaveBlocker, safeStorage, screen } = require('electron');
const { createService } = require('./service');
const { createUpdater } = require('./updater');
const { createAccounts } = require('./accounts');
const { createAutopilot } = require('./autopilot');
const { createTelegram } = require('./telegram');
const store = require('./store');
const i18n = require('../ui/i18n');

const { windowIcon, configureTaskbar, refreshShortcuts } = require('./window-icon');
const APP_ID = 'app.steamfarmer';
app.setName('SteamFarmer');
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
const installedIcon = path.join(process.resourcesPath, 'SteamFarmer.png');
const ICON = fs.existsSync(installedIcon) ? installedIcon : path.join(__dirname, '../ui/icon.png');
const WINDOW_ICON = windowIcon({ platform: process.platform, packaged: app.isPackaged, exe: process.execPath, png: ICON });
const BACKGROUND = { graphite: '#161719', black: '#000000', sand: '#1a1815', sage: '#141916', mocha: '#1c1716', plum: '#19161c', mist: '#14181c', light: '#eeede9' };
const symbols = theme => (theme === 'light' ? '#26272a' : '#e6e6e3');
// Настройки программы, общие для всех аккаунтов: при переключении переносятся в новый.
const SHARED = ['lang', 'theme', 'accent', 'accentColor', 'scale', 'compact', 'animations', 'iconMenu', 'closeToTray', 'startHidden', 'autoUpdate', 'mini', 'miniOpacity', 'keepAwake', 'hidden', 'afterFarm'];
let accounts = null, switching = false, autopilot = null, telegram = null, powering = false;
let lastPulse = '', trayShown = '', powerRevision = 0;
let win = null, mini = null, tray = null, service = null, updater = null, blocker = null, quitting = false, look = '';

const tr = (s, ...a) => i18n.t(service?.settings.lang, s, ...a);

function createWindow(options, file) {
  const w = new BrowserWindow({
    title: 'SteamFarmer', icon: WINDOW_ICON.image, show: false, autoHideMenuBar: true,
    backgroundColor: BACKGROUND[service.settings.theme] || BACKGROUND.graphite,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
    ...options,
  });
  if (process.platform === 'win32' && app.isPackaged) {
    configureTaskbar(w, WINDOW_ICON, APP_ID, process.execPath);
  }
  w.removeMenu();
  w.loadFile(path.join(__dirname, '../ui', file));
  // Окно только для своего интерфейса: никаких переходов и новых окон.
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  return w;
}

function show() {
  if (win) { win.show(); win.focus(); return; }
  win = createWindow({
    width: 1280, height: 800, minWidth: 940, minHeight: 620,
    titleBarStyle: 'hidden', titleBarOverlay: { color: BACKGROUND[service.settings.theme], symbolColor: symbols(service.settings.theme), height: 36 },
  }, 'index.html');
  win.once('ready-to-show', () => win?.show());
  win.webContents.on('did-finish-load', () => { look = ''; applyLook(); });
  win.on('close', e => {
    if (!quitting && service.settings.closeToTray) { e.preventDefault(); win.hide(); }
  });
  win.on('closed', () => { win = null; if (!service?.settings.closeToTray) quit(); });
}

/** Мини-окно поверх всех окон. */
function syncMini() {
  if (!service) return;
  if (service.settings.mini && !mini) {
    const area = screen.getPrimaryDisplay().workArea;
    const saved = service.settings.miniPos;
    // Сохранённое место может быть на отключённом мониторе.
    const visible = saved && screen.getAllDisplays().some(({ workArea: a }) =>
      saved[0] >= a.x - 200 && saved[0] < a.x + a.width - 60 && saved[1] >= a.y && saved[1] < a.y + a.height - 40);
    const [x, y] = visible ? saved : [area.x + area.width - 316, area.y + area.height - 176];
    mini = createWindow({ x, y, width: 300, height: 160, frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, maximizable: false }, 'mini.html');
    mini.once('ready-to-show', () => mini?.showInactive());
    mini.on('moved', () => service?.setMiniPos(mini.getPosition()));
    mini.on('closed', () => { mini = null; });
  }
  if (!service.settings.mini && mini) mini.close();
}

/** Всё, что зависит от настроек вне страницы: масштаб, цвета рамки, меню трея. */
function applyLook() {
  if (!service) return;
  const s = service.settings;
  const next = JSON.stringify([s.scale, s.theme, s.lang]);
  if (next === look) return;
  look = next;
  if (win) {
    win.webContents.setZoomFactor(s.scale / 100);
    win.setBackgroundColor(BACKGROUND[s.theme]);
    if (process.platform === 'win32') win.setTitleBarOverlay({ color: BACKGROUND[s.theme], symbolColor: symbols(s.theme), height: 36 });
  }
  const mode = m => () => { powerRevision++; autopilot.reset(); service.action('mode', { mode: m }); };
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: tr('Открыть'), click: show },
    { label: tr('Мини-окно'), click: () => service.action('settings', { mini: !s.mini }).then(syncMini) },
    { type: 'separator' },
    { label: tr('Фарм карточек'), click: mode('cards') },
    { label: tr('Фарм часов'), click: mode('idle') },
    { label: tr('Стоп'), click: mode('off') },
    { type: 'separator' },
    { label: tr('Выход'), click: quit },
  ]));
}

function quit() {
  quitting = true;
  app.quit();
}

function keepAwake() {
  const need = service.settings.keepAwake && service.farming();
  if (need && blocker === null) blocker = powerSaveBlocker.start('prevent-app-suspension');
  if (!need && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
}

const autostart = () => (process.platform === 'win32' && app.isPackaged
  ? app.getLoginItemSettings({ args: ['--background'] }).openAtLogin : null);

async function saveCsv(name, content) {
  const { filePath } = await dialog.showSaveDialog(win, { defaultPath: name, filters: [{ name: 'CSV', extensions: ['csv'] }] });
  if (!filePath) return { ok: false, text: '' };
  try { fs.writeFileSync(filePath, content); } catch (e) { return { ok: false, text: tr('Не удалось сохранить: {0}', e.message) }; }
  return { ok: true, text: tr('Файл сохранён') };
}

const PNG = 'data:image/png;base64,';
const pngImage = data => (typeof data === 'string' && data.startsWith(PNG) && data.length < 8e6 ? nativeImage.createFromDataURL(data) : null);

async function saveImage(data) {
  const image = pngImage(data);
  if (!image) return { ok: false, text: '' };
  const { filePath } = await dialog.showSaveDialog(win, { defaultPath: 'steam-library.png', filters: [{ name: 'PNG', extensions: ['png'] }] });
  if (!filePath) return { ok: false, text: '' };
  try { fs.writeFileSync(filePath, image.toPNG()); } catch (e) { return { ok: false, text: tr('Не удалось сохранить: {0}', e.message) }; }
  return { ok: true, text: tr('Картинка сохранена') };
}

const vault = {
  available: () => safeStorage.isEncryptionAvailable(),
  encrypt: text => safeStorage.encryptString(text).toString('base64'),
  decrypt: text => safeStorage.decryptString(Buffer.from(text, 'base64')),
};

function startService() {
  service = createService({ locale: app.getLocale(), dir: accounts.dir(), vault });
  service.on('notify', notify);
  service.on('cardsDone', () => autopilot.cardsDone());
  service.on('nothingLeft', () => autopilot.nothingLeft());
  service.on('timerDone', () => autopilot.timerDone());
}

/** Одновременно работает один аккаунт: прежний останавливается, новый подключается. */
async function switchAccount(id) {
  if (switching || id === accounts.current || !accounts.list().some(a => a.id === id)) return;
  switching = true;
  try {
    const shared = Object.fromEntries(SHARED.map(key => [key, service.settings[key]]));
    accounts.select(id);
    service.stop();
    startService();
    await service.action('settings', shared);
    look = '';   // меню трея строится заново для нового аккаунта
  } finally { switching = false; }
}

function desktopNotice(body) {
  if (!Notification.isSupported()) return false;
  try {
    const notice = new Notification({ title: 'SteamFarmer', body, icon: ICON });
    notice.on('click', show);
    notice.on('failed', () => service?.log(tr('Не удалось показать уведомление')));
    notice.show();
    return true;
  } catch { return false; }
}

/** desktop: показывать всплывающее окно. В Telegram уходит в любом случае, если он подключён. */
function notify(body, desktop = true) {
  if (desktop) desktopNotice(body);
  const several = accounts.list().filter(a => a.name).length > 1;
  const name = accounts.list().find(a => a.current)?.name;
  telegram.send(several && name ? `[${name}] ${body}` : body);
}

/** Сон или выключение после фарма: заказываются на один раз, перед выполнением есть минута на отмену. */
async function powerAction() {
  const owner = service;
  const revision = powerRevision;
  const action = service.settings.afterFarm;
  if (powering || action === 'none' || process.platform !== 'win32') return;
  powering = true;
  await service.action('settings', { afterFarm: 'none' });
  const message = tr(action === 'sleep' ? 'Фарм закончен. Через минуту компьютер уснёт.' : 'Фарм закончен. Через минуту компьютер выключится.');
  notify(message);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 60000);
  const options = { type: 'warning', title: 'SteamFarmer', message, buttons: [tr('Отмена'), tr('Выполнить сейчас')],
    defaultId: 0, cancelId: 0, noLink: true, signal: abort.signal };
  let response;
  try {
    ({ response } = await (win?.isVisible() ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options)));
  } finally {
    clearTimeout(timer);
    powering = false;
  }
  // Время вышло или нажали «Выполнить сейчас».
  if (quitting || revision !== powerRevision || owner !== service || (!abort.signal.aborted && response !== 1)) return;
  store.flush();
  const failed = e => e && service?.log(tr('Не удалось выключить компьютер: {0}', e.message));
  if (action === 'shutdown') execFile('shutdown', ['/s', '/t', '0'], failed);
  else execFile('powershell', ['-NoProfile', '-Command',
    "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)"], failed);
}

function updateTray() {
  const s = service.miniState();
  const kind = s.playing && !s.blocked ? 'on' : s.mode !== 'off' ? 'wait' : 'off';
  const state = s.blocked ? tr('Пауза') : s.waiting ? tr('Ждём расписания') : s.playing ? tr('Игр запущено: {0}', s.playing) :
    tr(s.status === 'online' ? 'Фарм остановлен' : 'Нет подключения');
  const tip = `SteamFarmer: ${state}. ${tr('Карточек осталось: {0}', s.left)}`;
  if (kind + tip === trayShown) return;
  trayShown = kind + tip;
  tray.setImage(nativeImage.createFromPath(path.join(__dirname, `../ui/tray-${kind}.png`)).resize({ width: 16, height: 16 }));
  tray.setToolTip(tip);
}

/** Вместо постоянных опросов окно получает сигнал, только когда есть что перерисовать. */
function push() {
  if (!service || switching) return;
  updateTray();
  const pulse = service.pulse() + JSON.stringify(updater.state);
  if (pulse === lastPulse) return;
  lastPulse = pulse;
  for (const w of [win, mini]) if (w && !w.isDestroyed() && w.isVisible()) w.webContents.send('changed');
}

async function exportBackup() {
  const { filePath } = await dialog.showSaveDialog(win, { defaultPath: 'steam-farmer-backup.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (!filePath) return { ok: false, text: '' };
  try { fs.writeFileSync(filePath, JSON.stringify(service.backup(), null, 2)); }
  catch (e) { return { ok: false, text: tr('Не удалось сохранить: {0}', e.message) }; }
  return { ok: true, text: tr('Файл сохранён') };
}

async function importBackup() {
  const destination = service;
  const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (destination !== service || !filePaths?.[0]) return { ok: false, text: '' };
  let data = null;
  try {
    if (fs.statSync(filePaths[0]).size < 2e6) data = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
  } catch {}
  const ok = await service.restore(data);
  if (ok) { look = ''; applyLook(); syncMini(); }
  return { ok, text: tr(ok ? 'Настройки восстановлены' : 'Это не резервная копия SteamFarmer') };
}

const TELEGRAM_ERRORS = { token: 'Ключ бота не подошёл', nochat: 'Напишите боту любое сообщение и нажмите «Подключить» ещё раз', network: 'Не удалось связаться с Telegram' };

async function connectTelegram(token) {
  const res = await telegram.connect(token, tr('SteamFarmer подключён. Сюда будут приходить уведомления.'));
  return { ok: res.ok, text: res.ok ? tr('Telegram подключён') : tr(TELEGRAM_ERRORS[res.error]) };
}

// Запросы, которые возвращают собственный ответ, а не всё состояние.
const replies = {
  redeem: body => service.redeem(body?.key),
  achList: body => service.achList(body?.appid),
  achStart: body => service.achStart(body),
  exportCsv: () => saveCsv('steam-farmer.csv', service.csv()),
  exportLibrary: () => saveCsv('steam-library.csv', service.libraryCsv()),
  mini: () => service.miniState(),
  exportBackup: () => exportBackup(),
  importBackup: () => importBackup(),
  telegramConnect: body => connectTelegram(body?.token),
  telegramTest: async () => {
    telegram.send(tr('Проверка: уведомления работают.'));
    const ok = await telegram.flush();
    return { ok, text: tr(ok ? 'Сообщение отправлено' : TELEGRAM_ERRORS.network) };
  },
  deals: () => service.deals(),
  pricePoints: body => service.pricePoints(body?.appid),
  priceKey: body => typeof body?.key === 'string' && service.setPriceKey(body.key),
  dealPrice: body => service.dealPrice(body),
  testNotification: () => desktopNotice(tr('Проверка уведомлений')),
  openPriceHistory: body => {
    if (Number.isSafeInteger(body?.appid) && body.appid > 0)
      return shell.openExternal('https://steamdb.info/app/' + body.appid + '/#pricehistory');
  },
  market: () => service.market(),
  friends: () => service.friends(),
  saveImage: body => saveImage(body?.image),
  copyImage: body => {
    const image = pngImage(body?.image);
    if (image) clipboard.writeImage(image);
    return { ok: Boolean(image), text: image ? tr('Картинка скопирована') : '' };
  },
};

async function handle(_event, name, body, seq) {
  if (!service) return null;
  if (Object.hasOwn(replies, name)) return replies[name](body);
  if (name === 'quit') return quit();
  if (name === 'show') return show();
  if (name === 'updateCheck') updater.check();
  if (name === 'updateInstall') updater.install(() => { quitting = true; });
  if (name === 'autostart' && autostart() !== null) app.setLoginItemSettings({ openAtLogin: body?.on === true, args: ['--background'] });
  // Наружу открываем только страницу игры в магазине Steam.
  if (name === 'openStore') {
    if (Number.isInteger(body?.appid) && body.appid > 0) shell.openExternal(`https://store.steampowered.com/app/${body.appid}`);
    return null;
  }
  if (name === 'launch') {
    if (Number.isInteger(body?.appid) && body.appid > 0) shell.openExternal(`steam://run/${body.appid}`);
    return null;
  }
  if (['mode', 'logout', 'accountSwitch', 'accountAdd', 'accountQueue'].includes(name)) { powerRevision++; autopilot.reset(); }
  if (name === 'accountQueue') accounts.setQueue(body?.on);
  if (name === 'telegramOff') telegram.disconnect();
  if (name === 'accountSwitch') await switchAccount(body?.id);
  if (name === 'accountAdd') {
    const id = accounts.add();
    if (id) await switchAccount(id);
  }
  if (name === 'accountRemove') accounts.remove(body?.id);
  const active = service;
  const state = await active.action(name, body, seq);
  if (active !== service) return null;
  if (name !== 'state') { keepAwake(); applyLook(); syncMini(); }
  accounts.remember(state.profile.name, state.profile.avatar);
  return { ...state, accountList: accounts.list(), accountQueue: accounts.queue, telegram: telegram.state(), canPower: process.platform === 'win32',
    autostart: autostart(), update: updater.state, appVersion: app.getVersion() };
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('window-all-closed', () => { if (!service?.settings.closeToTray) quit(); });
  app.on('before-quit', () => { quitting = true; autopilot?.reset(); service?.stop(); service = null; });

  app.whenReady().then(() => {
    if (process.platform === 'win32' && app.isPackaged) {
      refreshShortcuts(shell, { appData: app.getPath('appData'), desktop: app.getPath('desktop'),
        appId: APP_ID, exe: process.execPath, icon: WINDOW_ICON.resource });
    }
    accounts = createAccounts(app.getPath('userData'));
    telegram = createTelegram({ file: path.join(app.getPath('userData'), 'telegram.json'), vault,
      log: code => service?.log(tr('Telegram: сообщение не отправлено ({0})', code)) });
    autopilot = createAutopilot({
      accounts, service: () => service,
      // После смены аккаунта сама страница начинается заново, чтобы не остались чужие данные.
      switchTo: async id => { await switchAccount(id); win?.webContents.reload(); },
      finished: farmed => {
        if (accounts.queue) notify(tr('Карточки на всех аккаунтах получены'));
        if (farmed) powerAction().catch(e => service?.log(tr('Не удалось выключить компьютер: {0}', e.message)));
      },
    });
    startService();
    updater = createUpdater({ log: text => service?.log(text), onReady: v => notify(tr('Обновление {0} скачано и готово к установке', v)) });
    ipcMain.handle('action', handle);

    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
    tray.setToolTip('SteamFarmer');
    tray.on('click', show);
    applyLook();
    updateTray();
    setInterval(push, 1000);
    setInterval(() => { if (service) { keepAwake(); applyLook(); } }, 10000);
    if (!process.argv.includes('--background') && !service.settings.startHidden) show();
    syncMini();
    if (service.settings.autoUpdate) updater.check();
    setInterval(() => service?.settings.autoUpdate && updater.check(), 6 * 3600000);
  });
}
