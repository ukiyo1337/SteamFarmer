
SteamFarmer
SteamFarmer is a free, open-source Windows app for farming Steam trading cards, scheduling playtime, and managing achievements. See which games still have card drops, estimate what those cards are worth, and choose which games to run first.

Download for Windows x64 · Report a bug or suggest a feature · MIT license

The interface is available in English, Ukrainian, and Russian.

[!WARNING]
Automated farming and achievement editing violate the Steam Subscriber Agreement. Using these features puts your account at risk.

Getting started
Open the latest release and expand Assets.
Choose Setup to install SteamFarmer or Portable to run it without installation. Neither version requires a separate Node.js installation.
Launch SteamFarmer and scan the QR code with the Steam mobile app to sign in.
The Windows executables are unsigned, so Microsoft Defender SmartScreen may display a warning.

Trading cards and playtime
Card farming — Find games with remaining drops. Run one game at a time or up to 32 at once. Prioritize specific games or exclude them entirely.
Card value — Estimate the value of your remaining drops using Steam Community Market prices.
Playtime — Save groups of games, set hour targets, and schedule sessions for up to 32 games at once. Use a timer to stop a session automatically.
Session stats — Track cards earned and hours logged. Keep the compact window on top while you use other apps, or turn on notifications.
Achievements
Unlock or relock achievements individually or in bulk. You can also queue changes and apply them gradually. SteamFarmer saves the queue between sessions and skips games that are already at 100% completion or have no achievements it can unlock.

Library and wishlist
Organize your collection. Filter games, compare prices and achievement progress, or sort by release date and date added. Add categories and notes, export your library to CSV, or share a snapshot with friends.
Find something to play. Pick a random game, launch it, and mark it as finished. Check what your friends are playing and see which of those games you own.
Track deals. Set a target price for a game and get notified when it reaches that price. Check current discounts, the lowest price SteamFarmer has seen, and upcoming releases. This feature requires a public Steam wishlist.
Accounts and appearance
Switch between saved Steam accounts. Only one account can farm at a time. Choose from eight themes, each with its own background artwork.

Screenshots · Dashboard · Game library (Russian interface)

Sign-in data
SteamFarmer stores your sign-in token locally in %APPDATA%\SteamFarmer and encrypts it using Windows. Keep this folder private. Never attach it to a bug report.

Updates
Automatic updates require an installed release build with update metadata from a public GitHub repository. For portable and local builds, download a newer version or rebuild from source.

Development
Use Node.js 22.12 or later. From the repository root, install dependencies and start the app.

npm ci
npm start
Run npm test to execute the test suite. On Windows, run npm run build to create the installer in dist/.

Publishing a release
Run npm version patch --no-git-tag-version to update the version in package.json and package-lock.json. Use minor or major instead of patch when appropriate.
Commit both files and push or merge the change into main.
Check the GitHub Actions workflow. After the tests pass, it builds the installer and publishes the installer, blockmap, and update metadata if the corresponding vX.Y.Z tag does not already exist.
Let the workflow create the tag. Creating it manually before the workflow runs will cause the release step to skip publication.

License and attribution
SteamFarmer is licensed under the MIT License. See third-party notices for dependency and asset credits.

SteamFarmer is an independent project and is not affiliated with Valve. Steam is a trademark of Valve Corporation.

