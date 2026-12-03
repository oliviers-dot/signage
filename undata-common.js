// Shared by the SDG screens (sdg.js) and the world population counter (population.js):
// language, stage scaling, header clock, and reading undata.json + sdg-goals.json.
'use strict';

const LANG = ['fr', 'es'].includes(document.documentElement.lang) ? document.documentElement.lang : 'en';
const LOCALE = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' }[LANG];
const TZ = 'America/New_York';
const COMMON = {
  fr: { org: 'Nations<br>Unies', source: 'Source : UN System Data Commons', updated: 'Données lues le', city: 'New York' },
  en: { org: 'United<br>Nations', source: 'Source: UN System Data Commons', updated: 'Data read on', city: 'New York' },
  es: { org: 'Naciones<br>Unidas', source: 'Fuente: UN System Data Commons', updated: 'Datos leídos el', city: 'Nueva York' }
}[LANG];

// Missing elements never stop the screen (e.g. a cached page and a newer script)
const $ = id => document.getElementById(id) || document.createElement('div');
const tr = v => (v && typeof v === 'object') ? (v[LANG] ?? v.en ?? '') : (v ?? '');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- Stage scaling ---------- */
function fit() {
  const stage = $('stage');
  const s = Math.min(innerWidth / 1080, innerHeight / 1920);
  stage.style.transform = `scale(${s})`;
  stage.style.left = `${(innerWidth - 1080 * s) / 2}px`;
  stage.style.top = `${(innerHeight - 1920 * s) / 2}px`;
}
addEventListener('resize', fit);
fit();

/* ---------- Header ---------- */
const clockFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const dayFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDay = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' });
function tickClock() {
  const [h, m] = clockFmt.format(new Date()).split(':');
  $('hh').textContent = h; $('mm').textContent = m;
  $('date').textContent = cap(dayFmt.format(new Date()));
}
function chrome(title, tagline) {
  $('wordmark').innerHTML = COMMON.org;
  $('title').textContent = title;
  document.title = title;
  $('tagline').textContent = tagline;
  $('src').textContent = COMMON.source;
  $('city').textContent = COMMON.city;
  tickClock();
  setInterval(tickClock, 1000);
}
function showUpdated(data) {
  const t = data && Date.parse(data.fetched_at);
  $('upd-text').textContent = Number.isFinite(t) ? `${COMMON.updated} ${shortDay.format(t)}` : '';
}

/* ---------- Data ---------- */
async function fetchJSON(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(t); }
}
// Reads the published copy and the repository copy (GitHub Pages can lag), keeps the most recent
async function loadUndata() {
  const urls = [`../undata.json?t=${Date.now()}`];
  if (location.hostname.endsWith('.github.io')) {
    const owner = location.hostname.split('.')[0];
    const repo = location.pathname.split('/').filter(Boolean)[0];
    if (repo) urls.push(`https://raw.githubusercontent.com/${owner}/${repo}/main/undata.json?t=${Date.now()}`);
  }
  const copies = await Promise.allSettled(urls.map(fetchJSON));
  return copies.filter(c => c.status === 'fulfilled' && c.value && c.value.series).map(c => c.value)
    .sort((a, b) => Date.parse(b.fetched_at || 0) - Date.parse(a.fetched_at || 0))[0] || null;
}

/* ---------- Numbers and animation ---------- */
const nf = (d, opts = {}) => new Intl.NumberFormat(LOCALE, { minimumFractionDigits: d, maximumFractionDigits: d, ...opts });
const easeOut = t => 1 - Math.pow(1 - t, 3);
// Counts an element's number from `from` to `to`
function countUp(el, from, to, ms, format) {
  if (reduced) { el.textContent = format(to); return; }
  const t0 = performance.now();
  const step = now => {
    const k = Math.min(1, (now - t0) / ms);
    el.textContent = format(from + (to - from) * easeOut(k));
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
// Draws an SVG path from start to end
function drawPath(path, ms, delay = 0) {
  const len = path.getTotalLength();
  path.style.strokeDasharray = `${len}`;
  path.style.strokeDashoffset = reduced ? '0' : `${len}`;
  if (reduced) return;
  path.getBoundingClientRect();
  path.style.transition = `stroke-dashoffset ${ms}ms cubic-bezier(.45,0,.2,1) ${delay}ms`;
  requestAnimationFrame(() => { path.style.strokeDashoffset = '0'; });
}
const SVGNS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => { const n = document.createElementNS(SVGNS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };

// Fresh start twice a day for players that run for weeks
setTimeout(() => location.reload(), 12 * 3600 * 1000);
