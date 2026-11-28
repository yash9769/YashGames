import React, { useEffect, useRef, useState, useCallback } from 'react';
import YouTube from 'react-youtube';
import { io } from 'socket.io-client';
import { AnimatePresence, motion } from 'framer-motion';
import { Home as HomeIcon, Search as SearchIcon, ListMusic, Play, Pause, SkipBack, SkipForward, ChevronDown, Plus, X, Headphones, Users, Music2 } from 'lucide-react';
import WavySeek from './WavySeek.jsx';

// In the APK the UI is bundled, so it must be told where the sync server lives.
const SERVER = import.meta.env.VITE_SERVER_URL || '';
const fmt = s => { s = Math.max(0, s | 0); return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; };
const ytId = s => (s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || [])[1];
const store = { get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const thumb = t => t.thumb || `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`;
const spring = { type: 'spring', damping: 28, stiffness: 300 };
const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

function Ambient({ art }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0b0a1a]">
      <div className="blob" style={{ width: 340, height: 340, left: -90, top: -60, background: '#5b3df5' }} />
      <div className="blob" style={{ width: 300, height: 300, right: -100, top: 240, background: '#ff5d8f', animationDelay: '-6s' }} />
      <div className="blob" style={{ width: 320, height: 320, left: 20, bottom: -120, background: '#ff9f4a', opacity: .35, animationDelay: '-11s' }} />
      <AnimatePresence>
        {art && <motion.img key={art} src={art} alt="" initial={{ opacity: 0 }} animate={{ opacity: .32 }} exit={{ opacity: 0 }} transition={{ duration: .8 }}
          className="absolute inset-0 h-full w-full scale-150 object-cover blur-3xl saturate-150" />}
      </AnimatePresence>
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#0b0a1a]/30 to-[#0b0a1a]/80" />
    </div>
  );
}

