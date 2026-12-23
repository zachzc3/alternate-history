/* Alternate History site: the "world" features of a scenario.
 * Everything here is driven by scenarios/<slug>/world.json (see templates/world-template.md):
 *   map        -> year slider map, alternate vs. real borders, split view
 *   compare    -> real vs. alternate timeline, side by side
 *   butterfly  -> chain of knock-on effects from the point of divergence
 *   artifacts  -> newspaper front pages, flags and lists of alternate leaders/winners
 *   script     -> hook/outro for the narrated video script (the rest is generated)
 * Helpers (esc, inline, getText...) come from app.js.
 */
'use strict';

const WORLD = { json: new Map(), geo: new Map() };
const PALETTE = ['#c9a66b', '#8fb573', '#d68a6b', '#7fa6c9', '#b58fc2', '#c2b25a', '#6fb3a8', '#d07a8c', '#9a9f6a', '#c48a4a', '#7a8fd0', '#a3c46e', '#c98fa0', '#8ab0a0', '#b8a07a', '#9b8fd1'];
const MUTED_FILL = '#2b3447';

function loadWorld(slug) {
  if (!WORLD.json.has(slug)) {
    WORLD.json.set(slug, fetch(`scenarios/${slug}/world.json`).then(r => r.ok ? r.json() : null).catch(() => null));
  }
  return WORLD.json.get(slug);
}
function loadGeo(path) {
  if (!WORLD.geo.has(path)) {
    WORLD.geo.set(path, fetch(path).then(r => {
      if (!r.ok) throw new Error(`Couldn't load ${path} (HTTP ${r.status})`);
      return r.json();
    }).catch(e => { WORLD.geo.delete(path); throw e; }));
  }
  return WORLD.geo.get(path);
}
const scenPath = (slug, p) => (/^(data|scenarios)\//.test(p) ? p : `scenarios/${slug}/${p}`);
const yearLabel = t => t < 0 ? `${-t} BC` : (t < 1000 ? `AD ${t}` : String(t));
function hashColor(s) {
  let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function timesOf(m) {
  if (m.times) return m.times.slice();
  const out = [], step = m.step || 1;
  for (let t = m.start; t <= m.end; t += step) out.push(t);
  return out;
}
const tLabel = (m, t) => (m.labels && m.labels[t]) || yearLabel(t);

/* ---------- Geometry helpers (planar, in degrees; fine for labels) ---------- */
function ringArea(r) { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2); }
function ringCentroid(r) {
  let a = 0, x = 0, y = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += f; x += (r[j][0] + r[i][0]) * f; y += (r[j][1] + r[i][1]) * f;
  }
  if (!a) return r[0];
  return [x / (3 * a), y / (3 * a)];
}
function inRing(pt, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if (((r[i][1] > pt[1]) !== (r[j][1] > pt[1])) && (pt[0] < (r[j][0] - r[i][0]) * (pt[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0])) c = !c;
  }
  return c;
}
function inFeature(pt, f) {
  const g = f.geometry; if (!g || !pt) return false;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.some(p => inRing(pt, p[0]) && !p.slice(1).some(h => inRing(pt, h)));
}
function featureShape(f) {
  const g = f.geometry; if (!g) return { area: 0 };
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  let area = 0, best = null, bestA = -1;
  for (const p of polys) {
    const a = ringArea(p[0]); area += a;
    if (a > bestA) { bestA = a; best = p[0]; }
  }
  return { area, bigA: bestA, center: best ? ringCentroid(best) : null };
}

