/* Alternate History site.
 * Everything is read from the repo's own markdown/CSV files at runtime:
 *   README.md (scenario table) -> scenarios/<slug>/README.md (metadata + file list)
 *   ideas/README.md + by-era.md + by-region.md -> Ideas board
 *   ideas/short-story-concepts.md -> Story Map
 *   scenarios/<slug>/world.json -> Map, Real vs. alt, Butterfly effect, Artifacts, Script tabs (see assets/v2/world.js)
 * Add or edit markdown and the site picks it up; no build step.
 */
'use strict';

const app = document.getElementById('app');
const BETA = !!window.SITE_BETA;
const state = { scenarios: null, ideas: null, stories: null, map: null, lastBase: null,
  ideasFilter: { q: '', group: 'era', sel: 'all' } };
const cache = new Map();
const fmt = new Intl.NumberFormat('en');
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/* ---------- Helpers ---------- */
function getText(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(path).then(r => {
      if (!r.ok) throw new Error(`Couldn't load ${path} (HTTP ${r.status})`);
      return r.text();
    }).catch(e => { cache.delete(path); throw e; }));
  }
  return cache.get(path);
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stripMd = s => String(s ?? '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|__|\*|`/g, '').trim();
const norm = s => stripMd(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const inline = md => marked.parseInline(String(md ?? ''));
const firstYear = s => {
  const bc = String(s ?? '').match(/\b(\d{1,4})\s*BC\b/i); if (bc) return -bc[1];
  const m = String(s ?? '').match(/\b(1\d{3}|20\d{2})\b/); return m ? +m[1] : null;
};
const shortStatus = s => String(s ?? '').split(/\s*\+\s*|\s*\(/)[0];

function prettyFile(f) {
  const small = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'and', 'vs']);
  return f.replace(/\.(md|csv)$/i, '').split(/[-_]/)
    .map((w, i) => /^\d/.test(w) || (i && small.has(w)) ? w : w[0].toUpperCase() + w.slice(1))
    .join(' ').replace(/(\d{4}) (\d{4})/g, '$1–$2');
}
function dirname(p) { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i + 1); }
function resolvePath(base, rel) {
  const out = [];
  for (const part of (dirname(base) + rel).split('/')) {
    if (part === '..') out.pop(); else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}
// Map a repo file path to a site route.
function routeForPath(p) {
  let m;
  if (p === 'README.md' || p === '') return '#/';
  if (p === 'ideas/short-story-concepts.md') return '#/map';
  if (p.startsWith('ideas/')) return '#/ideas';
  if ((m = p.match(/^scenarios\/([^/]+)(?:\/README\.md)?$/))) return `#/s/${m[1]}`;
  if ((m = p.match(/^scenarios\/([^/]+)\/(.+)$/))) return `#/s/${m[1]}/${m[2]}`;
  return '#/doc/' + p;
}
function renderMd(md, basePath) {
  const div = document.createElement('div');
  div.className = 'prose';
  div.innerHTML = marked.parse(md, { gfm: true });
  div.querySelectorAll('a[href]').forEach(a => {
    const href = a.getAttribute('href');
    if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; return; }
    if (/^(mailto:|#)/.test(href)) return;
    a.setAttribute('href', routeForPath(resolvePath(basePath, href.split('#')[0])));
  });
  div.querySelectorAll('table').forEach(t => {
    const w = document.createElement('div'); w.className = 'table-wrap';
    t.replaceWith(w); w.appendChild(t);
  });
  return div;
}

/* ---------- Data loading ---------- */
function parseScenarioReadme(md) {
  const meta = {};
  for (const m of md.matchAll(/^-\s+\*\*(.+?):\*\*\s*(.*)$/gm)) meta[m[1].toLowerCase()] = m[2].trim();
  const files = [], fileNotes = {};
  for (const m of md.matchAll(/\[[^\]]*\]\(([^)\s#]+)\)/g)) {
    const href = m[1];
    if (/^(https?:|mailto:)/.test(href) || href.includes('/') || href === 'README.md') continue;
    if (!files.includes(href)) files.push(href);
  }
  for (const m of md.matchAll(/^-\s*\[`?([^`\]]+)`?\]\(([^)]+)\)\s*[—–-]\s*(.+)$/gm)) fileNotes[m[2]] = m[3];
  return {
    title: (md.match(/^#\s+(.+)$/m) || [])[1],
    status: meta.status, pod: meta['point of divergence (pod)'],
    eraFull: meta.era, regions: meta['region(s)'], files, fileNotes,
  };
}

async function loadScenarios() {
  if (state.scenarios) return state.scenarios;
  const md = await getText('README.md');
  // The test page (beta.html sets SITE_BETA) also lists the scenarios in data/beta-scenarios.md, same table format.
  const extra = BETA ? await getText('data/beta-scenarios.md').catch(() => '') : '';
  const list = [];
  for (const row of (md + '\n' + extra).split('\n')) {
    if (!/^\|\s*\[/.test(row)) continue;
    const cells = row.split('|').slice(1, -1).map(c => c.trim());
    const m = cells[0].match(/\[\*{0,2}(.+?)\*{0,2}\]\((?:\.\.\/)?(scenarios\/([^/)]+)[^)]*)\)/);
    if (m && !list.some(x => x.slug === m[3])) list.push({ title: m[1], slug: m[3], premise: cells[1] || '', era: cells[2] || '' });
  }
  await Promise.all(list.map(async s => {
    try {
      const info = parseScenarioReadme(await getText(`scenarios/${s.slug}/README.md`));
      Object.assign(s, info, { title: s.title || info.title });
    } catch (e) { s.files = []; }
    s.world = await loadWorld(s.slug);
    s.podYear = firstYear(s.pod) ?? (s.world && s.world.compare && s.world.compare.pod) ?? firstYear(s.era) ?? 9999;
  }));
  list.sort((a, b) => a.podYear - b.podYear);
  return (state.scenarios = list);
}

function groupMap(md) {
  const map = {}, order = [];
  let group = null;
  for (const line of md.split('\n')) {
    const h = line.match(/^##\s+(.+)/);
    if (h) { group = h[1].trim(); order.push(group); continue; }
    const b = line.match(/^-\s*\*\*(.+?)\*\*\s*(.*)$/);
    if (b && group) map[norm(b[1])] = { group, when: (b[2].match(/\(([^)]*\d[^)]*)\)/) || [])[1] || '' };
  }
  return { map, order };
}

async function loadIdeas() {
  if (state.ideas) return state.ideas;
  const [master, eraMd, regionMd] = await Promise.all(['ideas/README.md', 'ideas/by-era.md', 'ideas/by-region.md'].map(getText));
  const era = groupMap(eraMd), region = groupMap(regionMd);
  const scen = await loadScenarios().catch(() => []);
  const byTitle = Object.fromEntries(scen.map(x => [norm(x.title), x]));
  const list = [];
  for (const m of master.matchAll(/^-\s*\[( |x)\]\s*\*\*(\d+)\.\*\*\s*(.+)$/gm)) {
    const rest = m[3];
    const lm = rest.match(/\[View Scenario\]\(([^)]+)\)/);
    const title = stripMd(rest.replace(/\s*[—–-]\s*\[View Scenario\]\([^)]*\)/, '').replace(/\*\([^)]*\)\*/g, ''));
    const k = norm(title), e = era.map[k] || {}, r = region.map[k] || {}, written = byTitle[k];
    list.push({
      n: +m[2], title, done: m[1] === 'x' || !!written,
      link: lm ? routeForPath(resolvePath('ideas/README.md', lm[1])) : written ? `#/s/${written.slug}` : null,
      verify: /verify title/i.test(rest),
      era: e.group || 'Unclassified', when: e.when || '', region: r.group || 'Other',
    });
  }
  return (state.ideas = { list, eraOrder: era.order, regionOrder: region.order });
}

async function loadStories() {
  if (state.stories) return state.stories;
  const md = await getText('ideas/short-story-concepts.md');
  const out = [];
  for (const line of md.split('\n')) {
    if (!/^\|\s*\*\*/.test(line)) continue;
    const c = line.split('|').slice(1, -1).map(x => x.trim());
    const coord = (c[2] || '').match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    const link = (c[3] || '').match(/\[([^\]]+)\]\(([^)]+)\)/);
    out.push({
      title: stripMd(c[0]), concept: stripMd(c[1]),
      lat: coord ? +coord[1] : null, lng: coord ? +coord[2] : null,
      status: link ? link[1] : stripMd(c[3] || 'Idea'),
      link: link ? routeForPath(resolvePath('ideas/short-story-concepts.md', link[2])) : null,
    });
  }
  return (state.stories = out);
}

