import React, { useEffect, useRef, useState, useCallback } from 'react';
import YouTube from 'react-youtube';
import { io } from 'socket.io-client';

const fmt = s => { s = Math.max(0, s | 0); return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; };
const ytId = s => (s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || [])[1];
const store = { get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

export default function App() {
  const [room, setRoom] = useState(null);
  const [code, setCode] = useState(store.get('room'));
  if (!room) return (
    <div className="app"><div className="join">
      <h1 style={{ margin: 0 }}>🎧 Listen Together</h1>
      <p className="mut" style={{ margin: 0 }}>Enter the same room code on both phones.</p>
      <input value={code} onChange={e => setCode(e.target.value)} placeholder="Room code (e.g. OURSONG)" maxLength={12} autoCapitalize="characters" />
      <button className="btn" onClick={() => { const c = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c) { store.set('room', c); setRoom(c); } }}>Join room</button>
    </div></div>
  );
  return <Room code={room} />;
}

function Room({ code }) {
  const [st, setSt] = useState(null);
  const [unlocked, setUnlocked] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [msg, setMsg] = useState('');
  const [now, setNow] = useState(0);
  const [dur, setDur] = useState(0);
  const [drag, setDrag] = useState(null);
  const sock = useRef(), player = useRef(), offset = useRef(0), loaded = useRef(null), stR = useRef(null);

  const act = useCallback(m => sock.current?.emit('act', m), []);
  const expected = () => { const s = stR.current; return !s ? 0 : s.playing ? s.pos + (Date.now() + offset.current - s.ref) / 1000 : s.pos; };

  useEffect(() => {
    const s = io(); sock.current = s;
    s.on('connect', () => s.emit('join', code));
    s.on('state', v => { stR.current = v; setSt(v); });
    const ping = () => { const t = Date.now(); s.emit('ping', t, sv => { const rtt = Date.now() - t; offset.current = sv + rtt / 2 - Date.now(); }); };
    ping(); const id = setInterval(ping, 5000);
    return () => { clearInterval(id); s.disconnect(); };
  }, [code]);

  // Apply server state to the player.
  const apply = useCallback(() => {
    const p = player.current, s = stR.current;
    if (!p || !s || !unlocked) return;
    const t = s.queue[s.index];
    if (!t) { p.pauseVideo(); loaded.current = null; return; }
    const want = expected(), key = `${t.id}:${s.index}`;
    if (loaded.current !== key) { loaded.current = key; s.playing ? p.loadVideoById(t.id, want) : p.cueVideoById(t.id, want); return; }
    const ps = p.getPlayerState();
    if (s.playing && ps !== 1 && ps !== 3) p.playVideo();
    if (!s.playing && ps === 1) p.pauseVideo();
    if (Math.abs(p.getCurrentTime() - want) > 1.2) p.seekTo(want, true);
  }, [unlocked]);
  useEffect(apply, [st, unlocked, apply]);

  // Drift correction + progress UI.
  useEffect(() => {
    const id = setInterval(() => {
      const p = player.current, s = stR.current; if (!s) return;
      if (p && unlocked && s.playing && p.getPlayerState() === 1 && Math.abs(p.getCurrentTime() - expected()) > 1.5) p.seekTo(expected(), true);
      setNow(expected()); setDur(p?.getDuration?.() || 0);
    }, 500);
    return () => clearInterval(id);
  }, [unlocked]);

  const t = st?.queue[st.index];
  useEffect(() => { // lock-screen / notification controls
    if (!('mediaSession' in navigator) || !t) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: [{ src: t.thumb }] });
    const h = { play: () => act({ type: 'play', pos: expected() }), pause: () => act({ type: 'pause' }), nexttrack: () => act({ type: 'next' }), previoustrack: () => act({ type: 'prev' }) };
    Object.entries(h).forEach(([k, f]) => navigator.mediaSession.setActionHandler(k, f));
  }, [t?.id, st?.index]);

  async function doSearch(e) {
    e.preventDefault();
    const text = q.trim(); if (!text) return;
    const id = ytId(text);
    if (id) { act({ type: 'add', track: { id, title: 'YouTube track', artist: id, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` } }); setQ(''); return; }
    setMsg('Searching…'); setResults([]);
    try {
      const r = await (await fetch('/api/search?q=' + encodeURIComponent(text))).json();
      setMsg(r.error ? 'Search failed: ' + r.error : r.items.length ? '' : 'No results'); setResults(r.items);
    } catch { setMsg('Search failed'); }
  }

  const pos = drag ?? now;
  return (
    <div className="app">
      <div className="scroll">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="chip">Room <b>{code}</b></span>
          <span className="chip">{st?.listeners > 1 ? `${st.listeners} listening together` : 'Waiting for partner…'}</span>
        </div>
        <form className="row" onSubmit={doSearch}>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search a song or paste YouTube link" enterKeyHint="search" />
          <button className="btn">Go</button>
        </form>
        <div className="mut">{msg}</div>
        {results.map(r => <Item key={r.id} t={r} btn="＋" onClick={() => { act({ type: 'add', track: r }); setResults([]); setQ(''); }} />)}
        <h2>Queue</h2>
        {st?.queue.map((x, i) => <Item key={i} t={x} btn="✕" cur={i === st.index} onClick={() => act({ type: 'jump', index: i })} onBtn={() => act({ type: 'remove', index: i })} />)}
        {st && !st.queue.length && <div className="mut">Queue is empty — add a song.</div>}
      </div>

      <div className="bar">
        <div className="top">
          <img src={t?.thumb} alt="" />
          <div className="tx"><div className="nm" style={{ fontWeight: 700 }}>{t?.title || 'Nothing playing'}</div><div className="mut">{t?.artist}</div></div>
          <div className="ctrl">
            <button onClick={() => act({ type: 'prev' })}>⏮</button>
            <button className="big" onClick={() => act(st?.playing ? { type: 'pause' } : { type: 'play', pos: expected() })}>{st?.playing ? '⏸' : '▶'}</button>
            <button onClick={() => act({ type: 'next' })}>⏭</button>
          </div>
        </div>
        <input type="range" min="0" max={dur || 1} step="0.5" value={Math.min(pos, dur || 1)}
          onChange={e => setDrag(+e.target.value)} onPointerUp={() => { if (drag != null) { act({ type: 'seek', pos: drag }); setDrag(null); } }} />
        <div className="t"><span>{fmt(pos)}</span><span>{fmt(dur)}</span></div>
      </div>

      <div className="hide"><YouTube opts={{ height: '200', width: '200', playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0 } }}
        onReady={e => { player.current = e.target; apply(); }}
        onEnd={() => { const s = stR.current, c = s?.queue[s.index]; if (c) act({ type: 'ended', id: c.id, index: s.index }); }} /></div>

      {!unlocked && <div className="tap"><button className="btn" style={{ fontSize: 20, padding: '20px 28px' }} onClick={() => setUnlocked(true)}>Tap to start listening 🎶</button></div>}
    </div>
  );
}

function Item({ t, btn, onClick, onBtn, cur }) {
  return (
    <div className={'item' + (cur ? ' cur' : '')} onClick={onClick}>
      <img src={t.thumb} alt="" />
      <div className="tx"><div className="nm">{t.title}</div><div className="mut">{t.artist}</div></div>
      <button onClick={e => { e.stopPropagation(); (onBtn || onClick)(); }}>{btn}</button>
    </div>
  );
}