/* ---------- Threads: branches off the alternate timeline ---------- */
// world.json "threads": { "main": {title, summary, outcome}, "list": [{ id, from ("main" or another thread's id), year,
//   title, question, summary, beats: [{t, title, text}], outcome, changes, events, tallies, colors, keepParent }] }
// A thread keeps everything its parent did before `year`, then follows its own changes and events.
function threadById(w, id) { return ((w.threads && w.threads.list) || []).find(t => t.id === id) || null; }
function threadMap(w, id) {
  const th = id ? threadById(w, id) : null;
  if (!th) return w.map;
  const parent = threadMap(w, th.from && th.from !== 'main' ? th.from : null);
  const m = { ...parent };
  const isAlt = c => (c.view || 'alt') === 'alt';
  // keepParent: the thread adds to its parent's story instead of replacing everything after the split
  const keep = t => th.keepParent || t < th.year;
  m.changes = [...(parent.changes || []).filter(c => !isAlt(c) || keep(c.t)), ...(th.changes || [])];
  m.events = [...(parent.events || []).filter(e => keep(e.t)), ...(th.events || [])];
  if (parent.tallies || th.tallies) {
    m.tallies = {};
    for (const [t, v] of Object.entries(parent.tallies || {})) m.tallies[t] = keep(+t) ? v : { real: v.real };
    for (const [t, v] of Object.entries(th.tallies || {})) m.tallies[t] = { ...(m.tallies[t] || {}), alt: v };
  }
  if (th.colors) m.colors = { ...parent.colors, ...th.colors };
  return m;
}
function renderThreads(el, slug, w, s) {
  const T = w.threads, list = T.list || [], main = T.main || {};
  const pick = (location.hash.split('/@threads/')[1] || '').split('/')[0];
  const node = (t, depth) => {
    const parent = t.from && t.from !== 'main' ? threadById(w, t.from) : null;
    return `<div class="th-node" id="th-${esc(t.id)}" style="--d:${depth}">
      <div class="th-fork"><span class="th-dot"></span><span class="th-when">${esc(yearLabel(t.year))}</span><span class="th-from">splits from ${esc(parent ? parent.title : main.title || 'the main thread')}</span></div>
      <div class="th-card ${pick === t.id ? 'picked' : ''}">
        <h3>${esc(t.title)}</h3>
        ${t.question ? `<p class="th-q">${inline(t.question)}</p>` : ''}
        ${t.summary ? `<p>${inline(t.summary)}</p>` : ''}
        ${(t.beats || []).length ? `<ol class="th-beats">${t.beats.map(b => `<li><b>${esc(yearLabel(b.t))}</b><span><strong>${esc(b.title)}</strong>${b.text ? ` ${inline(b.text)}` : ''}</span></li>`).join('')}</ol>` : ''}
        ${t.outcome ? `<div class="th-out"><span class="eyebrow">Where this thread ends up</span>${inline(t.outcome)}</div>` : ''}
        ${w.map ? `<a class="btn ghost small" href="#/s/${slug}/@map/${t.id}">🗺 Watch this thread on the map</a>` : ''}
      </div></div>${list.filter(k => k.from === t.id).sort((x, y) => x.year - y.year).map(k => node(k, depth + 1)).join('')}`;
  };
  const mainEv = ((w.map && w.map.events) || []).slice(0, 6);
  el.innerHTML = `<div class="th-wrap">
    <p class="th-intro">Every alternate timeline can split again. The main thread is the story on the other tabs. Each thread below changes one more thing and follows where it leads, with its own map.</p>
    <div class="th-tree">
      <div class="th-node main" id="th-main" style="--d:0">
        <div class="th-fork"><span class="th-dot"></span><span class="th-when">${esc(yearLabel(s.podYear))}</span><span class="th-from">splits from our history</span></div>
        <div class="th-card main ${pick ? '' : 'picked'}">
          <span class="eyebrow">Main thread</span>
          <h3>${esc(main.title || s.title)}</h3>
          ${main.summary ? `<p>${inline(main.summary)}</p>` : ''}
          ${mainEv.length ? `<ol class="th-beats">${mainEv.map(e => `<li><b>${esc(tLabel(w.map, e.t))}</b><span><strong>${esc(e.title)}</strong></span></li>`).join('')}</ol>` : ''}
          ${main.outcome ? `<div class="th-out"><span class="eyebrow">Where this thread ends up</span>${inline(main.outcome)}</div>` : ''}
          ${w.map ? `<a class="btn ghost small" href="#/s/${slug}/@map">🗺 Watch the main thread</a>` : ''}
        </div></div>
      ${list.filter(t => !t.from || t.from === 'main').sort((x, y) => x.year - y.year).map(t => node(t, 1)).join('')}
    </div></div>`;
  if (pick) { const n = el.querySelector('#th-' + CSS.escape(pick)); if (n) setTimeout(() => n.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); }
}

