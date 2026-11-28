import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { YouTube } from 'youtube-sr';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const PORT = process.env.PORT || 3000;
const KEY = process.env.YT_API_KEY || '';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const decode = s => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

// Search: official API if a key is set, else keyless youtube-sr (scraper; may break).
async function search(q) {
  if (KEY) {
    const u = new URL('https://www.googleapis.com/youtube/v3/search');
    u.search = new URLSearchParams({ part: 'snippet', type: 'video', videoCategoryId: '10', maxResults: '15', q, key: KEY });
    const r = await fetch(u); if (!r.ok) throw new Error('yt_' + r.status);
    return (await r.json()).items.map(i => ({ id: i.id.videoId, title: decode(i.snippet.title), artist: decode(i.snippet.channelTitle), thumb: i.snippet.thumbnails?.medium?.url || '' }));
  }
  const res = await YouTube.search(q, { limit: 15, type: 'video' });
  return res.map(v => ({ id: v.id, title: v.title, artist: v.channel?.name || '', thumb: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg` }));
}

const httpServer = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/search') {
    const q = (url.searchParams.get('q') || '').slice(0, 100);
    res.setHeader('Content-Type', 'application/json');
    try { res.end(JSON.stringify({ items: q ? await search(q) : [] })); }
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
const io = new Server(httpServer, { maxHttpBufferSize: 8e3 });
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
      case 'add':
        if (!/^[\w-]{11}$/.test(m.track?.id || '')) return;
        r.queue.push({ id: m.track.id, title: s(m.track.title), artist: s(m.track.artist), thumb: s(m.track.thumb) });
        if (r.queue.length === 1) setTrack(r, 0); break;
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

httpServer.listen(PORT, () => console.log(`Listen Together :${PORT} (search: ${KEY ? 'YouTube API' : 'keyless youtube-sr'})`));
