// Shared script of the UN News screens. Each page (news-en/, news-fr/) sets <html lang> and
// reads news.json + config.json from its own folder. The GitHub Action scripts/news.mjs writes news.json.
// When news.css or news.js change, bump the build number here, in news.css (--build) and in news-*/index.html (?v= and NEWS_BUILD).
'use strict';
window.NEWS_JS_BUILD = 5;   // must match NEWS_BUILD in the pages (see the check at the bottom of news-*/index.html)

const LANG = ['fr', 'es'].includes(document.documentElement.lang) ? document.documentElement.lang : 'en';
const T = {
  en: { locale: 'en-GB', title: 'UN News', org: 'United<br>Nations', tagline: 'Global perspective. Human stories.', tag: 'UN News', read: 'Read the full story', scan: 'Scan with your phone', next: 'Up next',
        source: 'Source: UN News', updated: 'Updated', stale: 'Not updated since', sample: 'Sample data', empty: 'The latest stories from UN News will appear here shortly.', city: 'New York' },
  fr: { locale: 'fr-FR', title: 'ONU Info', org: 'Nations<br>Unies', tagline: 'L’actualité mondiale. Un regard humain.', tag: 'ONU Info', read: 'Lire l’article complet', scan: 'Scannez avec votre téléphone', next: 'À suivre',
        source: 'Source : ONU Info', updated: 'Mis à jour à', stale: 'Pas de mise à jour depuis', sample: 'Données d’exemple', empty: 'Les dernières actualités d’ONU Info s’afficheront ici sous peu.', city: 'New York' },
  es: { locale: 'es-ES', title: 'Noticias ONU', org: 'Naciones<br>Unidas', tagline: 'Mirada global. Historias humanas.', tag: 'Noticias ONU', read: 'Lea la noticia completa', scan: 'Escanee con su teléfono', next: 'A continuación',
        source: 'Fuente: Noticias ONU', updated: 'Actualizado a las', stale: 'Sin actualizar desde', sample: 'Datos de ejemplo', empty: 'Las últimas noticias de Noticias ONU aparecerán aquí en breve.', city: 'Nueva York' }
}[LANG];

const DATA_PATH = 'news.json';
const CONFIG_PATH = 'config.json';
const TZ = 'America/New_York';
const REFRESH_MS = 5 * 60000;          // re-read news.json every 5 minutes
const STALE_MS = 3 * 3600000;          // footer turns amber when the feed is older than this
const DEFAULTS = { title: T.title, tagline: T.tagline, show_logo: true, show_up_next: true, up_next_count: 2, slide_seconds: 14, max_items: 12, max_age_days: 7 };

// Missing elements never stop the screen (e.g. a cached page and a newer script)
const $ = id => document.getElementById(id) || document.createElement('div');
let cfg = { ...DEFAULTS };
let data = null;
let items = [];
let index = -1;
let timer = null;
let shownKey = '';

/* ---------- Stage scaling ---------- */
const stage = $('stage');
function fit() {
  const s = Math.min(innerWidth / 1080, innerHeight / 1920);
  stage.style.transform = `scale(${s})`;
  stage.style.left = `${(innerWidth - 1080 * s) / 2}px`;
  stage.style.top = `${(innerHeight - 1920 * s) / 2}px`;
}
addEventListener('resize', fit);
fit();

