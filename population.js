// World population counter. Each page (population-fr/, -en/, -es/) sets <html lang>.
// Annual totals come from UN System Data Commons (../undata.json, UNICEF series from UN DESA population estimates):
// total population (DM_POP) and births (DM_BRTS). Growth per year = last population minus the one before,
// deaths per year = births minus growth (the world has no migration). The counter extrapolates from mid-year.
'use strict';

const T = {
  fr: { title: 'Population mondiale', tagline: 'Estimation en temps réel', kick: 'Habitants de la planète, en ce moment',
        perSec: 'personnes de plus chaque seconde', birthEvery: 'une naissance toutes les', s: 's',
        births: 'Naissances aujourd’hui', deaths: 'Décès aujourd’hui', growth: 'Croissance aujourd’hui',
        birth: 'Naissance', death: 'Décès', since: 'Population mondiale depuis', now: 'aujourd’hui', bn: 'milliards', life: 'Espérance de vie', years: 'ans', loading: 'Chargement des données…' },
  en: { title: 'World Population', tagline: 'Live estimate', kick: 'People on Earth, right now',
        perSec: 'more people every second', birthEvery: 'one birth every', s: 's',
        births: 'Births today', deaths: 'Deaths today', growth: 'Growth today',
        birth: 'Birth', death: 'Death', since: 'World population since', now: 'today', bn: 'billion', life: 'Life expectancy', years: 'years', loading: 'Loading data…' },
  es: { title: 'Población mundial', tagline: 'Estimación en tiempo real', kick: 'Habitantes del planeta, en este momento',
        perSec: 'personas más cada segundo', birthEvery: 'un nacimiento cada', s: 's',
        births: 'Nacimientos hoy', deaths: 'Defunciones hoy', growth: 'Crecimiento hoy',
        birth: 'Nacimiento', death: 'Defunción', since: 'Población mundial desde', now: 'hoy', bn: 'mil millones', life: 'Esperanza de vida', years: 'años', loading: 'Cargando datos…' }
}[LANG];
const BN = 1e9;

const YEAR = 365.2425 * 86400000;
let model = null;      // { base, t0, growth, births, deaths } (per ms)
let digits = [];

function buildModel(data) {
  const pop = (data.series['undata/unicef/DM_POP'] || {}).points || [];
  const brt = (data.series['undata/unicef/DM_BRTS'] || {}).points || [];
  if (pop.length < 2 || !brt.length) return null;
  const p = pop.map(([y, v]) => [parseInt(y, 10), v]).sort((a, b) => a[0] - b[0]);
  const [yl, last] = p[p.length - 1];
  const prev = p[p.length - 2][1];
  const growthYear = last - prev;
  const birthsYear = brt[brt.length - 1][1];
  return {
    series: p, year: yl, base: last, t0: Date.UTC(yl, 6, 1),
    growth: growthYear / YEAR, births: birthsYear / YEAR, deaths: Math.max(0, birthsYear - growthYear) / YEAR
  };
}
const popAt = t => model.base + model.growth * (t - model.t0);

// Milliseconds since midnight in New York
function sinceMidnight() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return ((+parts.hour % 24) * 3600 + +parts.minute * 60 + +parts.second) * 1000 + new Date().getMilliseconds();
}

/* ---------- Big counter with rolling digits ---------- */
const big = nf(0);
function renderCounter(value, animate) {
  const text = big.format(Math.floor(value));
  const box = $('counter');
  if (box.dataset.len !== String(text.length)) {
    box.innerHTML = ''; digits = [];
    for (const ch of text) {
      if (/\d/.test(ch)) { const d = document.createElement('span'); d.className = 'd'; d.innerHTML = `<span>${ch}</span>`; box.append(d); digits.push(d); }
      else { const s = document.createElement('span'); s.className = 'sep'; box.append(s); }
    }
    box.dataset.len = String(text.length);
    return;
  }
  const ds = text.replace(/\D/g, '');
  digits.forEach((d, i) => {
    const inner = d.firstChild;
    if (inner.textContent !== ds[i]) {
      inner.textContent = ds[i];
      if (animate && !reduced) { d.classList.remove('flip'); void d.offsetWidth; d.classList.add('flip'); }
    }
  });
}

