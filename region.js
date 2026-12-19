// "Focus région": one region of the world (or one UN grouping of countries) told in about 60 seconds.
// Map of its countries, then one chapter per indicator: regional value, world comparison, highest and lowest country.
// Each page (region-fr/, region-en/, region-es/) sets <html lang>. Regions and indicators: ../regions.json.
// Values: ../regions-data.json and shapes: ../regions-geo.json, written by the workflow scripts/regions.mjs
// (UN System Data Commons: REST API for the countries of each region, MCP server for the values).
// URL options: ?seconds=60 (length of one region), ?region=WesternAfrica (or a number from 1) to show only that region,
// ?mode=day (one region per day instead of a new one at each load and after each story).
'use strict';

const T = {
  fr: { title: 'Focus région', tagline: 'Une région du monde en chiffres', kick: 'Focus région', group: 'Groupe de pays',
        countries: n => `${n} pays`, inhabitants: 'habitants', pop: 'Habitants', popShare: 'de la population mondiale',
        births: n => `≈ ${n} naissances par jour`, most: 'Le plus peuplé', least: 'Le moins peuplé', high: 'Le plus haut', low: 'Le plus bas',
        region: 'Région', grp: 'Groupe', world: 'Monde', above: 'au-dessus du niveau mondial', below: 'en dessous du niveau mondial', same: 'au niveau mondial',
        pts: 'pts', since: 'depuis', meanPop: 'moyenne des pays pondérée par la population', mean: 'moyenne des pays', data: 'Données', loading: 'Chargement des données…' },
  en: { title: 'Regional focus', tagline: 'One region of the world in numbers', kick: 'Regional focus', group: 'Group of countries',
        countries: n => `${n} ${n > 1 ? 'countries' : 'country'}`, inhabitants: 'people', pop: 'Population', popShare: 'of the world population',
        births: n => `≈ ${n} births a day`, most: 'Most populous', least: 'Least populous', high: 'Highest', low: 'Lowest',
        region: 'Region', grp: 'Group', world: 'World', above: 'above the world level', below: 'below the world level', same: 'at the world level',
        pts: 'pts', since: 'since', meanPop: 'population-weighted mean of the countries', mean: 'mean of the countries', data: 'Data', loading: 'Loading data…' },
  es: { title: 'Enfoque regional', tagline: 'Una región del mundo en cifras', kick: 'Enfoque regional', group: 'Grupo de países',
        countries: n => `${n} ${n > 1 ? 'países' : 'país'}`, inhabitants: 'habitantes', pop: 'Habitantes', popShare: 'de la población mundial',
        births: n => `≈ ${n} nacimientos al día`, most: 'El más poblado', least: 'El menos poblado', high: 'El más alto', low: 'El más bajo',
        region: 'Región', grp: 'Grupo', world: 'Mundo', above: 'por encima del nivel mundial', below: 'por debajo del nivel mundial', same: 'al nivel mundial',
        pts: 'pts', since: 'desde', meanPop: 'media de los países ponderada por la población', mean: 'media de los países', data: 'Datos', loading: 'Cargando datos…' }
}[LANG];

const GOAL_COLORS = ['', '#E5243B', '#DDA63A', '#4C9F38', '#C5192D', '#FF3A21', '#26BDE2', '#FCC30B', '#A21942', '#FD6925', '#DD1367',
  '#FD9D24', '#BF8B2E', '#3F7E44', '#0A97D9', '#56C02B', '#00689D', '#19486A'];
const UN_BLUE = '#009EDB';
const LOW = [22, 59, 102]; // #163B66, start of the map colour ramp
const W = 1080, H = 610;
const params = new URLSearchParams(location.search);
const STORY_MS = Math.max(30, Math.min(300, parseFloat(params.get('seconds')) || 60)) * 1000;

let cfg = null, data = null, geo = null;
let list = [];      // regions with data
let cur = -1;
const timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const clearTimers = () => { while (timers.length) clearTimeout(timers.pop()); };

/* ---------- Loading ---------- */
// Published copy and repository copy (GitHub Pages can lag): keeps the most recent
async function loadNewest(file) {
  const urls = [`../${file}?t=${Date.now()}`];
  if (location.hostname.endsWith('.github.io')) {
    const owner = location.hostname.split('.')[0];
    const repo = location.pathname.split('/').filter(Boolean)[0];
    if (repo) urls.push(`https://raw.githubusercontent.com/${owner}/${repo}/main/${file}?t=${Date.now()}`);
  }
  const copies = await Promise.allSettled(urls.map(fetchJSON));
  const ok = copies.filter(c => c.status === 'fulfilled' && c.value).map(c => c.value);
  return ok.sort((a, b) => Date.parse(b.fetched_at || 0) - Date.parse(a.fetched_at || 0))[0] || null;
}

