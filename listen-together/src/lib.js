import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export const SERVER = import.meta.env.VITE_SERVER_URL || '';

// Haptics: native on the Android app, navigator.vibrate on the web. Never throws.
export const haptic = (kind = 'light') => {
  try {
    const p = kind === 'success' ? Haptics.notification({ type: NotificationType.Success })
      : Haptics.impact({ style: kind === 'heavy' ? ImpactStyle.Heavy : kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light });
    p?.catch?.(() => {});
  } catch { /* no haptics available */ }
};

// Dominant colour of the current album art. The server proxies the image (with CORS) so canvas can read it.
const colorCache = new Map();
export function dominantColor(id) {
  if (colorCache.has(id)) return Promise.resolve(colorCache.get(id));
  return new Promise(resolve => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const N = 24, c = document.createElement('canvas'); c.width = c.height = N;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, N, N);
        const d = x.getImageData(0, 0, N, N).data; let r = 0, g = 0, b = 0, w = 0;
        for (let i = 0; i < d.length; i += 4) {
          const R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B);
          const sat = mx ? (mx - mn) / mx : 0, lum = (R + G + B) / 3;
          const wt = sat * sat * (lum > 30 && lum < 230 ? 1 : .15) + .02; // favour vivid mid-tones
          r += R * wt; g += G * wt; b += B * wt; w += wt;
        }
        r /= w; g /= w; b /= w;
        // lift saturation so dull covers still give a pleasant glow
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), avg = (r + g + b) / 3, k = mx - mn < 60 ? 1.6 : 1.15;
        const adj = v => Math.max(0, Math.min(255, Math.round(avg + (v - avg) * k)));
        const out = [adj(r), adj(g), adj(b)];
        colorCache.set(id, out); resolve(out);
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = `${SERVER}/api/art?id=${id}`;
  });
}

export const fmt = s => { s = Math.max(0, s | 0); return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; };
export const hue = str => { let h = 0; for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
