// Builds the data of the "Focus région" screens (region-fr/, region-en/, region-es/) from UN System Data Commons.
// 1. REST API (v2/node, no key): the countries of each region or grouping (<-containedInPlace{typeOf:Country}),
//    their ISO codes, and their shapes (geoJsonCoordinatesDP3, simplified here). Places only, no statistics.
// 2. MCP server: the values (get_observations for the region and the world, get_child_observations for the countries).
// Writes regions-data.json (rewritten only when a value changed) and regions-geo.json (only when a country is missing).
// Runs in GitHub Actions (workflow regions.yml). A part that can't be read keeps its previous values.
import { readFile, writeFile } from 'node:fs/promises';

const HOST = 'https://unsd-datacommons.gcp.un-icc.cloud';
const MCP = `${HOST}/mcp`;
const REST = `${HOST}/core/api/v2/node`;
const OUT = 'regions-data.json';
const GEO = 'regions-geo.json';
const UA = { 'User-Agent': 'signage-screens/1.0' };
const log = (...a) => console.log('[regions]', ...a);

/* ---------- REST ---------- */
// POST rather than GET: the gateway refuses some GET addresses (country/GRC, country/SVN, country/ESH…)
let lastRest = 0;
async function node(nodes, property) {
  for (let attempt = 1; ; attempt++) {
    const wait = lastRest + 300 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    lastRest = Date.now();
    try {
      const res = await fetch(REST, {
        method: 'POST',
        headers: { ...UA, 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes, property }),
        signal: AbortSignal.timeout(60000)
      });
      if (!res.ok) throw new Error(`REST ${property}: HTTP ${res.status}`);
      return (await res.json()).data || {};
    } catch (e) {
      if (attempt >= 3) throw e;
      await new Promise(r => setTimeout(r, 3000 * attempt));
    }
  }
}
const arcNodes = (data, dcid, prop) => data?.[dcid]?.arcs?.[prop]?.nodes || [];

/* ---------- MCP ---------- */
let id = 0;
async function rpc(method, params) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(MCP, {
        method: 'POST',
        headers: { ...UA, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
        signal: AbortSignal.timeout(60000)
      });
      if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
      let text = await res.text();
      if (!text.trim().startsWith('{')) text = text.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('');
      const msg = JSON.parse(text);
      if (msg.error) throw new Error(`${method}: ${msg.error.message}`);
      return msg.result;
    } catch (e) {
      if (attempt >= 3) throw e;
      await new Promise(r => setTimeout(r, 2000 * attempt));
    }
  }
}
async function tool(name, args) {
  const r = await rpc('tools/call', { name, arguments: args });
  const sc = r.structuredContent || JSON.parse(r.content?.[0]?.text || '{}');
  if (r.isError) throw new Error(JSON.stringify(sc).slice(0, 200));
  return sc;
}
const rowsOf = sc => (sc?.data?.rows || []).filter(x => Number.isFinite(x[2]));

// Runs async jobs a few at a time
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

/* ---------- Shapes ---------- */
const Q = 50; // coordinates kept to 1/50 of a degree
function dp(pts, tol) { // Douglas-Peucker
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      // A closed ring starts and ends on the same point: distance to that point
      const d = L < 1e-9 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / L;
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const ringArea = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(s / 2); };
// Outer rings only, simplified, as flat integer arrays [x0, y0, x1, y1, …] in 1/50 degree
function simplify(geo) {
  const polys = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
  const rings = polys.map(p => p[0]).filter(r => r && r.length >= 4);
  if (!rings.length) return [];
  const largest = rings.reduce((m, r) => (ringArea(r) > ringArea(m) ? r : m), rings[0]);
  const out = [];
  for (const r of rings) {
    const a = ringArea(r);
    if (r !== largest && a < 0.02) continue; // drop islets, but always keep the main island of a small state
    let s = dp(r, 0.04);
    if (s.length < 4) s = r.length <= 8 ? r : dp(r, 0.005);
    const flat = [];
    let px = null, py = null;
    for (const [x, y] of s) {
      const qx = Math.round(x * Q), qy = Math.round(y * Q);
      if (qx === px && qy === py) continue;
      flat.push(qx, qy); px = qx; py = qy;
    }
    if (flat.length >= 6) out.push(flat);
  }
  if (!out.length) { const [x, y] = largest[0]; out.push([Math.round(x * Q), Math.round(y * Q)]); }
  return out;
}

/* ---------- Main ---------- */
const cfg = JSON.parse(await readFile('regions.json', 'utf8'));
let previous = { regions: {}, countries: {} };
try { previous = JSON.parse(await readFile(OUT, 'utf8')); } catch (_) {}
let geo = { q: Q, shapes: {} };
try { geo = JSON.parse(await readFile(GEO, 'utf8')); } catch (_) {}

try {
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'signage-screens', version: '1.0' } });
} catch (e) { log('MCP server unreachable, previous files kept:', e.message); process.exit(0); }

