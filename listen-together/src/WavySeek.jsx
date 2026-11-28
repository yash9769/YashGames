import React, { useEffect, useId, useRef, useState } from 'react';
import { fmt } from './lib.js';

// Android-17-style "wavy" progress: the played part is an animated sine wave that
// flattens when paused; the unplayed part is a flat track; a pill thumb sits between.
const H = 30, AMP = 5, WL = 28;

export default function WavySeek({ value, max, playing, onSeek, onTick }) {
  const box = useRef(null);
  const [w, setW] = useState(300);
  const [drag, setDrag] = useState(null);
  const dragging = useRef(false);
  const id = 'wv' + useId().replace(/:/g, '');

  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 300));
    ro.observe(el); setW(el.clientWidth || 300);
    return () => ro.disconnect();
  }, []);

  const frac = max > 0 ? Math.min(1, Math.max(0, (drag ?? value) / max)) : 0;
  const x = frac * w, mid = H / 2;
  let d = `M0 ${mid}`;
  for (let px = 0; px <= w + 2 * WL; px += 2) d += ` L${px} ${(mid + AMP * Math.sin((px / WL) * 2 * Math.PI)).toFixed(2)}`;

  const at = e => { const r = box.current.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * max; };
  const down = e => { if (!max) return; dragging.current = true; lastTick.current = Math.floor(at(e) / 15); e.currentTarget.setPointerCapture(e.pointerId); setDrag(at(e)); };
  const lastTick = useRef(-1);
  const move = e => { if (!dragging.current) return; const v = at(e); setDrag(v); const k = Math.floor(v / 15); if (k !== lastTick.current) { lastTick.current = k; onTick?.(); } };
  const up = e => { if (!dragging.current) return; dragging.current = false; onSeek?.(at(e)); setDrag(null); };

  return (
    <div ref={box} className="relative w-full select-none" style={{ height: H, touchAction: 'none' }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { dragging.current = false; setDrag(null); }}>
      {drag != null && <div className="pointer-events-none absolute -mt-9 rounded-full bg-white px-2.5 py-1 text-[12px] font-bold tabular-nums text-black shadow-lg" style={{ left: Math.min(w - 28, Math.max(28, x)), transform: 'translateX(-50%)' }}>{fmt(drag)}</div>}
      <svg width={w} height={H} style={{ display: 'block', overflow: 'visible' }}>
        <defs>
          <clipPath id={id}><rect x="0" y="0" width={Math.max(0, x - 7)} height={H} /></clipPath>
          <linearGradient id={id + 'g'} x1="0" x2="1"><stop offset="0" stopColor="#ff7a8a" /><stop offset="1" stopColor="#ffb86b" /></linearGradient>
        </defs>
        <line x1={Math.min(w, x + 7)} x2={w} y1={mid} y2={mid} stroke="rgba(255,255,255,.28)" strokeWidth="4" strokeLinecap="round" />
        <g clipPath={`url(#${id})`}>
          <g style={{ transform: playing ? 'scaleY(1)' : 'scaleY(0)', transformOrigin: `0px ${mid}px`, transition: 'transform .55s cubic-bezier(.3,1.5,.5,1)' }}>
            <g className="wave-move" style={{ animationPlayState: playing ? 'running' : 'paused' }}>
              <path d={d} fill="none" stroke={`url(#${id}g)`} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </g>
        </g>
        <rect x={x - 2.5} y={mid - 13} width="5" height="26" rx="2.5" fill="#fff" style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,.4))', transition: dragging.current ? 'none' : 'x .25s' }} />
      </svg>
    </div>
  );
}
