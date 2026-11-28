import React, { useEffect, useRef, useState, useCallback } from 'react';
import YouTube from 'react-youtube';
import { io } from 'socket.io-client';
import { App as KApp, Page, Navbar, Tabbar, TabbarLink, List, ListItem, Button, Block, Preloader } from 'konsta/react';

// In the APK the UI is bundled, so it must be told where the sync server lives.
const SERVER = import.meta.env.VITE_SERVER_URL || '';
const fmt = s => { s = Math.max(0, s | 0); return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; };
const ytId = s => (s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || [])[1];
const store = { get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const thumb = t => t.thumb || `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`;

export default function App() {
  const [room, setRoom] = useState(null);
  const [code, setCode] = useState(store.get('room'));
  useEffect(() => { document.documentElement.classList.add('dark'); }, []);
  return (
    <KApp theme="material" dark safeAreas>
      {room ? <Room code={room} /> : (
        <Page className="!bg-ink">
          <div className="px-6 pt-24 flex flex-col gap-4">
            <div className="text-5xl">🎧</div>
            <h1 className="text-3xl font-extrabold bg-gradient-to-r from-coral to-amber bg-clip-text text-transparent">Listen Together</h1>
            <p className="text-lilac">Enter the same room code on both phones.</p>
            <input className="rounded-2xl bg-panel px-4 py-4 text-lg text-white outline-none placeholder:text-white/40" value={code} onChange={e => setCode(e.target.value)} placeholder="Room code (e.g. OURSONG)" maxLength={12} autoCapitalize="characters" />
            <Button large rounded onClick={() => { const c = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c) { store.set('room', c); setRoom(c); } }}>Join room</Button>
          </div>
        </Page>
      )}
    </KApp>
  );
}