/* ---------- Dates ---------- */
const clockFmt = new Intl.DateTimeFormat(T.locale, { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const dayFmt = new Intl.DateTimeFormat(T.locale, { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortFmt = new Intl.DateTimeFormat(T.locale, { timeZone: TZ, day: 'numeric', month: 'long' });
const rel = new Intl.RelativeTimeFormat(T.locale, { numeric: 'auto' });
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function when(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 60) return cap(rel.format(-Math.max(1, min), 'minute'));
  if (min < 24 * 60) return cap(rel.format(-Math.round(min / 60), 'hour'));
  return shortFmt.format(t);
}
function tickClock() {
  const [h, m] = clockFmt.format(new Date()).split(':');
  $('hh').textContent = h; $('mm').textContent = m;   // only the digits change, so the colon keeps pulsing smoothly
  $('date').textContent = cap(dayFmt.format(new Date()));
}

/* ---------- Data ---------- */
async function fetchJSON(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(t); }
}

// Reads the published copy and the repository copy (GitHub Pages can lag a few minutes), keeps the most recent
async function load() {
  try { cfg = { ...DEFAULTS, ...(await fetchJSON(`${CONFIG_PATH}?t=${Date.now()}`)) }; } catch (_) {}
  const urls = [`${DATA_PATH}?t=${Date.now()}`];
  if (location.hostname.endsWith('.github.io')) {
    const owner = location.hostname.split('.')[0];
    const parts = location.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) urls.push(`https://raw.githubusercontent.com/${owner}/${parts[0]}/main/${parts[1]}/news.json?t=${Date.now()}`);
  }
  const copies = await Promise.allSettled(urls.map(fetchJSON));
  const best = copies.filter(c => c.status === 'fulfilled' && c.value && Array.isArray(c.value.items)).map(c => c.value)
    .sort((a, b) => Date.parse(b.fetched_at || 0) - Date.parse(a.fetched_at || 0))[0];
  if (best) data = best;
  applyChrome();
  const maxAge = (cfg.max_age_days || 7) * 86400000;
  const fresh = ((data && data.items) || []).filter(i => i && i.title && i.link);
  const recent = fresh.filter(i => !i.published || Date.now() - Date.parse(i.published) < maxAge);
  // A quiet week never leaves the screen empty: older stories are used when there are fewer than 3 recent ones
  items = (recent.length >= 3 ? recent : fresh).slice(0, Math.max(1, cfg.max_items || 12));
  const key = items.map(i => i.link).join('|');
  if (key !== shownKey) {
    // New list: keep the story on screen if it is still there, the rotation goes on from it
    const current = shownKey && index >= 0 ? shownKey.split('|')[index] : null;
    shownKey = key;
    index = Math.max(-1, items.findIndex(i => i.link === current) - 1);
    if (!timer) next();
  }
  if (!items.length) showEmpty();
}

function applyChrome() {
  $('title').textContent = cfg.title || T.title;
  document.title = cfg.title || T.title;
  $('tagline').textContent = cfg.tagline || T.tagline;
  $('wordmark').innerHTML = T.org;
  $('brand').toggleAttribute('data-hide-logo', cfg.show_logo === false);
  $('src').textContent = T.source;
  $('src-url').textContent = `news.un.org/${LANG}`;
  $('sample').hidden = !(data && data.sample);
  $('sample').textContent = T.sample;
  const upd = $('upd-text');
  const t = data && Date.parse(data.fetched_at);
  if (!Number.isFinite(t)) { upd.textContent = ''; return; }
  const stale = Date.now() - t > STALE_MS;
  upd.parentElement.classList.toggle('stale', stale);
  const hm = clockFmt.format(t);
  upd.textContent = stale ? `${T.stale} ${shortFmt.format(t)}, ${hm}` : `${T.updated} ${hm}`;
}

/* ---------- Rotation ---------- */
function setImage(img, url) {
  img.hidden = !url;
  img.onerror = () => { img.hidden = true; };
  if (url) img.src = url; else img.removeAttribute('src');
}
function preload(url) { if (url) { const i = new Image(); i.src = url; } }

function qr(link) {
  if (typeof qrcode !== 'function') return '';
  const q = qrcode(0, 'M');
  q.addData(link);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

function showEmpty() {
  clearTimeout(timer); timer = null;
  $('story').hidden = true;
  $('next').hidden = true;
  $('empty').hidden = false;
  $('empty').textContent = T.empty;
}

function render(item) {
  $('story').hidden = false;
  $('empty').hidden = true;
  setImage($('photo-img'), item.image);
  $('tag').textContent = T.tag;
  $('when').textContent = when(item.published);
  $('story-title').textContent = item.title;
  $('summary').textContent = item.summary || '';
  $('summary').hidden = !item.summary;
  $('qr').innerHTML = qr(item.link);
  $('read').textContent = T.read;
  $('scan').textContent = T.scan;

  const dots = $('dots');
  dots.innerHTML = items.length > 1 ? items.map((_, i) => `<i class="${i === index ? 'on' : ''}"></i>`).join('') : '';

  const count = Math.min(3, Math.max(0, cfg.up_next_count ?? 2));
  const upcoming = Array.from({ length: count }, (_, k) => k + 1).map(k => items[(index + k) % items.length]).filter((x, k) => x && items.length > k + 1);
  const box = $('next');
  box.hidden = cfg.show_up_next === false || !upcoming.length;
  $('next-label').textContent = T.next;
  const rows = $('next-rows');
  rows.innerHTML = '';
  for (const u of upcoming) {
    const row = document.createElement('div'); row.className = 'next-row';
    const th = document.createElement('div'); th.className = 'thumb';
    const im = document.createElement('img'); im.alt = ''; setImage(im, u.image); th.append(im);
    const p = document.createElement('p'); p.textContent = u.title;
    row.append(th, p); rows.append(row);
  }
  preload(upcoming[0] && upcoming[0].image);

  // Progress bar for this story's time on screen
  const bar = $('progress');
  const secs = Math.max(6, cfg.slide_seconds || 14);
  bar.classList.remove('run'); bar.style.transitionDuration = '0s'; void bar.offsetWidth;
  if (items.length > 1) { bar.style.transitionDuration = `${secs}s`; bar.classList.add('run'); }
}

function next() {
  clearTimeout(timer); timer = null;
  if (!items.length) return showEmpty();
  index = (index + 1) % items.length;
  const story = $('story');
  const swap = () => { render(items[index]); story.classList.remove('out'); };
  if (story.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) swap();
  else { story.classList.add('out'); setTimeout(swap, 500); }
  timer = setTimeout(next, Math.max(6, cfg.slide_seconds || 14) * 1000);
}

/* ---------- Start ---------- */
tickClock();
setInterval(tickClock, 1000);
load();
setInterval(load, REFRESH_MS);
setInterval(() => { if (items[index]) $('when').textContent = when(items[index].published); }, 60000);
setTimeout(() => location.reload(), 12 * 3600 * 1000);   // fresh start twice a day for players that run for weeks