/* ---------- Views ---------- */
async function viewHome() {
  const [scen, ideas, stories] = await Promise.all([loadScenarios(), loadIdeas(), loadStories()]);
  const years = scen.map(s => s.podYear).filter(y => y < 9999);
  const min = Math.min(...years), max = Math.max(...years);
  const pos = y => max === min ? 50 : 7 + 86 * (y - min) / (max - min);
  const open = ideas.list.filter(i => !i.done);
  const pick = open[Math.floor(Date.now() / 864e5) % open.length];
  document.title = 'Alternate History — What If?';

  app.innerHTML = `
  <section class="hero">
    <div class="eyebrow">An alternate history archive</div>
    <h1>What if history<br>went differently?</h1>
    <p>Original “what if?” scenarios, timelines and short stories, plus a backlog of ${ideas.list.length} points of divergence from Spartacus to the Shah.</p>
    <div class="btns">
      ${scen[0] ? `<a class="btn" href="#/s/${scen[0].slug}">Start reading</a>` : ''}
      <a class="btn ghost" href="#/ideas">Browse ideas</a>
      <a class="btn ghost" href="#/atlas">Open the atlas</a>
    </div>
    <div class="stats">
      <div class="stat"><b>${scen.length}</b><span>Scenarios</span></div>
      <div class="stat"><b>${ideas.list.length}</b><span>Ideas</span></div>
      <div class="stat"><b>${stories.length}</b><span>Short story concepts</span></div>
      <div class="stat"><b>${max - min}</b><span>Years of divergence</span></div>
    </div>
  </section>

  <h2 class="section">Points of divergence</h2>
  <p class="section-sub">Where each timeline splits from ours.</p>
  <div class="podline"><div class="axis"></div>
    ${scen.filter(s => s.podYear < 9999).map((s, i, all) => `
      <a class="pod" href="#/s/${s.slug}" style="left:${all.length > 1 ? 7 + 86 * i / (all.length - 1) : 50}%">
        <span class="yr">${esc(yearLabel(s.podYear))}</span><span class="dot"></span><span class="lbl">${esc(s.title)}</span></a>`).join('')}
  </div>

  <a class="atlas-strip" href="#/atlas">
    <div><span class="eyebrow">The atlas</span><h3>Watch every timeline redraw the map</h3>
    <p>Drag through the years and see borders, elections and World Cups change, with our real history one tap away.</p></div>
    <span class="btn">Open the atlas →</span></a>

  <h2 class="section">Scenarios</h2>
  <p class="section-sub">Ordered by point of divergence.</p>
  <div class="grid">
    ${scen.map(s => `
      <a class="card" href="#/s/${s.slug}">
        <div class="chips"><span class="chip gold">${esc(s.era)}</span>${s.status ? `<span class="chip">${esc(shortStatus(s.status))}</span>` : ''}${s.world && s.world.map ? '<span class="chip green">Map</span>' : ''}</div>
        <h3>${esc(s.title)}</h3>
        <p>${inline(s.premise)}</p>
        <span class="more">Read scenario →</span>
      </a>`).join('')}
  </div>

  ${pick ? `
  <h2 class="section">Idea of the day</h2>
  <p class="section-sub">One of the unwritten timelines in the backlog. It changes daily.</p>
  <div class="spotlight">
    <div><span class="eyebrow">#${pick.n} · ${esc(pick.era)}${pick.when ? ` · ${esc(pick.when)}` : ''}</span>
      <h3>${esc(pick.title)}</h3><p>${esc(pick.region)}</p></div>
    <a class="btn ghost" href="#/ideas">See all ${ideas.list.length} ideas →</a>
  </div>` : ''}`;
}

