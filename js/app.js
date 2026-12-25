/* Leonida Pocket Map: offline, ad-free personal map. All state lives in localStorage. */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const STORE_KEY = "leonida.v1";
  const TILE_CACHE = "tiles-v1";
  const CATS = window.CATEGORIES;
  const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));
  const MINE_CATS = CATS.filter((c) => c.mine);

  // ---------------------------------------------------------------- state
  function defaults() {
    return {
      found: {}, fav: {}, notes: {}, custom: [],
      hidden: CATS.filter((c) => c.defaultHidden).map((c) => c.id),
      hideFound: false, onlyFav: false, labels: true, view: null,
    };
  }
  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      return s ? Object.assign(defaults(), s) : defaults();
    } catch (e) { return defaults(); }
  }
  const state = loadState();
  let hidden = new Set(state.hidden);
  let selected = null; // item shown in the detail sheet
  let saveTimer = null;
  function save(now) {
    state.hidden = [...hidden];
    clearTimeout(saveTimer);
    const write = () => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
      catch (e) { toast("Couldn't save: storage is full"); }
    };
    if (now) write(); else saveTimer = setTimeout(write, 250);
  }

  // ---------------------------------------------------------------- map
  // Game metres -> tile pixels. At zoom z: px = (x + 16384) * 2^(z-5), py = (16384 - y) * 2^(z-5)
  const CRS = L.extend({}, L.CRS.Simple, {
    transformation: new L.Transformation(1 / 32, 512, -1 / 32, 512),
  });
  const MAP_BOUNDS = L.latLngBounds([[-10240, -12032], [12032, 5120]]); // [y, x]

  const map = L.map("map", {
    crs: CRS, minZoom: -1, maxZoom: 9, zoomSnap: 0.25, zoomDelta: 1, wheelPxPerZoomLevel: 90,
    maxBounds: MAP_BOUNDS.pad(0.15), maxBoundsViscosity: 0.8,
    attributionControl: true, zoomControl: true, preferCanvas: false, tapTolerance: 18,
  });
  map.zoomControl.setPosition("bottomleft");
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('Map &amp; data: <a href="https://map.gtadb.org" target="_blank" rel="noopener">gtadb.org</a> (CC BY 4.0)');

  L.tileLayer("tiles/{z}/{z},{y},{x}.jpg", {
    minNativeZoom: 0, maxNativeZoom: 6, minZoom: -1, maxZoom: 9, tileSize: 256,
    bounds: MAP_BOUNDS, noWrap: true, keepBuffer: 3,
    errorTileUrl: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
  }).addTo(map);

  if (state.view) map.setView([state.view[0], state.view[1]], state.view[2]);
  else map.fitBounds(L.latLngBounds([[-8400, -9900], [9100, 3200]]));

  const canvas = L.canvas({ padding: 0.3, tolerance: 6 });
  const pinLayer = L.layerGroup().addTo(map);
  const dotLayer = L.layerGroup().addTo(map);

  function updateZoomClass() {
    const z = map.getZoom(), cl = map.getContainer().classList;
    cl.toggle("zoom-lo", z < 2);
    cl.toggle("zoom-mid", z >= 2 && z < 3.5);
    cl.toggle("zoom-hi", z >= 5.75);
  }
  map.getContainer().classList.toggle("show-labels", !!state.labels);
  updateZoomClass();
  map.on("zoomend", updateZoomClass);
  map.on("moveend", () => {
    const c = map.getCenter();
    state.view = [Math.round(c.lat), Math.round(c.lng), map.getZoom()];
    save();
  });

  // ---------------------------------------------------------------- items
  let places = [];          // from data/places.json
  const markers = new Map(); // id -> marker
  let allItems = [];         // places + custom pins
  const byId = new Map();

  function rebuildItems() {
    allItems = places.concat(state.custom.map((p) => Object.assign({ mine: true }, p)));
    byId.clear();
    allItems.forEach((it) => byId.set(it.id, it));
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  // "Lombank, Ocean Beach, Vice Beach" -> "Lombank" for map labels
  const shortName = (n) => (n.startsWith("Unnamed") ? n : n.split(",")[0]);
  function pinClass(it) {
    return "pin" + (state.found[it.id] ? " found" : "") + (state.fav[it.id] ? " fav" : "") +
      (it.mine ? " mine" : "") + (selected && selected.id === it.id ? " selected" : "");
  }
  function pinHtml(it) {
    const cat = CAT[it.c] || CAT.note;
    return `<div class="${pinClass(it)}" style="--c:${cat.color}">${cat.icon}<b class="lbl">${esc(shortName(it.n))}</b></div>`;
  }
  function makeMarker(it) {
    const cat = CAT[it.c] || CAT.note;
    let m;
    if (cat.dots) {
      m = L.circleMarker([it.y, it.x], { renderer: canvas, radius: 4, weight: 1.5, color: "#10121c", fillOpacity: 0.95 });
      styleDot(m, it);
    } else {
      m = L.marker([it.y, it.x], {
        icon: L.divIcon({ className: "pin-wrap", html: pinHtml(it), iconSize: [30, 30], iconAnchor: [15, 15] }),
        riseOnHover: true, keyboard: false,
      });
    }
    m.on("click", (e) => { L.DomEvent.stop(e); openSheet(it); });
    markers.set(it.id, m);
    return m;
  }
  function styleDot(m, it) {
    const fill = state.fav[it.id] ? "#f1c40f" : state.found[it.id] ? "#6b7285" : "#dfe6e9";
    m.setStyle({ fillColor: fill, opacity: state.found[it.id] ? 0.4 : 1, fillOpacity: state.found[it.id] ? 0.5 : 0.95 });
  }
  function restyle(it) {
    const m = markers.get(it.id);
    if (!m) return;
    if (m instanceof L.CircleMarker) styleDot(m, it);
    else m.setIcon(L.divIcon({ className: "pin-wrap", html: pinHtml(it), iconSize: [30, 30], iconAnchor: [15, 15] }));
  }

  function isVisible(it) {
    if (hidden.has(it.c)) return false;
    if (state.hideFound && state.found[it.id]) return false;
    if (state.onlyFav && !state.fav[it.id]) return false;
    return true;
  }
  function refresh() {
    for (const it of allItems) {
      const m = markers.get(it.id) || makeMarker(it);
      const layer = CAT[it.c] && CAT[it.c].dots ? dotLayer : pinLayer;
      const vis = isVisible(it);
      if (vis && !layer.hasLayer(m)) layer.addLayer(m);
      else if (!vis && layer.hasLayer(m)) layer.removeLayer(m);
    }
    renderPanel();
  }

  // ---------------------------------------------------------------- panel
  const panel = $("#panel"), scrim = $("#scrim");
  function openPanel() { renderPanel(); panel.classList.add("open"); panel.setAttribute("aria-hidden", "false"); scrim.hidden = false; refreshOfflineStatus(); }
  function closePanel() { panel.classList.remove("open"); panel.setAttribute("aria-hidden", "true"); scrim.hidden = true; }
  $("#btnMenu").onclick = openPanel;
  $("#btnClose").onclick = closePanel;
  scrim.onclick = closePanel;

  function renderPanel() {
    const counts = {};
    let found = 0, fav = 0;
    for (const it of allItems) {
      const c = (counts[it.c] = counts[it.c] || { total: 0, found: 0 });
      c.total++;
      if (state.found[it.id]) { c.found++; found++; }
      if (state.fav[it.id]) fav++;
    }
    $("#statFound").textContent = found.toLocaleString();
    $("#statFav").textContent = fav.toLocaleString();
    $("#statMine").textContent = state.custom.length.toLocaleString();
    $("#optHideFound").checked = !!state.hideFound;
    $("#optOnlyFav").checked = !!state.onlyFav;
    $("#optLabels").checked = !!state.labels;

    const html = window.GROUPS.map((g) => {
      const cats = CATS.filter((c) => c.group === g.id);
      if (!cats.length) return "";
      const rows = cats.map((c) => {
        const n = counts[c.id] || { total: 0, found: 0 };
        const icon = c.dots ? "" : c.icon;
        return `<div class="cat${hidden.has(c.id) ? " off" : ""}" data-cat="${c.id}">
          <div class="pin" style="--c:${c.color}">${icon}</div>
          <span class="cat-name">${esc(c.name)}</span>
          <span class="cat-count">${n.found ? n.found + "/" : ""}${n.total}</span>
          <button class="only" data-only="${c.id}">Only</button></div>`;
      }).join("");
      return `<div class="group"><div class="group-head"><span>${esc(g.name)}</span>
        <button data-group="${g.id}">${cats.every((c) => hidden.has(c.id)) ? "show" : "hide"}</button></div>${rows}</div>`;
    }).join("");
    $("#cats").innerHTML = html;
  }

  $("#cats").addEventListener("click", (e) => {
    const only = e.target.closest("[data-only]");
    const grp = e.target.closest("[data-group]");
    const row = e.target.closest("[data-cat]");
    if (only) {
      hidden = new Set(CATS.map((c) => c.id).filter((id) => id !== only.dataset.only));
    } else if (grp) {
      const ids = CATS.filter((c) => c.group === grp.dataset.group).map((c) => c.id);
      const allHidden = ids.every((id) => hidden.has(id));
      ids.forEach((id) => (allHidden ? hidden.delete(id) : hidden.add(id)));
    } else if (row) {
      const id = row.dataset.cat;
      hidden.has(id) ? hidden.delete(id) : hidden.add(id);
    } else return;
    save(); refresh();
  });
  $("#showAll").onclick = () => { hidden = new Set(CATS.filter((c) => c.defaultHidden).map((c) => c.id)); save(); refresh(); };
  $("#hideAll").onclick = () => { hidden = new Set(CATS.map((c) => c.id)); save(); refresh(); };
  $("#optHideFound").onchange = (e) => { state.hideFound = e.target.checked; save(); refresh(); };
  $("#optOnlyFav").onchange = (e) => { state.onlyFav = e.target.checked; save(); refresh(); };
  $("#optLabels").onchange = (e) => {
    state.labels = e.target.checked; save();
    map.getContainer().classList.toggle("show-labels", state.labels);
  };

  // ---------------------------------------------------------------- detail sheet
  const sheet = $("#sheet");
  function openSheet(it) {
    const prev = selected;
    selected = it;
    if (prev && prev.id !== it.id) restyle(prev);
    restyle(it);
    const cat = CAT[it.c] || CAT.note;
    const icon = $("#sIcon");
    icon.style.setProperty("--c", cat.color);
    icon.textContent = cat.dots ? "📍" : cat.icon;
    $("#sTitle").textContent = it.n;
    $("#sSub").textContent = `${cat.name} · X ${Math.round(it.x)}, Y ${Math.round(it.y)}`;
    $("#sNote").value = state.notes[it.id] || "";
    $("#sMine").hidden = !it.mine;
    disarm($("#sDelete"));
    syncSheetButtons();
    sheet.classList.add("open");
    sheet.setAttribute("aria-hidden", "false");
  }
  function closeSheet() {
    sheet.classList.remove("open");
    sheet.setAttribute("aria-hidden", "true");
    const prev = selected;
    selected = null;
    if (prev) restyle(prev);
  }
  function syncSheetButtons() {
    if (!selected) return;
    $("#sFound").classList.toggle("on", !!state.found[selected.id]);
    $("#sFav").classList.toggle("on", !!state.fav[selected.id]);
  }
  $("#sClose").onclick = closeSheet;
  map.on("click", () => { closeSheet(); hideResults(); });

  function toggleFlag(key) {
    if (!selected) return;
    const id = selected.id;
    if (state[key][id]) delete state[key][id]; else state[key][id] = Date.now();
    save(); restyle(selected); syncSheetButtons();
    if (navigator.vibrate) navigator.vibrate(12);
    refresh();
  }
  $("#sFound").onclick = () => toggleFlag("found");
  $("#sFav").onclick = () => toggleFlag("fav");
  $("#sNote").addEventListener("input", (e) => {
    if (!selected) return;
    const v = e.target.value.trim();
    if (v) state.notes[selected.id] = e.target.value; else delete state.notes[selected.id];
    save();
  });

  // two-tap confirm for destructive buttons (no blocking browser dialogs)
  function armed(btn, label, action) {
    if (btn.classList.contains("armed")) { disarm(btn); action(); return; }
    btn.dataset.label = btn.dataset.label || btn.textContent;
    btn.classList.add("armed");
    btn.textContent = label;
    clearTimeout(btn._t);
    btn._t = setTimeout(() => disarm(btn), 3000);
  }
  function disarm(btn) {
    btn.classList.remove("armed");
    if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }

  $("#sDelete").onclick = (e) => armed(e.currentTarget, "Tap again to delete", () => {
    const id = selected.id;
    state.custom = state.custom.filter((p) => p.id !== id);
    delete state.found[id]; delete state.fav[id]; delete state.notes[id];
    const m = markers.get(id);
    if (m) { pinLayer.removeLayer(m); markers.delete(id); }
    save(); closeSheet(); rebuildItems(); refresh();
    toast("Pin deleted");
  });
  $("#sEdit").onclick = () => openEditor(selected);
  $("#sMove").onclick = () => {
    const it = selected;
    closeSheet();
    map.panTo([it.y, it.x]);
    startPlace("Drag the map to the pin's new spot", (ll) => {
      const p = state.custom.find((q) => q.id === it.id);
      if (!p) return;
      p.x = round1(ll.lng); p.y = round1(ll.lat);
      const m = markers.get(it.id);
      if (m) { pinLayer.removeLayer(m); markers.delete(it.id); }
      save(); rebuildItems(); refresh(); openSheet(byId.get(it.id));
    });
  };

  // ---------------------------------------------------------------- add pins
  const round1 = (v) => Math.round(v * 10) / 10;
  let placeCb = null;
  function startPlace(text, cb) {
    placeCb = cb;
    $("#placeText").textContent = text;
    $("#crosshair").hidden = false;
    $("#placebar").hidden = false;
    $("#fabs").hidden = true;
  }
  function endPlace() {
    placeCb = null;
    $("#crosshair").hidden = true;
    $("#placebar").hidden = true;
    $("#fabs").hidden = false;
  }
  $("#placeCancel").onclick = endPlace;
  $("#placeOk").onclick = () => {
    const cb = placeCb;
    const ll = map.getCenter();
    endPlace();
    if (cb) cb(ll);
  };
  $("#btnAdd").onclick = () => {
    closeSheet();
    startPlace("Move the map so the cross is on the spot. Tip: long-press the map to drop a pin right away.", (ll) => openEditor(null, ll));
  };

  // long-press anywhere on the map (touch); right-click on desktop
  let lp = null, lpFiredAt = 0;
  const mapEl = map.getContainer();
  const clearLp = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
  mapEl.addEventListener("touchstart", (e) => {
    clearLp();
    if (e.touches.length !== 1 || placeCb || e.target.closest(".leaflet-marker-icon, .leaflet-control")) return;
    const t = e.touches[0];
    lp = { x: t.clientX, y: t.clientY, t: setTimeout(() => {
      lpFiredAt = Date.now();
      const ll = map.mouseEventToLatLng({ clientX: lp.x, clientY: lp.y });
      lp = null;
      if (navigator.vibrate) navigator.vibrate(25);
      openEditor(null, ll);
    }, 600) };
  }, { passive: true });
  mapEl.addEventListener("touchmove", (e) => {
    if (!lp) return;
    const t = e.touches[0];
    if (e.touches.length > 1 || Math.hypot(t.clientX - lp.x, t.clientY - lp.y) > 10) clearLp();
  }, { passive: true });
  mapEl.addEventListener("touchend", clearLp, { passive: true });
  mapEl.addEventListener("touchcancel", clearLp, { passive: true });
  map.on("contextmenu", (e) => {
    if (Date.now() - lpFiredAt < 1500 || placeCb) return;
    openEditor(null, e.latlng);
  });

  // editor
  const editor = $("#editor");
  let editing = null, editLatLng = null;
  (function fillCatSelect() {
    const sel = $("#eCat");
    sel.innerHTML = window.GROUPS.map((g) => {
      const opts = CATS.filter((c) => c.group === g.id && !c.dots)
        .map((c) => `<option value="${c.id}">${c.icon} ${esc(c.name)}</option>`).join("");
      return opts ? `<optgroup label="${esc(g.name)}">${opts}</optgroup>` : "";
    }).join("");
  })();
  let lastCat = MINE_CATS[0].id;
  function openEditor(it, ll) {
    editing = it; editLatLng = ll || null;
    $("#editTitle").textContent = it ? "Edit pin" : "New pin";
    $("#eName").value = it ? it.n : "";
    $("#eCat").value = it ? it.c : lastCat;
    $("#eNote").value = it ? (state.notes[it.id] || "") : "";
    editor.hidden = false;
    setTimeout(() => $("#eName").focus(), 50);
  }
  function closeEditor() { editor.hidden = true; editing = null; editLatLng = null; }
  $("#eCancel").onclick = closeEditor;
  editor.addEventListener("click", (e) => { if (e.target === editor) closeEditor(); });
  $("#editForm").onsubmit = (e) => {
    e.preventDefault();
    const name = $("#eName").value.trim() || "Pin";
    const c = $("#eCat").value;
    const note = $("#eNote").value.trim();
    lastCat = c;
    let id;
    if (editing) {
      id = editing.id;
      const p = state.custom.find((q) => q.id === id);
      if (p) { p.n = name; p.c = c; }
      const m = markers.get(id);
      if (m) { pinLayer.removeLayer(m); markers.delete(id); }
    } else {
      id = "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      state.custom.push({ id, n: name, x: round1(editLatLng.lng), y: round1(editLatLng.lat), c });
    }
    if (note) state.notes[id] = note; else delete state.notes[id];
    hidden.delete(c);
    save(); closeEditor(); rebuildItems(); refresh();
    openSheet(byId.get(id));
  };

  // ---------------------------------------------------------------- search
  const input = $("#search"), results = $("#results");
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function hideResults() { results.hidden = true; }
  input.addEventListener("input", () => {
    const q = norm(input.value.trim());
    if (!q) { hideResults(); return; }
    const words = q.split(/\s+/);
    const out = [];
    for (const it of allItems) {
      const cat = CAT[it.c];
      const hay = it._hay || (it._hay = norm(it.n + " " + (cat ? cat.name : "")));
      const note = state.notes[it.id] ? norm(state.notes[it.id]) : "";
      if (words.every((w) => hay.includes(w) || note.includes(w))) {
        // rank: user pins and named shops above anonymous landmarks
        const score = (it.mine ? 0 : cat && cat.dots ? 2 : 1) + (hay.startsWith(words[0]) ? 0 : 0.5);
        out.push([score, it]);
      }
    }
    out.sort((a, b) => a[0] - b[0]);
    results.innerHTML = out.length
      ? out.slice(0, 40).map(([, it]) => {
          const cat = CAT[it.c] || CAT.note;
          return `<li data-id="${esc(it.id)}"><div class="pin" style="--c:${cat.color};width:26px;height:26px;font-size:13px;flex:none">${cat.dots ? "" : cat.icon}</div>
            <div style="min-width:0"><div class="r-name">${esc(it.n)}</div><div class="r-sub">${esc(cat.name)}${state.found[it.id] ? " · ✓ found" : ""}</div></div></li>`;
        }).join("") + (out.length > 40 ? `<li class="empty">${out.length - 40} more… keep typing</li>` : "")
      : `<li class="empty">No matches</li>`;
    results.hidden = false;
  });
  input.addEventListener("focus", () => { if (input.value.trim()) results.hidden = false; });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { const li = results.querySelector("li[data-id]"); if (li) li.click(); }
    if (e.key === "Escape") { hideResults(); input.blur(); }
  });
  results.addEventListener("click", (e) => {
    const li = e.target.closest("li[data-id]");
    if (!li) return;
    const it = byId.get(li.dataset.id);
    hideResults(); input.blur();
    focusItem(it);
  });

  function focusItem(it) {
    map.flyTo([it.y, it.x], Math.max(map.getZoom(), 5), { duration: 0.6 });
    if (!isVisible(it)) {
      // show a short-lived ring so hidden items can still be found
      const ring = L.circleMarker([it.y, it.x], { radius: 18, color: "#2fc8dc", weight: 3, fill: false, className: "ping" }).addTo(map);
      setTimeout(() => map.removeLayer(ring), 4000);
    }
    openSheet(it);
  }

  // ---------------------------------------------------------------- backup
  $("#btnExport").onclick = async () => {
    const data = {
      app: "leonida-pocket-map", version: 1, exported: new Date().toISOString(),
      found: state.found, fav: state.fav, notes: state.notes, custom: state.custom, hidden: [...hidden],
    };
    const name = `leonida-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
    try {
      const file = new File([blob], name, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Leonida map backup" });
        return;
      }
    } catch (e) { if (e.name === "AbortError") return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $("#fileImport").onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.app !== "leonida-pocket-map") throw new Error("not a backup");
      Object.assign(state.found, d.found || {});
      Object.assign(state.fav, d.fav || {});
      Object.assign(state.notes, d.notes || {});
      const have = new Set(state.custom.map((p) => p.id));
      for (const p of d.custom || []) {
        if (p && p.id && !have.has(p.id) && isFinite(p.x) && isFinite(p.y)) state.custom.push({ id: String(p.id), n: String(p.n || "Pin"), x: +p.x, y: +p.y, c: CAT[p.c] ? p.c : "note" });
      }
      save(true); rebuildItems(); refresh();
      toast("Backup imported (merged with what was here)");
    } catch (err) { toast("That file isn't a Leonida map backup"); }
  };
  $("#btnReset").onclick = (e) => armed(e.currentTarget, "Tap again: erase found, favorites, notes & pins", () => {
    state.found = {}; state.fav = {}; state.notes = {}; state.custom = [];
    for (const [id, m] of markers) if (!byId.get(id) || byId.get(id).mine) { pinLayer.removeLayer(m); markers.delete(id); }
    save(true); closeSheet(); rebuildItems();
    allItems.forEach(restyle); refresh();
    toast("Progress reset");
  });

  // ---------------------------------------------------------------- offline tiles
  let manifest = null, dlAbort = false, downloading = false;
  async function getManifest() {
    if (!manifest) manifest = await (await fetch("tiles/manifest.json")).json();
    return manifest;
  }
  function tileUrls(maxZ) {
    const urls = [];
    let bytes = 0;
    for (const [z, info] of Object.entries(manifest)) {
      if (+z > maxZ) continue;
      bytes += info.bytes;
      for (const [y, x0, x1] of info.runs) for (let x = x0; x <= x1; x++) urls.push(`tiles/${z}/${z},${y},${x}.jpg`);
    }
    return { urls, bytes };
  }
  const mb = (b) => (b / 1048576).toFixed(0) + " MB";
  async function refreshOfflineStatus() {
    const el = $("#offlineStatus");
    if (!("caches" in window)) {
      el.textContent = "Offline saving needs the app to be opened over HTTPS (or localhost). See README.";
      $("#dlBasic").disabled = $("#dlFull").disabled = true;
      return;
    }
    try {
      await getManifest();
      const basic = tileUrls(5), full = tileUrls(6);
      $("#dlBasic").textContent = `Download street detail (${mb(basic.bytes)})`;
      $("#dlFull").textContent = `Download full detail (${mb(full.bytes)})`;
      if (downloading) return;
      const cache = await caches.open(TILE_CACHE);
      const n = (await cache.keys()).length;
      el.textContent = `${n.toLocaleString()} of ${full.urls.length.toLocaleString()} map tiles saved on this device.`;
    } catch (e) { el.textContent = "Couldn't read offline status."; }
  }
  async function download(maxZ) {
    if (downloading) return;
    downloading = true; dlAbort = false;
    $("#dlBasic").disabled = $("#dlFull").disabled = true;
    $("#dlStop").hidden = false;
    $(".progress").hidden = false;
    const el = $("#offlineStatus");
    try {
      if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
      await getManifest();
      const { urls } = tileUrls(maxZ);
      const cache = await caches.open(TILE_CACHE);
      const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
      const base = new URL(".", location.href);
      const todo = urls.map((u) => new URL(u, base)).filter((u) => !have.has(u.pathname));
      let done = urls.length - todo.length, failed = 0, i = 0;
      const total = urls.length;
      const tick = () => {
        $("#progressBar").style.width = (100 * done / total).toFixed(1) + "%";
        el.textContent = `Saving map… ${done.toLocaleString()} / ${total.toLocaleString()}` + (failed ? ` (${failed} failed)` : "");
      };
      tick();
      async function worker() {
        while (!dlAbort && i < todo.length) {
          const u = todo[i++];
          try {
            const r = await fetch(u.href);
            if (r.ok) await cache.put(u.href, r); else failed++;
          } catch (e) { failed++; }
          done++;
          if (done % 25 === 0) tick();
        }
      }
      await Promise.all(Array.from({ length: 8 }, worker));
      tick();
      toast(dlAbort ? "Download stopped. Saved tiles are kept." : failed ? `Done, but ${failed} tiles failed. Tap again to retry.` : "Map saved for offline use 🎉");
    } catch (e) {
      toast("Download failed: " + (e.message || e));
    } finally {
      downloading = false;
      $("#dlBasic").disabled = $("#dlFull").disabled = false;
      $("#dlStop").hidden = true;
      $(".progress").hidden = true;
      refreshOfflineStatus();
    }
  }
  $("#dlBasic").onclick = () => download(5);
  $("#dlFull").onclick = () => download(6);
  $("#dlStop").onclick = () => { dlAbort = true; };

  // ---------------------------------------------------------------- misc
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  fetch("data/places.json")
    .then((r) => r.json())
    .then((data) => { places = data; rebuildItems(); refresh(); })
    .catch(() => { rebuildItems(); refresh(); toast("Couldn't load place data"); });
})();
