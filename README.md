[README.md](https://github.com/user-attachments/files/37097760/README.md)
# SteamFarmer 9

A Windows desktop companion for your Steam library. Find a game that fits tonight, track wishlist prices, see what you need for a trading card badge and review how you spent your time.

**9.1.0 preview** · Windows 10/11 x64 · English, Ukrainian and Russian

![Dashboard with game recommendations, progress and wishlist deals in demo mode](docs/v9-home.png)

## New in 9.1

Steam release dates now appear on library cards, recommendations, the game comparison table and wishlist entries. For reissues you can see the original date separately. Upcoming releases respect the publisher's day, month, quarter or year precision. With an older cache, refresh the catalog once to fetch the new fields.

![Library showing release dates in demo mode](docs/v9-games.png)

The Windows title bar follows the app background and text colors on compatible Windows 11 systems. Earlier systems may use the Windows dark or light caption. System high contrast takes priority. WebView2 uses its low-memory target while minimized. Diagnostics reports a snapshot of private bytes for the desktop host, engine and browser processes.

## Install

1. Export a backup in Settings and quit SteamFarmer from the notification area. Setup upgrades 9.0.0 in place and reuses your 9.x profile. Keep the old MSI for rollback.
2. Open **SteamFarmer-Setup-9.1.0.msi** from the preview package. For published builds, check [GitHub Releases](https://github.com/somelater/SteamFarmer/releases) and verify the version. A release page may still show 8.x.
3. Start **SteamFarmer 9** from the Start menu. Try **Explore demo** for sample data or sign in using the Steam mobile app and a QR code.
4. If migrating from 8.2.1, sign in to the matching account and import its JSON backup in Settings. Review your selections before starting any automation.

The per-user installer includes the application engine. You do not need to install Node.js, npm, Python or run a batch file. The desktop shell uses .NET Framework 4.8 and [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). This preview is unsigned.

Version 9 has its own shortcuts, installation folder and data directory. It leaves 8.2.1 in place. If a previously pinned icon still looks blank, unpin the old shortcut and pin **SteamFarmer 9** from Start. Avoid running both versions on one account at the same time.

## Explore the app

- **Overview** — Reorder or hide widgets, change sidebar order, try compact mode, use F11 for full screen or choose an accent from the cover.
- **Library** — Find games you have never started or left for six months. Compare up to three games, save filter collections, choose table columns, add notes and enter a personal rating. Enter your own purchase date and price to see cost per hour. List value uses store prices, grouped by currency.
- **What to play** — Choose a mood, browse suggestions and build a backlog. Play Together reads shared games for a selected Steam friend when their privacy settings allow it. A pasted list of AppIDs or a library export also works. The catalog checks co-op categories. Open a game to fetch additional review scores and genre information.
- **Achievements** — Review progress, unavailable entries and likely short completions. Load rarity from game details to populate rare unlocks and the calendar. Choose a friend for a live comparison of visible progress or paste their SteamFarmer library CSV. Completion estimates do not guarantee every achievement is attainable.
- **Cards and inventory** — Keep the existing card and hours queues, schedules, timers, tray controls, mini window and account switching. Refresh Steam Community trading cards, separate foil sets, find duplicates and check individual set prices. Open All items for Steam Community, Counter-Strike 2, Dota 2, Team Fortress 2 or another AppID and context. Search items or filter by trade status, market availability or duplicates. Select a marketable item to look up its asking price. The app does not buy or sell items.

## Wishlist

![Wishlist filters, targets and price records](docs/v9-deals.png)

Set a price target or a reference price. Filter sales by remaining time, price, discount or proximity to a low. Compare available regional prices in their original currencies. A suggested basket fits the entered budget by prioritizing favorites, then Deal Score and price. It makes no purchases.

- **Historical low** compares a Steam price against a manual reference or the optional IsThereAnyDeal Steam-shop lookup for the selected country. **New historical low** marks a newly observed record against that reference. SteamDB opens as an external link.
- **Observed low** only uses prices recorded by SteamFarmer. The 30, 90, 180 and 365 day charts have gaps until observations accumulate. The average uses one sample per recorded day. An offer is near a historical low when it is above the low by up to 10%.
- **Rare discount** requires at least 30 observed days, with a discount on at most 10% of them. Deal Score combines discount and proximity when history exists, with a bonus for rarity. It is a heuristic.
- Notifications can cover targets, new records, releases and fresh sales. Store availability, visible wishlist data, country, API quotas and Steam responses affect coverage. Sale end times appear when supplied by the store.

In price details, the IsThereAnyDeal button can fetch up to a year of Steam price changes with your configured API key. To load your own observations without a key, paste one row per date with semicolon-separated date, price and currency, such as `2026-12-15;149.99;UAH`. Importing a new series replaces previous imported rows for that game and region. Recorded local prices take precedence on overlapping days. Imported prices contribute to the chart and recommendation. They cannot grant a historical low badge. The recommendation also checks your price target, budget, favorite status and median sample.

## Activity

![Monthly challenge and activity heatmap in demo mode](docs/v9-wrapped.png)

The first sync establishes a baseline. Subsequent positive changes appear in 7, 30 and 365 day summaries, a heatmap, monthly goals and a shareable Wrapped PNG. Changes between checks count on the day the app next sees them. Steam playtime can include idling. Session length describes activity observed by the app. Where Steam supplies it, a separate panel shows playtime from the last 14 days. It does not assign those hours to individual days.

**Import purchases** opens a local preview. Load a saved Steam purchase history HTML page, paste tab-separated purchase rows or use a CSV with one purchase per line, such as `2026-12-15;620;149.99;UAH`. Use the exact title or AppID. Only the loaded rows from the saved page can be processed. The importer skips ambiguous names, duplicate matches, unsupported currencies and unrecognized formats. Review gifts, refunds and bundles before saving. Existing prices are deselected by default. Only selected dates, prices, currencies and IDs are saved. The original document stays on your computer.

Story and completion estimates and difficulty ranks come from a separate offline [guide](reference/DATA.md). Values are missing for some games. Installed sizes are read from local Steam manifests at launch. Inventory valuations cover priced Steam Community card listings in USD. Fees and missing badge costs are approximate, and unlisted cards may be absent. Check coverage before comparing snapshots.

## Data and updates

The app lives under `%LOCALAPPDATA%\Programs\SteamFarmer9`. Settings, saved sessions, WebView2 state and the SQLite activity database are kept under `%LOCALAPPDATA%\SteamFarmer9`. Uninstall keeps this data. Windows user protection is used for saved session secrets. Keep backups private. They can contain notes, history and purchase details. They exclude login tokens and API keys. Import creates a local before-import snapshot.

Steam services supply account, store, inventory and market data. Optional features use IsThereAnyDeal or Telegram. The update check uses GitHub Releases and can download a matching stable 9.x MSI. The installer is checked against the published SHA-256 digest before use. Installation needs a separate click. The previous-version option checks for an eligible earlier 9.x package. For an offline rollback select the original 9.0.0 preview installer using the MSI 9.0.0 button. Its digest must match the original build. Confirm the rollback separately. The built-in installer handoff writes a before-update backup for the current profile. Export your own backup before running a standalone MSI. Diagnostics opens a GitHub issue draft for your review.

SteamFarmer is an independent project. Automated play and achievement changes affect your account. Review Steam and individual game rules and use only accounts you control. Keep the app closed during installation, repair or removal.

## Build from source

Use Windows x64, Node.js 26.15.1 x64, npm, the .NET Framework 4.8 C# compiler and 64-bit CPython 3.12 with msilib. The build fetches the pinned WebView2 SDK and checks its digest. To use an extracted SDK, supply `-Sdk` with the path to the SDK root.

```powershell
npm ci --ignore-scripts
npm test
./packaging/build9.ps1 -Python python -Smoke
```

The output is `dist/SteamFarmer-Setup-9.1.0.msi`. The verifier reads the MSI tables, extracts the embedded cabinet and checks each file against the build directory. The optional smoke check launches the extracted app with a temporary profile and waits for the demo dashboard. No live Steam login is used. CI creates a downloadable artifact without publishing a release.

## Credits

Application code is available under the [MIT license](LICENSE). See [third-party notices](THIRD-PARTY-NOTICES.md), the [Node.js notices](packaging/NODE-LICENSE.txt), [WebView2 terms](packaging/WEBVIEW-LICENSE.txt) and [separate GPL-3.0 reference data](reference/DATA-LICENSE.txt). Steam is a trademark of Valve Corporation. SteamFarmer is unaffiliated with Valve.