async function viewScenario(slug, file) {
  const scen = await loadScenarios();
  const idx = scen.findIndex(s => s.slug === slug);
  const base = `scenarios/${slug}/`;
  const readme = await getText(base + 'README.md');
  const info = parseScenarioReadme(readme);
  const s = idx >= 0 ? scen[idx] : { slug, ...info };
  const title = info.title || s.title || slug;
  const files = s.files || [];
  const w = s.world !== undefined ? s.world : await loadWorld(slug);
  const extras = [
    w && w.map && ['@map', '🗺 Map'],
    w && w.compare && ['@compare', 'Real vs. alt'],
    w && w.butterfly && ['@butterfly', 'Butterfly effect'],
    w && w.artifacts && ['@artifacts', 'Artifacts'],
    BETA && w && w.threads && ['@threads', '🧵 Threads'],
    ['@script', '🎬 Script'],
  ].filter(Boolean);
  document.title = `${stripMd(title)} · Alternate History`;

  const chips = [
    s.status && `<span class="chip green">${esc(s.status)}</span>`,
    (s.eraFull || s.era) && `<span class="chip gold">${esc(s.eraFull || s.era)}</span>`,
    ...(s.regions ? s.regions.split(/\s*,\s*/).filter(Boolean).map(r => `<span class="chip">${esc(r)}</span>`) : []),
  ].filter(Boolean).join('');
  const tabs = [`<a href="#/s/${slug}" class="${!file ? 'active' : ''}">Overview</a>`,
    ...extras.map(([k, l]) => `<a href="#/s/${slug}/${k}" class="extra ${(file || '').split('/')[0] === k ? 'active' : ''}">${l}</a>`),
    ...files.map(f => `<a href="#/s/${slug}/${encodeURI(f)}" class="${file === f ? 'active' : ''}">${esc(prettyFile(f))}</a>`)].join('');
  const prev = scen[idx - 1], next = scen[idx + 1];

  app.innerHTML = `
    <div class="crumbs"><a href="#/">Scenarios</a> / ${esc(stripMd(title))}</div>
    <header class="scen-head">
      <h1>${inline(title)}</h1>
      <div class="chips">${chips}</div>
      ${s.pod ? `<div class="pod-box"><span class="eyebrow">Point of divergence</span>${inline(s.pod)}</div>` : ''}
    </header>
    <nav class="tabs">${tabs}</nav>
    <div id="doc"></div>
    ${idx >= 0 ? `<div class="pager">
      ${prev ? `<a href="#/s/${prev.slug}">← Earlier divergence<b>${esc(prev.title)}</b></a>` : ''}
      ${next ? `<a class="next" href="#/s/${next.slug}">Later divergence →<b>${esc(next.title)}</b></a>` : ''}
    </div>` : ''}`;

  const doc = document.getElementById('doc');
  if (file && file.startsWith('@')) {
    doc.className = 'world-view';
    app.querySelector('.scen-head').classList.add('compact');
    const [tab, sub] = file.split('/');
    if (tab === '@map' && w && w.map) await renderWorldMap(doc, slug, w, BETA ? sub : null);
    else if (tab === '@threads' && BETA && w && w.threads) renderThreads(doc, slug, w, s);
    else if (file === '@compare' && w && w.compare) renderCompare(doc, w);
    else if (file === '@butterfly' && w && w.butterfly) renderButterfly(doc, w);
    else if (file === '@artifacts' && w && w.artifacts) renderArtifacts(doc, w);
    else if (file === '@script') await renderScript(doc, { ...s, slug, title, files }, w, readme);
    else doc.innerHTML = '<div class="empty">This scenario doesn\'t have that yet.</div>';
    return;
  }
  if (!file && extras.length > 1) {
    doc.insertAdjacentHTML('beforeend', `<div class="explore">${extras.map(([k, l]) => `<a class="explore-btn" href="#/s/${slug}/${k}">${l}</a>`).join('')}</div>`);
  }
  if (!file) {
    let h1 = false;
    const body = readme.split('\n').filter(l => {
      if (!h1 && /^#\s/.test(l)) return !(h1 = true);
      return !/^-\s+\*\*(Status|Point of Divergence|Era|Region)/i.test(l);
    }).join('\n');
    doc.appendChild(renderMd(body, base + 'README.md'));
  } else {
    const note = (s.fileNotes || {})[file];
    if (note) doc.insertAdjacentHTML('beforeend', `<p class="file-note">${inline(note)}</p>`);
    const text = await getText(base + file);
    doc.appendChild(/\.csv$/i.test(file) ? renderCsv(text) : renderMd(text, base + file));
  }
}

async function viewDoc(path) {
  const text = await getText(path);
  document.title = `${prettyFile(path.split('/').pop())} · Alternate History`;
  app.innerHTML = `<div class="crumbs"><a href="#/">Home</a> / ${esc(path)}</div><div id="doc"></div>`;
  document.getElementById('doc').appendChild(/\.csv$/i.test(path) ? renderCsv(text) : renderMd(text, path));
}

async function viewIdeas() {
  const { list, eraOrder, regionOrder } = await loadIdeas();
  const f = state.ideasFilter;
  document.title = 'Ideas · Alternate History';
  app.innerHTML = `
    <h1 class="page-title">Ideas backlog</h1>
    <p class="section-sub">${list.length} points of divergence · ${list.filter(i => i.done).length} turned into scenarios so far.</p>
    <div class="toolbar">
      <input class="search" id="q" type="search" placeholder="Search ideas…" value="${esc(f.q)}">
      <div class="seg" id="groupSeg"><button data-g="era">By era</button><button data-g="region">By region</button></div>
      <button class="btn ghost" id="rand">🎲 Random idea</button>
    </div>
    <div class="filters" id="filters"></div>
    <div id="ideaList"></div>`;
  const $filters = document.getElementById('filters'), $list = document.getElementById('ideaList');

  const card = key => i => {
    const tag = i.link ? 'a' : 'div';
    return `<${tag} class="idea ${i.done ? 'done' : ''}" data-n="${i.n}" ${i.link ? `href="${i.link}"` : ''}>
      <span class="num">#${i.n}${i.when ? ` · ${esc(i.when)}` : ''}</span>
      <h4>${esc(i.title)}</h4>
      <div class="chips"><span class="chip">${esc(key === 'era' ? i.region : i.era)}</span>
        ${i.done ? '<span class="chip green">Scenario written →</span>' : ''}
        ${i.verify ? '<span class="chip">title unverified</span>' : ''}</div>
    </${tag}>`;
  };
  const draw = () => {
    const key = f.group, order = key === 'era' ? eraOrder : regionOrder;
    document.querySelectorAll('#groupSeg button').forEach(b => b.classList.toggle('active', b.dataset.g === key));
    $filters.innerHTML = ['all', ...order].map(g =>
      `<button class="filter ${f.sel === g ? 'active' : ''}" data-f="${esc(g)}">${g === 'all' ? 'All' : esc(g)}</button>`).join('');
    const q = f.q.trim().toLowerCase();
    const items = list.filter(i => (!q || `${i.title} ${i.era} ${i.region} ${i.when}`.toLowerCase().includes(q)) && (f.sel === 'all' || i[key] === f.sel));
    if (!items.length) { $list.innerHTML = '<div class="empty">No ideas match that search.</div>'; return; }
    const groups = [...order, ...new Set(items.map(i => i[key]).filter(g => !order.includes(g)))];
    $list.innerHTML = groups.map(g => {
      const its = items.filter(i => i[key] === g);
      return its.length ? `<section class="group"><h3>${esc(g)} <small>${its.length}</small></h3><div class="ideas">${its.map(card(key)).join('')}</div></section>` : '';
    }).join('');
  };

  document.getElementById('q').addEventListener('input', e => { f.q = e.target.value; draw(); });
  document.getElementById('groupSeg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    f.group = b.dataset.g; f.sel = 'all'; draw();
  });
  $filters.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { f.sel = b.dataset.f; draw(); } });
  document.getElementById('rand').addEventListener('click', () => {
    const pool = list.filter(i => !i.done);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    f.q = ''; f.sel = 'all'; document.getElementById('q').value = ''; draw();
    const el = $list.querySelector(`[data-n="${pick.n}"]`);
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('pulse'); setTimeout(() => el.classList.remove('pulse'), 4500);
  });
  draw();
}

