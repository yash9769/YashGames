# Listen Together (phone-only)

Two phones, one room code, same song at the same second. Shared queue; play/pause/seek/skip sync for everyone.
Songs come from YouTube (English pop, all regional languages, new releases). Built for phones: Home shelves (Hindi, Tamil, Telugu, Malayalam, Kannada, Punjabi, English), Search, Queue, full-screen Now Playing.

**Stack (all off-the-shelf):** React + Vite, Konsta UI + Tailwind 3 (mobile UI kit; indigo/coral theme), `react-youtube` (player), `socket.io` (rooms, auto-reconnect), `youtubei.js` (keyless YouTube search) or the YouTube Data API.
Only the small sync logic in `server.js` / `src/App.jsx` is custom.

## Run
```
npm install
npm run build
npm start            # http://localhost:3000
```
- Optional `YT_API_KEY` (free, YouTube Data API v3) for reliable search. Without it, search uses `youtubei.js` (works without a key; unofficial, so it could break if YouTube changes); pasting YouTube links always works.
- Host somewhere with WebSocket support and HTTPS (Render, Railway, Fly), or test with `npx cloudflared tunnel --url http://localhost:3000`.
- On both phones (Chrome): open the URL, enter the same code, tap "Tap to start listening". Use "Add to Home screen" to install.

## Limits
- Plays via the YouTube player: ads can appear. Android Chrome usually keeps playing with the screen off; if it pauses, keep the screen on.

## Android app (APK)
The same UI is wrapped with Capacitor so it installs as a real app (no website).
1. Host the server (`npm run build && npm start`) somewhere with HTTPS + WebSockets (e.g. Render) and note its URL.
2. In the GitHub repo: Settings → Secrets and variables → Actions → Variables → add `SERVER_URL` = that URL (e.g. `https://listen-together.onrender.com`).
3. Actions → "Build Android APK" → Run workflow → download `listen-together-apk` → send `app-debug.apk` to both phones and install (allow "install unknown apps").
Without `SERVER_URL` the APK has nowhere to connect.

## Features
- Synced playback (play/pause/seek/skip) for everyone in the room, shared queue (drag the handle to reorder), shared likes.
- Now Playing: swipe artwork left/right for next/previous, swipe down to minimise, double-tap artwork to like, drag the wavy bar to seek.
- Live reactions, presence avatars + sync status, haptics (native in the APK, vibration on the web).
- Chat on every screen with text and voice notes (needs the microphone permission; the APK build adds it).
- Synced lyrics (Quote button on Now Playing): fetched from LRCLIB and matched to the YouTube title by the server. Only shown when the match is confident, so coverage is partial (roughly 1 in 3 songs; better for big film songs and English hits). Tap a line to seek both phones; ± nudges the timing for both.
- Queue: swipe right = play next, swipe left = remove, ▲ = vote (voted songs move up), handle = drag to reorder.
- Home: pull down to refresh the shelves. Now Playing: long-press the artwork for like / lyrics / restart / copy link / remove.
