'use strict';
// Обновление из релизов GitHub. Работает только в установленной версии.
const fs = require('fs');
const path = require('path');
const { app, shell } = require('electron');

function createUpdater({ log, onReady }) {
  const state = { status: 'unavailable', version: '', percent: 0 };
  let updater = null;
  // app-update.yml есть только в сборке, которая знает свой репозиторий (релиз из GitHub Actions).
  if (app.isPackaged && process.platform === 'win32' && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) {
    try {
      updater = require('electron-updater').autoUpdater;
      updater.logger = null;
      updater.on('checking-for-update', () => { state.status = 'checking'; });
      updater.on('update-not-available', () => { state.status = 'latest'; });
      updater.on('update-available', i => { state.status = 'downloading'; state.version = i.version; });
      updater.on('download-progress', p => { state.percent = Math.floor(p.percent); });
      updater.on('update-downloaded', i => { state.status = 'ready'; state.version = i.version; onReady(i.version); });
      updater.on('error', e => { state.status = 'error'; log(e.message.split('\n')[0]); });
      state.status = 'idle';
    } catch { updater = null; }
  }
  const manual = !updater && app.isPackaged && process.platform === 'win32';
  if (manual) state.status = 'idle';
  async function checkMsi() {
    state.status = 'checking';
    try {
      const res = await fetch('https://api.github.com/repos/somelater/SteamFarmer/releases/latest', {
        signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'SteamFarmer' },
      });
      if (!res.ok) throw Error('GitHub ' + res.status);
      const { tag_name, assets } = await res.json();
      const v = tag_name.replace(/^v/, '');
      if (!/^\d+\.\d+\.\d+$/.test(v)) throw Error('version');
      const current = app.getVersion().split('.').map(Number);
      const diff = v.split('.').map((x,i) => Number(x) - current[i]).find(x => x !== 0);
      if (diff > 0 && !assets.some(a => a.name === 'SteamFarmer-Setup-' + v + '.msi')) throw Error('MSI');
      state.version = v;
      state.status = diff > 0 ? 'available' : 'latest';
    } catch { state.status = 'error'; }
  }
  return {
    state,
    check() {
      if (manual && state.status !== 'checking') return checkMsi();
      if (!updater || ['checking', 'downloading', 'ready'].includes(state.status)) return;
      updater.checkForUpdates().catch(() => { state.status = 'error'; });
    },
    install(beforeQuit) {
      if (manual && state.status === 'available') {
        shell.openExternal('https://github.com/somelater/SteamFarmer/releases/latest').catch(() => { state.status = 'error'; });
        return;
      }
      if (state.status !== 'ready') return;
      beforeQuit();
      updater.quitAndInstall();
    },
  };
}

module.exports = { createUpdater };