async function viewMap() {
  const stories = await loadStories();
  document.title = 'Story Map · Alternate History';
  app.innerHTML = `
    <h1 class="page-title">Story map</h1>
    <p class="section-sub">${stories.length} short story concepts, pinned where they take place. Click a pin or a title.</p>
    <div class="map-layout">
      <div class="story-list">${stories.map((s, i) => `
        <button class="story" data-i="${i}"><b>${esc(s.title)}</b><span>${esc(s.concept)}</span>
          ${s.link ? `<span class="chip green">${esc(s.status)}</span>` : ''}${s.lat == null ? '<span class="chip">No location yet</span>' : ''}
        </button>`).join('')}</div>
      <div id="map"></div>
    </div>`;
  if (!window.L) { document.getElementById('map').innerHTML = '<div class="empty">The map library failed to load.</div>'; return; }

  const map = state.map = L.map('map', { worldCopyJump: true }).setView([30, 0], 2);
  // Free OpenStreetMap tiles (no API key); darkened with a CSS filter on .leaflet-tile-pane.
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map);
  const buttons = [...app.querySelectorAll('.story')];
  const activate = i => buttons.forEach((b, j) => b.classList.toggle('active', j === i));
  const markers = stories.map((s, i) => {
    if (s.lat == null) return null;
    const color = s.link ? '#5fbf8f' : '#d9ad55';
    const m = L.circleMarker([s.lat, s.lng], { radius: 8, color, weight: 2, fillColor: color, fillOpacity: 0.55 }).addTo(map);
    m.bindPopup(`<h4>${esc(s.title)}</h4><div>${esc(s.concept)}</div>${s.link ? `<p><a href="${s.link}">Read it →</a></p>` : '<p class="muted">Idea, not written yet</p>'}`);
    m.on('click', () => {
      activate(i);
      const list = app.querySelector('.story-list'), b = buttons[i];
      list.scrollTo({ top: b.offsetTop - list.offsetTop - 8, behavior: 'smooth' });
    });
    return m;
  });
  buttons.forEach((b, i) => b.addEventListener('mousedown', e => e.preventDefault())); // no focus-scroll jump
  buttons.forEach((b, i) => b.addEventListener('click', () => {
    activate(i);
    const s = stories[i], m = markers[i];
    const keepY = window.scrollY; // opening the popup can nudge the page; keep it where it was
    if (m) {
      map.flyTo([s.lat, s.lng], 5, { duration: 1 }); m.openPopup();
      [0, 50, 300].forEach(t => setTimeout(() => window.scrollTo(0, keepY), t));
    }
    else if (s.link) location.hash = s.link;
  }));
  setTimeout(() => map.invalidateSize(), 60);
}