/* ---------- Births and deaths field ---------- */
const field = { ctx: null, w: 0, h: 0, dots: [], last: 0, nextBirth: 0, nextDeath: 0 };
function setupField() {
  const c = $('field-canvas');
  if (!c.getContext) return;
  field.w = 1080; field.h = c.parentElement.offsetHeight || 400;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = field.w * dpr; c.height = field.h * dpr;
  field.ctx = c.getContext('2d');
  field.ctx.scale(dpr, dpr);
}
function spawn(kind) {
  field.dots.push({ kind, x: 40 + Math.random() * (field.w - 80), y: 30 + Math.random() * (field.h - 90), age: 0, life: kind === 'b' ? 9000 : 6000, r: kind === 'b' ? 7 : 5, vy: -(4 + Math.random() * 6) / 1000 });
  if (field.dots.length > 220) field.dots.shift();
}
function frame(now) {
  requestAnimationFrame(frame);
  if (!model || !field.ctx) return;
  const dt = Math.min(200, now - (field.last || now));
  field.last = now;
  // Real rates: about 4 births and 2 deaths every second
  field.nextBirth -= dt; field.nextDeath -= dt;
  while (field.nextBirth <= 0) { spawn('b'); field.nextBirth += -Math.log(1 - Math.random()) / model.births; }
  while (field.nextDeath <= 0) { spawn('d'); field.nextDeath += -Math.log(1 - Math.random()) / model.deaths; }
  const g = field.ctx;
  g.clearRect(0, 0, field.w, field.h);
  for (const p of field.dots) {
    p.age += dt; p.y += p.vy * dt;
    const k = p.age / p.life;
    if (k >= 1) continue;
    const a = k < .08 ? k / .08 : 1 - (k - .08) / .92;
    if (p.kind === 'b') {
      if (p.age < 900) {   // burst ring when a baby is born
        const q = p.age / 900;
        g.beginPath(); g.arc(p.x, p.y, p.r + q * 46, 0, Math.PI * 2);
        g.strokeStyle = `rgba(0,158,219,${(1 - q) * .7})`; g.lineWidth = 3; g.stroke();
      }
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fillStyle = `rgba(0,158,219,${a})`; g.shadowColor = 'rgba(0,158,219,.9)'; g.shadowBlur = 18; g.fill(); g.shadowBlur = 0;
    } else {
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fillStyle = `rgba(143,166,191,${a * .55})`; g.fill();
    }
  }
  field.dots = field.dots.filter(p => p.age < p.life);
}

/* ---------- Today tiles and trend chart ---------- */
const whole = nf(0);
function tick(animate) {
  if (!model) return;
  const now = Date.now();
  renderCounter(popAt(now), animate);
  const ms = sinceMidnight();
  $('t-births').textContent = whole.format(model.births * ms);
  $('t-deaths').textContent = whole.format(model.deaths * ms);
  $('t-growth').textContent = `+${whole.format(model.growth * ms)}`;
}

