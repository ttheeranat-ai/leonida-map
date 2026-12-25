# Leonida Pocket Map

A personal, ad-free GTA VI map that runs on your phone and works offline.

## Features
- Full Leonida map with pinch zoom from the whole state down to street level (zoom 0–6, ~31k tiles).
- **~600 places** in 28 categories: safehouses, garages, banks, gun shops, mod shops, Pay 'n' Spray,
  gas, clothes, bars, food and more. A layer of 6,800 landmarks is available as dots (off by default).
- **"My pins"** categories for your own tracking (collectibles, loot, stashes, rare vehicles, missions,
  animals, notes). Long-press the map, or tap **＋**, to drop a pin.
- Mark anything **Found** or **Favorite**, add notes, use **Hide found** and **Only favorites**,
  toggle categories with a per-category **Only** button, and see found/total counts.
- Search across names, categories and your notes.
- Everything is stored on the phone (localStorage), with no account and no ads. **Export/Import** makes a JSON backup.
- An installable PWA. In **Menu → Offline map**, download the whole map for airplane-mode use:
  street detail is about 26 MB, full detail about 86 MB.

## Why the collectible lists start empty
gta6map.io's terms forbid copying or scraping its location data, so this app doesn't use it.
The map tiles and places come from **gtadb.org**, which publishes them openly under CC BY 4.0
(attribution is shown in the app). Add collectibles yourself as you find them, using the "My pins" categories.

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
cd vendor/gtadb && git pull && cd ../..
python -I tools/build.py
```
Then bump `SHELL_VERSION` in `app/sw.js` so installed phones pick up the new files.
Change category names, icons and colours in `app/js/categories.js`. The tag→category mapping is in `tools/build.py`.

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
- GTA VI Map Tiles and Landmarks Data (CC BY 4.0), https://map.gtadb.org, by gtadb.org and contributors.
  Changes: names shortened, tags regrouped into categories, tiles re-served unchanged.
- Leaflet, BSD-2-Clause.
- Unofficial fan tool. Not affiliated with Rockstar Games or Take-Two Interactive.
