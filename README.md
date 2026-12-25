# Leonida Pocket Map

A personal, ad-free GTA VI map that runs on your phone and works offline.

## Features
- Full Leonida map with pinch zoom from the whole state down to street level (zoom 0–6, ~31k tiles).
- **10,240 locations in 54 categories** from Open GTA 6 Map: Cocaine flamingos, collectible cards, SCOOP containers,
  WAiNK scans, meteorites, yellow loot boxes, hidden packages, treasures, safes, towable ATMs, random events,
  stunt jumps, races, gang operations, stores to stick up, shops, food, transport and more, each with a description.
- **100% tracker**: categories that count toward in-game 100% are tagged, the **100% list** chip shows only those,
  and the panel shows your overall completion.
- **Next ›** jumps to the nearest unfound item of the same category.
- A layer of 7,400 real-life-matched landmarks from gtadb.org (off by default, shown as dots).
- **"My pins"** for your own spots. Long-press the map, or tap **＋**.
- Found / Favorite / notes, **Hide found**, **Only favorites**, an **Only** button per category, collapsible groups.
- Search across names, types, categories, descriptions and your notes.
- Zoomed out, everything is drawn as light dots. Zoomed in, the dots become pins, only for what's on screen. This keeps it fast on a phone.
- Everything is stored on the phone (localStorage), with no account and no ads. **Export/Import** makes a JSON backup.
- An installable PWA. In **Menu → Offline map**, download the whole map for airplane-mode use
  (street detail is about 26 MB, full detail about 86 MB).

## Where the data comes from
gta6map.io's terms forbid copying or scraping its location data, so none of it is used here. Instead:
- **Locations**: [Open GTA 6 Map](https://github.com/fbritoferreira/gta6) by fbritoferreira and contributors (CC BY 4.0).
  It's community data, so expect some mistakes. Missions/story quests are not in it; use "My missions & quests" pins.
- **Map tiles and landmarks**: [gtadb.org](https://map.gtadb.org) (CC BY 4.0).

## Layout
```
app/                 <- the whole web app (deploy this folder)
  index.html, css/, js/app.js, js/categories.js, sw.js, manifest.webmanifest
  data/places.json   (generated)
  tiles/             (generated, z/z,y,x.jpg + manifest.json)
  vendor/leaflet/    Leaflet 1.9.4
tools/build.py       generates app/data, app/tiles, app/icons from vendor/gtadb
vendor/gtadb/        sparse git checkout of github.com/rolux/gtadb.org (source data)
```

## Update the data
```
sh tools/fetch_data.sh     # pulls gtadb + Open GTA 6 Map into vendor/
python -I tools/build.py   # add --no-tiles to skip copying tiles
```
Then bump `SHELL_VERSION` in `app/sw.js` so installed phones pick up the new files.
Location categories come from Open GTA 6 Map's `categories.json`. Your own pin categories and the landmark layer are in `app/js/categories.js`.

## Run on your PC
```
cd app
python -m http.server 8642
```
Open http://localhost:8642. On a phone on the same Wi-Fi, use `http://<PC-IP>:8642` with `--bind 0.0.0.0`.
Over plain http on another device the app works, but offline mode and "install" do not:
browsers only allow those over **HTTPS**.

## Put it on your phone (offline)
1. Host the `app/` folder on any static HTTPS host:
   - **GitHub Pages**: push `app/` to a repo and turn Pages on. No file-count limit to worry about.
   - **Netlify**: drag the `app/` folder into Netlify Drop.
   - Cloudflare Pages: its free plan allows 20,000 files per deploy, and this app has ~31k tiles,
     so it would need a paid plan or a trimmed tile set.
2. Open the URL on the phone:
   - **iPhone (Safari)**: Share → *Add to Home Screen*.
   - **Android (Chrome)**: ⋮ → *Install app* / *Add to Home screen*.
3. Open the installed app → ☰ → **Download street detail** (or full detail). After that it needs no internet.
4. Export a backup now and then. Clearing browser data, or iOS evicting an unused web app, erases progress.

## Credits
- Locations: Open GTA 6 Map (fbritoferreira and contributors), CC BY 4.0, https://github.com/fbritoferreira/gta6.
  Changes: coordinates converted to game units, screenshots and some fields left out.
- GTA VI Map Tiles and Landmarks Data (CC BY 4.0), https://map.gtadb.org, by gtadb.org and contributors.
  Changes: names tidied, tiles re-served unchanged.
- Leaflet, BSD-2-Clause.
- Unofficial fan tool. Not affiliated with Rockstar Games or Take-Two Interactive.