/* ---------- Names and numbers ---------- */
const ISO2 = { 'country/SSD': 'SS', 'country/BES': 'BQ', 'country/ALA': 'AX', 'country/XKS': 'XK' };
let DN = null;
try { DN = new Intl.DisplayNames([LOCALE], { type: 'region' }); } catch (_) {}
function cname(c) {
  const k = data.countries && data.countries[c];
  let n = '';
  const iso = (k && k.iso2) || ISO2[c];
  try { if (DN && iso) n = DN.of(iso); } catch (_) {}
  return (n && n !== iso) ? n : ((k && k.name) || c.replace('country/', ''));
}
const compact = new Intl.NumberFormat(LOCALE, { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 });
// Splits "465,4 millions" into the number (465.4, 1 decimal) and the word ("millions")
function compactParts(v) {
  const parts = compact.formatToParts(v);
  let num = '', word = '', dec = 0, seenDec = false;
  for (const p of parts) {
    if (p.type === 'integer') num += p.value;
    else if (p.type === 'decimal') { num += '.'; seenDec = true; }
    else if (p.type === 'fraction') { num += p.value; dec = p.value.length; }
    else if (p.type === 'compact') word = p.value;
    else if (p.type === 'literal' && word) word += p.value;
  }
  void seenDec;
  return { n: parseFloat(num) || 0, dec, word: word.trim() };
}
const unitOf = ind => tr(ind.unit) || '';
const fmt = (ind, v) => nf(ind.decimals ?? 1).format(v) + (unitOf(ind) === '%' ? (LANG === 'en' ? '%' : ' %') : unitOf(ind));

/* ---------- Region model ---------- */
// Keeps the recent values only (a country last measured 15 years ago would mislead)
function fresh(vals) {
  const e = Object.entries(vals || {}).filter(([, x]) => x && Number.isFinite(x[1]));
  const maxY = Math.max(0, ...e.map(([, x]) => parseInt(x[0], 10) || 0));
  return Object.fromEntries(e.filter(([, x]) => (parseInt(x[0], 10) || 0) >= maxY - 6).map(([c, x]) => [c, x]));
}
function buildModel(r) {
  const d = data.regions && data.regions[r.dcid];
  if (!d || !d.members || !d.members.length) return null;
  const members = d.members.filter(c => geo.shapes[c]);
  if (!members.length) return null;
  const popVals = fresh(d.values[cfg.population]);
  const popOf = c => (popVals[c] ? popVals[c][1] : 0);
  const sumPop = Object.values(popVals).reduce((s, x) => s + x[1], 0);
  const total = d.agg[cfg.population] ? d.agg[cfg.population][1] : sumPop;
  const births = d.agg[cfg.births] ? d.agg[cfg.births][1] : Object.values(fresh(d.values[cfg.births])).reduce((s, x) => s + x[1], 0);
  const worldPop = data.world && data.world[cfg.population] && data.world[cfg.population][1];
  const chapters = [];
  if (total) {
    const trend = (d.trend || []).map(([y, v]) => [parseInt(y, 10), v]).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    chapters.push({ kind: 'pop', color: UN_BLUE, vals: popVals, value: total, births, trend, share: worldPop ? (total / worldPop) * 100 : null,
      year: d.agg[cfg.population] ? d.agg[cfg.population][0] : '' });
  }
  for (const ind of cfg.indicators) {
    const vals = fresh(d.values[ind.dcid]);
    const n = Object.keys(vals).length;
    const agg = d.agg[ind.dcid];
    let value = null, year = '', computed = '';
    if (agg && Number.isFinite(agg[1])) { value = agg[1]; year = agg[0]; }
    else if (n >= 2) {
      let s = 0, w = 0;
      for (const [c, x] of Object.entries(vals)) { const k = ind.weight === 'pop' ? popOf(c) : 1; if (k > 0) { s += x[1] * k; w += k; } }
      if (w > 0) { value = s / w; computed = ind.weight === 'pop' ? 'pop' : 'plain'; }
      year = String(Math.max(...Object.values(vals).map(x => parseInt(x[0], 10) || 0)));
    }
    if (value === null || n < 1) continue;
    // Every country at the same level (e.g. 100 % with electricity): nothing to tell, the other chapters get the time
    const vs = Object.values(vals).map(x => x[1]);
    if (vs.length > 1 && Math.max(...vs) - Math.min(...vs) < Math.pow(10, -(ind.decimals ?? 1)) * 5) continue;
    const world = data.world && data.world[ind.dcid] ? data.world[ind.dcid][1] : null;
    chapters.push({ kind: 'ind', ind, color: GOAL_COLORS[ind.goal] || UN_BLUE, vals, value, year, computed, world });
  }
  if (!chapters.length) return null;
  return { r, d, members, total, chapters };
}

