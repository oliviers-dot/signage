// The 17 Sustainable Development Goals, one per slide, with world indicators from UN System Data Commons.
// Each page (sdg-fr/, sdg-en/, sdg-es/) sets <html lang>. Goals and indicators: ../sdg-goals.json.
// Values: ../undata.json, written every day by the workflow scripts/undata.mjs.
// Optional sdg-*/config.json: { "slide_seconds": 16, "goals": [1, 2, 3] }. Test one goal with ?goal=7.
'use strict';

const T = {
  fr: { title: 'Objectifs mondiaux', tagline: 'Les 17 objectifs de développement durable', goal: 'Objectif', of: 'sur', since: 'depuis', pts: 'pts',
        good: 'progrès', bad: 'recul', latest: 'Dernière donnée', world: 'Monde', only: 'Une seule mesure mondiale à ce jour', loading: 'Chargement des données…' },
  en: { title: 'Global Goals', tagline: 'The 17 Sustainable Development Goals', goal: 'Goal', of: 'of', since: 'since', pts: 'pts',
        good: 'progress', bad: 'setback', latest: 'Latest data', world: 'World', only: 'Only one global measurement so far', loading: 'Loading data…' },
  es: { title: 'Objetivos Mundiales', tagline: 'Los 17 Objetivos de Desarrollo Sostenible', goal: 'Objetivo', of: 'de', since: 'desde', pts: 'pts',
        good: 'avance', bad: 'retroceso', latest: 'Último dato', world: 'Mundo', only: 'Una sola medición mundial hasta ahora', loading: 'Cargando datos…' }
}[LANG];

const DEFAULTS = { slide_seconds: 16, goals: null };
let cfg = { ...DEFAULTS };
let goals = [];
let data = null;
let order = [];
let pos = -1;
let timer = null;

/* ---------- Indicators ---------- */
function points(ind) {
  const s = data && data.series && data.series[ind.dcid];
  if (!s || !s.points || !s.points.length) return [];
  const scale = ind.scale || 1;
  const all = s.points.map(([y, v]) => [parseInt(y, 10), v * scale]).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])).sort((a, b) => a[0] - b[0]);
  const recent = all.filter(p => p[0] >= 2000);
  return recent.length >= 2 ? recent : all;
}
const unitOf = ind => tr(ind.unit) || '';
function fmtVal(ind, v) {
  const s = nf(ind.decimals ?? 1).format(v);
  return ind.sign && v > 0 ? `+${s}` : s;
}

function trend(ind, pts) {
  if (pts.length < 2) return null;
  const [y0, v0] = pts[0];
  const [, v1] = pts[pts.length - 1];
  const diff = v1 - v0;
  let text;
  if (unitOf(ind) === '%' && !ind.sign) text = `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${nf(1).format(Math.abs(diff))} ${T.pts}`;
  else if (ind.sign) text = '';
  else {
    const rel = v0 ? (diff / Math.abs(v0)) * 100 : 0;
    text = `${rel > 0 ? '+' : rel < 0 ? '−' : ''}${nf(Math.abs(rel) < 10 ? 1 : 0).format(Math.abs(rel))} %`;
  }
  if (!text) return null;
  const arrow = diff > 0 ? '▲' : diff < 0 ? '▼' : '■';
  let kind = '';
  if (ind.better && diff) kind = (diff > 0) === (ind.better === 'up') ? 'good' : 'bad';
  return { text: `${arrow} ${text} ${T.since} ${y0}`, kind };
}

