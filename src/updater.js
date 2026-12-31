'use strict';
// Обновление из релизов GitHub. Работает только в установленной версии.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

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
  return {
    state,
    check() {
      if (!updater || ['checking', 'downloading', 'ready'].includes(state.status)) return;
      updater.checkForUpdates().catch(() => { state.status = 'error'; });
    },
    install(beforeQuit) {
      if (state.status !== 'ready') return;
      beforeQuit();
      updater.quitAndInstall();
    },
  };
}

module.exports = { createUpdater };
