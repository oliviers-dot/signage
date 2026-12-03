// Reads the world series used by the SDG screens (sdg-*/) and the world population counter (population-*/)
// from the UN System Data Commons MCP server, and writes undata.json at the root of the repository.
// The list of variables comes from sdg-goals.json. Runs in GitHub Actions (workflow undata.yml).
// A series that can't be read keeps its previous values, so the screens never lose data.
// The file is only rewritten when a value changed (no daily commit for nothing).
import { readFile, writeFile } from 'node:fs/promises';

const MCP = 'https://unsd-datacommons.gcp.un-icc.cloud/mcp';
const OUT = 'undata.json';
const PLACE = 'Earth';
const log = (...a) => console.log('[undata]', ...a);

let id = 0;
async function rpc(method, params) {
  const res = await fetch(MCP, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'User-Agent': 'signage-screens/1.0' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
    signal: AbortSignal.timeout(60000)
  });
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
  let text = await res.text();
  // The answer can come as a server-sent event ("data: {...}")
  if (!text.trim().startsWith('{')) text = text.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('');
  const msg = JSON.parse(text);
  if (msg.error) throw new Error(`${method}: ${msg.error.message}`);
  return msg.result;
}

async function series(dcid) {
  const r = await rpc('tools/call', { name: 'get_observations', arguments: { variable_dcid: dcid, place_dcid: PLACE, date: 'all' } });
  const sc = r.structuredContent || JSON.parse(r.content?.[0]?.text || '{}');
  if (r.isError) throw new Error(JSON.stringify(sc).slice(0, 200));
  const rows = sc?.data?.rows || [];
  const points = rows.filter(x => Number.isFinite(x[2])).map(x => [String(x[1]), x[2]]);
  if (!points.length) throw new Error('no observation');
  return { unit: sc.sourceMetadata?.unit || '', source: sc.sourceMetadata?.provenanceUrl || '', points };
}

const goals = JSON.parse(await readFile('sdg-goals.json', 'utf8'));
const dcids = [...new Set([...goals.population, ...goals.goals.flatMap(g => g.indicators.map(i => i.dcid))])];
let previous = { series: {} };
try { previous = JSON.parse(await readFile(OUT, 'utf8')); } catch (_) {}

try {
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'signage-screens', version: '1.0' } });
} catch (e) { log('server unreachable, previous file kept:', e.message); process.exit(0); }
const out = {};
let ok = 0;
for (const dcid of dcids) {
  try { out[dcid] = await series(dcid); ok++; }
  catch (e) {
    log('kept previous values for', dcid, '-', e.message);
    if (previous.series?.[dcid]) out[dcid] = previous.series[dcid];
  }
}
log(`${ok}/${dcids.length} series read`);
if (!ok) { log('server unreachable, nothing written'); process.exit(0); }

if (JSON.stringify(out) === JSON.stringify(previous.series)) { log('no change'); process.exit(0); }
const data = { fetched_at: new Date().toISOString(), source: 'UN System Data Commons (unsd-datacommons.gcp.un-icc.cloud)', place: PLACE, series: out };
await writeFile(OUT, JSON.stringify(data) + '\n');
log('undata.json written');
