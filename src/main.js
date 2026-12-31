'use strict';
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, Tray, Menu, Notification, clipboard, dialog, ipcMain, nativeImage, shell, powerSaveBlocker, safeStorage, screen } = require('electron');

const { createService } = require('./service');
const { createUpdater } = require('./updater');
const { createAccounts } = require('./accounts');
const i18n = require('../ui/i18n');

const ICON = path.join(__dirname, '../ui/icon.png');
const BACKGROUND = { graphite: '#161719', black: '#000000', sand: '#1a1815', sage: '#141916', mocha: '#1c1716', plum: '#19161c', mist: '#14181c', light: '#eeede9' };
const symbols = theme => (theme === 'light' ? '#26272a' : '#e6e6e3');
// Настройки программы, общие для всех аккаунтов: при переключении переносятся в новый.
const SHARED = ['lang', 'theme', 'accent', 'accentColor', 'scale', 'compact', 'animations', 'iconMenu', 'closeToTray', 'startHidden', 'autoUpdate', 'mini', 'miniOpacity', 'keepAwake'];
let accounts = null, switching = false;
let win = null, mini = null, tray = null, service = null, updater = null, blocker = null, quitting = false, look = '';

const tr = (s, ...a) => i18n.t(service?.settings.lang, s, ...a);

function createWindow(options, file) {
  const w = new BrowserWindow({
    icon: ICON, show: false, autoHideMenuBar: true,
    backgroundColor: BACKGROUND[service.settings.theme] || BACKGROUND.graphite,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
    ...options,
  });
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
  win.once('ready-to-show', () => win.show());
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
    mini.once('ready-to-show', () => mini.showInactive());
    mini.on('moved', () => service?.setMiniPos(mini.getPosition()));
    mini.on('closed', () => { mini = null; });
  }
  if (!service.settings.mini && mini) mini.close();
}

/** Всё, что зависит от настроек вне страницы: масштаб, цвета рамки, меню трея. */
function applyLook() {
  const s = service.settings;
  const next = JSON.stringify([s.scale, s.theme, s.lang]);
  if (next === look) return;
  look = next;
  if (win) {
    win.webContents.setZoomFactor(s.scale / 100);
    win.setBackgroundColor(BACKGROUND[s.theme]);
    if (process.platform === 'win32') win.setTitleBarOverlay({ color: BACKGROUND[s.theme], symbolColor: symbols(s.theme), height: 36 });
  }
  const mode = m => () => service.action('mode', { mode: m });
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

function startService() {
  service = createService({
    locale: app.getLocale(),
    dir: accounts.dir(),
    vault: {
      available: () => safeStorage.isEncryptionAvailable(),
      encrypt: text => safeStorage.encryptString(text).toString('base64'),
      decrypt: text => safeStorage.decryptString(Buffer.from(text, 'base64')),
    },
  });
  service.on('notify', notify);
}

/** Одновременно работает один аккаунт: прежний останавливается, новый подключается. */
async function switchAccount(id) {
  if (switching || id === accounts.current) return;
  switching = true;
  const shared = Object.fromEntries(SHARED.map(key => [key, service.settings[key]]));
  service.stop();
  accounts.select(id);
  startService();
  await service.action('settings', shared);
  look = '';   // меню трея строится заново для нового аккаунта
  switching = false;
}

function notify(body) {
  if (Notification.isSupported()) new Notification({ title: 'Steam Farmer', body, icon: ICON }).show();
}

// Запросы, которые возвращают собственный ответ, а не всё состояние.
const replies = {
  redeem: body => service.redeem(body?.key),
  achList: body => service.achList(body?.appid),
  achStart: body => service.achStart(body),
  exportCsv: () => saveCsv('steam-farmer.csv', service.csv()),
  exportLibrary: () => saveCsv('steam-library.csv', service.libraryCsv()),
  mini: () => service.miniState(),
  deals: () => service.deals(),
  market: () => service.market(),
  friends: () => service.friends(),
  saveImage: body => saveImage(body?.image),
  copyImage: body => {
    const image = pngImage(body?.image);
    if (image) clipboard.writeImage(image);
    return { ok: Boolean(image), text: image ? tr('Картинка скопирована') : '' };
  },
};

async function handle(_event, name, body) {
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
  if (name === 'accountSwitch') await switchAccount(body?.id);
  if (name === 'accountAdd') {
    const id = accounts.add();
    if (id) await switchAccount(id);
  }
  if (name === 'accountRemove') accounts.remove(body?.id);
  const state = await service.action(name, body);
  if (name !== 'state') { keepAwake(); applyLook(); syncMini(); }
  accounts.remember(state.profile.name, state.profile.avatar);
  return { ...state, accountList: accounts.list(), autostart: autostart(), update: updater.state, appVersion: app.getVersion() };
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('window-all-closed', () => { if (!service?.settings.closeToTray) quit(); });
  app.on('before-quit', () => { quitting = true; service?.stop(); service = null; });

  app.whenReady().then(() => {
    app.setAppUserModelId('app.steamfarmer');
    accounts = createAccounts(app.getPath('userData'));
    startService();
    updater = createUpdater({ log: text => service?.log(text), onReady: v => notify(tr('Обновление {0} скачано и готово к установке', v)) });
    ipcMain.handle('action', handle);

    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
    tray.setToolTip('Steam Farmer');
    tray.on('click', show);
    applyLook();
    setInterval(() => { if (service) { keepAwake(); applyLook(); } }, 10000);
    if (!process.argv.includes('--background') && !service.settings.startHidden) show();
    syncMini();
    if (service.settings.autoUpdate) updater.check();
    setInterval(() => service?.settings.autoUpdate && updater.check(), 6 * 3600000);
  });
}