function Room({ code }) {
  const [st, setSt] = useState(null);
  const [unlocked, setUnlocked] = useState(false);
  const [tab, setTab] = useState('home');
  const [full, setFull] = useState(false);
  const [now, setNow] = useState(0);
  const [dur, setDur] = useState(0);
  const [drag, setDrag] = useState(null);
  const sock = useRef(), player = useRef(), offset = useRef(0), loaded = useRef(null), stR = useRef(null);

  const act = useCallback(m => sock.current?.emit('act', m), []);
  const expected = () => { const s = stR.current; return !s ? 0 : s.playing ? s.pos + (Date.now() + offset.current - s.ref) / 1000 : s.pos; };

  useEffect(() => {
    const s = io(SERVER || undefined); sock.current = s;
    s.on('connect', () => s.emit('join', code));
    s.on('state', v => { stR.current = v; setSt(v); });
    const ping = () => { const t = Date.now(); s.emit('ping', t, sv => { const rtt = Date.now() - t; offset.current = sv + rtt / 2 - Date.now(); }); };
    ping(); const id = setInterval(ping, 5000);
    return () => { clearInterval(id); s.disconnect(); };
  }, [code]);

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

  useEffect(() => { // drift correction + progress
    const id = setInterval(() => {
      const p = player.current, s = stR.current; if (!s) return;
      if (p && unlocked && s.playing && p.getPlayerState() === 1 && Math.abs(p.getCurrentTime() - expected()) > 1.5) p.seekTo(expected(), true);
      setNow(expected()); setDur(p?.getDuration?.() || 0);
    }, 500);
    return () => clearInterval(id);
  }, [unlocked]);

  const t = st?.queue[st.index];
  useEffect(() => { // lock-screen controls
    if (!('mediaSession' in navigator) || !t) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: [{ src: thumb(t) }] });
    const h = { play: () => act({ type: 'play', pos: expected() }), pause: () => act({ type: 'pause' }), nexttrack: () => act({ type: 'next' }), previoustrack: () => act({ type: 'prev' }) };
    Object.entries(h).forEach(([k, f]) => navigator.mediaSession.setActionHandler(k, f));
  }, [t?.id, st?.index]);

  const send = type => tr => act({ type, track: { id: tr.id, title: tr.title, artist: tr.artist, thumb: thumb(tr) } });
  const add = send('add'), playNow = send('playnow');
  const playPause = () => act(st?.playing ? { type: 'pause' } : { type: 'play', pos: expected() });
  const pos = drag ?? now;
  const together = st?.listeners > 1;

  return (
    <Page className="!bg-ink">
      <Navbar title={tab === 'home' ? 'Home' : tab === 'search' ? 'Search' : 'Queue'} colors={{ bgMaterial: 'bg-ink', textMaterial: 'text-white' }}
        right={<span className={'mr-3 rounded-full px-3 py-1 text-xs ' + (together ? 'bg-coral text-white' : 'bg-panel text-lilac')}>{code} · {together ? `${st.listeners} together` : 'waiting…'}</span>} />
      <div className="pb-40">
        {tab === 'home' && <Home onPlay={playNow} onAdd={add} />}
        {tab === 'search' && <Search onPlay={playNow} onAdd={add} />}
        {tab === 'queue' && <Queue st={st} act={act} />}
      </div>

      {t && !full && (
        <div className="fixed inset-x-0 bottom-[4.75rem] z-20 mx-2 rounded-2xl bg-panel2 p-2 shadow-xl" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
          <div className="flex items-center gap-3" onClick={() => setFull(true)}>
            <img src={thumb(t)} alt="" className="h-12 w-12 rounded-xl bg-panel object-cover" />
            <div className="min-w-0 flex-1"><div className="truncate font-semibold">{t.title}</div><div className="truncate text-xs text-lilac">{t.artist}</div></div>
            <button className="h-11 w-11 rounded-full bg-coral text-xl" onClick={e => { e.stopPropagation(); playPause(); }}>{st.playing ? '⏸' : '▶'}</button>
          </div>
          <div className="mt-2 h-1 rounded bg-panel"><div className="h-1 rounded bg-amber" style={{ width: `${dur ? Math.min(100, pos / dur * 100) : 0}%` }} /></div>
        </div>
      )}

      <Tabbar labels className="left-0 bottom-0 fixed" colors={{ bgMaterial: 'bg-panel' }}>
        <TabbarLink active={tab === 'home'} onClick={() => setTab('home')} icon={<span className="text-xl">🏠</span>} label="Home" />
        <TabbarLink active={tab === 'search'} onClick={() => setTab('search')} icon={<span className="text-xl">🔍</span>} label="Search" />
        <TabbarLink active={tab === 'queue'} onClick={() => setTab('queue')} icon={<span className="text-xl">🎶</span>} label={`Queue${st?.queue.length ? ` (${st.queue.length})` : ''}`} />
      </Tabbar>

      {full && t && (
        <div className="fixed inset-0 z-40 flex flex-col bg-gradient-to-b from-panel2 to-ink px-6 pb-8" style={{ paddingTop: 'max(env(safe-area-inset-top),16px)' }}>
          <button className="self-start py-3 text-2xl text-lilac" onClick={() => setFull(false)}>⌄</button>
          <img src={thumb(t)} alt="" className="mx-auto mt-2 aspect-square w-full max-w-sm rounded-3xl bg-panel object-cover shadow-2xl" />
          <div className="mt-6 text-2xl font-extrabold leading-tight">{t.title}</div>
          <div className="text-lilac">{t.artist}</div>
          <input type="range" className="seek mt-6" min="0" max={dur || 1} step="0.5" value={dur ? Math.min(pos, dur) : 0}
            onChange={e => setDrag(+e.target.value)} onPointerUp={() => { if (drag != null) { act({ type: 'seek', pos: drag }); setDrag(null); } }} />
          <div className="flex justify-between text-xs text-lilac"><span>{fmt(pos)}</span><span>{fmt(dur)}</span></div>
          <div className="mt-4 flex items-center justify-center gap-8 text-4xl">
            <button onClick={() => act({ type: 'prev' })}>⏮</button>
            <button className="h-20 w-20 rounded-full bg-gradient-to-br from-coral to-amber text-3xl" onClick={playPause}>{st.playing ? '⏸' : '▶'}</button>
            <button onClick={() => act({ type: 'next' })}>⏭</button>
          </div>
          <div className="mt-4 text-center text-sm text-lilac">{together ? `Listening together with ${st.listeners - 1} other` : 'Waiting for your partner to join this room…'}</div>
        </div>
      )}

      <div className="hide-player"><YouTube opts={{ height: '200', width: '200', playerVars: { origin: window.location.origin, playsinline: 1, controls: 0, disablekb: 1, rel: 0 } }}
        onReady={e => { player.current = e.target; apply(); }}
        onEnd={() => { const s = stR.current, c = s?.queue[s.index]; if (c) act({ type: 'ended', id: c.id, index: s.index }); }} /></div>

      {!unlocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80">
          <Button large rounded className="!w-auto px-8" onClick={() => setUnlocked(true)}>Tap to start listening 🎶</Button>
        </div>
      )}
    </Page>
  );
}

