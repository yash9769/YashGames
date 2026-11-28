# Listen Together

Two (or more) phones, one room code, same song at the same moment. Shared queue, play/pause/seek/skip sync for everyone.
Songs come from YouTube, so English pop, Tamil/Telugu/Malayalam/Kannada/Hindi, latest releases — all of it.

## Run
```
npm install
YT_API_KEY=your_key npm start     # http://localhost:3000
```
- `YT_API_KEY`: free YouTube Data API v3 key (Google Cloud Console). Without it you can still paste YouTube links.
- Phones must reach the server over **HTTPS** to install as an app. Deploy to Render/Railway/Fly (needs WebSocket support), or test with `npx cloudflared tunnel --url http://localhost:3000`.
- Open the URL on both phones, enter the same room code, tap "Tap to start listening".

## Limits
- Audio plays via the YouTube player: no ads removal, and iOS may pause it when the screen locks (Android Chrome usually keeps going). Keep the screen on for best results.
- Not a Spotify clone with its own catalog; music licensing makes that impossible for a personal project.