export default function App() {
  const [room, setRoom] = useState(null);
  const [code, setCode] = useState(store.get('room'));
  const join = () => { const c = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c) { store.set('room', c); setRoom(c); } };
  return (
    <div className="relative mx-auto h-full max-w-[480px] overflow-hidden">
      {room ? <Room code={room} /> : (
        <>
          <Ambient />
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="relative flex h-full flex-col justify-center gap-5 px-7">
            <div className="glass grid h-24 w-24 place-items-center rounded-[32px]"><Headphones size={44} strokeWidth={1.6} /></div>
            <div>
              <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-tight">Listen<br /><span className="bg-gradient-to-r from-[#ff7a8a] to-[#ffb86b] bg-clip-text text-transparent">Together</span></h1>
              <p className="mt-3 text-[17px] text-white/65">Same song, same second, on both phones.</p>
            </div>
            <input className="glass rounded-[22px] px-5 py-4 text-lg font-medium text-white outline-none placeholder:text-white/40" value={code} onChange={e => setCode(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && join()} placeholder="Room code  ·  e.g. OURSONG" maxLength={12} autoCapitalize="characters" />
            <motion.button whileTap={{ scale: .97 }} onClick={join} className="rounded-[22px] bg-gradient-to-r from-[#ff7a8a] to-[#ffb86b] py-4 text-lg font-bold text-[#2a0f1a] shadow-[0_10px_30px_rgba(255,122,138,.4)]">Join room</motion.button>
          </motion.div>
        </>
      )}
    </div>
  );
}

function Room({ code }) {
  const [st, setSt] = useState(null);
  const [unlocked, setUnlocked] = useState(false);
  const [tab, setTab] = useState('home');
  const [full, setFull] = useState(false);
  const [now, setNow] = useState(0);
  const [dur, setDur] = useState(0);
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

  const t = st?.queue[st.index];
  useEffect(() => { // drift correction + progress
    const id = setInterval(() => {
      const p = player.current, s = stR.current; if (!s) return;
      if (p && unlocked && s.playing && p.getPlayerState() === 1 && Math.abs(p.getCurrentTime() - expected()) > 1.5) p.seekTo(expected(), true);
      setNow(expected());
      setDur((unlocked && p?.getDuration?.()) || s.queue[s.index]?.dur || 0);
    }, 400);
    return () => clearInterval(id);
  }, [unlocked]);

  useEffect(() => { // lock-screen controls
    if (!('mediaSession' in navigator) || !t) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: [{ src: thumb(t) }] });
    const h = { play: () => act({ type: 'play', pos: expected() }), pause: () => act({ type: 'pause' }), nexttrack: () => act({ type: 'next' }), previoustrack: () => act({ type: 'prev' }) };
    Object.entries(h).forEach(([k, f]) => navigator.mediaSession.setActionHandler(k, f));
  }, [t?.id, st?.index]);

  const send = type => tr => act({ type, track: { id: tr.id, title: tr.title, artist: tr.artist, thumb: thumb(tr), dur: tr.dur || 0 } });
  const add = send('add'), playNow = send('playnow');
  const playPause = () => act(st?.playing ? { type: 'pause' } : { type: 'play', pos: expected() });
  const together = st?.listeners > 1;
  const titles = { home: greet(), search: 'Search', queue: 'Queue' };

  return (
    <>
      <Ambient art={t && thumb(t)} />
      <div className="relative flex h-full flex-col">
        <header className="flex items-end justify-between px-5 pb-1" style={{ paddingTop: 'max(env(safe-area-inset-top), 22px)' }}>
          <motion.h1 key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="whitespace-nowrap text-[32px] font-extrabold leading-none tracking-tight">{titles[tab]}</motion.h1>
          <div className="glass flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-[13px] font-semibold">
            <span className={'h-2 w-2 rounded-full ' + (together ? 'bg-[#5cf2a0] shadow-[0_0_10px_#5cf2a0]' : 'bg-white/40')} />
            {code}{together ? ` · ${st.listeners} 🎧` : ' · waiting'}
          </div>
        </header>

        <main className="noscroll flex-1 overflow-y-auto pb-52 pt-3">
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: .22 }}>
              {tab === 'home' && <Home onPlay={playNow} />}
              {tab === 'search' && <Search onPlay={playNow} onAdd={add} />}
              {tab === 'queue' && <Queue st={st} act={act} />}
            </motion.div>
          </AnimatePresence>
        </main>

        <AnimatePresence>
          {t && !full && (
            <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={spring}
              className="glass absolute inset-x-3 z-20 rounded-[30px] p-2.5" style={{ bottom: 'calc(92px + env(safe-area-inset-bottom))' }}>
              <div className="flex items-center gap-3" onClick={() => setFull(true)}>
                <motion.img layoutId="cover" src={thumb(t)} alt="" className="h-[52px] w-[52px] rounded-[18px] bg-white/10 object-cover" />
                <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-semibold">{t.title}</div><div className="truncate text-[13px] text-white/60">{t.artist}</div></div>
                <motion.button whileTap={{ scale: .88 }} onClick={e => { e.stopPropagation(); playPause(); }} className="glass glass-hi grid h-12 w-12 place-items-center rounded-full">
                  {st.playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" className="ml-0.5" />}
                </motion.button>
              </div>
              <div className="mx-2 mt-2 h-[3px] overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gradient-to-r from-[#ff7a8a] to-[#ffb86b]" style={{ width: `${dur ? Math.min(100, now / dur * 100) : 0}%` }} /></div>
            </motion.div>
          )}
        </AnimatePresence>

        <nav className="glass absolute inset-x-4 z-20 flex h-[68px] items-center rounded-full p-1.5" style={{ bottom: 'calc(14px + env(safe-area-inset-bottom))' }}>
          {[['home', HomeIcon, 'Home'], ['search', SearchIcon, 'Search'], ['queue', ListMusic, st?.queue.length ? `Queue · ${st.queue.length}` : 'Queue']].map(([k, Icon, label]) => (
            <button key={k} onClick={() => setTab(k)} className="relative flex h-full flex-1 flex-col items-center justify-center gap-0.5">
              {tab === k && <motion.div layoutId="pill" transition={spring} className="glass glass-hi absolute inset-0 rounded-full" />}
              <Icon size={22} strokeWidth={tab === k ? 2.4 : 1.8} className="relative" />
              <span className={'relative text-[11px] font-semibold ' + (tab === k ? '' : 'text-white/60')}>{label}</span>
            </button>
          ))}
        </nav>

        <AnimatePresence>
          {full && t && <NowPlaying t={t} st={st} code={code} now={now} dur={dur} act={act} close={() => setFull(false)} playPause={playPause} />}
        </AnimatePresence>

        <div className="hide-player"><YouTube opts={{ height: '200', width: '200', playerVars: { origin: window.location.origin, playsinline: 1, controls: 0, disablekb: 1, rel: 0 } }}
          onReady={e => { player.current = e.target; apply(); }}
          onEnd={() => { const s = stR.current, c = s?.queue[s.index]; if (c) act({ type: 'ended', id: c.id, index: s.index }); }} /></div>

        <AnimatePresence>
          {!unlocked && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-xl">
              <motion.button whileTap={{ scale: .96 }} onClick={() => setUnlocked(true)} className="glass glass-hi flex items-center gap-3 rounded-full px-8 py-5 text-lg font-bold">
                <Play size={22} fill="currentColor" /> Tap to start listening
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}

function NowPlaying({ t, st, code, now, dur, act, close, playPause }) {
  const together = st.listeners > 1;
  return (
    <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={spring}
      drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: .5 }}
      onDragEnd={(_, i) => { if (i.offset.y > 130 || i.velocity.y > 700) close(); }}
      className="absolute inset-0 z-40 flex isolate flex-col overflow-hidden bg-[#0b0a1a] px-6 pb-8" style={{ paddingTop: 'max(env(safe-area-inset-top), 14px)' }}>
      <img src={thumb(t)} alt="" className="absolute inset-0 -z-10 h-full w-full scale-150 object-cover opacity-60 blur-3xl saturate-200" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#0b0a1a]/30 via-[#0b0a1a]/55 to-[#0b0a1a]/95" />
      <div className="mx-auto mb-2 h-1.5 w-11 rounded-full bg-white/35" />
      <div className="flex items-center justify-between py-2">
        <button onClick={close} className="glass grid h-11 w-11 place-items-center rounded-full"><ChevronDown size={24} /></button>
        <div className="text-center"><div className="text-[11px] font-semibold uppercase tracking-[.14em] text-white/55">Playing in room</div><div className="text-[15px] font-bold">{code}</div></div>
        <div className="glass grid h-11 w-11 place-items-center rounded-full"><Users size={19} className={together ? 'text-[#5cf2a0]' : 'text-white/50'} /></div>
      </div>

      <div className="grid flex-1 place-items-center py-3">
        <motion.img layoutId="cover" src={thumb(t)} alt="" animate={{ scale: st.playing ? 1 : .88 }} transition={spring}
          className="aspect-square w-full max-w-[340px] rounded-[44px] bg-white/10 object-cover shadow-[0_30px_80px_rgba(0,0,0,.55)]" />
      </div>

      <div className="mb-5 px-1">
        <div className="line-clamp-2 text-[26px] font-extrabold leading-tight tracking-tight">{t.title}</div>
        <div className="mt-1 text-[17px] text-white/65">{t.artist}</div>
      </div>

      <div className="px-1">
        <WavySeek value={now} max={dur} playing={st.playing} onSeek={p => act({ type: 'seek', pos: p })} />
        <div className="mt-1 flex justify-between text-[12px] font-medium tabular-nums text-white/55"><span>{fmt(now)}</span><span>{fmt(dur)}</span></div>
      </div>

      <div className="mt-4 flex items-center justify-center gap-6">
        <motion.button whileTap={{ scale: .88 }} onClick={() => act({ type: 'prev' })} className="glass grid h-16 w-16 place-items-center rounded-full"><SkipBack size={26} fill="currentColor" /></motion.button>
        <motion.button whileTap={{ scale: .93 }} onClick={playPause} animate={{ borderRadius: st.playing ? 32 : 46 }} transition={spring}
          className="grid h-[92px] w-[92px] place-items-center bg-gradient-to-br from-[#ff7a8a] to-[#ffb86b] text-[#2a0f1a] shadow-[0_14px_40px_rgba(255,122,138,.5)]">
          {st.playing ? <Pause size={38} fill="currentColor" /> : <Play size={38} fill="currentColor" className="ml-1" />}
        </motion.button>
        <motion.button whileTap={{ scale: .88 }} onClick={() => act({ type: 'next' })} className="glass grid h-16 w-16 place-items-center rounded-full"><SkipForward size={26} fill="currentColor" /></motion.button>
      </div>
      <div className="mt-6 text-center text-[13px] text-white/55">{together ? `Listening together with ${st.listeners - 1} other` : 'Waiting for your partner to join this room…'}</div>
    </motion.div>
  );
}

