/* Leonida Pocket Map: offline, ad-free personal map. All progress lives in localStorage. */
(async () => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const STORE_KEY = "leonida.v1";
  const STATE_VERSION = 2;
  const TILE_CACHE = "tiles-v1";
  const DOM_ZOOM = 3.75; // below this, everything is drawn as light canvas dots

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // ---------------------------------------------------------------- data
  async function getJSON(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url + " " + r.status);
    return r.json();
  }
  let catData, locations, landmarks;
  try {
    [catData, locations, landmarks] = await Promise.all([
      getJSON("data/categories.json"), getJSON("data/locations.json"), getJSON("data/places.json"),
    ]);
  } catch (e) {
    document.body.insertAdjacentHTML("beforeend",
      '<div class="fatal">Couldn\'t load the map data. Connect to the internet once and reopen the app.</div>');
    return;
  }
  const GROUPS = catData.groups.concat(window.EXTRA_GROUPS);
  const CATS = catData.categories.concat(window.EXTRA_CATEGORIES);
  const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));
  const FALLBACK_CAT = "my-note";
  const catOf = (it) => CAT[it.c] || CAT[FALLBACK_CAT];

  // ---------------------------------------------------------------- state
  function defaults() {
    return {
      v: STATE_VERSION, found: {}, fav: {}, notes: {}, custom: [],
      hidden: CATS.filter((c) => c.defaultHidden).map((c) => c.id),
      collapsed: [], hideFound: false, onlyFav: false, labels: true, view: null,
    };
  }
  function loadState() {
    let s;
    try { s = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (e) { s = null; }
    if (!s) return defaults();
    const oldVersion = s.v || 1;
    s = Object.assign(defaults(), s);
    if (oldVersion < STATE_VERSION) {
      // v1 pins used short category ids; move them to the "My pins" ids
      for (const p of s.custom) p.c = window.CATEGORY_RENAMES[p.c] || (CAT[p.c] ? p.c : FALLBACK_CAT);
      s.v = STATE_VERSION;
    }
    for (const p of s.custom) if (!CAT[p.c]) p.c = FALLBACK_CAT;
    return s;
  }
  const state = loadState();
  let hidden = new Set(state.hidden);
  let collapsed = new Set(state.collapsed);
  let selected = null; // item shown in the detail sheet
  let saveTimer = null;
  function save(now) {
    state.hidden = [...hidden];
    state.collapsed = [...collapsed];
    clearTimeout(saveTimer);
    const write = () => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
      catch (e) { toast("Couldn't save: storage is full"); }
    };
    if (now) write(); else saveTimer = setTimeout(write, 250);
  }
  save(true);

  // ---------------------------------------------------------------- map
  // Game units -> tile pixels. At zoom z: px = (x + 16384) * 2^(z-5), py = (16384 - y) * 2^(z-5)
  const CRS = L.extend({}, L.CRS.Simple, {
    transformation: new L.Transformation(1 / 32, 512, -1 / 32, 512),
  });
  const MAP_BOUNDS = L.latLngBounds([[-10240, -12032], [12032, 5120]]); // [y, x]

  const map = L.map("map", {
    crs: CRS, minZoom: -1, maxZoom: 9, zoomSnap: 0.25, zoomDelta: 1, wheelPxPerZoomLevel: 90,
    maxBounds: MAP_BOUNDS.pad(0.15), maxBoundsViscosity: 0.8, tapTolerance: 18,
  });
  map.zoomControl.setPosition("bottomleft");
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution(
    'Tiles: <a href="https://map.gtadb.org" target="_blank" rel="noopener">gtadb.org</a> · ' +
    'Locations: <a href="https://github.com/fbritoferreira/gta6" target="_blank" rel="noopener">Open GTA 6 Map</a> (CC BY 4.0)');

  L.tileLayer("tiles/{z}/{z},{y},{x}.jpg", {
    minNativeZoom: 0, maxNativeZoom: 6, minZoom: -1, maxZoom: 9, tileSize: 256,
    bounds: MAP_BOUNDS, noWrap: true, keepBuffer: 3,
    errorTileUrl: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
  }).addTo(map);

  if (state.view) map.setView([state.view[0], state.view[1]], state.view[2]);
  else map.fitBounds(L.latLngBounds([[-8400, -10700], [9400, 3800]]));

  const canvas = L.canvas({ padding: 0.3, tolerance: 8 });
  const selLayer = L.layerGroup().addTo(map); // selection ring + search areas

  function updateZoomClass() {
    const z = map.getZoom(), cl = map.getContainer().classList;
    cl.toggle("zoom-mid", z < 5);
    cl.toggle("zoom-hi", z >= 5.75);
  }
  map.getContainer().classList.toggle("show-labels", !!state.labels);
  updateZoomClass();
  map.on("zoomend", () => { updateZoomClass(); resizeDots(); });
  map.on("moveend", () => {
    const c = map.getCenter();
    state.view = [Math.round(c.lat), Math.round(c.lng), map.getZoom()];
    save();
    renderView();
  });

  // ---------------------------------------------------------------- items
  let allItems = [];
  const byId = new Map();
  function rebuildItems() {
    const mine = state.custom.map((p) => Object.assign({ mine: true, t: "My pin" }, p));
    allItems = locations.concat(landmarks, mine);
    byId.clear();
    for (const it of allItems) byId.set(it.id, it);
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const shortName = (n) => (n.startsWith("Unnamed") ? n : n.split(",")[0]);

  const dotCache = new Map(), pinCache = new Map();
  const shown = new Set();

  function dotRadius(it) {
    const z = map.getZoom(), lm = catOf(it).dots;
    return (z < 1 ? 2.6 : z < 2.5 ? 3.4 : 4.4) * (lm ? 0.8 : 1);
  }
  function styleDot(m, it) {
    const f = !!state.found[it.id], fav = !!state.fav[it.id];
    m.setStyle({
      fillColor: fav ? "#f1c40f" : catOf(it).color,
      color: fav ? "#fff" : "#10121c",
      opacity: f ? 0.35 : 0.9, fillOpacity: f ? 0.3 : 0.95, weight: fav ? 1.5 : 1,
    });
  }
  function dotFor(it) {
    let m = dotCache.get(it.id);
    if (!m) {
      m = L.circleMarker([it.y, it.x], { renderer: canvas, radius: dotRadius(it), bubblingMouseEvents: false });
      styleDot(m, it);
      m.on("click", (e) => { L.DomEvent.stop(e); openSheet(it); });
      dotCache.set(it.id, m);
    }
    return m;
  }
  function pinClass(it) {
    return "pin" + (state.found[it.id] ? " found" : "") + (state.fav[it.id] ? " fav" : "") + (it.mine ? " mine" : "");
  }
  function pinIcon(it) {
    const cat = catOf(it);
    return L.divIcon({
      className: "pin-wrap", iconSize: [30, 30], iconAnchor: [15, 15],
      html: `<div class="${pinClass(it)}" style="--c:${cat.color}">${cat.icon}<b class="lbl">${esc(shortName(it.n))}</b></div>`,
    });
  }
  function pinFor(it) {
    let m = pinCache.get(it.id);
    if (!m) {
      m = L.marker([it.y, it.x], { icon: pinIcon(it), keyboard: false, riseOnHover: true });
      m.on("click", (e) => { L.DomEvent.stop(e); openSheet(it); });
      pinCache.set(it.id, m);
    }
    return m;
  }
  function dropMarkers(id) {
    for (const cache of [dotCache, pinCache]) {
      const m = cache.get(id);
      if (m) { if (shown.has(m)) { map.removeLayer(m); shown.delete(m); } cache.delete(id); }
    }
  }
  function restyle(it) {
    const d = dotCache.get(it.id);
    if (d) styleDot(d, it);
    const p = pinCache.get(it.id);
    if (p) p.setIcon(pinIcon(it));
  }
  function resizeDots() {
    for (const m of shown) if (m instanceof L.CircleMarker) m.setRadius(dotRadius(m._item));
  }

  function isVisible(it) {
    if (hidden.has(it.c)) return false;
    if (state.hideFound && state.found[it.id]) return false;
    if (state.onlyFav && !state.fav[it.id]) return false;
    return true;
  }
  let visible = [];
  function refresh() {
    visible = allItems.filter(isVisible);
    renderView();
    renderPanel();
  }
  // Show only what is on screen: dots when zoomed out, pins when zoomed in.
  function renderView() {
    const z = map.getZoom(), dom = z >= DOM_ZOOM;
    const b = map.getBounds().pad(dom ? 0.3 : 0.15);
    const want = new Set();
    for (const it of visible) {
      if (!b.contains([it.y, it.x])) continue;
      const m = !dom || catOf(it).dots ? dotFor(it) : pinFor(it);
      m._item = it;
      want.add(m);
    }
    for (const m of shown) if (!want.has(m)) { map.removeLayer(m); shown.delete(m); }
    for (const m of want) if (!shown.has(m)) {
      if (m instanceof L.CircleMarker) m.setRadius(dotRadius(m._item));
      map.addLayer(m); shown.add(m);
    }
  }

  // ---------------------------------------------------------------- panel
  const panel = $("#panel"), scrim = $("#scrim");
  function openPanel() { panel.classList.add("open"); renderPanel(); panel.setAttribute("aria-hidden", "false"); scrim.hidden = false; refreshOfflineStatus(); }
  function closePanel() { panel.classList.remove("open"); panel.setAttribute("aria-hidden", "true"); scrim.hidden = true; }
  $("#btnMenu").onclick = openPanel;
  $("#btnClose").onclick = closePanel;
  scrim.onclick = closePanel;

  const fmt = (n) => n.toLocaleString();
  function renderPanel() {
    if (!panel.classList.contains("open")) return; // rendered when opened
    const counts = {};
    let found = 0, fav = 0, compTotal = 0, compFound = 0;
    for (const it of allItems) {
      const c = (counts[it.c] = counts[it.c] || { total: 0, found: 0 });
      const f = !!state.found[it.id];
      c.total++;
      if (f) { c.found++; found++; }
      if (state.fav[it.id]) fav++;
      if (CAT[it.c] && CAT[it.c].completion) { compTotal++; if (f) compFound++; }
    }
    $("#statFound").textContent = fmt(found);
    $("#statFav").textContent = fmt(fav);
    $("#statComp").textContent = compTotal ? (100 * compFound / compTotal).toFixed(compFound ? 1 : 0) + "%" : "–";
    $("#statCompSub").textContent = `100%: ${fmt(compFound)}/${fmt(compTotal)}`;
    $("#optHideFound").checked = !!state.hideFound;
    $("#optOnlyFav").checked = !!state.onlyFav;
    $("#optLabels").checked = !!state.labels;

    $("#cats").innerHTML = GROUPS.map((g) => {
      const cats = CATS.filter((c) => c.group === g);
      if (!cats.length) return "";
      let gt = 0, gf = 0;
      const rows = cats.map((c) => {
        const n = counts[c.id] || { total: 0, found: 0 };
        gt += n.total; gf += n.found;
        return `<div class="cat${hidden.has(c.id) ? " off" : ""}" data-cat="${c.id}">
          <div class="pin" style="--c:${c.color}">${c.dots ? "" : c.icon}</div>
          <span class="cat-name">${esc(c.name)}${c.completion ? ' <i class="tag100">100%</i>' : ""}</span>
          <span class="cat-count">${n.found ? fmt(n.found) + "/" : ""}${fmt(n.total)}</span>
          <button class="only" data-only="${c.id}">Only</button></div>`;
      }).join("");
      const allOff = cats.every((c) => hidden.has(c.id));
      return `<div class="group${collapsed.has(g) ? " collapsed" : ""}">
        <div class="group-head"><button class="group-title" data-collapse="${esc(g)}"><span class="chev">▾</span>${esc(g)}
          <span class="group-count">${gf ? fmt(gf) + "/" : ""}${fmt(gt)}</span></button>
          <button class="group-toggle" data-group="${esc(g)}">${allOff ? "show" : "hide"}</button></div>
        <div class="group-body">${rows}</div></div>`;
    }).join("");
  }

  $("#cats").addEventListener("click", (e) => {
    const only = e.target.closest("[data-only]");
    const grp = e.target.closest("[data-group]");
    const col = e.target.closest("[data-collapse]");
    const row = e.target.closest("[data-cat]");
    if (col) {
      const g = col.dataset.collapse;
      collapsed.has(g) ? collapsed.delete(g) : collapsed.add(g);
      save(); renderPanel(); return;
    }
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
  $("#only100").onclick = () => { hidden = new Set(CATS.filter((c) => !c.completion).map((c) => c.id)); save(); refresh(); toast("Showing only what counts toward 100%"); };
  $("#optHideFound").onchange = (e) => { state.hideFound = e.target.checked; save(); refresh(); };
  $("#optOnlyFav").onchange = (e) => { state.onlyFav = e.target.checked; save(); refresh(); };
  $("#optLabels").onchange = (e) => {
    state.labels = e.target.checked; save();
    map.getContainer().classList.toggle("show-labels", state.labels);
  };

  // ---------------------------------------------------------------- detail sheet
  const sheet = $("#sheet");
  function drawSelection(it) {
    selLayer.clearLayers();
    if (!it) return;
    for (const [x, y, r] of it.a || []) {
      L.circle([y, x], { radius: r, color: catOf(it).color, weight: 2, fillOpacity: 0.15, interactive: false }).addTo(selLayer);
    }
    L.circleMarker([it.y, it.x], { radius: 17, color: "#2fc8dc", weight: 3, fill: false, interactive: false }).addTo(selLayer);
  }
  function openSheet(it) {
    selected = it;
    drawSelection(it);
    const cat = catOf(it);
    const icon = $("#sIcon");
    icon.style.setProperty("--c", cat.color);
    icon.textContent = cat.dots ? "📍" : cat.icon;
    $("#sTitle").textContent = it.n;
    $("#sSub").textContent = it.t && it.t !== cat.name ? `${it.t} · ${cat.name}` : cat.name;
    $("#sBadges").innerHTML =
      (cat.completion ? '<span class="badge b100">Counts toward 100%</span>' : "") +
      (it.e === "ultimate" ? '<span class="badge bult">Ultimate Edition</span>' : "") +
      `<span class="badge">X ${Math.round(it.x)}, Y ${Math.round(it.y)}</span>`;
    $("#sDesc").textContent = it.d || "";
    $("#sDesc").hidden = !it.d;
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
    selected = null;
    drawSelection(null);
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
    if ((key === "found" && state.hideFound) || (key === "fav" && state.onlyFav)) refresh(); else renderPanel();
  }
  $("#sFound").onclick = () => toggleFlag("found");
  $("#sFav").onclick = () => toggleFlag("fav");
  // jump to the closest item of the same category not yet found
  $("#sNext").onclick = () => {
    if (!selected) return;
    const from = selected;
    let best = null, bd = Infinity;
    for (const it of allItems) {
      if (it.c !== from.c || it.id === from.id || state.found[it.id]) continue;
      const d = (it.x - from.x) ** 2 + (it.y - from.y) ** 2;
      if (d < bd) { bd = d; best = it; }
    }
    if (best) focusItem(best); else toast("Nothing left to find in this category 🎉");
  };
  $("#sNote").addEventListener("input", (e) => {
    if (!selected) return;
    if (e.target.value.trim()) state.notes[selected.id] = e.target.value; else delete state.notes[selected.id];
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
    dropMarkers(id);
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
      dropMarkers(it.id);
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
    const cb = placeCb, ll = map.getCenter();
    endPlace();
    if (cb) cb(ll);
  };
  $("#btnAdd").onclick = () => {
    closeSheet();
    startPlace("Move the map so the cross is on the spot. Tip: long-press the map to drop a pin right away.", (ll) => openEditor(null, ll));
  };

  // long-press on the map (touch); right-click on desktop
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
  $("#eCat").innerHTML = ["My pins"].concat(GROUPS.filter((g) => g !== "My pins")).map((g) => {
    const opts = CATS.filter((c) => c.group === g && !c.dots)
      .map((c) => `<option value="${c.id}">${c.icon} ${esc(c.name)}</option>`).join("");
    return opts ? `<optgroup label="${esc(g)}">${opts}</optgroup>` : "";
  }).join("");
  let lastCat = "my-collectible";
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
      dropMarkers(id);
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
  let searchTimer;
  input.addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 120); });
  function runSearch() {
    const q = norm(input.value.trim());
    if (!q) { hideResults(); return; }
    const words = q.split(/\s+/);
    const out = [];
    for (const it of allItems) {
      const cat = catOf(it);
      const hay = it._hay || (it._hay = norm(`${it.n} ${it.t || ""} ${cat.name}`));
      const note = state.notes[it.id] ? norm(state.notes[it.id]) : "";
      let score;
      if (words.every((w) => hay.includes(w) || note.includes(w))) score = 0;
      else if (it.d && words.every((w) => (it._dh || (it._dh = norm(it.d))).includes(w))) score = 3;
      else continue;
      score += (it.mine ? 0 : cat.dots ? 2 : 1) + (norm(it.n).startsWith(words[0]) ? 0 : 0.5);
      out.push([score, it]);
    }
    out.sort((a, b) => a[0] - b[0]);
    results.innerHTML = out.length
      ? out.slice(0, 50).map(([, it]) => {
          const cat = catOf(it);
          return `<li data-id="${esc(it.id)}"><div class="pin sm" style="--c:${cat.color}">${cat.dots ? "" : cat.icon}</div>
            <div style="min-width:0"><div class="r-name">${esc(it.n)}</div><div class="r-sub">${esc(cat.name)}${state.found[it.id] ? " · ✓ found" : ""}</div></div></li>`;
        }).join("") + (out.length > 50 ? `<li class="empty">${fmt(out.length - 50)} more… keep typing</li>` : "")
      : `<li class="empty">No matches</li>`;
    results.hidden = false;
  }
  input.addEventListener("focus", () => { if (input.value.trim()) results.hidden = false; });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { const li = results.querySelector("li[data-id]"); if (li) li.click(); }
    if (e.key === "Escape") { hideResults(); input.blur(); }
  });
  results.addEventListener("click", (e) => {
    const li = e.target.closest("li[data-id]");
    if (!li) return;
    hideResults(); input.blur();
    focusItem(byId.get(li.dataset.id));
  });

  function focusItem(it) {
    map.flyTo([it.y, it.x], Math.max(map.getZoom(), 5), { duration: 0.6 });
    openSheet(it);
  }

  // ---------------------------------------------------------------- backup
  $("#btnExport").onclick = async () => {
    const data = {
      app: "leonida-pocket-map", version: STATE_VERSION, exported: new Date().toISOString(),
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
        if (!p || !p.id || have.has(p.id) || !isFinite(p.x) || !isFinite(p.y)) continue;
        let c = p.c;
        if ((d.version || 1) < 2) c = window.CATEGORY_RENAMES[c] || c;
        state.custom.push({ id: String(p.id), n: String(p.n || "Pin"), x: +p.x, y: +p.y, c: CAT[c] ? c : FALLBACK_CAT });
      }
      save(true); rebuildItems();
      for (const it of allItems) restyle(it);
      refresh();
      toast("Backup imported (merged with what was here)");
    } catch (err) { toast("That file isn't a Leonida map backup"); }
  };
  $("#btnReset").onclick = (e) => armed(e.currentTarget, "Tap again: erase found, favorites, notes & pins", () => {
    for (const p of state.custom) dropMarkers(p.id);
    state.found = {}; state.fav = {}; state.notes = {}; state.custom = [];
    save(true); closeSheet(); rebuildItems();
    for (const it of allItems) restyle(it);
    refresh();
    toast("Progress reset");
  });

  // ---------------------------------------------------------------- offline tiles
  let manifest = null, dlAbort = false, downloading = false;
  async function getManifest() {
    if (!manifest) manifest = await getJSON("tiles/manifest.json");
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
      el.textContent = "Offline saving needs the app to be opened over HTTPS (or localhost).";
      $("#dlBasic").disabled = $("#dlFull").disabled = true;
      return;
    }
    try {
      await getManifest();
      const basic = tileUrls(5), full = tileUrls(6);
      $("#dlBasic").textContent = `Download street detail (${mb(basic.bytes)})`;
      $("#dlFull").textContent = `Download full detail (${mb(full.bytes)})`;
      if (downloading) return;
      const n = (await (await caches.open(TILE_CACHE)).keys()).length;
      el.textContent = `${fmt(n)} of ${fmt(full.urls.length)} map tiles saved on this device.`;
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
        el.textContent = `Saving map… ${fmt(done)} / ${fmt(total)}` + (failed ? ` (${failed} failed)` : "");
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

  rebuildItems();
  refresh();
  document.body.classList.add("ready");
})();
