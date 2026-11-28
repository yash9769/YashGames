import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const PORT = process.env.PORT || 3000;
const YT_API_KEY = process.env.YT_API_KEY || '';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

// ---------- HTTP: static files + search proxy ----------
async function search(q) {
  if (!YT_API_KEY) return { error: 'no_key', items: [] };
  const u = new URL('https://www.googleapis.com/youtube/v3/search');
  u.search = new URLSearchParams({ part: 'snippet', type: 'video', videoCategoryId: '10',
    maxResults: '15', q, key: YT_API_KEY }).toString();
  const r = await fetch(u);
  if (!r.ok) return { error: 'yt_' + r.status, items: [] };
  const j = await r.json();
  return { items: (j.items || []).map(i => ({
    id: i.id.videoId,
    title: decode(i.snippet.title),
    artist: decode(i.snippet.channelTitle),
    thumb: i.snippet.thumbnails?.medium?.url || '' })) };
}
const decode = s => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/search') {
    const q = (url.searchParams.get('q') || '').slice(0, 100);
    try {
      const out = q ? await search(q) : { items: [] };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(out));
    } catch { res.writeHead(502); return res.end('{"items":[],"error":"fetch"}'); }
  }
  let rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

// ---------- WebSocket: rooms ----------
// Room state is authoritative here. Playback position = pos + (now - ref)/1000 while playing.
const rooms = new Map();
const wss = new WebSocketServer({ server, maxPayload: 8 * 1024 });

const getRoom = code => {
  if (!rooms.has(code)) rooms.set(code, { queue: [], index: 0, playing: false, pos: 0, ref: Date.now(),
    clients: new Set(), seq: 0 });
  return rooms.get(code);
};
const curPos = r => r.playing ? r.pos + (Date.now() - r.ref) / 1000 : r.pos;
const snapshot = r => ({ type: 'state', queue: r.queue, index: r.index, playing: r.playing,
  pos: r.pos, ref: r.ref, now: Date.now(), listeners: r.clients.size, seq: r.seq });
const broadcast = r => { r.seq++; const m = JSON.stringify(snapshot(r)); r.clients.forEach(c => c.send(m)); };
const setTrack = (r, i) => { r.index = i; r.pos = 0; r.ref = Date.now(); r.playing = true; };
const clean = s => String(s ?? '').slice(0, 200);

wss.on('connection', ws => {
  let room = null;
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'ping') return ws.send(JSON.stringify({ type: 'pong', t: m.t, now: Date.now() }));
    if (m.type === 'join') {
      const code = clean(m.room).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      if (!code) return;
      room = getRoom(code); room.clients.add(ws);
      ws.send(JSON.stringify({ type: 'joined', room: code }));
      return broadcast(room);
    }
    if (!room) return;
    const r = room;
    switch (m.type) {
      case 'add': {
        if (!/^[\w-]{11}$/.test(m.track?.id || '')) return;
        const t = { id: m.track.id, title: clean(m.track.title), artist: clean(m.track.artist), thumb: clean(m.track.thumb) };
        r.queue.push(t);
        if (r.queue.length === 1) setTrack(r, 0);
        break;
      }
      case 'play': r.pos = Number(m.pos) || curPos(r); r.ref = Date.now(); r.playing = true; break;
      case 'pause': r.pos = curPos(r); r.ref = Date.now(); r.playing = false; break;
      case 'seek': r.pos = Math.max(0, Number(m.pos) || 0); r.ref = Date.now(); break;
      case 'jump': if (r.queue[m.index]) setTrack(r, m.index); break;
      case 'next': if (r.index + 1 < r.queue.length) setTrack(r, r.index + 1); else { r.playing = false; r.pos = 0; r.ref = Date.now(); } break;
      case 'prev': if (curPos(r) > 5 || r.index === 0) { r.pos = 0; r.ref = Date.now(); } else setTrack(r, r.index - 1); break;
      case 'ended': // any client may report; dedupe by video id + index
        if (r.queue[r.index]?.id === m.id && r.index === m.index) {
          if (r.index + 1 < r.queue.length) setTrack(r, r.index + 1);
          else { r.playing = false; r.pos = 0; r.ref = Date.now(); }
        } else return;
        break;
      case 'remove': {
        const i = m.index; if (!r.queue[i]) return;
        r.queue.splice(i, 1);
        if (i < r.index) r.index--;
        else if (i === r.index) { if (r.queue.length) { r.index = Math.min(r.index, r.queue.length - 1); setTrack(r, r.index); } else { r.playing = false; r.index = 0; r.pos = 0; } }
        break;
      }
      default: return;
    }
    broadcast(r);
  });
  ws.on('close', () => {
    if (!room) return;
    room.clients.delete(ws);
    if (room.clients.size === 0) setTimeout(() => { if (room.clients.size === 0) rooms.delete([...rooms].find(([, v]) => v === room)?.[0]); }, 30 * 60 * 1000);
    else broadcast(room);
  });
});

server.listen(PORT, () => console.log(`Listen Together on http://localhost:${PORT}  (search ${YT_API_KEY ? 'ON' : 'OFF - set YT_API_KEY'})`));
