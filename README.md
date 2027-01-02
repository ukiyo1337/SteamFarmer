# SteamFarmer

SteamFarmer is a free, open-source Windows app for farming Steam trading cards, scheduling playtime, and managing achievements. See which games still have card drops, estimate what those cards are worth, and choose which games to run first.

**[Download for Windows x64](https://github.com/somelater/SteamFarmer/releases/latest)** · [Report a bug or suggest a feature](https://github.com/somelater/SteamFarmer/issues) · [MIT license](LICENSE)

The interface is available in English, Ukrainian, and Russian.

> [!WARNING]
> Automated farming and achievement editing violate the Steam Subscriber Agreement. Using these features puts your account at risk.

![SteamFarmer overview showing active games, recent card drops, and activity over the last 14 days](docs/overview-en.png)

*All screenshots use fictional games and sample account data.*

## Getting started

1. Back up your settings and exit SteamFarmer from the tray. If you previously installed the EXE edition, uninstall it before switching to MSI to avoid duplicate shortcuts. Keep your profile data.
2. Run **SteamFarmer-Setup-8.2.1.msi** on Windows 10 or 11 x64. Choose whether to add a desktop shortcut and click **Install**. The installer includes the Electron runtime. No separate Node.js installation or build scripts are needed.
3. Open **SteamFarmer** from Start. If prompted, scan the QR code with the Steam mobile app. If an older shortcut still shows the Electron logo, unpin it and pin the newly installed app.
4. Open **Settings → Test notification** to check the Windows sender name and icon. Windows notification preferences may affect delivery.

Use **Settings → Apps → Installed apps** in Windows to uninstall. Uninstalling the MSI keeps your SteamFarmer profile.

The Windows executables are unsigned, so Microsoft Defender SmartScreen may display a warning.

## Trading cards and playtime

- **Card farming** — Find games with remaining drops. Run one game at a time or up to 32 at once. Prioritize specific games or exclude them entirely.
- **Card value** — Estimate the value of your remaining drops using Steam Community Market prices.
- **Playtime** — Save groups of games, set hour targets, and schedule sessions for up to 32 games at once. Use a timer to stop a session automatically.
- **Session stats** — Track cards earned and hours logged. Keep the compact window on top while you use other apps, or turn on notifications.

![Card farming queue with game priorities and estimated market values](docs/cards-en.png)

## Achievements

Unlock or relock achievements individually or in bulk. You can also queue changes and apply them gradually. SteamFarmer saves the queue between sessions and skips games that are already at 100% completion or have no achievements it can unlock.

## Library and wishlist

- **Organize your collection.** Filter games, compare prices and achievement progress, or sort by release date and date added. Add categories and notes, export your library to CSV, or share a snapshot with friends.
- **Find something to play.** Pick a random game, launch it, and mark it as finished. Check what your friends are playing and see which of those games you own.
- **Track deals.** Open your public Steam wishlist. Star games to keep a shortlist. Search by name or AppID and combine a price cap, a minimum discount and a filter. Sort by price, savings, discount, name or release date.
- **Set a target.** Click **Details** next to a game. Enter the price in the displayed currency and save. Enable wishlist notifications in Settings to receive alerts while SteamFarmer is running. Clear a field to remove its value.

![SteamFarmer wishlist showing price history badges and search filters](docs/wishlist-en.png)

### How price records work

SteamFarmer records changes to positive Steam prices separately for each store region. The chart shows up to 120 changes. The lowest observed price is kept even after older points leave the chart. A first observation alone does not earn a record badge.

For a historical comparison, open **Details → SteamDB** and enter a known regional Steam low manually, or enter your own IsThereAnyDeal API key under **Wishlist → Price history**. SteamDB opens in your browser. The app does not import data from SteamDB.

- **Historical low** means the current price matches the lowest known reference or an earlier observed record.
- **New historical low** marks a price below the previous known record. Returning to a previous low counts as a tie. Records depend on source coverage and the accuracy of any manual value.
- **Lowest since tracking began** and **New low since tracking began** use local observations only.

The optional sync sends your API key, game IDs and country to IsThereAnyDeal. It uses Steam offers in the matching currency, and only runs when a key is configured. Manual references override imported values. Removing the key stops future syncs and retains cached prices. Backups exclude price history, favorites, manual references and API keys.

![SteamFarmer library in the light theme with playtime goals and achievement progress](docs/library-en.png)

## Accounts and appearance

Switch between saved Steam accounts. Only one account can farm at a time. Choose from eight themes, each with its own background artwork.

## Backups and notifications

Export your settings before changing computers or testing a new version. Importing a backup replaces game notes, categories, playtime goals, presets, and wishlist price targets. The backup excludes sign-in credentials, active timers, and pending shutdown or sleep actions.

You can queue accounts, configure notifications through your own Telegram bot, and hide unused sections in the sidebar. To test Telegram delivery, use the test button in Settings.

## Sign-in data

When Windows encryption is available, SteamFarmer stores your sign-in token locally in `%APPDATA%\SteamFarmer` and encrypts it using Windows. If encryption is unavailable, new Steam and Telegram credentials are kept in memory for the current session only. Keep this folder private. Never attach it to a bug report.

## Updates

The MSI edition checks GitHub for a newer MSI when automatic checks are enabled. Use **View release on GitHub** to download it, exit SteamFarmer, then run the new installer. The EXE edition uses its separate update channel when release metadata is present.

## Development

Use Node.js 22.12 or later. From the repository root, install dependencies and start the app.

```sh
npm ci
npm start
```

Run `npm test` to execute the test suite. On Windows x64, use 64-bit Python 3.12 for the MSI build step and run `npm run build:msi`. The finished installer appears in `dist/`. Run `npm run build` for the NSIS edition.

### Publishing a release

1. Run `npm version patch --no-git-tag-version` to update the version in `package.json` and `package-lock.json`. Use `minor` or `major` instead of `patch` when appropriate.
2. Commit both files and push or merge the change into `main`.
3. Check the [GitHub Actions workflow](.github/workflows/release.yml). After the tests pass, it builds and publishes the MSI and EXE installers, blockmap, and update metadata if the corresponding `vX.Y.Z` tag does not already exist.

Let the workflow create the tag. Creating it manually before the workflow runs will cause the release step to skip publication.

## License and attribution

SteamFarmer is licensed under the [MIT License](LICENSE). See [third-party notices](THIRD-PARTY-NOTICES.md) for dependency and asset credits.

SteamFarmer is an independent project and is not affiliated with Valve. Steam is a trademark of Valve Corporation.
