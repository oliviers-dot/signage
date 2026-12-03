// "While you read this…" live counters. Each page (counters-fr/, -en/, -es/) sets <html lang>.
// Every counter starts at zero when the screen appears and goes up in real time, at the yearly pace
// published in ../undata.json (UN System Data Commons, refreshed daily by the undata.yml workflow):
//  - births: latest yearly births (UNICEF / UN DESA)
//  - CO₂: latest yearly emissions from fuel combustion (SDG 13)
//  - new Internet users, safe drinking water, electricity: yearly gain in people = share x world population,
//    between the two latest published years (SDG 17, 6, 7)
//  - forest: yearly net loss of forest area (share of land, SDG 15) x world land area, in football pitches
// The counters go back to zero every ?cycle= seconds (default 120), and whenever the page becomes visible again.
'use strict';

const T = {
  fr: { title: 'Le monde en direct', tagline: 'Estimations à partir des données de l’ONU', hero: 'Pendant que vous lisez ceci…',
        clock: 'chrono', perS: 'par seconde', perM: 'par minute', note: 'Estimations au rythme des derniers chiffres annuels publiés',
        reset: 'Remise à zéro dans', again: 'Et ça continue…', againSub: 'On remet les compteurs à zéro', loading: 'Chargement des données…',
        births: 'bébés sont nés', co2: 'tonnes de CO₂ rejetées dans l’air', internet: 'nouveaux internautes',
        water: 'personnes de plus ont accès à une eau potable sûre', power: 'personnes de plus ont l’électricité', forest: 'terrains de football de forêt ont disparu' },
  en: { title: 'The world, live', tagline: 'Estimates from UN data', hero: 'While you read this…',
        clock: 'timer', perS: 'per second', perM: 'per minute', note: 'Estimated at the pace of the latest published yearly figures',
        reset: 'Back to zero in', again: 'And it goes on…', againSub: 'Resetting the counters', loading: 'Loading data…',
        births: 'babies were born', co2: 'tonnes of CO₂ released into the air', internet: 'new Internet users',
        water: 'more people got safe drinking water', power: 'more people got electricity', forest: 'football pitches of forest were lost' },
  es: { title: 'El mundo en directo', tagline: 'Estimaciones a partir de datos de la ONU', hero: 'Mientras lees esto…',
        clock: 'crono', perS: 'por segundo', perM: 'por minuto', note: 'Estimaciones al ritmo de las últimas cifras anuales publicadas',
        reset: 'Vuelta a cero en', again: 'Y sigue…', againSub: 'Ponemos los contadores a cero', loading: 'Cargando datos…',
        births: 'bebés han nacido', co2: 'toneladas de CO₂ emitidas al aire', internet: 'nuevos internautas',
        water: 'personas más tienen agua potable segura', power: 'personas más tienen electricidad', forest: 'campos de fútbol de bosque han desaparecido' }
}[LANG];
const params = new URLSearchParams(location.search);
const CYCLE = Math.max(30, parseFloat(params.get('cycle')) || 120);
const YEAR_S = 365.2425 * 86400;
const LAND_HA = 13.0e9;       // world land area used by FAO for SDG 15.1.1, hectares
const PITCH_HA = 0.714;       // a 105 x 68 m football pitch

const ICONS = {
  births: `<svg viewBox="0 0 64 64"><g class="rock"><circle cx="32" cy="34" r="24" fill="currentColor"/><path d="M28 11c-1-5 6-8 9-4-3-1-5 1-4 4" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><circle cx="23" cy="32" r="3" fill="var(--c)"/><circle cx="41" cy="32" r="3" fill="var(--c)"/><path d="M25 42q7 6 14 0" fill="none" stroke="var(--c)" stroke-width="3" stroke-linecap="round"/><circle cx="17" cy="40" r="3.5" fill="var(--c)" opacity=".35"/><circle cx="47" cy="40" r="3.5" fill="var(--c)" opacity=".35"/></g></svg>`,
  co2: `<svg viewBox="0 0 64 64"><g class="puff" fill="currentColor"><path d="M18 48a11 11 0 0 1-1-22 15 15 0 0 1 29-3 12 12 0 0 1 2 25z"/></g><text x="31" y="42" text-anchor="middle" font-family="Oswald, sans-serif" font-weight="600" font-size="15" fill="var(--c)">CO₂</text></svg>`,
  internet: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"><path class="wave w3" d="M6 24a37 37 0 0 1 52 0"/><path class="wave w2" d="M14 33a25 25 0 0 1 36 0"/><path class="wave" d="M22 42a13 13 0 0 1 20 0"/><circle cx="32" cy="51" r="4" fill="currentColor" stroke="none"/></svg>`,
  water: `<svg viewBox="0 0 64 64" fill="currentColor"><path d="M8 12h26a8 8 0 0 1 8 8v6h-8v-4H8z"/><rect x="18" y="6" width="6" height="8" rx="2"/><rect x="12" y="4" width="18" height="4" rx="2"/><path class="drip" d="M38 34c0 0-6 8-6 12a6 6 0 0 0 12 0c0-4-6-12-6-12z"/></svg>`,
  power: `<svg viewBox="0 0 64 64" fill="currentColor"><circle class="glowy" cx="32" cy="25" r="24" opacity=".3"/><path d="M32 6a18 18 0 0 0-10 33c2 2 3 4 3 6h14c0-2 1-4 3-6A18 18 0 0 0 32 6z"/><rect x="25" y="48" width="14" height="5" rx="2"/><rect x="27" y="55" width="10" height="4" rx="2"/></svg>`,
  forest: `<svg viewBox="0 0 64 64" fill="currentColor"><g class="sway"><path d="M32 4l14 20h-7l11 15h-9l10 13H13l10-13h-9l11-15h-7z"/></g><rect x="28" y="50" width="8" height="12" rx="2"/></svg>`
};

