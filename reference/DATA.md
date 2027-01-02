# DropClock • Completion guide (2026-12-29)

The editable guide.tsv is a separate reference work by Volodymyr Beliaev (leinstay, Game Gauntlets), adapted for DropClock on 2026-12-29. Data and guide-data.py are supplied under GPL-3.0. See [DATA-LICENSE.txt](DATA-LICENSE.txt). No warranty. The independent DropClock application can use the table without a network connection. In SteamFarmer 9 the editable table, generation script and license are in the reference folder.

[Project](https://github.com/leinstay/steamdb) · [Source release](https://github.com/leinstay/steamdb/releases/tag/2026-12-28) · [HowLongToBeat](https://howlongtobeat.com/) · [GameFAQs](https://gamefaqs.gamespot.com/)

The snapshot is reduced to numeric fields. Columns are Steam App ID, main story hours, completionist hours, GameFAQs difficulty rank, HowLongToBeat ID. Zero means unavailable. Only Steam entries marked Single-player with a HowLongToBeat link have times. A full estimate shorter than the main estimate is omitted. A completionist run is a community estimate, and can differ from all Steam achievements. Difficulty is for the game as a whole.

The ordinal codes from 1 to 9 preserve Simple, Simple/Easy, Easy, Easy/Just Right, Just Right, Just Right/Tough, Tough, Tough/Unforgiving and Unforgiving. No vote counts are inferred.

Run `python guide-data.py steamdb.min.json.gz` to regenerate the table from the pinned release. Original compressed SHA-256 is `cb76ea8f5411cc63b775de6b7cd37450bd8f27e040b97f0cd0675cdeb1e53dc2`. The project uses no images or descriptions from this dataset.
