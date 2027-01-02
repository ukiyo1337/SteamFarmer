'use strict';
// Настройки сборки. Канал обновлений указывается только в GitHub Actions:
// локальная сборка не знает свой репозиторий и собирается без автообновления.
const [owner, repo] = (process.env.GITHUB_REPOSITORY || '').split('/');

module.exports = Object.assign({
  "appId": "app.steamfarmer",
  "productName": "SteamFarmer",
  "files": [
    "src/**/*",
    "ui/**/*",
    "package.json",
    "LICENSE",
    "THIRD-PARTY-NOTICES.md"
  ],
  "extraFiles": [{ "from": "ui/icon.ico", "to": "SteamFarmer.ico" }],
  "directories": {
    "output": "dist"
  },
  "win": {
    "target": "nsis",
    "icon": "ui/icon.ico"
  },
  "nsis": {
    "oneClick": false,
    "allowToChangeInstallationDirectory": true,
    "artifactName": "SteamFarmer-Setup-${version}.${ext}"
  }
}, {
  publish: owner && repo ? { provider: 'github', owner, repo, releaseType: 'release' } : null,
});