function Home({ onPlay, onAdd }) {
  const [shelves, setShelves] = useState([]);
  useEffect(() => { fetch(SERVER + '/api/shelves').then(r => r.json()).then(setShelves).catch(() => {}); }, []);
  return <div className="space-y-5 pt-2">{shelves.map(s => <Shelf key={s.id} s={s} onPlay={onPlay} onAdd={onAdd} />)}</div>;
}
function Shelf({ s, onPlay, onAdd }) {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { fetch(SERVER + '/api/shelf?id=' + s.id).then(r => r.json()).then(j => { setItems(j.items); setErr(j.error || ''); }).catch(() => setErr('offline')); }, [s.id]);
  return (
    <section>
      <h2 className="px-4 pb-2 text-lg font-bold">{s.name}</h2>
      {!items && !err && <div className="px-4"><Preloader size="w-6 h-6" /></div>}
      {err && !items?.length && <div className="px-4 text-sm text-lilac">Couldn’t load ({err})</div>}
      <div className="hscroll">
        {items?.map(tr => (
          <div key={tr.id} className="w-36 shrink-0" onClick={() => onPlay(tr)}>
            <img src={thumb(tr)} alt="" className="aspect-square w-36 rounded-2xl bg-panel object-cover" />
            <div className="mt-1 line-clamp-2 text-sm font-medium leading-tight">{tr.title}</div>
            <div className="truncate text-xs text-lilac">{tr.artist}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Search({ onPlay, onAdd }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go(e) {
    e.preventDefault();
    const text = q.trim(); if (!text) return;
    const id = ytId(text);
    if (id) { onPlay({ id, title: 'YouTube track', artist: id }); setQ(''); return; }
    setBusy(true); setErr('');
    try { const r = await (await fetch(SERVER + '/api/search?q=' + encodeURIComponent(text))).json(); setRes(r.items); if (r.error) setErr(r.error); }
    catch { setErr('offline'); } finally { setBusy(false); }
  }
  return (
    <div>
      <form onSubmit={go} className="px-3 pt-2"><input type="search" className="w-full rounded-2xl bg-panel px-4 py-3 text-white outline-none placeholder:text-white/40" value={q} onChange={e => { setQ(e.target.value); if (!e.target.value) setRes(null); }} placeholder="Song, artist, or paste YouTube link" enterKeyHint="search" /></form>
      {busy && <div className="p-4"><Preloader /></div>}
      {err && <Block className="text-sm text-lilac">Search failed ({err})</Block>}
      {res && !res.length && !err && <Block className="text-sm text-lilac">No results</Block>}
      <List strong={false} className="!my-0">
        {res?.map(tr => (
          <ListItem key={tr.id} link onClick={() => onPlay(tr)} title={tr.title} subtitle={tr.artist}
            media={<img src={thumb(tr)} alt="" className="h-12 w-12 rounded-lg bg-panel object-cover" />}
            after={<button className="px-2 text-2xl text-coral" onClick={e => { e.stopPropagation(); onAdd(tr); }}>＋</button>} />
        ))}
      </List>
      {!res && !busy && <Block className="text-sm text-lilac">Search any song in any language. “＋” adds to the shared queue, tapping plays it for both phones.</Block>}
    </div>
  );
}

function Queue({ st, act }) {
  if (!st?.queue.length) return <Block className="text-lilac">The queue is empty. Add songs from Home or Search.</Block>;
  return (
    <List strong={false} className="!my-0">
      {st.queue.map((x, i) => (
        <ListItem key={i} link onClick={() => act({ type: 'jump', index: i })}
          title={<span className={i === st.index ? 'text-coral' : ''}>{x.title}</span>} subtitle={x.artist}
          media={<img src={thumb(x)} alt="" className="h-12 w-12 rounded-lg bg-panel object-cover" />}
          after={<button className="px-2 text-xl text-lilac" onClick={e => { e.stopPropagation(); act({ type: 'remove', index: i }); }}>✕</button>} />
      ))}
    </List>
  );
}