/* ---------- Year slider map ---------- */
async function renderWorldMap(el, slug, w, threadId) {
  const th = threadId ? threadById(w, threadId) : null;
  const m = th ? threadMap(w, th.id) : w.map;
  const times = timesOf(m);
  const changes = (m.changes || []).slice().sort((a, b) => a.t - b.t);
  const regionsPath = m.regions ? scenPath(slug, m.regions) : null;
  const merge = m.merge || {}, colors = m.colors || {};
  const muted = m.baseStyle === 'muted';
  const ui = { i: Math.max(0, times.indexOf(m.startAt ?? times[0])), view: 'alt', timer: null };

  el.innerHTML = `
    <div class="wm">
      <div class="wm-top">
        <div><div class="eyebrow">${esc(m.title || 'The map')}</div><div class="wm-year" id="wmYear"></div></div>
        <div class="seg" id="wmView"><button data-v="alt" class="active">Alternate</button><button data-v="real">Real history</button><button data-v="split">Split</button></div>
      </div>
      ${window.SITE_BETA && w.threads && (w.threads.list || []).length ? `<div class="wm-threads"><span class="eyebrow">Thread</span>
        <a href="#/s/${slug}/@map" class="${th ? '' : 'active'}">Main</a>${w.threads.list.map(t => `<a href="#/s/${slug}/@map/${t.id}" class="${th && th.id === t.id ? 'active' : ''}">${esc(t.title)}</a>`).join('')}
        <a class="wm-threads-all" href="#/s/${slug}/@threads">About threads</a></div>
        ${th ? `<div class="wm-thread-note">Following <b>${esc(th.title)}</b>: the timeline splits again in ${esc(yearLabel(th.year))}. ${inline(th.question || '')}</div>` : ''}` : ''}
      <div class="wm-maps" id="wmMaps">
        <div class="wm-pane" data-v="alt"><span class="wm-tag alt">Alternate timeline</span><div class="wm-map" id="wmA"></div><div class="wm-loading" id="wmLoading">Loading the map…</div></div>
        <div class="wm-pane" data-v="real" hidden><span class="wm-tag real">Our timeline</span><div class="wm-map" id="wmB"></div></div>
      </div>
      <div class="wm-ctrl">
        <button class="wm-play" id="wmPlay" aria-label="Play">▶</button>
        <button class="wm-step" id="wmPrev" aria-label="Previous">‹</button>
        <div class="wm-slider"><input type="range" id="wmRange" min="0" max="${times.length - 1}" step="1" value="${ui.i}" aria-label="Year">
          <div class="wm-ticks" id="wmTicks"></div></div>
        <button class="wm-step" id="wmNext" aria-label="Next">›</button>
      </div>
      <div class="wm-legend" id="wmLegend"></div>
      <div class="wm-now" id="wmNow"></div>
      <details class="wm-all"><summary>All map events</summary><ol id="wmList"></ol></details>
      <p class="wm-credit">Real borders: <a href="https://github.com/aourednik/historical-basemaps" target="_blank" rel="noopener">historical-basemaps</a> (approximate, GPL-3.0).${m.note ? ' ' + inline(m.note) : ''}</p>
    </div>`;
  if (!window.L) { el.querySelector('#wmMaps').innerHTML = '<div class="empty">The map library failed to load.</div>'; return; }

  const [regionsGeo] = await Promise.all([regionsPath ? loadGeo(regionsPath) : null]);
  const regionName = {};
  (regionsGeo ? regionsGeo.features : []).forEach(f => { regionName[f.properties.id] = f.properties.name || f.properties.id; });

  const ownerOfBase = f => {
    const p = f.properties || {};
    const s = (p.s || p.SUBJECTO || '').trim(), n = (p.n || p.NAME || '').trim();
    return merge[s] || merge[n] || s || n || '';
  };
  const colorOf = o => colors[o] || hashColor(o);
  const regionOwners = (t, view) => {
    const own = {};
    for (const c of changes) {
      const v = c.view || 'alt';
      if (!(v === 'both' || v === view)) continue;
      if (c.t > t || (c.until != null && t >= c.until)) continue;
      for (const r of [].concat(c.region || [], c.regions || [])) own[r] = c.owner === 'real' ? null : c.owner;
    }
    return own;
  };
  const baseFor = t => {
    let b = m.bases[0];
    for (const x of m.bases) if (x.from <= t) b = x;
    return b;
  };

  function makeMap(id) {
    const map = L.map(id, { zoomSnap: 0.25, scrollWheelZoom: false, attributionControl: false, worldCopyJump: false, preferCanvas: true, minZoom: 1 })
      .setView(m.view.center, m.view.zoom);
    map.createPane('labels'); map.getPane('labels').style.zIndex = 650; map.getPane('labels').style.pointerEvents = 'none';
    return { map, baseFile: null, base: null, baseShapes: [], regions: null, labels: L.layerGroup([], { pane: 'labels' }).addTo(map), pins: L.layerGroup().addTo(map) };
  }

  async function paint(inst, t, view) {
    const b = baseFor(t);
    if (inst.baseFile !== b.file) {
      const geo = await loadGeo(b.file);
      if (inst.base) inst.base.remove();
      inst.baseFile = b.file;
      inst.base = L.geoJSON(geo, {
        style: f => muted
          ? { fillColor: MUTED_FILL, fillOpacity: 1, color: '#11182a', weight: 0.6 }
          : { fillColor: colorOf(ownerOfBase(f)), fillOpacity: 0.92, color: '#121826', weight: 0.6 },
        onEachFeature: (f, layer) => layer.bindTooltip(esc(ownerOfBase(f) || 'Unclaimed'), { sticky: true, className: 'wm-tip' }),
      }).addTo(inst.map);
      inst.base.bringToBack();
      inst.baseShapes = geo.features.map(f => ({ owner: ownerOfBase(f), ...featureShape(f) }));
    }
    if (regionsGeo && !inst.regions) {
      inst.regions = L.geoJSON(regionsGeo, { style: { fillOpacity: 0, opacity: 0 } }).addTo(inst.map);
      inst.regions.eachLayer(l => { l.feature._shape = featureShape(l.feature); });
    }
    const own = regionOwners(t, view);
    // Base pieces hidden under a recolored region don't get a label
    const covered = [];
    if (inst.regions) inst.regions.eachLayer(l => { if (own[l.feature.properties.id]) covered.push(l.feature); });
    const shapes = muted ? [] : inst.baseShapes.filter(s => !covered.some(f => inFeature(s.center, f)));
    if (inst.regions) {
      inst.regions.eachLayer(l => {
        const o = own[l.feature.properties.id];
        l.unbindTooltip();
        if (o) {
          l.setStyle({ fillColor: colorOf(o), fillOpacity: 0.95, color: m.regionBorder || '#121826', opacity: 1, weight: m.mode === 'states' ? 0.8 : 1.2 });
          l.bindTooltip(`<b>${esc(l.feature.properties.name)}</b><br>${esc(o)}`, { sticky: true, className: 'wm-tip' });
          shapes.push({ owner: m.labelBy === 'region' ? l.feature.properties.name : o, ...l.feature._shape, region: true });
        } else l.setStyle({ fillOpacity: 0, opacity: 0 });
      });
    }
    // Labels: one per owner, on its largest piece
    inst.labels.clearLayers();
    if (m.mode !== 'states') {
      const best = {};
      for (const s of shapes) {
        if (!s.center || !s.owner) continue;
        const cur = best[s.owner];
        if (!cur || s.bigA > cur.bigA) best[s.owner] = { ...s, total: (cur ? cur.total : 0) + s.area };
        else cur.total += s.area;
      }
      const min = m.labelMin ?? 24;
      for (const [o, s] of Object.entries(best)) {
        if (!(s.region ? s.bigA > 1.5 : s.bigA >= min)) continue;
        const size = Math.max(10, Math.min(19, 7 + Math.sqrt(s.total) / 2.2));
        L.marker([s.center[1], s.center[0]], {
          pane: 'labels', interactive: false,
          icon: L.divIcon({ className: 'wm-label', html: `<span style="font-size:${size.toFixed(0)}px">${esc(o)}</span>`, iconSize: null }),
        }).addTo(inst.labels);
      }
    }
    // Pins for this step's events
    inst.pins.clearLayers();
    const evs = (view === 'real' ? m.realEvents || [] : m.events || []).filter(e => e.t === t && e.at);
    for (const e of evs) {
      L.marker(e.at, { icon: L.divIcon({ className: 'wm-pin', html: '<i></i>', iconSize: [18, 18] }) })
        .bindTooltip(`<b>${esc(e.title)}</b>`, { direction: 'top', offset: [0, -8], className: 'wm-tip' }).addTo(inst.pins);
    }
    return own;
  }

  const A = makeMap('wmA');
  let B = null;
  const paneB = el.querySelector('.wm-pane[data-v="real"]');
  let syncing = false;
  const sync = (from, to) => from.on('move', () => {
    if (syncing || !to) return; syncing = true; to.setView(from.getCenter(), from.getZoom(), { animate: false }); syncing = false;
  });

  const $year = el.querySelector('#wmYear'), $range = el.querySelector('#wmRange'), $legend = el.querySelector('#wmLegend'),
    $now = el.querySelector('#wmNow'), $list = el.querySelector('#wmList');

  // Ticks for steps with events or changes
  const evTimes = new Set([...(m.events || []), ...(m.realEvents || [])].map(e => e.t));
  el.querySelector('#wmTicks').innerHTML = times.map((t, i) => {
    const pos = times.length > 1 ? 100 * i / (times.length - 1) : 50;
    const major = i === 0 || i === times.length - 1 || (m.tickEvery ? (times.indexOf(t) % m.tickEvery === 0) : false);
    return `${evTimes.has(t) ? `<i class="ev" style="left:${pos}%"></i>` : ''}${major ? `<span style="left:${pos}%">${esc(tLabel(m, t))}</span>` : ''}`;
  }).join('');
  $list.innerHTML = (m.events || []).map(e => `<li><button data-t="${e.t}"><b>${esc(tLabel(m, e.t))}</b> ${esc(e.title)}</button></li>`).join('');
  $list.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    go(times.indexOf(+b.dataset.t)); el.querySelector('.wm').scrollIntoView({ behavior: 'smooth' });
  });

  async function update() {
    const t = times[ui.i];
    $range.value = ui.i;
    $year.textContent = tLabel(m, t);
    const views = ui.view === 'split' ? ['alt', 'real'] : [ui.view];
    if (ui.view === 'real') { /* reuse map A for real */ }
    const ownA = await paint(A, t, ui.view === 'real' ? 'real' : 'alt');
    let ownB = null;
    if (ui.view === 'split') ownB = await paint(B, t, 'real');
    // Legend: owners of changed regions in view, plus tallies
    const owners = new Map();
    for (const own of [ownA, ownB].filter(Boolean)) for (const o of Object.values(own)) if (o) owners.set(o, colorOf(o));
    if (m.legend) for (const o of m.legend) if (!owners.has(o)) owners.set(o, colorOf(o));
    const tal = m.tallies && m.tallies[t];
    $legend.innerHTML = [...owners].map(([o, c]) => `<span><i style="background:${c}"></i>${esc(o)}</span>`).join('')
      + (tal ? views.map(v => tal[v] ? `<span class="tally"><b>${v === 'alt' ? 'Alternate' : 'Real'}:</b> ${esc(tal[v])}</span>` : '').join('') : '')
      + `<span class="basenote">Base map: ${esc(baseFor(t).label || '')}</span>`;
    // What happens this step
    const blocks = views.map(v => {
      const evs = (v === 'real' ? m.realEvents || [] : m.events || []).filter(e => e.t === t);
      if (!evs.length) return '';
      return `<div class="wm-ev ${v}">${views.length > 1 || v === 'real' ? `<span class="wm-tag ${v}">${v === 'alt' ? 'Alternate' : 'Our timeline'}</span>` : ''}
        ${evs.map(e => `<h4>${esc(e.title)}</h4>${e.text ? `<p>${inline(e.text)}</p>` : ''}`).join('')}</div>`;
    }).join('');
    $now.innerHTML = blocks || `<p class="muted">Nothing new on the map in ${esc(tLabel(m, t))}. Drag the slider or press play.</p>`;
    $list.querySelectorAll('button').forEach(b => b.classList.toggle('active', +b.dataset.t === t));
  }
  function go(i) { ui.i = Math.max(0, Math.min(times.length - 1, i)); update(); }
  function stop() { clearInterval(ui.timer); ui.timer = null; el.querySelector('#wmPlay').textContent = '▶'; }

  $range.addEventListener('input', () => { stop(); go(+$range.value); });
  el.querySelector('#wmPrev').addEventListener('click', () => { stop(); go(ui.i - 1); });
  el.querySelector('#wmNext').addEventListener('click', () => { stop(); go(ui.i + 1); });
  el.querySelector('#wmPlay').addEventListener('click', e => {
    if (ui.timer) return stop();
    if (ui.i >= times.length - 1) go(0);
    e.currentTarget.textContent = '❚❚';
    ui.timer = setInterval(() => { if (ui.i >= times.length - 1) stop(); else go(ui.i + 1); }, m.speed || 1100);
  });
  el.querySelector('#wmView').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    ui.view = b.dataset.v;
    el.querySelectorAll('#wmView button').forEach(x => x.classList.toggle('active', x === b));
    el.querySelector('#wmMaps').classList.toggle('split', ui.view === 'split');
    paneB.hidden = ui.view !== 'split';
    el.querySelector('.wm-pane[data-v="alt"] .wm-tag').textContent = ui.view === 'real' ? 'Our timeline' : 'Alternate timeline';
    el.querySelector('.wm-pane[data-v="alt"] .wm-tag').className = `wm-tag ${ui.view === 'real' ? 'real' : 'alt'}`;
    if (ui.view === 'split' && !B) { B = makeMap('wmB'); sync(A.map, B.map); sync(B.map, A.map); }
    // Each half of the split view is narrower, so zoom out a little to keep the same area in sight
    const wasSplit = !!ui.split, isSplit = ui.view === 'split';
    if (wasSplit !== isSplit) A.map.setZoom(A.map.getZoom() + (isSplit ? -0.75 : 0.75), { animate: false });
    ui.split = isSplit;
    setTimeout(() => { A.map.invalidateSize(); if (B) { B.map.invalidateSize(); B.map.setView(A.map.getCenter(), A.map.getZoom(), { animate: false }); } }, 30);
    update();
  });
  // Keyboard: arrows step through years when the map area has focus
  el.querySelector('.wm').addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowRight') { stop(); go(ui.i + 1); } else if (e.key === 'ArrowLeft') { stop(); go(ui.i - 1); }
  });
  WORLD.cleanup = () => { stop(); A.map.remove(); if (B) B.map.remove(); };
  setTimeout(() => A.map.invalidateSize(), 60);
  await update();
  const ld = el.querySelector('#wmLoading'); if (ld) ld.remove();
}

