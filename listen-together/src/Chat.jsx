import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { Mic, Send, Trash2, Play, Pause } from 'lucide-react';
import { fmt, haptic } from './lib.js';

const MAX_SECS = 60;
const sheet = { type: 'spring', damping: 32, stiffness: 340 };

function VoiceBubble({ m, mine }) {
  const a = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const bars = useRef(Array.from({ length: 28 }, (_, i) => 5 + ((m.id.charCodeAt(i % m.id.length) * (i + 3)) % 17))).current;
  useEffect(() => () => a.current?.pause(), []);
  const toggle = () => {
    if (!a.current) {
      a.current = new Audio(m.audio);
      a.current.ontimeupdate = () => setT(a.current.currentTime);
      a.current.onended = () => { setPlaying(false); setT(0); };
    }
    if (playing) { a.current.pause(); setPlaying(false); } else { a.current.play().catch(() => {}); setPlaying(true); }
    haptic('light');
  };
  const frac = m.dur ? Math.min(1, t / m.dur) : 0;
  return (
    <div className="flex items-center gap-3">
      <button onClick={toggle} className={'grid h-10 w-10 shrink-0 place-items-center rounded-full ' + (mine ? 'bg-black/25' : 'bg-white/10')}>
        {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
      </button>
      <div className="flex h-8 items-center gap-[2px]">
        {bars.map((h, i) => <span key={i} className="w-[3px] rounded-full" style={{ height: h + 4, background: i / bars.length < frac ? '#fff' : 'rgba(255,255,255,.4)' }} />)}
      </div>
      <span className="w-9 text-right text-[12px] tabular-nums opacity-80">{fmt(playing ? t : m.dur)}</span>
    </div>
  );
}

export default function ChatSheet({ open, onClose, msgs, myId, send }) {
  const controls = useDragControls();
  const [text, setText] = useState('');
  const [rec, setRec] = useState(false);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState('');
  const mr = useRef(null), chunks = useRef([]), stream = useRef(null), cancel = useRef(false), t0 = useRef(0), tick = useRef(null), end = useRef(null);

  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs.length, open]);
  useEffect(() => { if (!open) stopRec(true); }, [open]);

  async function startRec() {
    setErr('');
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(x => window.MediaRecorder?.isTypeSupported?.(x));
      mr.current = new MediaRecorder(stream.current, { mimeType: mime, audioBitsPerSecond: 24000 });
      chunks.current = []; cancel.current = false;
      mr.current.ondataavailable = e => e.data.size && chunks.current.push(e.data);
      mr.current.onstop = () => {
        stream.current?.getTracks().forEach(tr => tr.stop());
        const dur = (Date.now() - t0.current) / 1000;
        if (cancel.current || dur < .6) return;
        const fr = new FileReader();
        fr.onload = () => send({ type: 'voice', audio: fr.result, dur });
        fr.readAsDataURL(new Blob(chunks.current, { type: mr.current.mimeType }));
      };
      mr.current.start(); t0.current = Date.now(); setRec(true); setSecs(0); haptic('medium');
      tick.current = setInterval(() => { const s = (Date.now() - t0.current) / 1000; setSecs(s); if (s >= MAX_SECS) stopRec(false); }, 200);
    } catch { setErr('Allow the microphone to send voice notes.'); }
  }
  function stopRec(discard) {
    clearInterval(tick.current); cancel.current = !!discard;
    if (mr.current && mr.current.state !== 'inactive') mr.current.stop(); else stream.current?.getTracks().forEach(tr => tr.stop());
    setRec(false); if (!discard) haptic('light');
  }
  const sendText = () => { const v = text.trim(); if (!v) return; send({ type: 'text', text: v }); setText(''); haptic('light'); };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="scrim" className="absolute inset-0 z-[60] bg-black/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div key="sheet" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={sheet}
            drag="y" dragControls={controls} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: .5 }}
            onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) onClose(); }}
            className="absolute inset-x-0 bottom-0 z-[61] flex h-[78%] flex-col rounded-t-[28px] bg-[#17171F] shadow-[0_-20px_60px_rgba(0,0,0,.6)] ring-1 ring-white/10">
            <div className="grid shrink-0 place-items-center pb-2 pt-3" style={{ touchAction: 'none' }} onPointerDown={e => controls.start(e)}>
              <div className="h-1.5 w-11 rounded-full bg-white/25" />
              <div className="mt-2 text-[15px] font-semibold">Chat</div>
            </div>
            <div className="noscroll flex-1 space-y-2 overflow-y-auto px-4 py-2">
              {!msgs.length && <div className="mt-16 text-center text-[14px] text-white/45">Say something, or hold a thought as a voice note 🎙️</div>}
              {msgs.map(m => {
                const mine = m.from === myId;
                return (
                  <motion.div key={m.id} initial={{ opacity: 0, y: 10, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .22, ease: 'easeOut' }} className={'flex flex-col ' + (mine ? 'items-end' : 'items-start')}>
                    <div className={'max-w-[82%] rounded-[22px] px-4 py-2.5 text-[15px] ' + (mine ? 'rounded-br-md bg-gradient-to-br from-[#ff7a8a] to-[#ff9a6b] text-[#2a0f1a]' : 'rounded-bl-md bg-white/[.08]')}>
                      {m.type === 'text' ? m.text : <VoiceBubble m={m} mine={mine} />}
                    </div>
                    <div className="mt-0.5 px-1 text-[11px] text-white/40">{mine ? 'You' : m.name} · {new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                  </motion.div>
                );
              })}
              <div ref={end} />
            </div>
            {err && <div className="px-5 pb-1 text-[13px] text-[#ff9aa6]">{err}</div>}
            <div className="shrink-0 px-3 pt-2" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}>
              {rec ? (
                <div className="flex items-center gap-3 rounded-full bg-white/[.08] p-1.5 pl-4">
                  <span className="h-3 w-3 animate-pulse rounded-full bg-[#ff4d63]" />
                  <span className="flex-1 text-[15px] tabular-nums">Recording… {fmt(secs)}</span>
                  <button onClick={() => stopRec(true)} className="grid h-11 w-11 place-items-center rounded-full bg-white/10"><Trash2 size={19} /></button>
                  <button onClick={() => stopRec(false)} className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-[#ff7a8a] to-[#ffb86b] text-[#2a0f1a]"><Send size={19} /></button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendText()} placeholder="Message" maxLength={500}
                    className="min-w-0 flex-1 rounded-full bg-white/[.08] px-5 py-3.5 text-[16px] text-white outline-none placeholder:text-white/40" />
                  {text.trim()
                    ? <motion.button whileTap={{ scale: .9 }} onClick={sendText} aria-label="Send" className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-[#ff7a8a] to-[#ffb86b] text-[#2a0f1a]"><Send size={20} /></motion.button>
                    : <motion.button whileTap={{ scale: .9 }} onClick={startRec} aria-label="Record voice note" className="grid h-12 w-12 place-items-center rounded-full bg-white/10"><Mic size={21} /></motion.button>}
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