/* ---------- Map ---------- */
const ringPts = (flat, q) => { const p = []; for (let i = 0; i + 1 < flat.length; i += 2) p.push([flat[i] / q, flat[i + 1] / q]); return p; };
const ringLen = flat => flat.length;
function mainRing(shape) { return shape.reduce((m, r) => (ringLen(r) > ringLen(m) ? r : m), shape[0]); }

function projection(m) {
  const q = geo.q || 50;
  // Countries with people decide the frame (no empty islands far away)
  const frame = m.members.filter(c => (m.chapters[0] && m.chapters[0].kind === 'pop') ? m.chapters[0].vals[c] : true);
  const use = frame.length ? frame : m.members;
  const mains = use.map(c => ringPts(mainRing(geo.shapes[c]), q));
  const width = shift => {
    let a = Infinity, b = -Infinity;
    for (const ring of mains) {
      const sh = shift && ring[0][0] < 0 ? 360 : 0;
      for (const [x] of ring) { a = Math.min(a, x + sh); b = Math.max(b, x + sh); }
    }
    return [a, b];
  };
  const [a0, b0] = width(false), [a1, b1] = width(true);
  const shift = (b1 - a1) < (b0 - a0) - 1;
  const [minX, maxX] = shift ? [a1, b1] : [a0, b0];
  let minY = Infinity, maxY = -Infinity;
  for (const ring of mains) for (const [, y] of ring) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const mid = ((minY + maxY) / 2) * Math.PI / 180;
  const k = Math.max(0.35, Math.cos(mid));
  const pad = { l: 80, r: 80, t: 90, b: 40 };
  const bw = Math.max(2, (maxX - minX) * k), bh = Math.max(2, maxY - minY);
  const s = Math.min((W - pad.l - pad.r) / bw, (H - pad.t - pad.b) / bh, 90);
  const ox = pad.l + ((W - pad.l - pad.r) - bw * s) / 2, oy = pad.t + ((H - pad.t - pad.b) - bh * s) / 2;
  const toXY = (x, y, sh) => [ox + ((x + sh) - minX) * k * s, oy + (maxY - y) * s];
  return { q, shift, toXY };
}
function ringPath(flat, P) {
  const q = P.q;
  const sh = P.shift && flat[0] / q < 0 ? 360 : 0;
  let d = '';
  const pts = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const [x, y] = P.toXY(flat[i] / q, flat[i + 1] / q, sh);
    pts.push([x, y]);
    d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
  }
  return { d: d + 'Z', pts };
}
function centroid(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    a += f; cx += (pts[j][0] + pts[i][0]) * f; cy += (pts[j][1] + pts[i][1]) * f;
  }
  if (Math.abs(a) < 1e-6) {
    const n = pts.length || 1;
    return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

function drawMap(m) {
  const box = $('map');
  box.innerHTML = '';
  const P = projection(m);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}` });
  const zoom = svgEl('g', { class: 'zoom' });
  const world = svgEl('g', { class: 'world' });
  const land = svgEl('g', { class: 'land' });
  const set = new Set(m.members);
  let bg = '';
  for (const [c, shape] of Object.entries(geo.shapes)) {
    if (set.has(c)) continue;
    for (const r of shape) if (r.length >= 6) bg += ringPath(r, P).d;
  }
  world.appendChild(svgEl('path', { d: bg }));
  const groups = {};
  for (const c of m.members) {
    const g = svgEl('g', { class: 'c' });
    let main = null, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const mr = mainRing(geo.shapes[c]);
    for (const r of geo.shapes[c]) {
      const { d, pts } = ringPath(r, P);
      for (const [x, y] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
      if (r === mr) main = pts;
      if (r.length >= 6) g.appendChild(svgEl('path', { d }));
    }
    const [cx, cy] = centroid(main);
    // Small islands get a dot so that their colour can be seen
    if (Math.max(maxX - minX, maxY - minY) < 10) g.appendChild(svgEl('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: 8 }));
    g.style.transitionDelay = `${(0.3 + (Math.min(W, Math.max(0, cx)) / W) * 1.4).toFixed(2)}s`;
    land.appendChild(g);
    groups[c] = { g, cx, cy };
  }
  zoom.append(world, land);
  svg.appendChild(zoom);
  box.appendChild(svg);
  const legend = document.createElement('div');
  legend.className = 'rg-legend';
  legend.id = 'legend';
  box.appendChild(legend);
  later(() => { for (const k in groups) groups[k].g.style.transitionDelay = ''; }, 3200);
  return groups;
}

function mix(t, rgb) {
  const hex = rgb.replace('#', '');
  const to = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  const c = LOW.map((a, i) => Math.round(a + (to[i] - a) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function paint(groups, ch) {
  const entries = Object.entries(ch.vals).filter(([c]) => groups[c]);
  const tf = ch.kind === 'pop' ? v => Math.log10(Math.max(1, v)) : v => v;
  const vs = entries.map(([, x]) => tf(x[1]));
  const lo = Math.min(...vs), hi = Math.max(...vs);
  for (const [c, o] of Object.entries(groups)) {
    const x = ch.vals[c];
    const kids = o.g.querySelectorAll('path, circle');
    if (!x) { kids.forEach(k => { k.style.fill = '#1F3B63'; }); o.g.style.opacity = '.5'; continue; }
    const t = hi > lo ? (tf(x[1]) - lo) / (hi - lo) : 1;
    const f = mix(0.18 + 0.82 * t, ch.color);
    kids.forEach(k => { k.style.fill = f; });
    o.g.style.opacity = '';
  }
}

function pins(groups, ch, hi, lo) {
  const box = $('map');
  box.querySelectorAll('.pin').forEach(p => p.remove());
  const made = [];
  const add = (c, cls, label, val) => {
    const o = groups[c];
    if (!o) return null;
    const p = document.createElement('div');
    p.className = `pin ${cls}`;
    p.style.left = `${o.cx}px`; p.style.top = `${o.cy}px`;
    p.innerHTML = `<i></i><div class="tag"><b></b><span></span></div>`;
    p.querySelector('b').textContent = label;
    p.querySelector('span').textContent = val;
    if (o.cy < 130) p.classList.add('below');
    if (o.cx < 230) p.classList.add('right');
    else if (o.cx > W - 230) p.classList.add('left');
    box.appendChild(p);
    made.push({ p, o });
    return p;
  };
  const fv = ch.kind === 'pop' ? v => compact.format(v) : v => fmt(ch.ind, v);
  if (hi) add(hi[0], 'high', cname(hi[0]), fv(hi[1][1]));
  if (lo && lo[0] !== (hi && hi[0])) add(lo[0], 'low', cname(lo[0]), fv(lo[1][1]));
  // Two tags too close: the higher point keeps its tag above, the lower one goes under; side by side when level
  if (made.length === 2) {
    const [A, B] = made;
    const dx = Math.abs(A.o.cx - B.o.cx), dy = Math.abs(A.o.cy - B.o.cy);
    if (dx < 340 && dy < 180) {
      const [up, down] = A.o.cy <= B.o.cy ? [A, B] : [B, A];
      if (dy >= 60 && down.o.cy < H - 130 && up.o.cy > 130) { up.p.classList.remove('below'); down.p.classList.add('below'); }
      else {
        const [l, r] = A.o.cx <= B.o.cx ? [A, B] : [B, A];
        l.p.classList.remove('right'); l.p.classList.add('left');
        r.p.classList.remove('left'); r.p.classList.add('right');
        if (dy < 60) {
          const below = Math.min(l.o.cy, r.o.cy) < 130;
          [l, r].forEach(x => x.p.classList.toggle('below', below));
          l.p.classList.add('pair-l'); r.p.classList.add('pair-r');
        }
      }
    }
  }
  return made.map(x => x.p);
}

/* ---------- Chapter card ---------- */
function ranked(vals) {
  return Object.entries(vals).filter(([, x]) => Number.isFinite(x[1])).sort((a, b) => b[1][1] - a[1][1]);
}
function card(m, ch) {
  const el = document.createElement('div');
  el.className = 'chap';
  el.style.setProperty('--chap', ch.color);
  const rk = ranked(ch.vals);
  const hi = rk[0], lo = rk.length > 1 ? rk[rk.length - 1] : null;
  const who = m.r.group ? T.grp : T.region;
  if (ch.kind === 'pop') {
    const cp = compactParts(ch.value);
    const share = ch.share;
    el.innerHTML = `
      <div class="top"><div class="txt">
        <p class="lbl"></p>
        <p class="val"><span class="num"></span><small></small></p>
        <p class="note"></p>
      </div></div>
      <div class="cmp"><span></span><div class="bar"><i></i><span></span></div></div>
      <div class="duo"><div class="t"><p></p><b></b><span></span></div><div class="t low"><p></p><b></b><span></span></div></div>`;
    el.querySelector('.lbl').textContent = T.pop + (ch.year ? ` · ${ch.year}` : '');
    el.querySelector('.val small').textContent = cp.word || '';
    const notes = [];
    if (ch.births) notes.push(T.births(nf(0).format(Math.round(ch.births / 365 / 100) * 100)));
    if (share) notes.push(`${nf(share < 10 ? 1 : 0).format(share)} % ${T.popShare}`);
    el.querySelector('.note').textContent = notes.join(' · ');
    el.querySelector('.cmp').remove();
    const num = el.querySelector('.num');
    num.textContent = nf(cp.dec).format(cp.n);
    el._count = () => countUp(num, 0, cp.n, 1600, v => nf(cp.dec).format(v));
    fillDuo(el, [T.most, T.least], hi, lo, v => compact.format(v));
    // Population since 2000: line and change
    const tp = ch.trend;
    if (tp.length >= 2) {
      const [y0, v0] = tp[0], [y1, v1] = tp[tp.length - 1];
      const rel = ((v1 - v0) / v0) * 100;
      const chip = document.createElement('span');
      chip.className = 'trend';
      chip.textContent = `${rel >= 0 ? '▲ +' : '▼ −'}${nf(Math.abs(rel) < 10 ? 1 : 0).format(Math.abs(rel))} % ${T.since} ${y0}`;
      chip.style.marginTop = '10px';
      el.querySelector('.note').after(chip);
      const sw = 860, sh = 74;
      const lo2 = Math.min(...tp.map(p => p[1])), hi2 = Math.max(...tp.map(p => p[1]));
      const X = y => ((y - y0) / Math.max(1, y1 - y0)) * sw, Y = v => sh - 4 - ((v - lo2) / Math.max(1, hi2 - lo2)) * (sh - 12);
      const dLine = tp.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
      const box = document.createElement('div');
      box.className = 'spark';
      const svg = svgEl('svg', { viewBox: `0 0 ${sw} ${sh}`, preserveAspectRatio: 'none' });
      const defs = svgEl('defs', {});
      const grad = svgEl('linearGradient', { id: 'sparkfill', x1: 0, y1: 0, x2: 0, y2: 1 });
      grad.append(svgEl('stop', { offset: 0, 'stop-color': UN_BLUE, 'stop-opacity': .45 }), svgEl('stop', { offset: 1, 'stop-color': UN_BLUE, 'stop-opacity': 0 }));
      defs.appendChild(grad);
      const area = svgEl('path', { class: 'area', d: `${dLine}L${sw} ${sh}L0 ${sh}Z`, fill: 'url(#sparkfill)' });
      const line = svgEl('path', { class: 'line', d: dLine });
      svg.append(defs, area, line);
      const yrs = document.createElement('div');
      yrs.className = 'yrs';
      yrs.innerHTML = `<span>${y0} · ${compact.format(v0)}</span><span>${y1} · ${compact.format(v1)}</span>`;
      box.append(svg, yrs);
      el.querySelector('.duo').before(box);
      const prev = el._count;
      el._count = () => { prev(); drawPath(line, 1800, 300); };
    }
  } else {
    const ind = ch.ind;
    const unit = unitOf(ind);
    const showUnit = unit.trim();
    el.innerHTML = `
      <div class="top"><img class="icon" alt=""><div class="txt">
        <p class="lbl"></p>
        <p class="val"><span class="num"></span><small></small></p>
        <p class="note"></p>
      </div></div>
      <div class="cmp"><span class="a"></span><div class="bar r"><i></i><span></span></div><span class="b"></span><div class="bar w"><i></i><span></span></div></div>
      <div class="duo"><div class="t"><p></p><b></b><span></span></div><div class="t low"><p></p><b></b><span></span></div></div>`;
    el.querySelector('.icon').src = `../sdg-icons/${LANG}/goal-${String(ind.goal).padStart(2, '0')}.png`;
    el.querySelector('.lbl').textContent = tr(ind.label);
    el.querySelector('.val small').textContent = showUnit;
    const notes = [`${T.data} ${ch.year}`];
    if (ch.computed) notes.push(ch.computed === 'pop' ? T.meanPop : T.mean);
    el.querySelector('.note').textContent = notes.join(' · ');
    const num = el.querySelector('.num');
    const dec = ind.decimals ?? 1;
    num.textContent = nf(dec).format(ch.value);
    el._count = () => countUp(num, 0, ch.value, 1500, v => nf(dec).format(v));
    const cmp = el.querySelector('.cmp');
    if (Number.isFinite(ch.world)) {
      const max = unit === '%' ? 100 : Math.max(ch.value, ch.world) * 1.12;
      cmp.querySelector('.a').textContent = who;
      cmp.querySelector('.b').textContent = T.world;
      cmp.querySelector('.r span').textContent = fmt(ind, ch.value);
      cmp.querySelector('.w span').textContent = fmt(ind, ch.world);
      cmp.dataset.r = String(Math.max(2, (ch.value / max) * 100));
      cmp.dataset.w = String(Math.max(2, (ch.world / max) * 100));
      const diff = ch.value - ch.world;
      const small = Math.abs(diff) < Math.pow(10, -dec) * 5;
      const chip = document.createElement('span');
      let kind = '';
      if (!small && ind.better) kind = (diff > 0) === (ind.better === 'up') ? 'good' : 'bad';
      chip.className = `trend ${kind}`;
      const u = unit === '%' ? ` ${T.pts}` : unit;
      chip.textContent = small ? `■ ${T.same}` : `${diff > 0 ? '▲' : '▼'} ${nf(dec).format(Math.abs(diff))}${u} ${diff > 0 ? T.above : T.below}`;
      el.querySelector('.note').after(chip);
      chip.style.marginTop = '10px';
    } else cmp.remove();
    fillDuo(el, [T.high, T.low], hi, lo, v => fmt(ind, v));
  }
  return { el, hi, lo };
}
function fillDuo(el, labels, hi, lo, f) {
  const tiles = el.querySelectorAll('.duo .t');
  [[hi, 0], [lo, 1]].forEach(([x, i]) => {
    const t = tiles[i];
    if (!x) { t.style.visibility = 'hidden'; return; }
    t.querySelector('p').textContent = labels[i];
    t.querySelector('b').textContent = cname(x[0]);
    t.querySelector('span').textContent = f(x[1][1]);
  });
}

/* ---------- Story ---------- */
function steps(n) {
  const nav = $('steps');
  nav.innerHTML = '';
  for (let i = 0; i < n; i++) nav.appendChild(document.createElement('i')).appendChild(document.createElement('b'));
}
function runStep(i, ms) {
  const items = $('steps').querySelectorAll('i');
  items.forEach((it, k) => {
    it.classList.toggle('done', k < i);
    it.classList.remove('run');
    it.querySelector('b').style.transition = 'none';
    it.querySelector('b').style.width = k < i ? '100%' : '0';
  });
  const it = items[i];
  if (!it) return;
  const b = it.querySelector('b');
  void b.offsetWidth;
  b.style.transition = `width ${ms}ms linear`;
  b.style.width = '100%';
}

function showChapter(m, groups, i, ms) {
  const holder = $('chap');
  const old = holder.querySelector('.chap');
  const ch = m.chapters[i];
  $('map').querySelectorAll('.pin').forEach(p => p.classList.remove('on'));
  $('legend').classList.remove('on');
  if (old) { old.classList.remove('in'); old.classList.add('out'); }
  runStep(i, ms);
  later(() => {
    if (old) old.remove();
    const { el, hi, lo } = card(m, ch);
    holder.appendChild(el);
    void el.offsetWidth;
    el.classList.add('in');
    el._count();
    const cmp = el.querySelector('.cmp');
    if (cmp) later(() => {
      const r = cmp.querySelector('.bar.r i, .bar:not(.w) i');
      if (r) r.style.width = `${cmp.dataset.r || cmp.dataset.w}%`;
      const w = cmp.querySelector('.bar.w i');
      if (w) w.style.width = `${cmp.dataset.w}%`;
    }, 60);
    paint(groups, ch);
    $('stage').style.setProperty('--chap', ch.color);
    const lg = $('legend');
    lg.style.setProperty('--chap', ch.color);
    lg.innerHTML = '<span></span><i></i><span></span>';
    const sorted = ranked(ch.vals);
    if (sorted.length > 1) {
      const f = ch.kind === 'pop' ? v => compact.format(v) : v => fmt(ch.ind, v);
      lg.children[0].textContent = f(sorted[sorted.length - 1][1][1]);
      lg.children[2].textContent = f(sorted[0][1][1]);
      later(() => lg.classList.add('on'), 900);
    }
    const ps = pins(groups, ch, hi, lo);
    ps.forEach((p, k) => later(() => p.classList.add('on'), 1100 + k * 500));
  }, old ? 450 : 0);
}

function playRegion(m) {
  clearTimers();
  const main = $('rg');
  main.classList.remove('show');
  $('kick').textContent = m.r.group ? T.group : T.kick;
  $('count').textContent = '';
  const name = $('name');
  name.textContent = tr(m.r.name);
  name.style.fontSize = '';
  // Long names (groupings) get smaller to stay on two lines at most
  const len = name.textContent.length;
  name.style.fontSize = len > 30 ? '64px' : len > 22 ? '80px' : '96px';
  const popTxt = m.total ? ` · <b>${compact.format(m.total)}</b> ${T.inhabitants}` : '';
  $('sub').innerHTML = `<b>${T.countries(m.members.length)}</b>${popTxt}`;
  $('chap').innerHTML = '';
  const groups = drawMap(m);
  steps(m.chapters.length);
  void main.offsetWidth;
  requestAnimationFrame(() => main.classList.add('show'));
  const intro = 2400;
  const per = (STORY_MS - intro) / m.chapters.length;
  m.chapters.forEach((_, i) => later(() => showChapter(m, groups, i, i === 0 ? per + intro - 1000 : per), i === 0 ? 1000 : intro + per * i));
  later(() => {
    main.classList.add('fading');
    later(() => { main.classList.remove('fading'); next(); }, 750);
  }, STORY_MS - 750);
}

/* ---------- Rotation ---------- */
const dayIndex = () => {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: TZ }));
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
};
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { return null; } return null; }
function firstIndex() {
  const want = params.get('region');
  if (want) {
    const i = list.findIndex(m => m.r.dcid.toLowerCase() === want.toLowerCase());
    if (i >= 0) return i;
    const n = parseInt(want, 10);
    if (n >= 1 && n <= list.length) return n - 1;
  }
  if (params.get('mode') === 'day') return dayIndex() % list.length;
  const saved = parseInt(store('focus-region-next'), 10);
  return Number.isFinite(saved) ? saved % list.length : dayIndex() % list.length;
}
function next() {
  if (!list.length) return;
  const fixed = params.get('region') || params.get('mode') === 'day';
  cur = cur < 0 ? firstIndex() : (fixed ? (params.get('mode') === 'day' && !params.get('region') ? dayIndex() % list.length : cur) : (cur + 1) % list.length);
  store('focus-region-next', String((cur + 1) % list.length));
  playRegion(list[cur]);
}

/* ---------- Start ---------- */
async function load() {
  const [c, d, g] = await Promise.all([loadNewest('regions.json'), loadNewest('regions-data.json'), fetchJSON(`../regions-geo.json`).catch(() => null)]);
  if (!c || !d || !d.regions || !g || !g.shapes) return false;
  cfg = c; data = d; geo = g;
  list = cfg.regions.map(r => { try { return buildModel(r); } catch (e) { console.warn('[region]', r.dcid, e); return null; } }).filter(Boolean);
  showUpdated(data);
  return list.length > 0;
}
async function start() {
  chrome(T.title, T.tagline);
  $('loading').textContent = T.loading;
  let ok = false;
  try { ok = await load(); } catch (e) { console.warn('[region]', e); }
  if (!ok) { setTimeout(start, 5 * 60 * 1000); return; }
  next();
}
start();