let data = null;
let counters = [];
let t0 = 0;
let resetting = false;

/* ---------- Data ---------- */
const pts = dcid => ((data.series[dcid] || {}).points || []).map(([y, v]) => [parseInt(y, 10), v]).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])).sort((a, b) => a[0] - b[0]);
function popAt(year) {
  const p = pts('undata/unicef/DM_POP');
  if (!p.length) return null;
  return p.reduce((best, x) => Math.abs(x[0] - year) < Math.abs(best[0] - year) ? x : best)[1];
}
const latest = dcid => { const p = pts(dcid); return p.length ? p[p.length - 1][1] : null; };
// Yearly gain in people from a share of the population, between the two latest years
function peopleGain(dcid) {
  const p = pts(dcid);
  if (p.length < 2) return null;
  const [y0, v0] = p[p.length - 2], [y1, v1] = p[p.length - 1];
  const a = popAt(y0), b = popAt(y1);
  if (!a || !b || y1 <= y0) return null;
  return (v1 / 100 * b - v0 / 100 * a) / (y1 - y0);
}
function forestLoss() {
  const p = pts('undata/sdg/AG_LND_FRST');
  if (p.length < 2) return null;
  const [y0, v0] = p[p.length - 2], [y1, v1] = p[p.length - 1];
  return y1 > y0 ? (v0 - v1) / 100 * LAND_HA / (y1 - y0) / PITCH_HA : null;
}
const host = dcid => ((data.series[dcid] || {}).source || '').replace(/^https?:\/\/(www\.)?/, '').split('/')[0];

function buildCounters() {
  const defs = [
    { id: 'births', color: '#FD6925', perYear: latest('undata/unicef/DM_BRTS'), dcid: 'undata/unicef/DM_BRTS' },
    { id: 'co2', color: '#5A7089', perYear: latest('undata/sdg/EN_ATM_CO2'), dcid: 'undata/sdg/EN_ATM_CO2' },
    { id: 'internet', color: '#DD1367', perYear: peopleGain('undata/sdg/IT_USE_ii99'), dcid: 'undata/sdg/IT_USE_ii99' },
    { id: 'water', color: '#26BDE2', perYear: peopleGain('undata/sdg/SH_H2O_SAFE'), dcid: 'undata/sdg/SH_H2O_SAFE', dark: true },
    { id: 'power', color: '#FCC30B', perYear: peopleGain('undata/sdg/EG_ACS_ELEC'), dcid: 'undata/sdg/EG_ACS_ELEC', dark: true },
    { id: 'forest', color: '#56C02B', perYear: forestLoss(), dcid: 'undata/sdg/AG_LND_FRST', dark: true }
  ];
  return defs.filter(d => Number.isFinite(d.perYear) && d.perYear > 0).map(d => ({ ...d, perSec: d.perYear / YEAR_S }));
}

/* ---------- Rolling digits ---------- */
const intFmt = nf(0);
function setNumber(c, value) {
  const text = intFmt.format(value);
  if (c.text === text) return false;
  const el = c.numEl;
  if (!c.text || c.text.length !== text.length) {
    el.innerHTML = '';
    for (const ch of text) {
      if (/\d/.test(ch)) {
        const d = document.createElement('span'); d.className = 'dg';
        const strip = document.createElement('span');
        for (let i = 0; i < 10; i++) { const s = document.createElement('span'); s.textContent = i; strip.append(s); }
        d.append(strip); el.append(d);
      } else { const s = document.createElement('span'); s.className = 'sp'; el.append(s); }
    }
  }
  const strips = el.querySelectorAll('.dg > span');
  const ds = text.replace(/\D/g, '');
  strips.forEach((s, i) => { s.style.transform = `translateY(${-ds[i]}em)`; });
  c.text = text;
  return true;
}