/* ---------- Real vs. alternate timeline ---------- */
function renderCompare(el, w) {
  const c = w.compare, rows = c.rows.slice().sort((a, b) => a.t - b.t);
  const lbl = r => r.label || yearLabel(r.t);
  let shown = 'both';
  el.innerHTML = `
    <div class="cmp-top">
      <p class="section-sub">${c.intro ? inline(c.intro) : 'Same history until the point of divergence, then two different worlds.'}</p>
      <div class="seg" id="cmpSeg"><button data-s="both" class="active">Side by side</button><button data-s="real">Our timeline</button><button data-s="alt">Alternate</button></div>
    </div>
    <div class="cmp" id="cmp"></div>`;
  const $c = el.querySelector('#cmp');
  const draw = () => {
    $c.className = `cmp show-${shown}`;
    let podDone = false;
    $c.innerHTML = `<div class="cmp-head"><span></span><span class="real">Our timeline</span><span class="alt">Alternate timeline</span></div>` +
      rows.map(r => {
        let marker = '';
        if (!podDone && c.pod != null && r.t >= c.pod && !r.same) {
          podDone = true;
          marker = `<div class="cmp-pod"><span>⟁ ${esc(c.podLabel || 'Point of divergence')}${c.pod != null ? ` · ${esc(yearLabel(c.pod))}` : ''}</span></div>`;
        }
        if (r.same) return `${marker}<div class="cmp-row same"><div class="cmp-year">${esc(lbl(r))}</div><div class="cmp-both">${inline(r.text || r.real)}</div></div>`;
        return `${marker}<div class="cmp-row"><div class="cmp-year">${esc(lbl(r))}</div>
          <div class="cmp-real">${r.real ? inline(r.real) : '<span class="muted">—</span>'}</div>
          <div class="cmp-alt">${r.alt ? inline(r.alt) : '<span class="muted">—</span>'}</div></div>`;
      }).join('');
  };
  el.querySelector('#cmpSeg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    shown = b.dataset.s; el.querySelectorAll('#cmpSeg button').forEach(x => x.classList.toggle('active', x === b)); draw();
  });
  draw();
}