const list = { show: { transition: { staggerChildren: .04 } } };
const rowAnim = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: spring } };

function Home({ onPlay }) {
  const [shelves, setShelves] = useState([]);
  useEffect(() => { fetch(SERVER + '/api/shelves').then(r => r.json()).then(setShelves).catch(() => {}); }, []);
  return <div className="space-y-7">{shelves.map((s, i) => <Shelf key={s.id} s={s} big={i === 0} onPlay={onPlay} />)}</div>;
}
function Shelf({ s, big, onPlay }) {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { fetch(SERVER + '/api/shelf?id=' + s.id).then(r => r.json()).then(j => { setItems(j.items); setErr(j.error || ''); }).catch(() => setErr('offline')); }, [s.id]);
  const w = big ? 'w-44' : 'w-36';
  return (
    <section>
      <h2 className="px-5 pb-3 text-[21px] font-bold tracking-tight">{s.name}</h2>
      {!items && !err && <div className="flex gap-3 px-5">{[0, 1, 2].map(i => <div key={i} className={`${w} aspect-square animate-pulse rounded-[28px] bg-white/10`} />)}</div>}
      {err && !items?.length && <div className="px-5 text-sm text-white/55">Couldn’t load ({err})</div>}
      <motion.div variants={list} initial="hidden" animate="show" className="noscroll flex gap-3.5 overflow-x-auto px-5 pb-1">
        {items?.map(tr => (
          <motion.button key={tr.id} variants={rowAnim} whileTap={{ scale: .95 }} onClick={() => onPlay(tr)} className={`${w} shrink-0 text-left`}>
            <img src={thumb(tr)} alt="" loading="lazy" className={`${w} aspect-square rounded-[28px] bg-white/10 object-cover shadow-[0_12px_30px_rgba(0,0,0,.4)] ring-1 ring-white/15`} />
            <div className="mt-2 line-clamp-2 text-[13.5px] font-semibold leading-snug">{tr.title}</div>
            <div className="truncate text-[12px] text-white/55">{tr.artist}</div>
          </motion.button>
        ))}
      </motion.div>
    </section>
  );
}