async function viewAtlas() {
  const scen = await loadScenarios();
  document.title = 'Atlas · Alternate History';
  const withMap = scen.filter(s => s.world && s.world.map);
  app.innerHTML = `
    <h1 class="page-title">The atlas</h1>
    <p class="section-sub">Every timeline as a map you can scrub through, plus the tools to turn it into a video.</p>
    <div class="grid">${withMap.map(s => {
      const m = s.world.map, t = timesOf(m);
      return `<div class="card atlas-card">
        <div class="chips"><span class="chip gold">${esc(tLabel(m, t[0]))} – ${esc(tLabel(m, t[t.length - 1]))}</span><span class="chip">${esc(m.kind || 'Borders')}</span></div>
        <h3>${esc(s.title)}</h3><p>${esc(m.title || '')}</p>
        <div class="atlas-links">
          <a href="#/s/${s.slug}/@map">🗺 Map</a>
          ${s.world.compare ? `<a href="#/s/${s.slug}/@compare">Real vs. alt</a>` : ''}
          ${s.world.butterfly ? `<a href="#/s/${s.slug}/@butterfly">Butterfly</a>` : ''}
          ${s.world.artifacts ? `<a href="#/s/${s.slug}/@artifacts">Artifacts</a>` : ''}
          <a href="#/s/${s.slug}/@script">🎬 Script</a>
        </div></div>`;
    }).join('')}</div>
    <h2 class="section">Adding a map to a scenario</h2>
    <p class="section-sub">Each scenario's map, timelines, artifacts and script come from one file, <code>world.json</code>, in its folder. See <a href="#/doc/templates/world-template.md">the world.json guide</a>.</p>`;
}