/* ---------- Butterfly effect chains ---------- */
function renderButterfly(el, w) {
  const nodes = w.butterfly.nodes, byId = Object.fromEntries(nodes.map(n => [n.id, n]));
  const kids = id => nodes.filter(n => (n.parent || null) === id);
  const roots = kids(null);
  const path = id => { const out = []; let n = byId[id]; while (n) { out.unshift(n); n = byId[n.parent]; } return out; };
  const leaves = nodes.filter(n => !kids(n.id).length);
  const tree = list => `<ul>${list.map(n => `<li><button class="bf-node${n.big ? ' big' : ''}" data-id="${esc(n.id)}">
      <span class="bf-yr">${esc(n.label || yearLabel(n.year))}</span><b>${esc(n.title)}</b></button>${kids(n.id).length ? tree(kids(n.id)) : ''}</li>`).join('')}</ul>`;
  el.innerHTML = `
    <p class="section-sub">${w.butterfly.intro ? inline(w.butterfly.intro) : 'Tap any effect to trace it back to the point of divergence.'}</p>
    <div class="bf">
      <div class="bf-tree">${tree(roots)}</div>
      <aside class="bf-detail" id="bfDetail"></aside>
    </div>
    <h3 class="sub-h">Longest chains</h3>
    <div class="bf-chains">${leaves.map(l => path(l.id)).sort((a, b) => b.length - a.length).slice(0, 4).map(p =>
      `<div class="bf-chain">${p.map(n => `<span>${esc(n.title)}</span>`).join('<i>→</i>')}</div>`).join('')}</div>`;
  const $d = el.querySelector('#bfDetail');
  const pick = id => {
    const p = path(id), n = byId[id], ids = new Set(p.map(x => x.id));
    el.querySelectorAll('.bf-node').forEach(b => { b.classList.toggle('on', ids.has(b.dataset.id)); b.classList.toggle('sel', b.dataset.id === id); });
    $d.innerHTML = `<span class="eyebrow">${esc(n.label || yearLabel(n.year))}</span><h3>${esc(n.title)}</h3>${n.text ? `<p>${inline(n.text)}</p>` : ''}
      ${p.length > 1 ? `<div class="bf-because"><span class="eyebrow">How we got here</span><ol>${p.map(x => `<li><b>${esc(x.label || yearLabel(x.year))}</b> ${esc(x.title)}</li>`).join('')}</ol></div>` : ''}
      ${kids(id).length ? `<p class="muted">Leads to: ${kids(id).map(k => esc(k.title)).join(', ')}</p>` : ''}`;
  };
  el.querySelector('.bf-tree').addEventListener('click', e => { const b = e.target.closest('.bf-node'); if (b) pick(b.dataset.id); });
  if (roots[0]) pick(roots[0].id);
}