function Row({ t, cur, playing, onClick, right }) {
  return (
    <motion.div variants={rowAnim} whileTap={{ scale: .98 }} onClick={onClick}
      className={'mx-3 flex items-center gap-3 rounded-[24px] p-2.5 ' + (cur ? 'glass' : '')}>
      <img src={thumb(t)} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-[18px] bg-white/10 object-cover" />
      <div className="min-w-0 flex-1">
        <div className={'truncate text-[15px] font-semibold ' + (cur ? 'text-[#ff9aa6]' : '')}>{t.title}</div>
        <div className="flex items-center gap-2 truncate text-[13px] text-white/55">{cur && playing && <span className="eq"><i /><i /><i /></span>}{t.artist}{t.dur ? ` · ${fmt(t.dur)}` : ''}</div>
      </div>
      {right}
    </motion.div>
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
      <form onSubmit={go} className="px-4 pb-3">
        <div className="glass flex items-center gap-3 rounded-full px-4 py-3.5">
          <SearchIcon size={20} className="text-white/60" />
          <input type="search" className="w-full bg-transparent text-[16px] font-medium text-white outline-none placeholder:text-white/45" value={q}
            onChange={e => { setQ(e.target.value); if (!e.target.value) setRes(null); }} placeholder="Songs, artists, any language" enterKeyHint="search" />
          {q && <button type="button" onClick={() => { setQ(''); setRes(null); }}><X size={18} className="text-white/60" /></button>}
        </div>
      </form>
      {busy && <div className="space-y-2 px-3">{[0, 1, 2, 3].map(i => <div key={i} className="h-[76px] animate-pulse rounded-[24px] bg-white/10" />)}</div>}
      {err && <div className="px-6 text-sm text-white/60">Search failed ({err})</div>}
      {res && !res.length && !err && <div className="px-6 text-sm text-white/60">No results</div>}
      <motion.div key={res?.[0]?.id} variants={list} initial="hidden" animate="show" className="space-y-0.5">
        {res?.map(tr => (
          <Row key={tr.id} t={tr} onClick={() => onPlay(tr)}
            right={<motion.button whileTap={{ scale: .85 }} onClick={e => { e.stopPropagation(); onAdd(tr); }} className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full"><Plus size={20} /></motion.button>} />
        ))}
      </motion.div>
      {!res && !busy && (
        <div className="mt-10 grid place-items-center gap-3 px-10 text-center text-white/55">
          <div className="glass grid h-20 w-20 place-items-center rounded-[28px]"><Music2 size={34} strokeWidth={1.5} /></div>
          <div className="text-[15px]">Search any song. Tap to play it on both phones, or <b className="text-white/80">＋</b> to queue it.</div>
        </div>
      )}
    </div>
  );
}

function Queue({ st, act }) {
  if (!st?.queue.length) return (
    <div className="mt-16 grid place-items-center gap-3 px-10 text-center text-white/55">
      <div className="glass grid h-20 w-20 place-items-center rounded-[28px]"><ListMusic size={34} strokeWidth={1.5} /></div>
      <div className="text-[15px]">The queue is empty. Add songs from Home or Search.</div>
    </div>
  );
  return (
    <motion.div variants={list} initial="hidden" animate="show" className="space-y-0.5">
      {st.queue.map((x, i) => (
        <Row key={i + x.id} t={x} cur={i === st.index} playing={st.playing} onClick={() => act({ type: 'jump', index: i })}
          right={<button onClick={e => { e.stopPropagation(); act({ type: 'remove', index: i }); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white/50"><X size={19} /></button>} />
      ))}
    </motion.div>
  );
}
