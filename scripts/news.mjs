// Reads the UN News RSS feeds (English: UN News, French: ONU Info) and writes
// news-en/news.json, news-fr/news.json and news-es/news.json for the screens (Spanish: Noticias ONU).
// Runs in GitHub Actions, so the screens never call news.un.org themselves (no CORS issue).
// If a feed can't be read, the previous file is kept and the screen keeps rotating it.
import { readFile, writeFile } from 'node:fs/promises';

export const FEEDS = [
  { lang: 'en', out: 'news-en/news.json', url: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml', source: 'UN News (news.un.org/en)' },
  { lang: 'fr', out: 'news-fr/news.json', url: 'https://news.un.org/feed/subscribe/fr/news/all/rss.xml', source: 'ONU Info (news.un.org/fr)' },
  { lang: 'es', out: 'news-es/news.json', url: 'https://news.un.org/feed/subscribe/es/news/all/rss.xml',
    // The Spanish "all" feed is sometimes published empty: fall back to the Global region feed
    fallback: 'https://news.un.org/feed/subscribe/es/news/region/global/feed/rss.xml', source: 'Noticias ONU (news.un.org/es)' }
];
const MAX_ITEMS = 20;
const log = (...a) => console.log('[news]', ...a);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', icirc: 'î', ucirc: 'û', ugrave: 'ù', euml: 'ë', iuml: 'ï', Eacute: 'É', Agrave: 'À' };
export function decode(s) {
  return String(s || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n] ?? m);
}
const unCdata = s => String(s || '').replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1');
// Text of an XML element; descriptions may hold escaped HTML, so tags are removed after decoding
const plain = s => decode(decode(unCdata(s)).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}
function attr(xml, name, attribute) {
  const m = xml.match(new RegExp(`<${name}\\s[^>]*?${attribute}\\s*=\\s*["']([^"']+)["'][^>]*>`, 'i'));
  return m ? decode(m[1]) : '';
}

// Image: <enclosure>, then media:content / media:thumbnail, then the first <img> of the description
function image(item) {
  const enc = item.match(/<enclosure\s[^>]*>/i);
  if (enc && /image/i.test(enc[0]) || enc && /\.(jpe?g|png|webp)/i.test(enc[0])) {
    const u = enc[0].match(/url\s*=\s*["']([^"']+)["']/i);
    if (u) return decode(u[1]);
  }
  const media = attr(item, 'media:content', 'url') || attr(item, 'media:thumbnail', 'url');
  if (media) return media;
  const desc = decode(unCdata(tag(item, 'description')));
  const img = desc.match(/<img\s[^>]*src\s*=\s*["']([^"']+)["']/i);
  return img ? decode(img[1]) : '';
}

export function parseRss(xml) {
  const items = [];
  for (const m of String(xml).matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const it = m[0];
    const title = plain(tag(it, 'title'));
    const link = plain(tag(it, 'link')) || plain(tag(it, 'guid'));
    const time = Date.parse(plain(tag(it, 'pubDate')) || plain(tag(it, 'dc:date')));
    if (!title || !link) continue;
    items.push({
      id: plain(tag(it, 'guid')) || link,
      title,
      summary: plain(tag(it, 'description')),
      link: link.replace(/^http:/, 'https:'),
      image: image(it).replace(/^http:/, 'https:'),
      published: Number.isFinite(time) ? new Date(time).toISOString() : null
    });
  }
  const unique = [...new Map(items.map(i => [i.link, i])).values()];
  return unique.sort((a, b) => Date.parse(b.published || 0) - Date.parse(a.published || 0)).slice(0, MAX_ITEMS);
}

async function fetchText(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'UN-signage-news-screen (GitHub Actions)', Accept: 'application/rss+xml, application/xml, text/xml' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally { clearTimeout(timer); }
}

async function update(feed) {
  let items = [];
  for (const url of [feed.url, feed.fallback].filter(Boolean)) {
    try {
      items = parseRss(await fetchText(url));
      if (items.length) { if (url !== feed.url) log(`${feed.lang}: main feed empty, using ${url}`); break; }
    } catch (err) {
      log(`${feed.lang}: ${url}: ${err.message}`);
    }
  }
  if (!items.length) { log(`${feed.lang}: no item found in the feed. Keeping the previous file.`); return; }
  let previous = {};
  try { previous = JSON.parse(await readFile(feed.out, 'utf8')); } catch {}
  const same = JSON.stringify(previous.items) === JSON.stringify(items) && !previous.sample;
  // Unchanged feed: only refresh the timestamp once an hour, so the screen can tell the feed is alive without a commit every run
  if (same && previous.fetched_at && Date.now() - Date.parse(previous.fetched_at) < 3600000) { log(`${feed.lang}: no change.`); return; }
  const out = { fetched_at: new Date().toISOString(), lang: feed.lang, source: feed.source, feed: feed.url, items };
  await writeFile(feed.out, JSON.stringify(out, null, 1) + '\n');
  log(`${feed.lang}: ${items.length} stories saved.`);
}

async function main() {
  for (const feed of FEEDS) await update(feed);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(err => log(`Unexpected error: ${err.message}`));