// 1. Members of each region (REST)
const members = {};
for (const r of cfg.regions) {
  try {
    const d = await node([r.dcid], '<-containedInPlace{typeOf:Country}');
    const found = arcNodes(d, r.dcid, 'containedInPlace').map(n => n.dcid).filter(x => x.startsWith('country/'));
    if (!found.length) throw new Error('no country');
    // Corrections to the UN M49 list, set in regions.json (add / remove)
    const list = [...new Set([...found, ...(r.add || [])])].filter(c => !(r.remove || []).includes(c)).sort();
    members[r.dcid] = list;
  } catch (e) {
    log('kept previous members of', r.dcid, '-', e.message);
    members[r.dcid] = previous.regions?.[r.dcid]?.members || [];
  }
}
const allCountries = [...new Set([...Object.values(members).flat(), ...(cfg.context || [])])].sort();
log(`${allCountries.length} countries in ${cfg.regions.length} regions`);

// ISO alpha-2 codes (for country names in each language) and English names
const countries = { ...(previous.countries || {}) };
for (let i = 0; i < allCountries.length; i += 25) {
  const batch = allCountries.slice(i, i + 25);
  try {
    const [iso, nm] = await Promise.all([node(batch, '->isoCode'), node(batch, '->name')]);
    for (const c of batch) {
      const code = arcNodes(iso, c, 'isoCode')[0]?.value;
      const name = arcNodes(nm, c, 'name')[0]?.value;
      countries[c] = { iso2: code || countries[c]?.iso2 || '', name: name || countries[c]?.name || c.replace('country/', '') };
    }
  } catch (e) { log('names kept for', batch.length, 'countries -', e.message); }
}

// 2. Shapes (only the missing ones: borders rarely move)
const missing = allCountries.filter(c => !geo.shapes[c]);
let geoChanged = false;
for (let i = 0; i < missing.length; i += 6) {
  const batch = missing.slice(i, i + 6);
  try {
    const d = await node(batch, '->geoJsonCoordinatesDP3');
    for (const c of batch) {
      const raw = arcNodes(d, c, 'geoJsonCoordinatesDP3')[0]?.value;
      if (!raw) { log('no shape for', c); continue; }
      geo.shapes[c] = simplify(JSON.parse(raw));
      geoChanged = true;
    }
  } catch (e) { log('shapes not read for', batch.join(','), '-', e.message); }
}
if (geoChanged) {
  geo.q = Q;
  geo.source = 'UN System Data Commons, geoJsonCoordinatesDP3, simplified';
  await writeFile(GEO, JSON.stringify(geo) + '\n');
  log(`regions-geo.json written (${Object.keys(geo.shapes).length} shapes)`);
}

// 3. Values (MCP)
const vars = [cfg.population, cfg.births, ...cfg.indicators.map(i => i.dcid)];
const world = {};
await pool(vars, 4, async v => {
  try { const r = rowsOf(await tool('get_observations', { variable_dcid: v, place_dcid: 'Earth', date: 'latest' }))[0]; if (r) world[v] = [String(r[1]), r[2]]; }
  catch (e) { log('world', v, '-', e.message); if (previous.world?.[v]) world[v] = previous.world[v]; }
});

let ok = 0, total = 0;
const regions = {};
for (const r of cfg.regions) {
  const prev = previous.regions?.[r.dcid] || {};
  const set = new Set(members[r.dcid]);
  const out = { members: members[r.dcid], agg: {}, values: {}, trend: prev.trend || [] };
  await pool(vars, 4, async v => {
    total++;
    try {
      const a = rowsOf(await tool('get_observations', { variable_dcid: v, place_dcid: r.dcid, date: 'latest' }))[0];
      if (a) out.agg[v] = [String(a[1]), a[2]];
      const kids = rowsOf(await tool('get_child_observations', { variable_dcid: v, parent_place_dcid: r.dcid, child_place_type: 'Country', date: 'latest' }));
      const vals = {};
      for (const [c, date, value] of kids) if (set.has(c)) vals[c] = [String(date), value];
      // Countries added in regions.json are not children of the region in the graph: read them one by one
      for (const c of r.add || []) {
        if (vals[c]) continue;
        const x = rowsOf(await tool('get_observations', { variable_dcid: v, place_dcid: c, date: 'latest' }))[0];
        if (x) vals[c] = [String(x[1]), x[2]];
      }
      out.values[v] = vals;
      ok++;
    } catch (e) {
      log('kept previous values for', r.dcid, v, '-', e.message);
      if (prev.agg?.[v]) out.agg[v] = prev.agg[v];
      if (prev.values?.[v]) out.values[v] = prev.values[v];
    }
  });
  try {
    const all = rowsOf(await tool('get_observations', { variable_dcid: cfg.population, place_dcid: r.dcid, date: 'all' }));
    const pts = all.map(x => [String(x[1]), x[2]]).filter(p => +p[0] >= 2000).sort((a, b) => a[0].localeCompare(b[0]));
    if (pts.length >= 2) out.trend = pts;
  } catch (e) { log('kept previous trend for', r.dcid, '-', e.message); }
  regions[r.dcid] = out;
  log(r.dcid, `${out.members.length} countries`);
}
log(`${ok}/${total} series read`);
if (!ok) { log('server unreachable, nothing written'); process.exit(0); }

const body = { regions, countries, world };
const same = JSON.stringify(body) === JSON.stringify({ regions: previous.regions, countries: previous.countries, world: previous.world });
if (same && !geoChanged) { log('no change'); process.exit(0); }
const data = { fetched_at: new Date().toISOString(), source: 'UN System Data Commons (unsd-datacommons.gcp.un-icc.cloud)', ...body };
await writeFile(OUT, JSON.stringify(data) + '\n');
log('regions-data.json written');
