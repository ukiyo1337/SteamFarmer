'use strict';
const path = require('path');
const fs = require('fs');

// Windows can read this path even when the app is closed. Never hand the
// shell a path inside app.asar or the PNG used in notification content.
function windowIcon({ platform, packaged, exe, png }) {
  if (platform !== 'win32') return { image: png };
  const ico = packaged ? path.join(path.dirname(exe), 'SteamFarmer.ico') : path.join(__dirname, '../ui/icon.ico');
  const haveFile = fs.existsSync(ico);
  return { image: haveFile ? ico : png, resource: haveFile ? ico : exe };
}

function configureTaskbar(win, icon, appId, exe) {
  win.setAppDetails({
    appId, appIconPath: icon.resource, appIconIndex: 0,
    relaunchCommand: '"' + exe + '"', relaunchDisplayName: 'SteamFarmer',
  });
  win.setIcon(icon.image);
  // Chromium has finished initialising the native frame before first show.
  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) win.setIcon(icon.image);
  });
}

// MSI stores a copy in a per-version cache. Keep our installed shortcuts
// pointing at a stable icon before the first window appears. Leave custom
// icons, shortcuts for other copies and Windows' pinned links alone.
function refreshShortcuts(shell, { appData, desktop, appId, exe, icon }) {
  const norm = file => path.win32.normalize(file).toLowerCase();
  const programs = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  const cache = path.join(appData, 'Microsoft', 'Installer');
  for (const folder of [programs, desktop]) {
    const link = path.join(folder, 'SteamFarmer.lnk');
    try {
      if (!fs.existsSync(link)) continue;
      const current = shell.readShortcutLink(link);
      if (current.appUserModelId !== appId || norm(current.target) !== norm(exe)) continue;
      if (current.icon) {
        const old = norm(current.icon);
        if (old === norm(icon)) continue;
        if (path.win32.basename(old) !== 'steamfarmer.ico' ||
            path.win32.dirname(path.win32.dirname(old)) !== norm(cache)) continue;
      }
      shell.writeShortcutLink(link, 'update', { target: current.target, icon, iconIndex: 0 });
    } catch {
      // A missing or read-only shortcut must not prevent startup.
    }
  }
}

module.exports = { windowIcon, configureTaskbar, refreshShortcuts };
