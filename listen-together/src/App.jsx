import React, { useEffect, useRef, useState, useCallback } from 'react';
import YouTube from 'react-youtube';
import { io } from 'socket.io-client';
import { AnimatePresence, motion, Reorder, useDragControls, useMotionValue, useTransform } from 'framer-motion';
import { Home as HomeIcon, Search as SearchIcon, ListMusic, Play, Pause, SkipBack, SkipForward, ChevronDown, Plus, X, Headphones, Music2, Heart, MessageCircle, GripVertical, ArrowBigUp, Quote, RotateCcw, Link2, Trash2, ListStart, RefreshCw, Shuffle, Repeat, Repeat1, Timer, Share2 } from 'lucide-react';
import WavySeek from './WavySeek.jsx';
import ChatSheet from './Chat.jsx';
import { useLyrics, LyricsPanel } from './Lyrics.jsx';
import { SERVER, haptic, dominantColor, fmt, hue } from './lib.js';

const ytId = s => (s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || [])[1];
const store = { get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const thumb = t => t.thumb || `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`;
const spring = { type: 'spring', damping: 30, stiffness: 320 };
const ease = { duration: .26, ease: 'easeOut' };
const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const EMOJIS = ['❤️', '🔥', '🥹', '😂', '👏'];

/* Background: near-black with two soft colour glows taken from the current album art. */
function Ambient({ color }) {
  const c1 = color ? `rgb(${color.join(',')})` : '#5b3df5';
  const c2 = color ? `rgb(${color[1]},${color[2]},${color[0]})` : '#ff5d8f';
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#09090D]">
      <motion.div className="blob" animate={{ backgroundColor: c1 }} transition={{ duration: 1.2 }} style={{ width: 380, height: 380, left: -120, top: -90, opacity: color ? .5 : .4 }} />
      <motion.div className="blob" animate={{ backgroundColor: c2 }} transition={{ duration: 1.2 }} style={{ width: 320, height: 320, right: -120, top: 300, opacity: color ? .28 : .3, animationDelay: '-7s' }} />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#09090D]/40 to-[#09090D]" />
    </div>
  );
}