function trendChart() {
  const box = $('trend-plot');
  box.innerHTML = '';
  const pts = model.series.filter(p => p[0] >= 2000);
  const now = new Date();
  const nowYear = now.getUTCFullYear() + (Date.now() - Date.UTC(now.getUTCFullYear(), 0, 1)) / YEAR;
  const nowVal = popAt(Date.now());
  const W = 952, H = 200;
  const x0 = pts[0][0], x1 = Math.max(nowYear, pts[pts.length - 1][0]);
  const y0 = pts[0][1] * 0.97, y1 = nowVal * 1.01;
  const X = x => (x - x0) / (x1 - x0) * W;
  const Y = y => H - (y - y0) / (y1 - y0) * H;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' });
  const defs = svgEl('defs', {});
  const grad = svgEl('linearGradient', { id: 'popg', x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(svgEl('stop', { offset: '0', 'stop-color': '#009EDB', 'stop-opacity': '.5' }), svgEl('stop', { offset: '1', 'stop-color': '#009EDB', 'stop-opacity': '0' }));
  defs.append(grad);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0] + .5).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
  const lastX = X(pts[pts.length - 1][0] + .5);
  const area = svgEl('path', { d: `${d} L${lastX.toFixed(1)},${H} L${X(x0 + .5).toFixed(1)},${H} Z`, fill: 'url(#popg)', class: 'area' });
  const line = svgEl('path', { d, class: 'line', 'vector-effect': 'non-scaling-stroke' });
  const proj = svgEl('path', { d: `M${lastX.toFixed(1)},${Y(pts[pts.length - 1][1]).toFixed(1)} L${X(nowYear).toFixed(1)},${Y(nowVal).toFixed(1)}`, class: 'proj', 'vector-effect': 'non-scaling-stroke' });
  svg.append(defs, area, line, proj);
  const dot = document.createElement('div');
  dot.className = 'enddot';
  dot.style.left = `${X(nowYear) / W * 100}%`;
  dot.style.top = `${Y(nowVal) / H * 100}%`;
  dot.innerHTML = '<i class="ring"></i><i class="dot"></i>';
  box.append(svg, dot);
  drawPath(line, 2200, 300);
  const fmtBn = v => `${nf(2).format(v / BN)} ${T.bn}`;
  $('trend-title').textContent = `${T.since} ${pts[0][0]}`;
  const life = ((window.__data.series['undata/who/LIFE_EXPECT.AGE--Y0'] || {}).points || []).slice(-1)[0];
  $('trend-life').textContent = life ? `${T.life} : ${nf(1).format(life[1])} ${T.years} (${life[0]})`.replace(' :', LANG === 'fr' ? ' :' : ':') : '';
  $('end-a').innerHTML = `<b>${fmtBn(pts[0][1])}</b> · ${pts[0][0]}`;
  $('end-b').innerHTML = `<b>${fmtBn(nowVal)}</b> · ${T.now}`;
  requestAnimationFrame(() => $('trendbox').classList.add('in'));
}

/* ---------- Start ---------- */
async function load() {
  const data = await loadUndata();
  if (!data) { $('rate').textContent = T.loading; return; }
  window.__data = data;
  const m = buildModel(data);
  if (!m) return;
  const first = !model;
  model = m;
  showUpdated(data);
  const perSec = model.growth * 1000;
  $('rate').innerHTML = `<span class="beat"></span><span><b>+${nf(1).format(perSec)}</b> ${T.perSec} · ${T.birthEvery} ${nf(2).format(1 / (model.births * 1000))} ${T.s}</span>`;
  if (first) {
    // Opening: the counter runs up to today's value, then ticks live
    const target = popAt(Date.now() + 2200);
    const start = target - 2_000_000;
    if (!reduced) {
      const t0 = performance.now();
      const run = now => {
        const k = Math.min(1, (now - t0) / 2200);
        renderCounter(start + (target - start) * easeOut(k), false);
        if (k < 1) requestAnimationFrame(run);
        else { setInterval(() => tick(true), 100); }
      };
      renderCounter(start, false);
      requestAnimationFrame(run);
    } else setInterval(() => tick(false), 1000);
    tick(false);
    renderCounter(start, false);
    document.querySelectorAll('.tile').forEach(t => t.classList.add('in'));
    setupField();
    requestAnimationFrame(frame);
  }
  trendChart();
}

chrome(T.title, T.tagline);
$('kick').textContent = T.kick;
$('l-births').textContent = T.births;
$('l-deaths').textContent = T.deaths;
$('l-growth').textContent = T.growth;
$('lg-birth').textContent = T.birth;
$('lg-death').textContent = T.death;
load();
setInterval(load, 6 * 3600000);
// The trend chart is drawn again every 10 minutes, so the screen keeps moving
setInterval(() => { if (model) { $('trendbox').classList.remove('in'); setTimeout(trendChart, 400); } }, 10 * 60000);