/* ---------- American Threads (test page only for now) ---------- */
async function viewAmerica() {
  const [scen, hub] = await Promise.all([loadScenarios(), getText('data/american-threads.json').then(JSON.parse)]);
  document.title = 'American Threads · Alternate History';
  const forks = scen.filter(s => hub.forks.includes(s.slug));
  const nThreads = forks.reduce((n, s) => n + ((s.world && s.world.threads && s.world.threads.list) || []).length, 0);
  const rows = new Map();
  const row = y => { if (!rows.has(y)) rows.set(y, { y, real: [], forks: [] }); return rows.get(y); };
  hub.spine.forEach(e => row(e.t).real.push(e));
  forks.forEach(s => row(s.podYear).forks.push(s));
  const sorted = [...rows.values()].sort((a, b) => a.y - b.y);
  const forkCard = s => {
    const th = (s.world && s.world.threads) || null;
    const list = th ? th.list || [] : [];
    const kids = (parent, depth) => list.filter(t => (t.from || 'main') === parent).map(t => `
      <li style="--d:${depth}"><a href="#/s/${s.slug}/@threads/${t.id}"><b>${esc(yearLabel(t.year))}</b> ${esc(t.title)}</a></li>${kids(t.id, depth + 1)}`).join('');
    return `<div class="am-fork">
      <a class="am-fork-head" href="#/s/${s.slug}"><span class="eyebrow">${esc(yearLabel(s.podYear))} · alternate thread</span><h3>${esc(s.title)}</h3></a>
      <p>${inline(s.premise)}</p>
      ${list.length ? `<ul class="am-threads"><li class="main"><a href="#/s/${s.slug}/@threads"><b>Main</b> ${esc((th.main && th.main.title) || s.title)}</a></li>${kids('main', 1)}</ul>` : ''}
      <div class="am-links">${s.world && s.world.map ? `<a href="#/s/${s.slug}/@map">🗺 Map</a>` : ''}${list.length ? `<a href="#/s/${s.slug}/@threads">🧵 ${list.length + 1} threads</a>` : ''}<a href="#/s/${s.slug}/@script">🎬 Script</a></div>
    </div>`;
  };
  app.innerHTML = `
    <section class="hero am-hero">
      <div class="eyebrow">American Threads</div>
      <h1>One American timeline,<br>${forks.length} ways it splits</h1>
      <p>${esc(hub.intro)}</p>
      <div class="stats">
        <div class="stat"><b>${forks.length}</b><span>Alternate Americas</span></div>
        <div class="stat"><b>${nThreads + forks.length}</b><span>Threads to follow</span></div>
        <div class="stat"><b>${hub.spine.length}</b><span>Real turning points</span></div>
      </div>
    </section>
    <div class="am-legend"><span><i class="real"></i>What really happened</span><span><i class="alt"></i>Where a timeline splits off</span></div>
    <div class="am-spine">${sorted.map(r => `
      <div class="am-row ${r.forks.length ? 'has-fork' : ''}">
        <div class="am-year">${esc(yearLabel(r.y))}</div>
        <div class="am-real">${r.real.map(e => `<div class="am-event"><h4>${esc(e.title)}</h4>${e.text ? `<p>${esc(e.text)}</p>` : ''}</div>`).join('') || '<div class="am-event quiet"></div>'}</div>
        <div class="am-alt">${r.forks.map(forkCard).join('')}</div>
      </div>`).join('')}
    </div>
    <p class="section-sub am-foot">${esc(hub.footer || '')}</p>`;
}

