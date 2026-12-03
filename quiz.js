// "Guess the number" quiz. Each page (quiz-fr/, -en/, -es/) sets <html lang>.
// Questions are in ../quiz.json; the right answer is computed from ../undata.json (UN System Data Commons,
// refreshed daily by the undata.yml workflow), so it follows the latest published figure.
// Loop: question drops in, 3 answers, countdown, reveal with confetti and the trend since 2000, next question.
// URL options: ?q=3 (only that question, for testing), ?seconds=10 (countdown), ?reveal=8 (seconds the answer stays), ?splash=8 (title card every n questions, 0 = only at start).
'use strict';

const T = {
  fr: { title: 'Le quiz des Objectifs', tagline: 'Devinez le chiffre !', question: 'Question', goal: 'Objectif', play: 'Devinez le chiffre !',
        rules: '3 réponses, 10 secondes. À vous de jouer !', changed: 'Comment ça a évolué', latest: 'Dernier chiffre publié', inYear: 'en', more: 'Pour aller plus loin',
        bn: ['milliard', 'milliards'], mn: ['million', 'millions'], t: 'tonnes', tde: 'de tonnes', years: 'ans', loading: 'Chargement des questions…' },
  en: { title: 'The Global Goals quiz', tagline: 'Guess the number!', question: 'Question', goal: 'Goal', play: 'Guess the number!',
        rules: '3 answers, 10 seconds. Your turn!', changed: 'How it has changed', latest: 'Latest published figure', inYear: 'in', more: 'Learn more',
        bn: ['billion', 'billion'], mn: ['million', 'million'], t: 'tonnes', tde: 'tonnes', years: 'years', loading: 'Loading questions…' },
  es: { title: 'El quiz de los Objetivos', tagline: '¡Adivina la cifra!', question: 'Pregunta', goal: 'Objetivo', play: '¡Adivina la cifra!',
        rules: '3 respuestas, 10 segundos. ¡Te toca!', changed: 'Cómo ha cambiado', latest: 'Última cifra publicada', inYear: 'en', more: 'Para saber más',
        bn: ['mil millones', 'mil millones'], mn: ['millón', 'millones'], t: 'toneladas', tde: 'de toneladas', years: 'años', loading: 'Cargando preguntas…' }
}[LANG];
const params = new URLSearchParams(location.search);
const num = (k, d) => { const v = parseFloat(params.get(k)); return Number.isFinite(v) && v >= 0 ? v : d; };
const SDG_COLORS = ['#E5243B', '#DDA63A', '#4C9F38', '#C5192D', '#FF3A21', '#26BDE2', '#FCC30B', '#A21942', '#FD6925', '#DD1367', '#FD9D24', '#BF8B2E', '#3F7E44', '#0A97D9', '#56C02B', '#00689D', '#19486A'];

let data = null, quiz = null, goals = {};

/* ---------- Data ---------- */
const pts = dcid => ((data.series[dcid] || {}).points || []).map(([y, v]) => [parseInt(y, 10), v]).filter(p => Number.isFinite(p[0])).sort((a, b) => a[0] - b[0]);
function popAt(year) {
  const p = pts('undata/unicef/DM_POP');
  if (!p.length) return null;
  return p.reduce((best, x) => Math.abs(x[0] - year) < Math.abs(best[0] - year) ? x : best)[1];
}
// Turns one data point into the number the question asks for
function transform(q, year, v) {
  switch (q.kind) {
    case 'pct': return v;
    case 'years': return v;
    case 'people': { const p = popAt(year); return p ? (q.invert ? 100 - v : v) / 100 * p : null; }
    case 'per100k': { const p = popAt(year); return p ? v / 1e5 * p : null; }
    case 'per_day': return v / 365.2425;
    default: return v * (q.scale || 1);
  }
}
function compute(q) {
  const p = pts(q.dcid);
  if (!p.length) return null;
  const [y1, v1] = p[p.length - 1];
  const value = transform(q, y1, v1);
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  // Comparison point: first year from 2000 on, at least 5 years earlier
  const old = p.find(x => x[0] >= 2000 && y1 - x[0] >= 5) || (p[0][0] <= y1 - 5 ? p[0] : null);
  const then = old ? { year: old[0], value: transform(q, old[0], old[1]) } : null;
  const host = ((data.series[q.dcid] || {}).source || '').replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
  return { value, year: y1, then: then && Number.isFinite(then.value) ? then : null, host };
}