function Avatar({ name, live, size = 30 }) {
  return (
    <div className={'grid shrink-0 place-items-center rounded-full font-bold text-white ring-2 ring-[#09090D] ' + (live ? 'ring-live' : '')}
      style={{ width: size, height: size, fontSize: size * .42, background: `linear-gradient(135deg,hsl(${hue(name)} 75% 58%),hsl(${(hue(name) + 40) % 360} 75% 48%))` }}>
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}

export default function App() {
  const [room, setRoom] = useState(null);
  const [code, setCode] = useState(store.get('room'));
  const [name, setName] = useState(store.get('name'));
  const join = () => {
    const c = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''), n = name.trim().slice(0, 20) || 'Guest';
    if (c) { store.set('room', c); store.set('name', n); setName(n); setRoom(c); }
  };
  const field = 'card rounded-[22px] px-5 py-4 text-lg font-medium text-white outline-none placeholder:text-white/35 focus:border-white/25';
  return (
    <div className="relative mx-auto h-full max-w-[480px] overflow-hidden">
      {room ? <Room code={room} name={name.trim() || 'Guest'} /> : (
        <>
          <Ambient />
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={ease} className="relative flex h-full flex-col justify-center gap-4 px-7">
            <div className="glass grid h-24 w-24 place-items-center rounded-[32px]"><Headphones size={44} strokeWidth={1.6} /></div>
            <div className="mb-2">
              <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-tight">Listen<br /><span className="bg-gradient-to-r from-[#ff7a8a] to-[#ffb86b] bg-clip-text text-transparent">Together</span></h1>
              <p className="mt-3 text-[17px] text-white/60">Same song, same second, on both phones.</p>
            </div>
            <input className={field} value={name} onChange={e => setName(e.target.value)} placeholder="Your name" maxLength={20} autoComplete="given-name" />
            <input className={field} value={code} onChange={e => setCode(e.target.value)} onKeyDown={e => e.key === 'Enter' && join()} placeholder="Room code  ·  e.g. OURSONG" maxLength={12} autoCapitalize="characters" />
            <motion.button whileTap={{ scale: .97 }} onClick={join} className="rounded-[22px] bg-gradient-to-r from-[#ff7a8a] to-[#ffb86b] py-4 text-lg font-bold text-[#2a0f1a] shadow-[0_10px_30px_rgba(255,122,138,.35)]">Join room</motion.button>
          </motion.div>
        </>
      )}
    </div>
  );
}

function Room({ code, name }) {
  const [st, setSt] = useState(null);
  const [online, setOnline] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [tab, setTab] = useState('home');
  const [full, setFull] = useState(false);
  const [now, setNow] = useState(0);
  const [dur, setDur] = useState(0);
  const [synced, setSynced] = useState(true);
  const [color, setColor] = useState(null);
  const [chat, setChat] = useState([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [floaters, setFloaters] = useState([]);
  const [dir, setDir] = useState(1);
  const [toast, setToast] = useState('');
  const [pull, setPull] = useState(0);
  const [pulling, setPulling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tabDir, setTabDir] = useState(1);
  const [nonce, setNonce] = useState(0);
  const mainRef = useRef(null), ptr = useRef({ y0: 0, on: false, crossed: false });
  const sock = useRef(), player = useRef(), offset = useRef(0), loaded = useRef(null), stR = useRef(null), myId = useRef(null), chatOpenR = useRef(false), prevListeners = useRef(0);

  const act = useCallback(m => sock.current?.emit('act', m), []);
  const expected = () => { const s = stR.current; return !s ? 0 : s.playing ? s.pos + (Date.now() + offset.current - s.ref) / 1000 : s.pos; };
  useEffect(() => { chatOpenR.current = chatOpen; if (chatOpen) setUnread(0); }, [chatOpen]);

  useEffect(() => {
    const s = io(SERVER || undefined); sock.current = s;
    s.on('connect', () => { setOnline(true); myId.current = s.id; s.emit('join', { room: code, name }); });
    s.on('disconnect', () => setOnline(false));
    s.on('state', v => {
      if (v.listeners > prevListeners.current && prevListeners.current > 0) haptic('success');
      prevListeners.current = v.listeners; stR.current = v; setSt(v);
    });
    s.on('chatHistory', h => setChat(h));
    s.on('chat', m => { setChat(c => [...c, m].slice(-60)); if (m.from !== myId.current && !chatOpenR.current) { setUnread(u => u + 1); haptic('light'); } });
    s.on('react', r => {
      const f = { ...r, x: 12 + Math.random() * 70 };
      setFloaters(l => [...l, f]); setTimeout(() => setFloaters(l => l.filter(x => x.id !== f.id)), 2400);
      if (r.name !== name) haptic('light');
    });
    const ping = () => { const t = Date.now(); s.emit('ping', t, sv => { const rtt = Date.now() - t; offset.current = sv + rtt / 2 - Date.now(); }); };
    ping(); const id = setInterval(ping, 5000);
    return () => { clearInterval(id); s.disconnect(); };
  }, [code, name]);

  const apply = useCallback(() => {
    const p = player.current, s = stR.current;
    if (!p || !s || !unlocked) return;
    const t = s.queue[s.index];
    if (!t) { p.pauseVideo(); loaded.current = null; return; }
    const want = expected(), key = `${t.qid || t.id}:${s.index}`;
    if (loaded.current !== key) { loaded.current = key; s.playing ? p.loadVideoById(t.id, want) : p.cueVideoById(t.id, want); return; }
    const ps = p.getPlayerState();
    if (s.playing && ps !== 1 && ps !== 3) p.playVideo();
    if (!s.playing && ps === 1) p.pauseVideo();
    if (Math.abs(p.getCurrentTime() - want) > 1.2) p.seekTo(want, true);
  }, [unlocked]);
  useEffect(apply, [st, unlocked, apply]);

  const t = st?.queue[st.index];
  useEffect(() => { // drift correction, progress, sync indicator
    const id = setInterval(() => {
      const p = player.current, s = stR.current; if (!s) return;
      if (p && unlocked && s.playing && p.getPlayerState() === 1) {
        const drift = Math.abs(p.getCurrentTime() - expected());
        if (drift > 1.5) p.seekTo(expected(), true);
        setSynced(drift < 1.2);
      } else setSynced(true);
      setNow(expected());
      setDur((unlocked && p?.getDuration?.()) || s.queue[s.index]?.dur || 0);
    }, 400);
    return () => clearInterval(id);
  }, [unlocked]);

  useEffect(() => { let live = true; setColor(null); if (t) dominantColor(t.id).then(c => live && setColor(c)); return () => { live = false; }; }, [t?.id]);

  useEffect(() => { // lock-screen controls
    if (!('mediaSession' in navigator) || !t) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: [{ src: thumb(t) }] });
    const h = { play: () => act({ type: 'play', pos: expected() }), pause: () => act({ type: 'pause' }), nexttrack: () => act({ type: 'next' }), previoustrack: () => act({ type: 'prev' }) };
    Object.entries(h).forEach(([k, f]) => navigator.mediaSession.setActionHandler(k, f));
  }, [t?.qid, st?.index]);

  const send = type => tr => { haptic('light'); act({ type, track: { id: tr.id, title: tr.title, artist: tr.artist, thumb: thumb(tr), dur: tr.dur || 0 } }); };
  const add = send('add'), playNow = send('playnow');
  const playPause = () => { haptic('light'); act(st?.playing ? { type: 'pause' } : { type: 'play', pos: expected() }); };
  const skip = kind => { setDir(kind === 'next' ? 1 : -1); haptic('medium'); act({ type: kind }); };
  const like = () => { haptic('medium'); act({ type: 'like' }); };
  const react = e => { haptic('light'); sock.current?.emit('react', e); };
  const chatSend = m => sock.current?.emit('chat', m);
  const notify = msg => { setToast(msg); setTimeout(() => setToast(''), 1700); };
  const TAB_ORDER = ['home', 'search', 'queue'];
  const changeTab = k => { if (k === tab) return; setTabDir(TAB_ORDER.indexOf(k) > TAB_ORDER.indexOf(tab) ? 1 : -1); haptic('light'); setTab(k); };
  // pull-to-refresh (Home only): drag down at the top of the list, release past the threshold
  const PULL_AT = 64;
  const pStart = e => { if (tab !== 'home' || refreshing) return; if ((mainRef.current?.scrollTop || 0) <= 0) ptr.current = { y0: e.touches[0].clientY, on: true, crossed: false }; };
  const pMove = e => {
    const p = ptr.current; if (!p.on) return;
    const dy = e.touches[0].clientY - p.y0;
    if (dy > 0 && (mainRef.current?.scrollTop || 0) <= 0) {
      setPulling(true); const v = Math.min(110, dy * .5); setPull(v);
      if (v >= PULL_AT && !p.crossed) { p.crossed = true; haptic('medium'); } else if (v < PULL_AT) p.crossed = false;
    } else { p.on = false; setPulling(false); setPull(0); }
  };
  const pEnd = () => {
    const p = ptr.current; if (!p.on) return; p.on = false; setPulling(false);
    if (pull >= PULL_AT) { setRefreshing(true); setPull(0); haptic('success'); setNonce(n => n + 1); setTimeout(() => setRefreshing(false), 1300); } else setPull(0);
  };
  const members = st?.members || [];
  const together = members.length > 1;
  const liked = !!(t && st.likes?.includes(t.id));
  const status = !online ? ['Reconnecting…', 'text-[#ffb86b]'] : !together ? ['Waiting for your partner', 'text-white/50'] : !synced ? ['Syncing…', 'text-[#ffb86b]'] : ['Listening together · In sync', 'text-[#5cf2a0]'];
  const titles = { home: greet(), search: 'Search', queue: 'Queue' };

  const ChatButton = ({ className = '' }) => (
    <motion.button whileTap={{ scale: .9 }} onClick={() => { haptic('light'); setChatOpen(true); }} aria-label="Chat" className={'card relative grid h-11 w-11 shrink-0 place-items-center rounded-full ' + className}>
      <MessageCircle size={20} />
      <AnimatePresence>{unread > 0 && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#ff4d63] px-1 text-[11px] font-bold">{unread}</motion.span>}</AnimatePresence>
    </motion.button>
  );

  return (
    <>
      <Ambient color={color} />
      <div className="relative flex h-full flex-col">
        <header className="flex items-end justify-between gap-3 px-5 pb-1" style={{ paddingTop: 'max(env(safe-area-inset-top), 22px)' }}>
          <div className="min-w-0">
            <motion.h1 key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={ease} className="whitespace-nowrap text-[32px] font-extrabold leading-none tracking-tight">{titles[tab]}</motion.h1>
            <div className={'mt-1.5 truncate text-[12px] font-medium ' + status[1]}>{code} · {status[0]}</div>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex -space-x-2">
              <AnimatePresence>{members.slice(0, 3).map(m => (
                <motion.div key={m.id} initial={{ scale: 0, x: 10 }} animate={{ scale: 1, x: 0 }} exit={{ scale: 0 }} transition={spring}><Avatar name={m.name} live={st.playing && together} /></motion.div>
              ))}</AnimatePresence>
            </div>
            <ChatButton />
          </div>
        </header>

        <main ref={mainRef} onTouchStart={pStart} onTouchMove={pMove} onTouchEnd={pEnd} onTouchCancel={pEnd} className="noscroll flex-1 overflow-y-auto pb-52 pt-4" style={{ overscrollBehaviorY: 'contain' }}>
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, x: tabDir * 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -tabDir * 28 }} transition={{ duration: .22, ease: [.4, 0, .2, 1] }}>
              {tab === 'home' && (
                <>
                  <div data-testid="ptr" className="flex items-center justify-center overflow-hidden text-white/60" style={{ height: refreshing ? 52 : pull, transition: pulling ? 'none' : 'height .25s ease-out' }}>
                    <RefreshCw size={22} className={refreshing ? 'animate-spin' : ''} style={{ transform: refreshing ? undefined : `rotate(${pull * 3.2}deg)`, opacity: refreshing ? 1 : Math.min(1, pull / 40), color: pull >= PULL_AT ? '#ff9aa6' : undefined }} />
                  </div>
                  <Home onPlay={playNow} nonce={nonce} />
                </>
              )}
              {tab === 'search' && <Search onPlay={playNow} onAdd={add} />}
              {tab === 'queue' && <QueueTab st={st} act={act} me={name} />}
            </motion.div>
          </AnimatePresence>
        </main>

        <AnimatePresence>
          {t && !full && (
            <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={spring}
              drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: .5, bottom: 0 }} onDragEnd={(_, i) => { if (i.offset.y < -35 || i.velocity.y < -400) { haptic('light'); setFull(true); } }}
              className="glass absolute inset-x-3 z-20 rounded-[28px] bg-[#101016]/70 p-2.5" style={{ bottom: 'calc(92px + env(safe-area-inset-bottom))' }}>
              <div className="flex items-center gap-3" onClick={() => setFull(true)}>
                <img src={thumb(t)} alt="" className="h-[50px] w-[50px] rounded-[16px] bg-white/10 object-cover" />
                <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-semibold">{t.title}</div><div className="truncate text-[13px] text-white/55">{t.artist}</div></div>
                <motion.button whileTap={{ scale: .88 }} onClick={e => { e.stopPropagation(); playPause(); }} className="glass glass-hi grid h-12 w-12 place-items-center rounded-full">
                  {st.playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" className="ml-0.5" />}
                </motion.button>
                <motion.button whileTap={{ scale: .84 }} onClick={e => { e.stopPropagation(); skip('next'); }} className="card grid h-10 w-10 place-items-center rounded-full"><SkipForward size={18} fill="currentColor" /></motion.button>
              </div>
              <div className="mx-2 mt-2 h-[3px] overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gradient-to-r from-[#ff7a8a] to-[#ffb86b]" style={{ width: `${dur ? Math.min(100, now / dur * 100) : 0}%` }} /></div>
            </motion.div>
          )}
        </AnimatePresence>

        <nav className="glass absolute inset-x-4 z-20 flex h-[66px] items-center rounded-full bg-[#101016]/80 p-1.5" style={{ bottom: 'calc(14px + env(safe-area-inset-bottom))' }}>
          {[['home', HomeIcon, 'Home'], ['search', SearchIcon, 'Search'], ['queue', ListMusic, st?.queue.length ? `Queue · ${st.queue.length}` : 'Queue']].map(([k, Icon, label]) => (
            <button key={k} onClick={() => changeTab(k)} className="relative flex h-full flex-1 flex-col items-center justify-center gap-0.5">
              {tab === k && <motion.div layoutId="pill" transition={spring} className="absolute inset-0 rounded-full bg-white/[.12]" />}
              <motion.span animate={{ scale: tab === k ? 1.08 : 1, y: tab === k ? -1 : 0 }} transition={spring} className="relative"><Icon size={22} strokeWidth={tab === k ? 2.4 : 1.8} /></motion.span>
              <span className={'relative text-[11px] font-semibold ' + (tab === k ? '' : 'text-white/55')}>{label}</span>
            </button>
          ))}
        </nav>

        <AnimatePresence>
          {full && t && <NowPlaying t={t} st={st} code={code} now={now} dur={dur} act={act} close={() => setFull(false)} playPause={playPause} skip={skip} like={like} liked={liked}
            dir={dir} color={color} members={members} together={together} status={status} react={react} chatButton={<ChatButton />} notify={notify} />}
        </AnimatePresence>

        <div className="hide-player"><YouTube opts={{ height: '200', width: '200', playerVars: { origin: window.location.origin, playsinline: 1, controls: 0, disablekb: 1, rel: 0 } }}
          onReady={e => { player.current = e.target; apply(); }}
          onEnd={() => { const s = stR.current, c = s?.queue[s.index]; if (c) act({ type: 'ended', id: c.id, index: s.index }); }} /></div>

        <AnimatePresence>
          {toast && <motion.div key={toast} initial={{ opacity: 0, y: -16, scale: .95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: .22, ease: 'easeOut' }}
            className="glass absolute left-1/2 top-[max(env(safe-area-inset-top),14px)] z-[80] -translate-x-1/2 whitespace-nowrap rounded-full px-5 py-2.5 text-[14px] font-semibold">{toast}</motion.div>}
        </AnimatePresence>

        <ChatSheet open={chatOpen} onClose={() => setChatOpen(false)} msgs={chat} myId={myId.current} send={chatSend} />

        <div className="pointer-events-none absolute inset-0 z-[70] overflow-hidden">
          <AnimatePresence>{floaters.map(f => (
            <motion.div key={f.id} initial={{ y: 0, opacity: 0, scale: .5 }} animate={{ y: -380, opacity: [0, 1, 1, 0], scale: [.5, 1.25, 1.1, 1] }} transition={{ duration: 2.2, ease: 'easeOut' }}
              className="absolute flex flex-col items-center" style={{ left: `${f.x}%`, bottom: 150 }}>
              <span className="text-[44px] drop-shadow-lg">{f.emoji}</span><span className="rounded-full bg-black/40 px-2 py-0.5 text-[11px] font-semibold">{f.name}</span>
            </motion.div>
          ))}</AnimatePresence>
        </div>

        <AnimatePresence>
          {!unlocked && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-50 grid place-items-center bg-black/55 backdrop-blur-xl">
              <motion.button whileTap={{ scale: .96 }} onClick={() => { haptic('medium'); setUnlocked(true); }} className="glass glass-hi flex items-center gap-3 rounded-full px-8 py-5 text-lg font-bold">
                <Play size={22} fill="currentColor" /> Tap to start listening
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}

const artV = {
  enter: d => ({ x: d > 0 ? '65%' : '-65%', opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: d => ({ x: d > 0 ? '-65%' : '65%', opacity: 0 })
};

function copyText(text) {
  try { if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text); } catch { /* fall through */ }
  return new Promise((ok, no) => {
    try { const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); const r = document.execCommand('copy'); ta.remove(); r ? ok() : no(); } catch (e) { no(e); }
  });
}

function MenuItem({ icon: Icon, label, onClick, danger, active }) {
  return (
    <motion.button whileTap={{ scale: .97, backgroundColor: 'rgba(255,255,255,.08)' }} onClick={onClick}
      className={'flex w-full items-center gap-4 rounded-[18px] px-4 py-3.5 text-left text-[16px] font-semibold ' + (danger ? 'text-[#ff6b7e]' : '')}>
      <Icon size={22} fill={active ? '#ff4d63' : 'none'} stroke={active ? '#ff4d63' : 'currentColor'} />{label}
    </motion.button>
  );
}

function NowPlaying({ t, st, code, now, dur, act, close, playPause, skip, like, liked, dir, color, members, together, status, react, chatButton, notify }) {
  const lastTap = useRef(0), longT = useRef(null), longFired = useRef(false), down = useRef({ x: 0, y: 0 });
  const [pop, setPop] = useState(0);
  const [view, setView] = useState('art');
  const [menu, setMenu] = useState(false);
  const [shuffle, setShuffle] = useState(st.shuffle || false);
  const [repeat, setRepeat] = useState(st.repeat || 'none'); // 'none' | 'all' | 'one'
  const [sleepOpen, setSleepOpen] = useState(false);
  const [sleepMins, setSleepMins] = useState(null); // null = off
  const sleepRef = useRef(null);
  const [shareOpen, setShareOpen] = useState(false);
  useEffect(() => { if (st.shuffle !== undefined) setShuffle(st.shuffle); }, [st.shuffle]);
  useEffect(() => { if (st.repeat !== undefined) setRepeat(st.repeat); }, [st.repeat]);
  const toggleShuffle = () => { const v = !shuffle; setShuffle(v); act({ type: 'shuffle', value: v }); haptic('light'); };
  const cycleRepeat = () => { const n = repeat === 'none' ? 'all' : repeat === 'all' ? 'one' : 'none'; setRepeat(n); act({ type: 'repeat', value: n }); haptic('light'); };
  const setSleep = mins => { clearTimeout(sleepRef.current); setSleepMins(mins); setSleepOpen(false); haptic('medium'); if (mins) sleepRef.current = setTimeout(() => { act({ type: 'pause' }); setSleepMins(null); notify(`Sleep timer stopped playback`); }, mins * 60000); };
  useEffect(() => () => clearTimeout(sleepRef.current), []);
  const lyr = useLyrics(t);
  const offset = st.offsets?.[t.id] || 0;
  const cancelLong = () => clearTimeout(longT.current);
  const pressStart = e => { down.current = { x: e.clientX, y: e.clientY }; longFired.current = false; cancelLong(); longT.current = setTimeout(() => { longFired.current = true; haptic('heavy'); setMenu(true); }, 480); };
  const pressMove = e => { if (Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) > 10) cancelLong(); };
  const tapArt = () => {
    if (longFired.current) { longFired.current = false; return; }
    const n = Date.now();
    if (n - lastTap.current < 320) { lastTap.current = 0; if (!liked) like(); else haptic('light'); setPop(p => p + 1); } else lastTap.current = n;
  };
  const link = `https://youtu.be/${t.id}`;
  const menuDo = fn => () => { setMenu(false); fn(); };
  return (
    <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%', scale: .94 }} transition={spring}
      drag="y" dragDirectionLock dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: .5 }}
      onDragEnd={(_, i) => { if (i.offset.y > 120 || i.velocity.y > 650) { haptic('light'); close(); } }}
      className="absolute inset-0 z-40 isolate flex flex-col overflow-hidden px-6 pb-7" style={{ paddingTop: 'max(env(safe-area-inset-top), 12px)' }}>
      <div className="absolute inset-0 -z-10"><Ambient color={color} /></div>
      <div className="mx-auto mb-1 h-1.5 w-11 rounded-full bg-white/30" />
      <div className="flex items-center justify-between py-1.5">
        <button onClick={close} className="card grid h-11 w-11 place-items-center rounded-full"><ChevronDown size={24} /></button>
        <div className="text-center"><div className="text-[11px] font-semibold uppercase tracking-[.14em] text-white/50">Playing in room</div><div className="text-[15px] font-bold">{code}</div></div>
        {chatButton}
      </div>

      <div className="relative min-h-0 flex-1 py-2">
        <AnimatePresence mode="wait" initial={false}>
          {view === 'art' ? (
            <motion.div key="art" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .18 }} className="relative grid h-full place-items-center">
              <AnimatePresence initial={false} custom={dir} mode="popLayout">
                <motion.div key={`${t.qid || t.id}`} custom={dir} variants={artV} initial="enter" animate="center" exit="exit" transition={{ duration: .3, ease: 'easeOut' }}
                  drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={.4} onTap={tapArt} onDragStart={cancelLong}
                  onPointerDown={pressStart} onPointerMove={pressMove} onPointerUp={cancelLong} onPointerCancel={cancelLong} onContextMenu={e => e.preventDefault()}
                  onDragEnd={(_, i) => { if (i.offset.x < -90 || i.velocity.x < -500) skip('next'); else if (i.offset.x > 90 || i.velocity.x > 500) skip('prev'); }}
                  data-testid="art" className="relative w-[84%] max-w-[360px] select-none" style={{ WebkitTouchCallout: 'none' }}>
                  <div className={`vinyl-disc ${st.playing ? 'playing' : 'paused'}`} />
                  <motion.img src={thumb(t)} alt="" draggable={false} animate={{ scale: st.playing ? 1 : .9 }} transition={spring}
                    className="aspect-square w-full select-none rounded-[32px] bg-white/10 object-cover shadow-[0_28px_70px_rgba(0,0,0,.6)]" />
                  <AnimatePresence>{pop > 0 && <motion.div key={pop} initial={{ scale: 0, opacity: 1 }} animate={{ scale: [0, 1.3, 1], opacity: [1, 1, 0] }} transition={{ duration: .8 }} className="pointer-events-none absolute inset-0 grid place-items-center"><Heart size={96} fill="#ff4d63" stroke="none" /></motion.div>}</AnimatePresence>
                </motion.div>
              </AnimatePresence>
            </motion.div>
          ) : (
            <motion.div key="lyrics" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: .22 }} className="h-full" data-testid="lyrics">
              <LyricsPanel lyr={lyr} now={now} offset={offset} onSeek={p => act({ type: 'seek', pos: p })} onOffset={d => act({ type: 'lyricOffset', id: t.id, delta: d })} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mb-4 flex items-center gap-2.5 px-1">
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-[24px] font-extrabold leading-tight tracking-tight">{t.title}</div>
          <div className="mt-0.5 truncate text-[16px] text-white/60">{t.artist}</div>
        </div>
        <motion.button whileTap={{ scale: .85 }} onClick={() => { haptic('light'); setView(v => v === 'art' ? 'lyrics' : 'art'); }} aria-label="Lyrics" aria-pressed={view === 'lyrics'}
          className={'grid h-12 w-12 shrink-0 place-items-center rounded-full ' + (view === 'lyrics' ? 'bg-gradient-to-br from-[#ff7a8a] to-[#ffb86b] text-[#2a0f1a]' : 'card')}><Quote size={21} fill={view === 'lyrics' ? 'currentColor' : 'none'} /></motion.button>
        <motion.button whileTap={{ scale: .8 }} onClick={like} aria-label="Like" className="card grid h-12 w-12 shrink-0 place-items-center rounded-full">
          <motion.span animate={{ scale: liked ? [1, 1.35, 1] : 1 }} transition={{ duration: .35 }}><Heart size={22} fill={liked ? '#ff4d63' : 'none'} stroke={liked ? '#ff4d63' : 'currentColor'} /></motion.span>
        </motion.button>
      </div>

      <div className="px-1">
        <WavySeek value={now} max={dur} playing={st.playing} onSeek={p => { haptic('light'); act({ type: 'seek', pos: p }); }} onTick={() => haptic('light')} />
        <div className="mt-1 flex justify-between text-[12px] font-medium tabular-nums text-white/50"><span>{fmt(now)}</span><span>{fmt(dur)}</span></div>
      </div>

      <div className="mt-3 flex items-center justify-center gap-4">
        <motion.button whileTap={{ scale: .84 }} onClick={toggleShuffle}
          className={'grid h-11 w-11 place-items-center rounded-full ' + (shuffle ? 'bg-gradient-to-br from-[#ff7a8a] to-[#ffb86b] text-[#2a0f1a]' : 'card text-white/55')}>
          <Shuffle size={19} />
        </motion.button>
        <motion.button whileTap={{ scale: .88 }} onClick={() => skip('prev')} className="card grid h-16 w-16 place-items-center rounded-full"><SkipBack size={26} fill="currentColor" /></motion.button>
        <motion.button whileTap={{ scale: .92 }} onClick={playPause} animate={{ borderRadius: st.playing ? 32 : 46 }} transition={spring}
          className="grid h-[92px] w-[92px] place-items-center bg-gradient-to-br from-[#ff7a8a] to-[#ffb86b] text-[#2a0f1a] shadow-[0_14px_40px_rgba(255,122,138,.45)]">
          {st.playing ? <Pause size={38} fill="currentColor" /> : <Play size={38} fill="currentColor" className="ml-1" />}
        </motion.button>
        <motion.button whileTap={{ scale: .88 }} onClick={() => skip('next')} className="card grid h-16 w-16 place-items-center rounded-full"><SkipForward size={26} fill="currentColor" /></motion.button>
        <motion.button whileTap={{ scale: .84 }} onClick={cycleRepeat}
          className={'grid h-11 w-11 place-items-center rounded-full ' + (repeat !== 'none' ? 'bg-gradient-to-br from-[#ff7a8a] to-[#ffb86b] text-[#2a0f1a]' : 'card text-white/55')}>
          {repeat === 'one' ? <Repeat1 size={19} /> : <Repeat size={19} />}
        </motion.button>
      </div>

      <div className="mt-3 flex items-center justify-center gap-3">
        <motion.button whileTap={{ scale: .88 }} onClick={() => setSleepOpen(v => !v)}
          className={'card flex h-10 items-center gap-1.5 rounded-full px-4 ' + (sleepMins ? 'text-[#ffb86b]' : 'text-white/50')}>
          <Timer size={15} /><span className="text-[13px] font-medium">{sleepMins ? `${sleepMins}m` : 'Sleep'}</span>
        </motion.button>
        <motion.button whileTap={{ scale: .88 }} onClick={() => setShareOpen(true)}
          className="card flex h-10 items-center gap-1.5 rounded-full px-4 text-white/50">
          <Share2 size={15} /><span className="text-[13px] font-medium">Share room</span>
        </motion.button>
      </div>

      <AnimatePresence>
        {sleepOpen && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: .18 }}
            className="glass mx-1 mt-2 rounded-[20px] p-3">
            <div className="mb-2 text-center text-[12px] font-semibold uppercase tracking-widest text-white/40">Sleep timer</div>
            <div className="flex justify-center gap-2 flex-wrap">
              {[5, 10, 15, 20, 30, 45, 60].map(m => (
                <motion.button key={m} whileTap={{ scale: .9 }} onClick={() => setSleep(m)}
                  className={'h-9 rounded-full px-4 text-[14px] font-semibold ' + (sleepMins === m ? 'bg-gradient-to-br from-[#ff7a8a] to-[#ffb86b] text-[#2a0f1a]' : 'card text-white/70')}>
                  {m}m
                </motion.button>
              ))}
              {sleepMins && <motion.button whileTap={{ scale: .9 }} onClick={() => setSleep(null)} className="card h-9 rounded-full px-4 text-[14px] font-semibold text-[#ff7a8a]">Off</motion.button>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-3 flex items-center justify-center gap-2">
        {['❤️', '🔥', '🥹', '😂', '👏'].map(e => <motion.button key={e} whileTap={{ scale: 1.35 }} onClick={() => react(e)} className="card grid h-11 w-11 place-items-center rounded-full text-[21px]">{e}</motion.button>)}
      </div>

      <div className="mt-3 flex items-center justify-center gap-2.5">
        <div className="flex -space-x-2">{members.slice(0, 3).map(m => <Avatar key={m.id} name={m.name} live={st.playing && together} size={26} />)}</div>
        <span className={'text-[13px] font-medium ' + status[1]}>{status[0]}</span>
      </div>

      <AnimatePresence>
        {shareOpen && (
          <>
            <motion.div key="share-scrim" className="absolute inset-0 z-50 bg-black/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShareOpen(false)} />
            <motion.div key="share-sheet" initial={{ y: '110%' }} animate={{ y: 0 }} exit={{ y: '110%' }} transition={spring}
              className="glass absolute inset-x-3 z-[51] rounded-[30px] bg-[#101016]/85 p-4" style={{ bottom: 'calc(12px + env(safe-area-inset-bottom))' }}>
              <div className="mb-4 text-center text-[16px] font-bold">Share room</div>
              <div className="mb-4 flex items-center gap-3 rounded-[18px] bg-white/[.06] p-3">
                <div className="min-w-0 flex-1 truncate font-mono text-[13px] text-white/70">{window.location.origin}/?room={code}</div>
                <motion.button whileTap={{ scale: .9 }} onClick={() => { copyText(`${window.location.origin}/?room=${code}`).then(() => notify('Link copied'), () => notify('Copy failed')); setShareOpen(false); }}
                  className="shrink-0 rounded-[12px] bg-gradient-to-br from-[#ff7a8a] to-[#ffb86b] px-3 py-1.5 text-[13px] font-bold text-[#2a0f1a]">
                  Copy
                </motion.button>
              </div>
              <div className="text-center text-[12px] text-white/40">Room code: <span className="font-mono font-bold text-white/70">{code}</span></div>
              <button onClick={() => setShareOpen(false)} className="mt-3 w-full rounded-[16px] py-3 text-[15px] font-semibold text-white/50">Done</button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {menu && (
          <>
            <motion.div key="scrim" className="absolute inset-0 z-50 bg-black/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenu(false)} />
            <motion.div key="menu" data-testid="song-menu" initial={{ y: '110%', scale: .96 }} animate={{ y: 0, scale: 1 }} exit={{ y: '110%' }} transition={spring}
              className="glass absolute inset-x-3 z-[51] rounded-[30px] bg-[#101016]/85 p-2.5" style={{ bottom: 'calc(12px + env(safe-area-inset-bottom))' }}>
              <div className="flex items-center gap-3 px-2.5 pb-3 pt-1.5">
                <img src={thumb(t)} alt="" className="h-14 w-14 rounded-[16px] object-cover" />
                <div className="min-w-0"><div className="truncate text-[16px] font-bold">{t.title}</div><div className="truncate text-[13px] text-white/55">{t.artist}</div></div>
              </div>
              <MenuItem icon={Heart} active={liked} label={liked ? "Remove from liked" : "Like"} onClick={menuDo(like)} />
              <MenuItem icon={Quote} label="Show lyrics" onClick={menuDo(() => setView("lyrics"))} />
              <MenuItem icon={Timer} label={sleepMins ? `Sleep: ${sleepMins}m active` : 'Set sleep timer'} onClick={menuDo(() => setSleepOpen(true))} />
              <MenuItem icon={Share2} label="Share room" onClick={menuDo(() => setShareOpen(true))} />
              <MenuItem icon={RotateCcw} label="Restart song" onClick={menuDo(() => act({ type: 'seek', pos: 0 }))} />
              <MenuItem icon={Link2} label="Copy YouTube link" onClick={menuDo(() => copyText(link).then(() => notify("Link copied"), () => notify("Couldn’t copy")))} />
              <MenuItem icon={Trash2} danger label="Remove from queue" onClick={menuDo(() => act({ type: 'remove', index: st.index }))} />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

const list = { show: { transition: { staggerChildren: .035 } } };
const rowAnim = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: .26, ease: 'easeOut' } } };

function Home({ onPlay, nonce }) {
  const [shelves, setShelves] = useState([]);
  useEffect(() => { fetch(SERVER + '/api/shelves').then(r => r.json()).then(setShelves).catch(() => {}); }, []);
  return <div className="space-y-10">{shelves.map((s, i) => <Shelf key={s.id} s={s} big={i === 0} onPlay={onPlay} nonce={nonce} />)}</div>;
}
function Shelf({ s, big, onPlay, nonce }) {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { // on pull-to-refresh keep what's on screen and swap in fresh results when they arrive
    let live = true;
    fetch(`${SERVER}/api/shelf?id=${s.id}${nonce ? '&fresh=1' : ''}`).then(r => r.json()).then(j => { if (!live) return; if (j.items?.length || !nonce) setItems(j.items); setErr(j.error || ''); }).catch(() => live && !nonce && setErr('offline'));
    return () => { live = false; };
  }, [s.id, nonce]);
  const w = big ? 'w-[76%] max-w-[330px]' : 'w-[40%] max-w-[170px]';
  return (
    <section>
      <h2 className="px-5 pb-3.5 text-[22px] font-bold tracking-tight">{s.name}</h2>
      {!items && !err && <div className="flex gap-4 px-5">{[0, 1].map(i => <div key={i} className={`${w} aspect-square shrink-0 animate-pulse rounded-[26px] bg-white/[.07]`} />)}</div>}
      {err && !items?.length && <div className="px-5 text-sm text-white/50">Couldn't load ({err})</div>}
      <motion.div key={items?.[0]?.id} variants={list} initial="hidden" animate="show" className="snap-row noscroll gap-4 px-5 pb-1">
        {items?.map(tr => (
          <motion.button key={tr.id} variants={rowAnim} whileTap={{ scale: .96 }} onClick={() => { haptic('light'); onPlay(tr); }} className={`${w} shrink-0 text-left`}>
            <div className="relative overflow-hidden rounded-[26px] shadow-[0_14px_34px_rgba(0,0,0,.45)] ring-1 ring-white/10">
              <img src={thumb(tr)} alt="" loading="lazy" className="aspect-square w-full bg-white/[.07] object-cover" />
              {big && <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 pt-12"><div className="line-clamp-2 text-[17px] font-bold leading-snug">{tr.title}</div><div className="mt-0.5 truncate text-[13px] text-white/70">{tr.artist}</div></div>}
            </div>
            {!big && <><div className="mt-2.5 line-clamp-2 text-[14px] font-semibold leading-snug">{tr.title}</div><div className="mt-0.5 truncate text-[12px] text-white/50">{tr.artist}</div></>}
          </motion.button>
        ))}
      </motion.div>
    </section>
  );
}

function Row({ t, cur, playing, onClick, right, sub }) {
  return (
    <motion.div variants={rowAnim} whileTap={{ scale: .985 }} onClick={onClick}
      className={'mx-3 flex items-center gap-3 rounded-[22px] p-2.5 ' + (cur ? 'card' : '')}>
      <img src={thumb(t)} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-[16px] bg-white/10 object-cover" />
      <div className="min-w-0 flex-1">
        <div className={'truncate text-[15px] font-semibold ' + (cur ? 'text-[#ff9aa6]' : '')}>{t.title}</div>
        <div className="flex items-center gap-2 truncate text-[13px] text-white/50">{cur && playing && <span className="eq"><i /><i /><i /></span>}{sub ?? t.artist}{t.dur ? ` · ${fmt(t.dur)}` : ''}</div>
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
        <div className="card flex items-center gap-3 rounded-full px-4 py-3.5">
          <SearchIcon size={20} className="text-white/50" />
          <input type="search" className="w-full bg-transparent text-[16px] font-medium text-white outline-none placeholder:text-white/40" value={q}
            onChange={e => { setQ(e.target.value); if (!e.target.value) setRes(null); }} placeholder="Songs, artists, any language" enterKeyHint="search" />
          {q && <button type="button" onClick={() => { setQ(''); setRes(null); }}><X size={18} className="text-white/50" /></button>}
        </div>
      </form>
      {busy && <div className="space-y-2 px-3">{[0, 1, 2, 3].map(i => <div key={i} className="h-[76px] animate-pulse rounded-[22px] bg-white/[.06]" />)}</div>}
      {err && <div className="px-6 text-sm text-white/55">Search failed ({err})</div>}
      {res && !res.length && !err && <div className="px-6 text-sm text-white/55">No results</div>}
      <motion.div key={res?.[0]?.id} variants={list} initial="hidden" animate="show" className="space-y-0.5">
        {res?.map(tr => (
          <Row key={tr.id} t={tr} onClick={() => { haptic('light'); onPlay(tr); }}
            right={<motion.button whileTap={{ scale: .85 }} onClick={e => { e.stopPropagation(); onAdd(tr); }} aria-label="Add to queue" className="card grid h-11 w-11 shrink-0 place-items-center rounded-full"><Plus size={20} /></motion.button>} />
        ))}
      </motion.div>
      {!res && !busy && (
        <div className="mt-12 grid place-items-center gap-3 px-10 text-center text-white/50">
          <div className="card grid h-20 w-20 place-items-center rounded-[26px]"><Music2 size={34} strokeWidth={1.5} /></div>
          <div className="text-[15px]">Search any song. Tap to play it on both phones, or <b className="text-white/80">＋</b> to queue it.</div>
        </div>
      )}
    </div>
  );
}

function QueueItem({ x, i, st, act, onDrop, me }) {
  const controls = useDragControls();
  const mx = useMotionValue(0);
  const playNextOp = useTransform(mx, [0, 70], [0, 1]);
  const removeOp = useTransform(mx, [0, -70], [0, 1]);
  const rowBg = useTransform(mx, v => Math.abs(v) > 2 ? '#14141b' : 'rgba(20,20,27,0)');
  const crossed = useRef(0), dragged = useRef(false);
  const cur = i === st.index, upcoming = i > st.index, liked = st.likes?.includes(x.id);
  const votes = x.votes || [], voted = votes.includes(me);
  const onDrag = (_, info) => { dragged.current = true; const k = info.offset.x > 110 ? 1 : info.offset.x < -110 ? -1 : 0; if (k !== crossed.current) { crossed.current = k; if (k) haptic('medium'); } };
  const onEnd = (_, info) => {
    crossed.current = 0; setTimeout(() => { dragged.current = false; }, 80); // the click that follows a swipe must not count as a tap
    if (info.offset.x < -110 || info.velocity.x < -700) { haptic('success'); act({ type: 'remove', index: i }); }
    else if ((info.offset.x > 110 || info.velocity.x > 700) && !cur) { haptic('success'); act({ type: 'playnext', index: i }); }
  };
  return (
    <Reorder.Item value={x} as="div" dragListener={false} dragControls={controls} onDragEnd={onDrop} whileDrag={{ scale: 1.02, boxShadow: '0 16px 40px rgba(0,0,0,.55)', zIndex: 5 }} className="relative list-none" data-qid={x.qid}>
      <div className="relative mx-3 overflow-hidden rounded-[22px]">
        <motion.div style={{ opacity: playNextOp }} className="absolute inset-0 flex items-center gap-2 bg-gradient-to-r from-[#ff7a8a] to-[#ff9a6b] pl-5 text-[14px] font-bold text-[#2a0f1a]"><ListStart size={20} />Play next</motion.div>
        <motion.div style={{ opacity: removeOp }} className="absolute inset-0 flex items-center justify-end gap-2 bg-[#ff4d63] pr-5 text-[14px] font-bold">Remove<Trash2 size={20} /></motion.div>
        <motion.div data-testid="qrow" style={{ x: mx, ...(cur ? {} : { backgroundColor: rowBg }) }} drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={.6} onDrag={onDrag} onDragEnd={onEnd}
          onClick={() => { if (dragged.current) return; haptic('light'); act({ type: 'jump', index: i }); }} className={'relative flex items-center gap-3 rounded-[22px] p-2.5 ' + (cur ? 'card' : '')}>
          <img src={thumb(x)} alt="" loading="lazy" draggable={false} className="h-14 w-14 shrink-0 rounded-[16px] bg-white/10 object-cover" />
          <div className="min-w-0 flex-1">
            <div className={'truncate text-[15px] font-semibold ' + (cur ? 'text-[#ff9aa6]' : '')}>{x.title}</div>
            <div className="flex items-center gap-2 truncate text-[13px] text-white/50">{cur && st.playing && <span className="eq"><i /><i /><i /></span>}{x.by ? `Added by ${x.by}` : x.artist}{x.dur ? ` · ${fmt(x.dur)}` : ''}</div>
          </div>
          {liked && <Heart size={16} fill="#ff4d63" stroke="none" />}
          {upcoming && (
            <motion.button whileTap={{ scale: .85 }} aria-label="Vote" data-voted={voted ? '1' : '0'} title={votes.join(', ')}
              onClick={e => { e.stopPropagation(); haptic('light'); act({ type: 'vote', qid: x.qid }); }}
              className={'flex h-10 shrink-0 items-center gap-0.5 rounded-full px-2.5 text-[13px] font-bold ' + (voted ? 'bg-[#ff7a8a]/20 text-[#ff9aa6]' : 'card text-white/60')}>
              <ArrowBigUp size={19} fill={voted ? 'currentColor' : 'none'} />{votes.length || ''}
            </motion.button>
          )}
          <div onClick={e => e.stopPropagation()} onPointerDown={e => { haptic('medium'); controls.start(e); }} style={{ touchAction: 'none' }} aria-label="Drag to reorder" className="grid h-10 w-8 shrink-0 cursor-grab place-items-center text-white/35"><GripVertical size={20} /></div>
        </motion.div>
      </div>
    </Reorder.Item>
  );
}

function QueueTab({ st, act, me }) {
  const [order, setOrder] = useState(st?.queue || []);
  useEffect(() => { if (st) setOrder(st.queue); }, [st?.queue]);
  if (!st?.queue.length) return (
    <div className="mt-16 grid place-items-center gap-3 px-10 text-center text-white/50">
      <div className="card grid h-20 w-20 place-items-center rounded-[26px]"><ListMusic size={34} strokeWidth={1.5} /></div>
      <div className="text-[15px]">The queue is empty. Add songs from Home or Search.</div>
    </div>
  );
  const drop = x => { const from = st.queue.findIndex(q => q.qid === x.qid), to = order.findIndex(q => q.qid === x.qid); if (from >= 0 && to >= 0 && from !== to) { haptic('success'); act({ type: 'move', from, to }); } };
  return (
    <>
      <div className="px-6 pb-2 text-[12px] leading-relaxed text-white/40">Swipe right to play next · swipe left to remove · ▲ vote to move a song up</div>
      <Reorder.Group axis="y" values={order} onReorder={setOrder} as="div" className="space-y-0.5">
        {order.map(x => <QueueItem key={x.qid} x={x} me={me} i={st.queue.findIndex(q => q.qid === x.qid)} st={st} act={act} onDrop={() => drop(x)} />)}
      </Reorder.Group>
    </>
  );
}
