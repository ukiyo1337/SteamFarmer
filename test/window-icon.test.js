'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const { windowIcon, configureTaskbar } = require('../src/window-icon');

test('Windows uses a real ICO outside ASAR for both the frame and relaunch icon', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf icon '));
  t.after(() => fs.promises.rm(dir, { recursive:true, force:true, maxRetries:3 }));
  const exe = path.join(dir, 'SteamFarmer.exe');
  const ico = path.join(dir, 'SteamFarmer.ico');
  const png = path.join(dir, 'resources', 'SteamFarmer.png');
  fs.copyFileSync(path.join(__dirname, '../ui/icon.ico'), ico);
  const icon = windowIcon({platform:'win32', packaged:true, exe, png});
  assert.deepEqual(icon, {image:ico,resource:ico});
  const events = [];
  const win = Object.assign(new EventEmitter(), {
    setAppDetails: options => events.push(options),
    setIcon: file => events.push(file),
    isDestroyed: () => false,
  });
  configureTaskbar(win, icon, 'app.steamfarmer', exe);
  win.emit('ready-to-show');
  assert.deepEqual(events, [{appId:'app.steamfarmer', appIconPath:ico, appIconIndex:0,
    relaunchCommand:'"'+exe+'"', relaunchDisplayName:'SteamFarmer'}, ico, ico]);
});

test('Missing icon falls back to the executable for the shell and PNG for the frame', () => {
  const exe = path.join(__dirname, 'missing', 'SteamFarmer.exe');
  const opts = {packaged:true, exe, png:'fallback.png'};
  assert.deepEqual(windowIcon({...opts,platform:'win32'}), {image:opts.png, resource:exe});
  assert.deepEqual(windowIcon({...opts,platform:'linux'}), {image:opts.png});
});

test('Only own MSI shortcuts or empty icons are updated, preserving customizations', async t => {
  const { refreshShortcuts } = require('../src/window-icon');
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'sf links '));
  t.after(() => fs.promises.rm(appData, { recursive:true, force:true, maxRetries:3 }));
  const desktop = path.join(appData, 'Desktop');
  const programs = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  for (const dir of [desktop,programs]) {
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'SteamFarmer.lnk'), '');
  }
  const options = {appData, desktop, exe:'SteamFarmer.exe', appId:'app.steamfarmer', icon:'SteamFarmer.ico'};
  const current = {target: options.exe, appUserModelId: options.appId,
    icon:path.join(appData,'Microsoft','Installer','{old}','SteamFarmer.ico')};
  const calls = [];
  const shell = {readShortcutLink: () => current, writeShortcutLink: (...args) => calls.push(args)};
  refreshShortcuts(shell, options);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].slice(1), ['update',{target:options.exe,icon:options.icon,iconIndex:0}]);
  current.icon = '';
  refreshShortcuts(shell, options);
  assert.equal(calls.length,4);
  for (const icon of ['MyCustom.ico',options.icon]) {
    current.icon = icon;
    refreshShortcuts(shell, options);
  }
  current.icon = '';
  current.target = 'another.exe';
  refreshShortcuts(shell, options);
  current.target = options.exe;
  current.appUserModelId = 'other';
  refreshShortcuts(shell, options);
  assert.equal(calls.length,4);
});