/* ---------- Number formatting ---------- */
const round2 = n => { if (n <= 0) return 0; const e = Math.pow(10, Math.floor(Math.log10(n)) - 1); return Math.round(n / e) * e; };
// Returns { n: '8,2', w: 'milliards' } so the word can be set smaller than the number
function fmt(q, v) {
  if (q.kind === 'pct') return { n: nf(0).format(Math.round(v)) + (LANG === 'en' ? '%' : ' %'), w: '' };
  if (q.kind === 'years') return { n: nf(0).format(Math.round(v)), w: T.years };
  const tonnes = q.unit === 'tonnes';
  v = round2(v);
  if (v >= 1e9) { const x = v / 1e9; return { n: nf(x < 10 ? 1 : 0).format(x), w: T.bn[x < 2 ? 0 : 1] + (tonnes ? ` ${T.tde}` : '') }; }
  if (v >= 1e6) { const x = v / 1e6; return { n: nf(x < 10 ? 1 : 0).format(x), w: T.mn[x < 2 ? 0 : 1] + (tonnes ? ` ${T.tde}` : '') }; }
  return { n: nf(0).format(v), w: tonnes ? T.t : '' };
}
const fmtText = (q, v) => { const f = fmt(q, v); return f.w ? `${f.n} ${f.w}` : f.n; };

/* ---------- Wrong answers ---------- */
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function distractors(q, v) {
  let cands, far;
  if (q.kind === 'pct') {
    cands = [v - 45, v - 35, v - 25, v - 15, v + 15, v + 25, v + 35, v * .5, v * 1.8].map(Math.round).filter(x => x >= 2 && x <= 98);
    far = (a, b) => Math.abs(a - b) >= Math.max(6, Math.min(a, b) * .3);
  } else if (q.kind === 'years') {
    cands = [v - 15, v - 10, v - 6, v + 6, v + 10].map(Math.round).filter(x => x > 20 && x < 100);
    far = (a, b) => Math.abs(a - b) >= 4;
  } else {
    cands = [.35, .5, .65, 1.5, 1.9, 2.4].map(f => round2(v * f));
    far = (a, b) => Math.max(a, b) / Math.min(a, b) >= 1.3;
  }
  const right = q.kind === 'pct' || q.kind === 'years' ? Math.round(v) : round2(v);
  const out = [];
  for (const c of shuffle(cands)) {
    if (out.length === 2) break;
    if (far(c, right) && out.every(o => far(o, c)) && fmtText(q, c) !== fmtText(q, right)) out.push(c);
  }
  return out.length === 2 ? out : null;
}

/* ---------- Confetti ---------- */
const confetti = { ctx: null, parts: [], running: false };
function setupConfetti() {
  const c = document.querySelector('canvas.confetti');
  if (!c || !c.getContext) return;
  c.width = 1080; c.height = 1920;
  confetti.ctx = c.getContext('2d');
}
function burst(x, y) {
  if (!confetti.ctx || reduced) return;
  for (let i = 0; i < 150; i++) {
    const a = -Math.PI / 2 + (Math.random() - .5) * Math.PI * 1.3;
    const s = 14 + Math.random() * 26;
    confetti.parts.push({ x: x + (Math.random() - .5) * 500, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: Math.random() * Math.PI, vr: (Math.random() - .5) * .4,
      w: 14 + Math.random() * 14, h: 8 + Math.random() * 10, c: SDG_COLORS[i % 17], round: Math.random() < .3, life: 0 });
  }
  if (!confetti.running) { confetti.running = true; requestAnimationFrame(drawConfetti); }
}
function drawConfetti() {
  const { ctx } = confetti;
  ctx.clearRect(0, 0, 1080, 1920);
  confetti.parts = confetti.parts.filter(p => p.y < 2000 && p.life < 260);
  for (const p of confetti.parts) {
    p.life++; p.vy += .7; p.vx *= .985; p.vy *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
    if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.h * .7, 0, 7); ctx.fill(); }
    else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.life / 6)) + 2);
    ctx.restore();
  }
  if (confetti.parts.length) requestAnimationFrame(drawConfetti);
  else { confetti.running = false; ctx.clearRect(0, 0, 1080, 1920); }
}