/* ---------- CSV + chart ---------- */
function fmtLabel(v) {
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en', { month: 'short', day: 'numeric' }) : String(v);
}
function renderCsv(text) {
  const lines = text.trim().split(/\r?\n/).map(l => l.split(',').map(c => c.trim()));
  const head = lines[0], rows = lines.slice(1);
  const numIdx = head.map((_, i) => i).filter(i => i > 0 && rows.length && rows.every(r => r[i] !== '' && r[i] !== undefined && !isNaN(Number(r[i]))));
  const labels = rows.map(r => fmtLabel(r[0]));
  const colors = ['#d9ad55', '#d0604a', '#5fbf8f', '#6f9cf0'];
  const series = numIdx.map((i, k) => ({ name: head[i], color: colors[k % colors.length], values: rows.map(r => Number(r[i])) }));
  const wrap = document.createElement('div');
  const last = rows.length - 1;
  if (series.length) {
    wrap.innerHTML = `<div class="chart-card">
      <div class="chart-head">
        <div class="kpis">${series.map(s => `<div class="kpi"><b style="color:${s.color}">${compact.format(s.values[last])}</b><span>${esc(s.name)} by ${esc(labels[last])}</span></div>`).join('')}</div>
        <div class="seg"><button data-scale="linear" class="active">Linear</button><button data-scale="log">Log scale</button></div>
      </div>
      <div class="chart-body"></div>
      <div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}<span>Hover the lines for daily numbers</span></div>
    </div>`;
    const body = wrap.querySelector('.chart-body');
    const draw = log => { body.innerHTML = lineChart(labels, series, log); };
    draw(false);
    wrap.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => {
      wrap.querySelectorAll('.seg button').forEach(x => x.classList.toggle('active', x === b));
      draw(b.dataset.scale === 'log');
    }));
  }
  const table = `<details class="raw" ${series.length ? '' : 'open'}><summary>Show raw data (${rows.length} rows)</summary>
    <div class="table-wrap"><table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td>${numIdx.includes(i) ? fmt.format(Number(c)) : esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  wrap.insertAdjacentHTML('beforeend', table);
  return wrap;
}
function lineChart(labels, series, log) {
  const W = 860, H = 340, L = 58, R = 16, T = 14, B = 34, iw = W - L - R, ih = H - T - B;
  const max = Math.max(1, ...series.flatMap(s => s.values));
  const lmax = Math.max(1, Math.ceil(Math.log10(max)));
  const y = v => T + ih * (1 - (log ? Math.log10(Math.max(v, 1)) / lmax : v / max));
  const x = i => L + (labels.length > 1 ? iw * i / (labels.length - 1) : iw / 2);
  const ticks = log ? Array.from({ length: lmax + 1 }, (_, i) => 10 ** i) : Array.from({ length: 5 }, (_, i) => max * i / 4);
  const grid = ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text x="${L - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${compact.format(t)}</text>`).join('');
  const step = Math.max(1, Math.ceil(labels.length / 8));
  const xl = labels.map((l, i) => i % step === 0 ? `<text x="${x(i).toFixed(1)}" y="${H - 10}" text-anchor="middle">${esc(l)}</text>` : '').join('');
  const paths = series.map(s => `<path d="${s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round"/>`).join('');
  const dots = series.map(s => s.values.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="5" fill="${s.color}"><title>${esc(labels[i])}: ${esc(s.name)} ${fmt.format(v)}</title></circle>`).join('')).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart"><g class="grid">${grid}</g>${paths}${dots}${xl}</svg>`;
}

