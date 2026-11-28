// Synced lyrics via LRCLIB (https://lrclib.net, free/open). YouTube titles are messy, so we try
// several cleaned-up queries and score the candidates by title overlap and duration.
const API = 'https://lrclib.net/api/search';
const UA = 'ListenTogether/1.0';
const NOISE = /\b(official|video|audio|music video|lyric(?:s|al)?|full song|full video|full|song|hd|4k|8k|1080p|visuali[sz]er|lofi|slowed|reverb|ft|feat|featuring|from the movie|from|movie|film|version|original motion picture soundtrack|ost|new|latest|hit|hits|\d{4})\b/gi;

const norm = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const tokens = s => new Set(norm(s).split(' ').filter(w => w.length > 1));
export const clean = s => String(s).replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, ' ').replace(NOISE, ' ').replace(/\s+/g, ' ').trim();

// Things that are not a single song: never show lyrics for them.
const SKIP = /\b(trailer|teaser|jukebox|playlist|mashup|non[\s-]?stop|compilation|top\s*\d+|best of|hits|collection|nightcore|reaction|interview|making|promo|glimpse|first look|bgm|podcast)\b/i;

export function parseLrc(lrc) {
  const out = [];
  for (const line of String(lrc || '').split(/\r?\n/)) {
    const stamps = [...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of stamps) out.push({ t: +m[1] * 60 + +m[2] + (m[3] ? +('0.' + m[3]) : 0), text });
  }
  return out.sort((a, b) => a.t - b.t);
}

export function queriesFor(title, artist) {
  const segs = String(title).split(/\s*[|｜]\s*|\s+[-–—]\s+|:\s+/).map(clean).filter(s => s.length >= 3);
  const whole = clean(title);
  const a = clean(artist).replace(/\b(topic|vevo|records?|music|official|channel|series)\b/gi, '').trim();
  const q = [];
  if (segs[0]) q.push(a && a.length > 2 && !norm(segs[0]).includes(norm(a)) ? `${segs[0]} ${a}` : segs[0]);
  for (const s of segs.slice(0, 3)) q.push(s);
  if (whole) q.push(whole);
  return [...new Set(q.map(x => x.slice(0, 80)))].slice(0, 4);
}

async function search(q) {
  const r = await fetch(`${API}?q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error('lrclib_' + r.status);
  return r.json();
}

export async function findLyrics({ title, artist = '', dur = 0 }) {
  if (SKIP.test(title)) return { found: false };
  const want = tokens(`${title} ${artist}`);
  let best = null;
  for (const q of queriesFor(title, artist)) {
    let res; try { res = await search(q); } catch { continue; }
    for (const r of res) {
      if (!r.syncedLyrics) continue;
      const have = tokens(`${r.trackName} ${r.artistName}`);
      const artT = tokens(r.artistName);
      let nameT = tokens(clean(String(r.trackName).split(/[|｜]/)[0])); // some entries are whole YouTube titles; the song name is the first part const core = new Set([...nameT].filter(w => !artT.has(w))); if (core.size) nameT = core; // "Artist - Song" names: judge the song part only
      let hit = 0; for (const w of nameT) if (want.has(w)) hit++;
      const overlap = nameT.size ? hit / nameT.size : 0;          // does the YouTube title contain the song's name?
      let artistHit = 0; for (const w of artT) if (want.has(w)) artistHit++;
      const artistScore = artT.size ? artistHit / artT.size : 0;
      const d = dur && r.duration ? Math.abs(r.duration - dur) : null;
      const durScore = d == null ? 0 : d <= 3 ? 2 : d <= 8 ? 1.2 : d <= 25 ? .4 : -2;
      const score = overlap * 3 + artistScore * 1.5 + durScore;
      // Accept only if the song name clearly matches AND we can tie it to this artist/recording:
      // the artist appears in the YouTube title, or the duration is (almost) identical.
      const tied = artistScore > 0 || (d != null && d <= 2 && overlap >= .99);
      if (overlap < .75 || !tied) continue;
      if (!best || score > best.score) best = { score, overlap, r };
    }
    if (best && best.overlap >= .9 && best.score >= 5) break; // confident, stop early
  }
  if (process.env.LYR_DEBUG) console.log("best", best && { score: best.score, overlap: best.overlap, name: best.r.trackName, artist: best.r.artistName, dur: best.r.duration });
  if (!best || best.score < 3.5) return { found: false };
  const lines = parseLrc(best.r.syncedLyrics);
  if (lines.length < 4) return { found: false };
  return { found: true, lines, trackName: best.r.trackName, artistName: best.r.artistName, score: +best.score.toFixed(2) };
}