/* ---------- Screen ---------- */
const box = () => $('quiz');
function setGoal(n) {
  const color = (goals[n] || {}).color || SDG_COLORS[n - 1] || '#009EDB';
  $('stage').style.setProperty('--goal', color);
  // Dark text on the yellow and light orange goals
  $('q-card').classList.toggle('light', ['#FCC30B', '#FD9D24', '#DDA63A'].includes(color.toUpperCase()));
}
function qrImg(url) {
  if (typeof qrcode !== 'function') return '';
  try { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createDataURL(6, 0); } catch (_) { return ''; }
}

function render(item, k) {
  const { q, r, options } = item;
  setGoal(q.goal);
  $('q-icon').src = `../sdg-icons/${LANG}/goal-${String(q.goal).padStart(2, '0')}.png`;
  $('q-icon').alt = `${T.goal} ${q.goal}`;
  $('q-num').textContent = `${T.question} ${k}`;
  const g = goals[q.goal];
  $('q-goal').textContent = g ? `${T.goal} ${q.goal} · ${(g.short && tr(g.short)) || tr(g.title)}` : `${T.goal} ${q.goal}`;
  $('q-text').textContent = tr(q.q);
  const list = $('q-answers');
  list.innerHTML = '';
  options.forEach((v, i) => {
    const f = fmt(q, v);
    const a = document.createElement('div');
    a.className = 'ans';
    a.dataset.right = v === item.right ? '1' : '';
    a.innerHTML = `<span class="letter">${'ABC'[i]}</span><span class="val"></span>
      <span class="check"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#0B8A63" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
    a.querySelector('.val').textContent = f.n;
    if (f.w) { const s = document.createElement('small'); s.textContent = f.w; if (f.w.length > 14) s.className = 'long'; a.querySelector('.val').append(s); }
    list.append(a);
  });
  // Trend since 2000, and a QR code to the goal page
  const fact = $('q-fact');
  fact.classList.add('has');
  fact.classList.toggle('one', !r.then);
  $('f-single').textContent = `${fmtText(q, r.value)} ${T.inYear} ${r.year}`;
  if (!r.then) $('f-title').textContent = T.latest;
  if (r.then) {
    const max = Math.max(r.then.value, r.value) || 1;
    const scale = q.kind === 'pct' ? 100 : max;
    $('f-title').textContent = T.changed;
    $('f-y0').textContent = r.then.year; $('f-y1').textContent = r.year;
    $('f-v0').textContent = fmtText(q, r.then.value); $('f-v1').textContent = fmtText(q, r.value);
    $('f-b0').style.width = '0'; $('f-b1').style.width = '0';
    fact.dataset.w0 = `${Math.max(8, r.then.value / scale * 100)}%`;
    fact.dataset.w1 = `${Math.max(8, r.value / scale * 100)}%`;
  }
  const url = `https://sdgs.un.org/goals/goal${q.goal}`;
  $('f-qr').innerHTML = '';
  const img = qrImg(url);
  if (img) { $('f-qr').innerHTML = `<img alt="" src="${img}"><span></span>`; $('f-qr').querySelector('span').textContent = T.more; }
  $('src-detail').textContent = `UN System Data Commons${r.host ? ` · ${r.host}` : ''} · ${r.year}`;
}

async function countdown(seconds) {
  const ring = $('ring'), arc = $('ring-arc'), sec = $('ring-sec');
  const C = 2 * Math.PI * 80;
  ring.classList.remove('hurry', 'over');
  arc.style.transition = 'none';
  arc.style.strokeDasharray = `${C}`;
  arc.style.strokeDashoffset = '0';
  arc.getBoundingClientRect();
  arc.style.transition = `stroke-dashoffset ${seconds}s linear, stroke .3s ease`;
  arc.style.strokeDashoffset = `${C}`;
  for (let s = seconds; s > 0; s--) {
    sec.textContent = s;
    sec.classList.remove('tick'); void sec.offsetWidth; sec.classList.add('tick');
    ring.classList.toggle('hurry', s <= 3);
    await sleep(1000);
  }
  ring.classList.remove('hurry');
  ring.classList.add('over');
}

async function reveal() {
  const quizEl = box();
  quizEl.classList.remove('thinking');
  quizEl.classList.add('reveal');
  let right = null;
  for (const a of $('q-answers').children) {
    if (a.dataset.right) { a.classList.add('right'); right = a; } else a.classList.add('wrong');
  }
  if (right) {
    // Position of the right answer on the 1080x1920 stage
    const stage = $('stage').getBoundingClientRect(), b = right.getBoundingClientRect();
    const s = stage.width / 1080;
    setTimeout(() => burst((b.left + b.width / 2 - stage.left) / s, (b.top + b.height / 2 - stage.top) / s), 250);
  }
  const fact = $('q-fact');
  if (!fact.classList.contains('one')) requestAnimationFrame(() => { $('f-b0').style.width = fact.dataset.w0; $('f-b1').style.width = fact.dataset.w1; });
}

async function splash(first) {
  const sp = $('splash');
  sp.classList.add('on');
  await sleep(first ? 4200 : 3600);
  sp.classList.remove('on');
  await sleep(500);
}

function buildRound() {
  const items = [];
  const only = parseInt(params.get('q'), 10);  // ?q=3 shows only the 3rd question of quiz.json (for testing)
  for (const q of (quiz.questions || []).filter((_, i) => !only || i === only - 1)) {
    try {
      const r = compute(q);
      if (!r) continue;
      const right = q.kind === 'pct' || q.kind === 'years' ? Math.round(r.value) : round2(r.value);
      const wrong = distractors(q, r.value);
      if (!wrong) continue;
      items.push({ q, r, right, options: shuffle([right, ...wrong]) });
    } catch (e) { console.warn('question skipped', q.dcid, e); }
  }
  // Shuffle, but never the same goal twice in a row
  shuffle(items);
  for (let i = 1; i < items.length; i++) {
    if (items[i].q.goal === items[i - 1].q.goal) {
      const j = items.findIndex((x, k) => k > i && x.q.goal !== items[i - 1].q.goal);
      if (j > 0) [items[i], items[j]] = [items[j], items[i]];
    }
  }
  return items;
}

async function run() {
  const seconds = Math.max(3, Math.round(num('seconds', quiz.seconds || 10)));
  const revealS = Math.max(3, num('reveal', quiz.reveal_seconds || 8));
  const every = Math.round(num('splash', 8));
  $('splash-rules').textContent = T.rules.replace(/10/, String(seconds));
  let k = 0, first = true;
  for (;;) {
    const items = buildRound();
    if (!items.length) { $('q-text').textContent = T.loading; await sleep(60000); continue; }
    for (const item of items) {
      if (first || (every > 0 && k > 0 && k % every === 0)) { await splash(first); first = false; }
      k++;
      const quizEl = box();
      quizEl.className = 'quiz';
      render(item, k);
      void quizEl.offsetWidth;
      quizEl.classList.add('in');
      await sleep(1300);
      quizEl.classList.add('thinking');
      await countdown(seconds);
      await reveal();
      await sleep(revealS * 1000);
      quizEl.classList.add('out');
      await sleep(650);
    }
  }
}

async function start() {
  chrome(T.title, T.tagline);
  $('splash-title').textContent = T.play;
  setupConfetti();
  const [d, qz, g] = await Promise.all([
    loadUndata(),
    fetchJSON(`../quiz.json?t=${Date.now()}`).catch(() => null),
    fetchJSON(`../sdg-goals.json?t=${Date.now()}`).catch(() => null)
  ]);
  data = d; quiz = qz;
  if (g && g.goals) for (const x of g.goals) goals[x.n] = x;
  showUpdated(data);
  if (!data || !quiz) { $('q-text').textContent = T.loading; box().classList.add('in'); setTimeout(() => location.reload(), 60000); return; }
  run();
}
start();