/* ---------- Router ---------- */
function viewError(err) {
  const local = location.protocol === 'file:';
  app.innerHTML = `<div class="card" style="max-width:640px;margin:40px auto">
    <h3>${local ? 'Open this site through a local server' : 'Something went wrong'}</h3>
    <p>${local
      ? 'This site reads the markdown files in the repo, and browsers block that when index.html is opened directly. In the repo folder run <code>python -m http.server 8000</code>, then open <a href="http://localhost:8000">http://localhost:8000</a>.'
      : esc(err && err.message)}</p>
    <div><a class="btn ghost" href="#/">Back home</a></div></div>`;
  console.error(err);
}

async function route() {
  if (state.map) { state.map.remove(); state.map = null; }
  if (WORLD.cleanup) { try { WORLD.cleanup(); } catch (e) { /* already gone */ } WORLD.cleanup = null; }
  const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
  const section = parts[0] || 'home';
  document.querySelectorAll('[data-nav]').forEach(a =>
    a.classList.toggle('active', a.dataset.nav === (section === 's' ? 'home' : section)));
  const baseKey = parts.slice(0, 2).join('/');
  try {
    if (!window.marked) throw new Error('The markdown library failed to load. Check your internet connection.');
    if (section === 'home') await viewHome();
    else if (section === 's' && parts[1]) await viewScenario(parts[1], parts.slice(2).join('/') || null);
    else if (section === 'ideas') await viewIdeas();
    else if (section === 'map') await viewMap();
    else if (section === 'atlas') await viewAtlas();
    else if (section === 'america' && BETA) await viewAmerica();
    else if (section === 'doc') await viewDoc(parts.slice(1).join('/'));
    else app.innerHTML = '<div class="empty">Page not found. <a href="#/">Go home</a></div>';
  } catch (err) { viewError(err); }
  if (baseKey !== state.lastBase) window.scrollTo(0, 0);
  state.lastBase = baseKey;
}
window.addEventListener('hashchange', route);
route();