function chart(pts, box) {
  const W = 400, H = 170;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' });
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = (y1 - y0 || Math.abs(y1) || 1) * 0.18;
  y0 -= pad; y1 += pad;
  const X = x => 8 + (x - x0) / (x1 - x0 || 1) * (W - 16);
  const Y = y => H - 8 - (y - y0) / (y1 - y0 || 1) * (H - 16);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
  const gid = `g${Math.random().toString(36).slice(2, 8)}`;
  const defs = svgEl('defs', {});
  const grad = svgEl('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(svgEl('stop', { offset: '0', 'stop-color': 'var(--goal)', 'stop-opacity': '.75' }), svgEl('stop', { offset: '1', 'stop-color': 'var(--goal)', 'stop-opacity': '0' }));
  defs.append(grad);
  const area = svgEl('path', { class: 'area', d: `${d} L${X(x1).toFixed(1)},${H} L${X(x0).toFixed(1)},${H} Z`, fill: `url(#${gid})` });
  const line = svgEl('path', { class: 'line', d, 'vector-effect': 'non-scaling-stroke' });
  svg.append(defs, area, line);
  box.append(svg);
  // The end dot is drawn in HTML so it stays round when the chart stretches
  const last = pts[pts.length - 1];
  const dot = document.createElement('div');
  dot.className = 'enddot';
  dot.style.left = `${X(last[0]) / W * 100}%`;
  dot.style.top = `${Y(last[1]) / H * 100}%`;
  dot.innerHTML = '<i class="ring"></i><i class="dot"></i>';
  const years = document.createElement('div');
  years.className = 'years';
  years.innerHTML = `<span>${x0}</span><span>${x1}</span>`;
  const holder = document.createElement('div');
  holder.className = 'plot';
  box.insertBefore(holder, svg); holder.append(svg, dot);
  box.append(years);
  return line;
}

function card(ind, count) {
  const pts = points(ind);
  if (!pts.length) return null;
  const el = document.createElement('article');
  el.className = `card${count >= 3 ? ' three' : ''}`;
  const last = pts[pts.length - 1];
  const unit = unitOf(ind);
  const tdn = trend(ind, pts);
  el.innerHTML = `<div class="txt"><p class="lbl"></p><div class="val"><span class="num"></span><small></small></div><div class="meta"></div></div><div class="chart"></div>`;
  el.querySelector('.lbl').textContent = tr(ind.label);
  el.querySelector('small').textContent = unit.trim();
  if (!unit) el.querySelector('small').remove();
  else if (!unit.startsWith(' ')) el.querySelector('small').style.marginLeft = '0';
  const meta = el.querySelector('.meta');
  if (tdn) { const t = document.createElement('span'); t.className = `trend ${tdn.kind}`; t.textContent = tdn.text; meta.append(t); }
  const y = document.createElement('span'); y.textContent = `${T.world} · ${last[0]}`; meta.append(y);
  const box = el.querySelector('.chart');
  let line = null;
  if (pts.length >= 2) line = chart(pts, box);
  else {
    box.innerHTML = '<div class="gauge"><i></i></div><p class="note"></p>';
    box.querySelector('.note').textContent = T.only;
    if (unit !== '%') box.querySelector('.gauge').remove();
  }
  el.run = () => {
    const num = el.querySelector('.num');
    const from = pts.length >= 2 ? pts[0][1] : 0;
    countUp(num, from, last[1], 1700, v => fmtVal(ind, v));
    if (line) drawPath(line, 1700, 200);
    const g = el.querySelector('.gauge i');
    if (g) requestAnimationFrame(() => { g.style.width = `${Math.max(0, Math.min(100, last[1]))}%`; });
  };
  el.querySelector('.num').textContent = fmtVal(ind, from0(pts));
  return el;
}
const from0 = pts => (pts.length >= 2 ? pts[0][1] : 0);

/* ---------- Goal statement: sized to fill its space, then typed ---------- */
let typing = null;
function fitText(el) {
  const side = el.parentElement;
  let size = 50;
  el.style.fontSize = `${size}px`;
  while (size > 26 && side.scrollHeight > side.clientHeight + 1) { size -= 2; el.style.fontSize = `${size}px`; }
}
// The web fonts can arrive after the first measure: measure again once they are there
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fitText($('goal-text')));
function typewrite(el, text) {
  clearTimeout(typing);
  // Largest size (46 px down to 28 px) at which the whole statement fits next to the icon
  el.textContent = text;
  fitText(el);
  if (reduced) return;
  const shown = document.createElement('span');
  const caret = document.createElement('span'); caret.className = 'caret';
  const rest = document.createElement('span'); rest.className = 'ghosted'; rest.textContent = text;
  el.textContent = ''; el.append(shown, caret, rest);
  const chars = [...text];
  const step = Math.max(18, Math.min(45, 2600 / chars.length));
  let i = 0;
  const type = () => {
    i++;
    shown.textContent = chars.slice(0, i).join('');
    rest.textContent = chars.slice(i).join('');
    if (i < chars.length) typing = setTimeout(type, step * (chars[i - 1] === ',' ? 4 : 1));
    else caret.classList.add('done');
  };
  typing = setTimeout(type, 550);
}