/* ---------- Artifacts: newspapers, flags, lists ---------- */
function flagSvg(f, w = 300) {
  const h = Math.round(w * (f.ratio || 2 / 3));
  let s = '';
  const bands = f.bands || [], dir = f.dir || 'h';
  if (f.stripes) {
    const [a, b] = f.stripes.colors, n = f.stripes.n;
    for (let i = 0; i < n; i++) s += `<rect x="0" y="${(h * i / n).toFixed(2)}" width="${w}" height="${(h / n + 0.5).toFixed(2)}" fill="${i % 2 ? b : a}"/>`;
  } else if (bands.length) {
    const ws = f.weights || bands.map(() => 1), tot = ws.reduce((x, y) => x + y, 0);
    let o = 0;
    bands.forEach((c, i) => {
      const len = (dir === 'h' ? h : w) * ws[i] / tot;
      s += dir === 'h' ? `<rect x="0" y="${o.toFixed(2)}" width="${w}" height="${(len + 0.5).toFixed(2)}" fill="${c}"/>` : `<rect x="${o.toFixed(2)}" y="0" width="${(len + 0.5).toFixed(2)}" height="${h}" fill="${c}"/>`;
      o += len;
    });
  } else s += `<rect width="${w}" height="${h}" fill="${f.field || '#888'}"/>`;
  if (f.cross) { // Nordic cross
    const t = h * (f.cross.width || 0.18), cx = w * (f.cross.x || 0.36);
    if (f.cross.border) { const tb = t * 1.6; s += `<rect x="${cx - tb / 2}" y="0" width="${tb}" height="${h}" fill="${f.cross.border}"/><rect x="0" y="${h / 2 - tb / 2}" width="${w}" height="${tb}" fill="${f.cross.border}"/>`; }
    s += `<rect x="${cx - t / 2}" y="0" width="${t}" height="${h}" fill="${f.cross.color}"/><rect x="0" y="${h / 2 - t / 2}" width="${w}" height="${t}" fill="${f.cross.color}"/>`;
  }
  if (f.saltire) { const t = h * 0.12; s += `<path d="M0,0L${w},${h}M${w},0L0,${h}" stroke="${f.saltire}" stroke-width="${t}"/>`; }
  if (f.triangle) s += `<path d="M0,0L${w * (f.triangle.depth || 0.4)},${h / 2}L0,${h}Z" fill="${f.triangle.color}"/>`;
  if (f.canton) {
    const cw = w * (f.canton.w || 0.42), ch = h * (f.canton.h || 0.54);
    s += `<rect x="0" y="0" width="${cw}" height="${ch}" fill="${f.canton.color}"/>`;
    if (f.canton.stars) {
      const n = f.canton.stars, cols = Math.ceil(Math.sqrt(n * cw / ch)), rows = Math.ceil(n / cols);
      for (let i = 0; i < n; i++) {
        const cx = cw * ((i % cols) + 0.5) / cols, cy = ch * (Math.floor(i / cols) + 0.5) / rows;
        s += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" font-size="${Math.min(cw / cols, ch / rows) * 0.8}" text-anchor="middle" dominant-baseline="central" fill="${f.canton.starColor || '#fff'}">★</text>`;
      }
    }
    if (f.canton.emblem) s += `<text x="${cw / 2}" y="${ch / 2}" font-size="${ch * 0.6}" text-anchor="middle" dominant-baseline="central" fill="${f.canton.emblemColor || '#fff'}">${esc(f.canton.emblem)}</text>`;
  }
  if (f.disc) s += `<circle cx="${w * (f.disc.x || 0.5)}" cy="${h / 2}" r="${h * (f.disc.r || 0.3)}" fill="${f.disc.color}"/>`;
  if (f.emblem) s += `<text x="${w * (f.emblem.x || 0.5)}" y="${h * (f.emblem.y || 0.5)}" font-size="${h * (f.emblem.size || 0.45)}" text-anchor="middle" dominant-baseline="central" fill="${f.emblem.color || '#fff'}" font-family="Georgia,serif" font-weight="700">${esc(f.emblem.text)}</text>`;
  if (f.ring) s += `<circle cx="${w / 2}" cy="${h / 2}" r="${h * (f.ring.r || 0.3)}" fill="none" stroke="${f.ring.color}" stroke-width="${h * 0.04}"/>`;
  return `<svg class="flag" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(f.name || 'Flag')}">${s}<rect width="${w}" height="${h}" fill="none" stroke="rgba(0,0,0,.25)"/></svg>`;
}
function paperHtml(p) {
  return `<article class="paper">
    <div class="paper-meta"><span>${esc(p.city || '')}</span><span>${esc(p.date || '')}</span><span>${esc(p.price || '')}</span></div>
    <h3 class="masthead">${esc(p.masthead)}</h3>
    <div class="paper-rule"></div>
    <h2 class="headline">${esc(p.headline)}</h2>
    ${p.deck ? `<p class="deck">${esc(p.deck)}</p>` : ''}
    <div class="paper-cols">${(p.columns || []).map(c => `<section>${c.head ? `<h4>${esc(c.head)}</h4>` : ''}<p>${esc(c.text)}</p></section>`).join('')}</div>
  </article>`;
}
function renderArtifacts(el, w) {
  const a = w.artifacts, tabs = [];
  if (a.papers && a.papers.length) tabs.push(['papers', `Newspapers (${a.papers.length})`]);
  if (a.flags && a.flags.length) tabs.push(['flags', `Flags (${a.flags.length})`]);
  if (a.lists && a.lists.length) tabs.push(['lists', a.lists.length > 1 ? `Lists (${a.lists.length})` : esc(a.lists[0].title)]);
  let cur = tabs[0] && tabs[0][0];
  el.innerHTML = `<div class="seg art-seg" id="artSeg">${tabs.map(([k, l]) => `<button data-k="${k}">${l}</button>`).join('')}</div><div id="artBody"></div>`;
  const $b = el.querySelector('#artBody');
  const draw = () => {
    el.querySelectorAll('#artSeg button').forEach(b => b.classList.toggle('active', b.dataset.k === cur));
    if (cur === 'papers') {
      let i = 0;
      const show = () => {
        $b.innerHTML = `<div class="paper-nav">${a.papers.length > 1 ? `<button class="btn ghost" data-d="-1">‹ Earlier</button>` : ''}
          <span class="muted">${i + 1} of ${a.papers.length} · ${esc(a.papers[i].date || '')}</span>
          ${a.papers.length > 1 ? `<button class="btn ghost" data-d="1">Later ›</button>` : ''}</div>${paperHtml(a.papers[i])}`;
        $b.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => { i = (i + +b.dataset.d + a.papers.length) % a.papers.length; show(); }));
      };
      show();
    } else if (cur === 'flags') {
      $b.innerHTML = `<div class="flags">${a.flags.map(f => `<figure class="flag-card">${flagSvg(f)}<figcaption><b>${esc(f.name)}</b>${f.years ? `<span>${esc(f.years)}</span>` : ''}${f.blurb ? `<p>${inline(f.blurb)}</p>` : ''}</figcaption></figure>`).join('')}</div>`;
    } else if (cur === 'lists') {
      $b.innerHTML = a.lists.map(l => `<section class="alt-list"><h3 class="sub-h">${esc(l.title)}</h3>${l.note ? `<p class="section-sub">${inline(l.note)}</p>` : ''}
        <div class="table-wrap"><table><thead><tr>${l.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${l.rows.map(r => `<tr class="${r._real ? 'real-row' : ''}">${l.columns.map((_, i) => `<td>${inline(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`).join('');
    }
  };
  el.querySelector('#artSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { cur = b.dataset.k; draw(); } });
  draw();
}

/* ---------- Script mode ---------- */
function readmeSection(md, name) {
  const m = md.match(new RegExp(`^##\\s+${name}[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|$(?![\\s\\S]))`, 'mi'));
  return m ? m[1].trim() : '';
}
// Pull dated beats out of a markdown timeline: "## 1807" headings with bullets, or "- **1807:** text" lines.
function beatsFromMarkdown(md) {
  const beats = []; let year = null;
  for (const line of md.split('\n')) {
    const h = line.match(/^#{2,4}\s+(.+)/);
    if (h) { const y = firstYear(h[1]); year = y != null ? { t: y, label: stripMd(h[1]) } : null; continue; }
    const b = line.match(/^\s*-\s+(.+)/);
    if (!b) continue;
    const bold = b[1].match(/^\*\*([^*]+?):?\*\*:?\s*(.+)$/);
    if (bold && firstYear(bold[1]) != null) beats.push({ t: firstYear(bold[1]), label: stripMd(bold[1]), text: stripMd(bold[2]) });
    else if (year) beats.push({ t: year.t, label: year.label, text: stripMd(b[1]) });
  }
  return beats;
}
function describeChanges(m, regionNames, t) {
  if (!m) return [];
  const out = [];
  for (const c of m.changes || []) {
    if (c.t !== t || (c.view && c.view !== 'alt')) continue;
    const regs = [].concat(c.region || [], c.regions || []);
    if (c.owner === 'real') continue;
    const names = regs.map(r => regionNames[r] || r);
    const list = names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(' and ');
    out.push(`color ${list} as ${c.owner}`);
  }
  return out;
}

async function renderScript(el, s, w, readme) {
  const sc = (w && w.script) || {};
  const title = stripMd(s.title || '');
  const premise = stripMd(readmeSection(readme, 'Premise').split(/\n\s*\n/)[0]).replace(/\n+/g, ' ');
  const m = w && w.map;
  let regionNames = {};
  if (m && m.regions) { try { (await loadGeo(scenPath(s.slug, m.regions))).features.forEach(f => { regionNames[f.properties.id] = f.properties.name; }); } catch (e) { /* no names */ } }

  // Beats: prefer the compare rows, else timeline markdown files.
  let pod = w && w.compare ? w.compare.pod : s.podYear;
  let before = [], after = [];
  if (w && w.compare) {
    for (const r of w.compare.rows.slice().sort((a, b) => a.t - b.t)) {
      if (r.same || (pod != null && r.t < pod)) before.push({ t: r.t, label: r.label || yearLabel(r.t), text: stripMd(r.text || r.real || '') });
      else after.push({ t: r.t, label: r.label || yearLabel(r.t), text: stripMd(r.alt || ''), real: stripMd(r.real || ''), key: r.key });
    }
  } else {
    for (const f of (s.files || []).filter(f => /\.md$/i.test(f) && !/^old-/i.test(f))) {
      try { after.push(...beatsFromMarkdown(await getText(`scenarios/${s.slug}/${f}`))); } catch (e) { /* skip */ }
    }
    const seen = new Set();
    after = after.filter(b => { const k = b.label + b.text; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => a.t - b.t);
  }
  after = after.filter(b => b.text);
  const papers = (w && w.artifacts && w.artifacts.papers) || [];
  const bf = w && w.butterfly;

  const opts = { mode: 'full', cues: true, real: true };
  el.innerHTML = `
    <div class="script-bar">
      <div class="seg" id="scMode"><button data-m="full" class="active">Full video</button><button data-m="short">Short (60s)</button></div>
      <label class="tog"><input type="checkbox" id="scCues" checked> Map cues</label>
      <label class="tog"><input type="checkbox" id="scReal" checked> Our-timeline asides</label>
      <span class="grow"></span>
      <span class="muted" id="scStats"></span>
      <button class="btn ghost" id="scCopy">Copy</button>
      <button class="btn ghost" id="scDl">Download</button>
      <button class="btn" id="scTele">Teleprompter</button>
    </div>
    <div class="script prose" id="scOut"></div>`;
  const $out = el.querySelector('#scOut');
  let md = '';

  const cue = (txt, kind = 'MAP') => opts.cues ? `\n> **[${kind}]** ${txt}\n` : '';
  const mapCue = t => {
    const ch = describeChanges(m, regionNames, t);
    const ev = m ? (m.events || []).find(e => e.t === t && e.at) : null;
    const bits = [`slider to ${yearLabel(t)}`];
    if (ch.length) bits.push(ch.join('; '));
    if (ev) bits.push(`pin on ${ev.title}`);
    return ch.length || ev ? cue(bits.join(' — ')) : '';
  };
  const paperCue = t => papers.filter(p => p.t === t).map(p => cue(`newspaper: *${p.masthead}* — “${p.headline}”`, 'ON SCREEN')).join('');

  function full() {
    const L = [];
    L.push(`# ${sc.title || `What if: ${title}`}`);
    L.push(`## Cold open`);
    L.push(cue(m ? `open on the ${yearLabel(timesOf(m)[0])} map, zoomed to ${m.title || 'the region'}` : 'title card over an old map'));
    L.push(sc.hook || (premise ? premise.split(/(?<=\.)\s/)[0] : `This is ${title}.`));
    if (before.length) {
      L.push(`## How it really happened`);
      for (const b of before) L.push(`**${b.label}.** ${b.text}`);
    }
    L.push(`## The point of divergence`);
    if (s.pod) L.push(stripMd(s.pod));
    if (premise) L.push(premise);
    L.push(`## The new timeline`);
    for (const b of after) {
      L.push(`**${b.label}.** ${b.text}`);
      if (m) L.push(mapCue(b.t));
      L.push(paperCue(b.t));
      if (opts.real && b.real) L.push(`*Meanwhile, in our timeline:* ${b.real}`);
    }
    if (bf && bf.nodes.length) {
      L.push(`## The butterfly effect`);
      const byId = Object.fromEntries(bf.nodes.map(n => [n.id, n]));
      const leaves = bf.nodes.filter(n => !bf.nodes.some(k => k.parent === n.id));
      const chain = id => { const out = []; let n = byId[id]; while (n) { out.unshift(n.title); n = byId[n.parent]; } return out; };
      L.push(`So one change ${pod != null ? `in ${yearLabel(pod)} ` : ''}set off a chain reaction:`);
      leaves.slice(0, 4).forEach(l => L.push(`- ${chain(l.id).join(' → ')}`));
    }
    const thl = (window.SITE_BETA && w && w.threads && w.threads.list) || [];
    if (thl.length) {
      L.push(`## Other ways it could have gone`);
      L.push(`And this is just one thread. Change one more thing and the timeline splits again:`);
      thl.forEach(t => L.push(`- **${yearLabel(t.year)}, ${t.title}.** ${t.question ? t.question + ' ' : ''}${t.outcome || ''}`));
    }
    L.push(`## Outro`);
    L.push(sc.outro || `So that's ${title}: one small change, and a very different world. Which point of divergence should I map next? Let me know in the comments.`);
    return L.filter(x => x !== '').join('\n\n');
  }
  function short() {
    const keyBeats = after.filter(b => b.key);
    const beats = (keyBeats.length ? keyBeats : [after[0], ...after.slice(1, -1).filter((_, i, a) => i % Math.ceil(a.length / 3 || 1) === 0), after[after.length - 1]]).filter(Boolean).slice(0, 6);
    const L = [`# ${sc.shortTitle || sc.title || `What if: ${title}`} (Short)`];
    L.push(cue('vertical crop, map centered on the action'));
    L.push(sc.shortHook || sc.hook || (premise ? premise.split(/(?<=\.)\s/)[0] : title));
    for (const b of beats) {
      const txt = b.text.split(/(?<=\.)\s/)[0];
      L.push(`**${b.label}:** ${txt}`);
      if (m) L.push(mapCue(b.t));
    }
    L.push(sc.shortOutro || 'Follow for more alternate history.');
    return L.filter(x => x !== '').join('\n\n');
  }
  function draw() {
    md = opts.mode === 'full' ? full() : short();
    $out.innerHTML = marked.parse(md);
    const words = md.replace(/^#.*$/gm, '').replace(/^>.*$/gm, '').split(/\s+/).filter(Boolean).length;
    const secs = Math.round(words / (opts.mode === 'full' ? 150 : 165) * 60);
    el.querySelector('#scStats').textContent = `${fmt.format(words)} words · about ${secs >= 90 ? Math.round(secs / 60) + ' min' : secs + ' sec'}`;
  }
  el.querySelector('#scMode').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    opts.mode = b.dataset.m; el.querySelectorAll('#scMode button').forEach(x => x.classList.toggle('active', x === b)); draw();
  });
  el.querySelector('#scCues').addEventListener('change', e => { opts.cues = e.target.checked; draw(); });
  el.querySelector('#scReal').addEventListener('change', e => { opts.real = e.target.checked; draw(); });
  el.querySelector('#scCopy').addEventListener('click', async e => {
    try { await navigator.clipboard.writeText(md); e.target.textContent = 'Copied'; } catch (x) { e.target.textContent = 'Copy failed'; }
    setTimeout(() => { e.target.textContent = 'Copy'; }, 1500);
  });
  el.querySelector('#scDl').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    a.download = `${s.slug}-${opts.mode === 'full' ? 'script' : 'short'}.md`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  el.querySelector('#scTele').addEventListener('click', () => teleprompter(md));
  draw();
}

function teleprompter(md) {
  const text = md.replace(/^>.*$/gm, '').replace(/^#\s.*$/m, '');
  const ov = document.createElement('div');
  ov.className = 'tele';
  ov.innerHTML = `<div class="tele-bar"><button class="btn ghost" data-a="slower">Slower</button><button class="btn" data-a="go">Start</button><button class="btn ghost" data-a="faster">Faster</button><button class="btn ghost" data-a="close">Close</button></div>
    <div class="tele-text">${marked.parse(text)}</div>`;
  document.body.appendChild(ov); document.body.style.overflow = 'hidden';
  const box = ov.querySelector('.tele-text');
  let speed = 1.2, run = false, raf = null, acc = 0;
  const tick = () => { acc += speed; if (acc >= 1) { box.scrollTop += Math.floor(acc); acc -= Math.floor(acc); } raf = run ? requestAnimationFrame(tick) : null; };
  ov.querySelector('.tele-bar').addEventListener('click', e => {
    const a = e.target.dataset.a; if (!a) return;
    if (a === 'close') { run = false; ov.remove(); document.body.style.overflow = ''; }
    if (a === 'go') { run = !run; e.target.textContent = run ? 'Pause' : 'Start'; if (run && !raf) tick(); }
    if (a === 'faster') speed = Math.min(5, speed + 0.4);
    if (a === 'slower') speed = Math.max(0.3, speed - 0.4);
  });
}
