import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, Loader2 } from 'lucide-react';
import { SERVER, haptic } from './lib.js';

const cache = new Map();

// Fetches synced lyrics for the current track (the server matches the YouTube title to LRCLIB).
export function useLyrics(t) {
  const [state, setState] = useState({ loading: false, found: false, lines: [] });
  useEffect(() => {
    if (!t) return;
    const hit = cache.get(t.id);
    if (hit) { setState({ loading: false, ...hit }); return; }
    let live = true;
    setState({ loading: true, found: false, lines: [] });
    const qs = new URLSearchParams({ id: t.id, title: t.title, artist: t.artist || '', dur: String(t.dur || 0) });
    fetch(`${SERVER}/api/lyrics?${qs}`).then(r => r.json()).then(j => {
      const v = { found: !!j.found, lines: j.lines || [], trackName: j.trackName, artistName: j.artistName };
      if (!j.error) cache.set(t.id, v);
      if (live) setState({ loading: false, ...v });
    }).catch(() => live && setState({ loading: false, found: false, lines: [] }));
    return () => { live = false; };
  }, [t?.id]);
  return state;
}

export function LyricsPanel({ lyr, now, offset, onSeek, onOffset }) {
  const box = useRef(null), lines = useRef([]), manualUntil = useRef(0);
  const time = now + offset;
  let cur = -1;
  for (let i = 0; i < lyr.lines.length; i++) { if (lyr.lines[i].t <= time + .15) cur = i; else break; }

  // The sheet behind us is draggable (swipe down to close); keep touches here for scrolling lyrics.
  useEffect(() => {
    const el = box.current; if (!el) return;
    const stop = e => { e.stopPropagation(); manualUntil.current = Date.now() + 4000; };
    el.addEventListener('pointerdown', stop); el.addEventListener('wheel', stop, { passive: true });
    return () => { el.removeEventListener('pointerdown', stop); el.removeEventListener('wheel', stop); };
  }, [lyr.found]);

  useEffect(() => { // keep the current line centred unless the user is scrolling
    const el = lines.current[cur], c = box.current;
    if (!el || !c || Date.now() < manualUntil.current) return;
    c.scrollTo({ top: el.offsetTop - c.clientHeight * .36, behavior: 'smooth' });
  }, [cur, lyr.found]);

  if (lyr.loading) return <div className="grid h-full place-items-center text-white/50"><Loader2 className="animate-spin" /></div>;
  if (!lyr.found) return (
    <div className="grid h-full place-items-center px-8 text-center">
      <div><div className="text-[20px] font-bold">No synced lyrics for this one</div>
        <div className="mt-2 text-[14px] text-white/50">Lyrics come from LRCLIB and only show when we’re sure it’s the same song.</div></div>
    </div>
  );
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={box} className="noscroll relative min-h-0 flex-1 overflow-y-auto" style={{ WebkitMaskImage: 'linear-gradient(transparent, #000 10%, #000 82%, transparent)', maskImage: 'linear-gradient(transparent, #000 10%, #000 82%, transparent)' }}>
        <div className="space-y-5 px-1 py-[30%]">
          {lyr.lines.map((l, i) => {
            const d = Math.abs(i - cur);
            return (
              <div key={i} ref={el => (lines.current[i] = el)} data-line={i} data-cur={i === cur ? '1' : '0'}
                onClick={() => { haptic('light'); onSeek(Math.max(0, l.t - offset)); }}
                className="origin-left cursor-pointer text-[27px] font-extrabold leading-[1.22] tracking-tight transition-all duration-300 ease-out"
                style={{ opacity: i === cur ? 1 : d === 1 ? .5 : .28, transform: `scale(${i === cur ? 1 : .94})`, filter: d > 2 ? 'blur(1.2px)' : 'none' }}>
                {l.text || '♪'}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-center gap-3 pt-1 text-[12px] text-white/50">
        <span>Lyrics timing</span>
        <button onClick={() => { haptic('light'); onOffset(-.5); }} aria-label="Lyrics later" className="card grid h-8 w-8 place-items-center rounded-full"><Minus size={15} /></button>
        <span className="w-12 text-center tabular-nums text-white/80">{offset > 0 ? '+' : ''}{offset.toFixed(1)}s</span>
        <button onClick={() => { haptic('light'); onOffset(.5); }} aria-label="Lyrics earlier" className="card grid h-8 w-8 place-items-center rounded-full"><Plus size={15} /></button>
      </div>
    </div>
  );
}