/* ---------- Slides ---------- */
// Official SDG icons in the screen's language (sdg-icons/, copied from un.org by the workflow sdg-icons.yml)
const iconUrl = n => `../sdg-icons/${LANG}/goal-${String(n).padStart(2, '0')}.png`;
function preloadIcon(n) { const i = new Image(); i.src = iconUrl(n); }

function wheel() {
  const w = $('wheel');
  if (w.children.length !== 17) {
    w.innerHTML = '';
    for (let n = 1; n <= 17; n++) {
      const g = goals.find(x => x.n === n);
      const i = document.createElement('i');
      i.textContent = n;
      i.style.background = g ? g.color : '#555';
      w.append(i);
    }
  }
  const cur = order[pos];
  [...w.children].forEach((i, k) => { i.classList.toggle('on', k + 1 === cur.n); i.classList.toggle('done', k + 1 < cur.n); });
}

async function show(goal) {
  const hero = $('hero');
  const cards = $('cards');
  const secs = Math.max(8, cfg.slide_seconds || 16) + (goal.indicators.length >= 3 ? 3 : 0);

  // Out: cards slide away, the new colour wipes across the hero
  [...cards.children].forEach(c => { c.classList.remove('in'); c.classList.add('out'); });
  hero.classList.remove('show');
  const wipe = $('wipe');
  wipe.style.setProperty('--next', goal.color);
  wipe.classList.remove('go'); void wipe.offsetWidth;
  if (!reduced) { wipe.classList.add('go'); await sleep(650); }

  // In
  document.documentElement.style.setProperty('--goal', goal.color);
  $('tint').style.backgroundColor = goal.color;
  wipe.classList.remove('go');
  $('kicker').textContent = `${T.goal} ${goal.n} ${T.of} 17`;
  $('icon').src = iconUrl(goal.n);
  $('icon').alt = `${goal.n}. ${tr(goal.title)}`;
  typewrite($('goal-text'), tr(goal.text));
  void hero.offsetWidth;
  hero.classList.add('show');
  wheel();

  cards.innerHTML = '';
  const list = goal.indicators.map(i => card(i, goal.indicators.length)).filter(Boolean);
  list.forEach(c => cards.append(c));
  list.forEach((c, k) => setTimeout(() => { c.classList.add('in'); c.run(); }, reduced ? 0 : 350 + k * 260));

  const bar = $('bar');
  bar.classList.remove('run'); bar.style.transitionDuration = '0s'; void bar.offsetWidth;
  if (order.length > 1) { bar.style.transitionDuration = `${secs}s`; bar.classList.add('run'); }
  return secs;
}

async function next() {
  clearTimeout(timer);
  if (!order.length) return;
  pos = (pos + 1) % order.length;
  const secs = await show(order[pos]);
  timer = setTimeout(next, secs * 1000);
  preloadIcon(order[(pos + 1) % order.length].n);
}

/* ---------- Start ---------- */
async function load() {
  try { cfg = { ...DEFAULTS, ...(await fetchJSON(`config.json?t=${Date.now()}`)) }; } catch (_) {}
  try { const g = await fetchJSON(`../sdg-goals.json?t=${Date.now()}`); goals = g.goals || goals; } catch (_) {}
  const d = await loadUndata();
  if (d) data = d;
  showUpdated(data);
  const only = new URLSearchParams(location.search).get('goal');
  const pick = only ? [parseInt(only, 10)] : (Array.isArray(cfg.goals) && cfg.goals.length ? cfg.goals : null);
  const fresh = goals.filter(g => !pick || pick.includes(g.n));
  const changed = fresh.map(g => g.n).join() !== order.map(g => g.n).join();
  if (changed) {
    const cur = order[pos];
    order = fresh;
    pos = cur ? order.findIndex(g => g.n === cur.n) : -1;
  }
  if (!timer && order.length && data) next();
  $('loading').hidden = !!data;
}

chrome(T.title, T.tagline);
$('loading').textContent = T.loading;
load();
setInterval(load, 30 * 60000);