/* ---------- Screen ---------- */
function rateText(c) {
  if (c.perSec >= 1) return `≈ ${nf(c.perSec < 10 ? 1 : 0).format(c.perSec >= 10 ? Math.round(c.perSec / (c.perSec >= 100 ? 10 : 1)) * (c.perSec >= 100 ? 10 : 1) : c.perSec)} ${T.perS}`;
  const m = c.perSec * 60;
  return `≈ ${nf(m < 10 ? 1 : 0).format(m)} ${T.perM}`;
}
function render() {
  const grid = $('grid');
  grid.innerHTML = '';
  counters.forEach((c, i) => {
    const el = document.createElement('div');
    el.className = `ct${c.dark ? ' dark' : ''}`;
    el.style.setProperty('--c', c.color);
    el.innerHTML = `<div class="ico">${ICONS[c.id]}</div><span class="plus"></span><div class="num"></div><p class="lbl"></p><p class="rate"></p>`;
    el.querySelector('.lbl').textContent = T[c.id];
    el.querySelector('.rate').textContent = rateText(c);
    grid.append(el);
    c.el = el; c.numEl = el.querySelector('.num'); c.plusEl = el.querySelector('.plus');
    c.text = ''; c.shown = 0; c.lastPop = 0;
    setNumber(c, 0);
    setTimeout(() => el.classList.add('in'), 200 + i * 140);
  });
  const hosts = [...new Set(counters.map(c => host(c.dcid)).filter(Boolean))];
  $('src-detail').textContent = `UN System Data Commons${hosts.length ? ` · ${hosts.join(' · ')}` : ''}`;
}

const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function typeHero() {
  const h = $('hero');
  const text = T.hero;
  if (reduced) { h.textContent = text; return; }
  let i = 0;
  const step = () => {
    h.innerHTML = '';
    const shown = document.createTextNode(text.slice(0, i));
    const caret = document.createElement('span'); caret.className = 'caret';
    const ghost = document.createElement('span'); ghost.className = 'ghosted'; ghost.textContent = text.slice(i);
    h.append(shown, caret, ghost);
    if (i++ < text.length) setTimeout(step, 55);
  };
  step();
}

function restart() {
  t0 = performance.now();
  for (const c of counters) { c.shown = 0; c.text = ''; c.lastSet = 0; setNumber(c, 0); }
  typeHero();
}

function tick() {
  if (resetting) return;
  const now = performance.now();
  const el = (now - t0) / 1000;
  if (el >= CYCLE) { again(); return; }
  for (const c of counters) {
    // Fast counters move twice a second so the rolling digits can settle and stay readable
    if (c.perSec > 2 && now - (c.lastSet || 0) < 500) continue;
    const v = Math.floor(c.perSec * el);
    if (setNumber(c, v)) {
      c.lastSet = now;
      // Pop and a floating "+n", at most about once a second
      if (now - c.lastPop > 900 && !reduced) {
        const add = v - c.shown;
        c.shown = v; c.lastPop = now;
        c.plusEl.textContent = `+${intFmt.format(add)}`;
        c.plusEl.classList.remove('go'); c.numEl.classList.remove('bump');
        void c.plusEl.offsetWidth;
        c.plusEl.classList.add('go'); c.numEl.classList.add('bump');
      }
    }
  }
  $('watch-t').textContent = mmss(el);
  const C = 2 * Math.PI * 100;
  $('watch-arc').style.strokeDasharray = `${C}`;
  $('watch-arc').style.strokeDashoffset = `${C * (1 - el / CYCLE)}`;
  $('bar-fill').style.width = `${el / CYCLE * 100}%`;
  $('reset-in').textContent = `${T.reset} ${mmss(Math.ceil(CYCLE - el))}`;
}

async function again() {
  resetting = true;
  const box = $('again'), n = $('again-n');
  box.classList.add('on');
  for (const k of [3, 2, 1]) {
    n.textContent = k;
    n.classList.remove('tick'); void n.offsetWidth; n.classList.add('tick');
    await sleep(1000);
  }
  restart();
  box.classList.remove('on');
  resetting = false;
}

async function start() {
  chrome(T.title, T.tagline);
  $('watch-l').textContent = T.clock;
  $('note').textContent = T.note;
  $('again-h').textContent = T.again;
  $('again-p').textContent = T.againSub;
  $('hero').textContent = T.hero;
  data = await loadUndata();
  showUpdated(data);
  counters = data ? buildCounters() : [];
  if (!counters.length) { $('hero').textContent = T.loading; setTimeout(() => location.reload(), 60000); return; }
  render();
  restart();
  setInterval(tick, 150);
  // A player that hides then shows the page again starts a fresh count
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !resetting) restart(); });
}
start();
