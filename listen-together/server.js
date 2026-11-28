import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { Innertube } from 'youtubei.js';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const PORT = process.env.PORT || 3000;
const KEY = process.env.YT_API_KEY || '';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const decode = s => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

// Search: official API if a key is set, else keyless youtubei.js (YouTube's own web API client).
let yt;
async function search(q) {
  if (KEY) {
    const u = new URL('https://www.googleapis.com/youtube/v3/search');
    u.search = new URLSearchParams({ part: 'snippet', type: 'video', videoCategoryId: '10', maxResults: '15', q, key: KEY });
    const r = await fetch(u); if (!r.ok) throw new Error('yt_' + r.status);
    return (await r.json()).items.map(i => ({ id: i.id.videoId, title: decode(i.snippet.title), artist: decode(i.snippet.channelTitle), thumb: i.snippet.thumbnails?.medium?.url || '' }));
  }
  yt ??= await Innertube.create({ retrieve_player: false });
  const r = await yt.search(q, { type: 'video' });
  return (r.results || []).filter(v => v.type === 'Video' && v.video_id).slice(0, 15).map(v => ({
    id: v.video_id, title: v.title?.text || '', artist: v.author?.name || '', dur: v.duration?.seconds || 0, thumb: `https://i.ytimg.com/vi/${v.video_id}/mqdefault.jpg` }));
}

// Home-screen shelves: cached for an hour so we don't hammer YouTube.
const SHELVES = {
  trending: ['Trending now', 'new songs this week'],
  hindi: ['Hindi hits', 'latest hindi songs'],
  tamil: ['Tamil hits', 'latest tamil songs'],
  telugu: ['Telugu hits', 'latest telugu songs'],
  malayalam: ['Malayalam hits', 'latest malayalam songs'],
  kannada: ['Kannada hits', 'latest kannada songs'],
  punjabi: ['Punjabi hits', 'latest punjabi songs'],
  english: ['English pop', 'top english pop songs']
};
const cache = new Map();
async function cached(q) {
  const hit = cache.get(q);
  if (hit && Date.now() - hit.t < 3600e3) return hit.v;
  const v = process.env.MOCK_SEARCH ? Array.from({ length: 10 }, (_, i) => ({ id: 'dQw4w9WgXc' + i, title: `${q} #${i + 1}`, artist: 'Demo artist', thumb: '' })) : await search(q);
  cache.set(q, { v, t: Date.now() }); return v;
}

const httpServer = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) res.setHeader('Access-Control-Allow-Origin', '*'); // the APK calls us cross-origin
  if (url.pathname === '/api/shelves') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(Object.entries(SHELVES).map(([id, [name]]) => ({ id, name })))); }
  if (url.pathname === '/api/shelf') {
    res.setHeader('Content-Type', 'application/json');
    const sh = SHELVES[url.searchParams.get('id')];
    if (!sh) { res.statusCode = 404; return res.end('{"items":[]}'); }
    try { return res.end(JSON.stringify({ items: await cached(sh[1]) })); }
    catch (e) { res.statusCode = 502; return res.end(JSON.stringify({ items: [], error: String(e.message) })); }
  }
  if (url.pathname === '/api/search') {
    const q = (url.searchParams.get('q') || '').slice(0, 100);
    res.setHeader('Content-Type', 'application/json');
    try { res.end(JSON.stringify({ items: q ? await cached(q) : [] })); }
    catch (e) { res.statusCode = 502; res.end(JSON.stringify({ items: [], error: String(e.message) })); }
    return;
  }
  let file = path.normalize(path.join(DIST, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!file.startsWith(DIST + path.sep)) { res.statusCode = 403; return res.end(); }
  if (!fs.existsSync(file)) file = path.join(DIST, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('Run "npm run build" first'); }
    res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream'); res.end(data);
  });
});

// Room state is authoritative on the server: position = pos + (now - ref)/1000 while playing.
const io = new Server(httpServer, { maxHttpBufferSize: 8e3, cors: { origin: '*' } });
const rooms = new Map();
const getRoom = c => rooms.get(c) ?? rooms.set(c, { queue: [], index: 0, playing: false, pos: 0, ref: Date.now() }).get(c);
const curPos = r => r.playing ? r.pos + (Date.now() - r.ref) / 1000 : r.pos;
const snap = (r, code) => ({ ...r, now: Date.now(), listeners: io.sockets.adapter.rooms.get(code)?.size || 0 });
const setTrack = (r, i) => Object.assign(r, { index: i, pos: 0, ref: Date.now(), playing: true });
const stop = r => Object.assign(r, { playing: false, pos: 0, ref: Date.now() });
const s = v => String(v ?? '').slice(0, 200);

io.on('connection', sock => {
  let code = null;
  const push = () => io.to(code).emit('state', snap(getRoom(code), code));
  sock.on('ping', (t, ack) => ack?.(Date.now()));
  sock.on('join', raw => {
    code = s(raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12); if (!code) return;
    sock.join(code); push();
  });
  sock.on('act', m => {
    if (!code || !m) return;
    const r = getRoom(code);
    switch (m.type) {
      case 'add': case 'playnow':
        if (!/^[\w-]{11}$/.test(m.track?.id || '')) return;
        r.queue.push({ id: m.track.id, title: s(m.track.title), artist: s(m.track.artist), thumb: s(m.track.thumb), dur: Math.min(Number(m.track.dur) || 0, 86400) });
        if (m.type === 'playnow' || r.queue.length === 1) setTrack(r, r.queue.length - 1); break;
      case 'play': Object.assign(r, { pos: Number(m.pos) || curPos(r), ref: Date.now(), playing: true }); break;
      case 'pause': Object.assign(r, { pos: curPos(r), ref: Date.now(), playing: false }); break;
      case 'seek': Object.assign(r, { pos: Math.max(0, Number(m.pos) || 0), ref: Date.now() }); break;
      case 'jump': if (r.queue[m.index]) setTrack(r, m.index); break;
      case 'next': r.index + 1 < r.queue.length ? setTrack(r, r.index + 1) : stop(r); break;
      case 'prev': curPos(r) > 5 || r.index === 0 ? Object.assign(r, { pos: 0, ref: Date.now() }) : setTrack(r, r.index - 1); break;
      case 'ended': // either phone may report; dedupe by id+index
        if (r.queue[r.index]?.id !== m.id || r.index !== m.index) return;
        r.index + 1 < r.queue.length ? setTrack(r, r.index + 1) : stop(r); break;
      case 'remove': {
        const i = m.index; if (!r.queue[i]) return;
        r.queue.splice(i, 1);
        if (i < r.index) r.index--;
        else if (i === r.index) r.queue.length ? setTrack(r, Math.min(i, r.queue.length - 1)) : Object.assign(r, { index: 0, pos: 0, playing: false });
        break;
      }
      default: return;
    }
    push();
  });
  sock.on('disconnect', () => {
    if (!code) return;
    push();
    if (!io.sockets.adapter.rooms.get(code)) setTimeout(() => { if (!io.sockets.adapter.rooms.get(code)) rooms.delete(code); }, 30 * 60e3);
  });
});

httpServer.listen(PORT, () => console.log(`Listen Together :${PORT} (search: ${KEY ? 'YouTube API' : 'keyless youtubei.js'})`));
