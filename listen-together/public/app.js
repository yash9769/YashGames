const $ = id => document.getElementById(id);
let ws, state = null, offset = 0 /* serverNow - clientNow */, player, ready = false, unlocked = false, loadedId = null, lastSeq = -1;
const fmt = s => { s = Math.max(0, s | 0); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };
const send = o => ws && ws.readyState === 1 && ws.send(JSON.stringify(o));
const sNow = () => Date.now() + offset;
const expected = () => !state ? 0 : state.playing ? state.pos + (sNow() - state.ref) / 1000 : state.pos;

// ---- join ----
$('code').value = localStorage.getItem('room') || '';
$('go').onclick = () => {
  const code = $('code').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) return;
  localStorage.setItem('room', code);
  $('join').classList.add('hidden'); $('room').classList.remove('hidden'); $('rc').textContent = code;
  $('tap').classList.remove('hidden');
  connect(code);
};
$('tapbtn').onclick = () => { unlocked = true; $('tap').classList.add('hidden'); applyState(true); };

function connect(code) {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => { send({ type: 'join', room: code }); ping(); };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'pong') { const rtt = Date.now() - m.t; offset = m.now + rtt / 2 - Date.now(); }
    else if (m.type === 'state') { state = m; applyState(); render(); }
  };
  ws.onclose = () => setTimeout(() => connect(code), 1500); // auto-reconnect
}
const ping = () => { send({ type: 'ping', t: Date.now() }); };
setInterval(ping, 5000);

// ---- YouTube player ----
window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player('yt', { height: '200', width: '200',
    playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0 },
    events: { onReady: () => { ready = true; applyState(true); },
      onStateChange: e => { if (e.data === YT.PlayerState.ENDED && state?.queue[state.index]) send({ type: 'ended', id: state.queue[state.index].id, index: state.index }); } } });
};
document.head.appendChild(Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' }));

function applyState(force) {
  if (!ready || !unlocked || !state) return;
  const t = state.queue[state.index];
  if (!t) { player.pauseVideo(); loadedId = null; return; }
  const want = expected();
  if (loadedId !== t.id + ':' + state.index || (force && loadedId === null)) {
    loadedId = t.id + ':' + state.index;
    state.playing ? player.loadVideoById(t.id, want) : player.cueVideoById(t.id, want);
    return;
  }
  const ps = player.getPlayerState();
  if (state.playing && ps !== YT.PlayerState.PLAYING && ps !== YT.PlayerState.BUFFERING) player.playVideo();
  if (!state.playing && ps === YT.PlayerState.PLAYING) player.pauseVideo();
  if (Math.abs(player.getCurrentTime() - want) > 1.2) player.seekTo(want, true);
}
// drift correction + UI progress
setInterval(() => {
  if (!state) return;
  if (ready && unlocked && state.playing && player.getPlayerState() === YT.PlayerState.PLAYING &&
      Math.abs(player.getCurrentTime() - expected()) > 1.5) player.seekTo(expected(), true);
  if (!seeking) {
    const d = ready && player.getDuration ? player.getDuration() : 0;
    $('seek').max = d || 1; $('seek').value = expected(); $('cur').textContent = fmt(expected()); $('dur').textContent = fmt(d);
  }
}, 500);

// ---- controls ----
let seeking = false;
$('pp').onclick = () => send(state?.playing ? { type: 'pause' } : { type: 'play', pos: expected() });
$('next').onclick = () => send({ type: 'next' });
$('prev').onclick = () => send({ type: 'prev' });
$('seek').oninput = () => { seeking = true; $('cur').textContent = fmt($('seek').value); };
$('seek').onchange = () => { seeking = false; send({ type: 'seek', pos: +$('seek').value }); };

// ---- search ----
const ytId = s => (s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || [])[1];
$('sf').onsubmit = async e => {
  e.preventDefault();
  const q = $('q').value.trim(); if (!q) return;
  const id = ytId(q);
  if (id) { addTrack({ id, title: 'YouTube track ' + id, artist: '', thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }); $('q').value = ''; return; }
  $('msg').textContent = 'Searching…'; $('results').innerHTML = '';
  const r = await (await fetch('/api/search?q=' + encodeURIComponent(q))).json();
  $('msg').textContent = r.error === 'no_key' ? 'Search needs a YouTube API key on the server (see README). You can still paste YouTube links.'
    : r.error ? 'Search failed (' + r.error + ')' : r.items.length ? '' : 'No results';
  r.items.forEach(t => $('results').appendChild(row(t, () => { addTrack(t); $('results').innerHTML = ''; $('q').value = ''; }, '＋')));
};
function addTrack(t) { send({ type: 'add', track: t }); }

function row(t, onclick, btn, cur, onbtn) {
  const d = document.createElement('div'); d.className = 'item' + (cur ? ' cur' : '');
  const img = document.createElement('img'); img.src = t.thumb; img.alt = '';
  const tx = document.createElement('div'); tx.className = 'tx';
  const a = document.createElement('div'); a.className = 'nm'; a.textContent = t.title;
  const b = document.createElement('div'); b.className = 'mut'; b.textContent = t.artist;
  tx.append(a, b);
  const x = document.createElement('button'); x.textContent = btn;
  x.onclick = ev => { ev.stopPropagation(); (onbtn || onclick)(); };
  d.append(img, tx, x); d.onclick = onclick; return d;
}
function render() {
  const t = state.queue[state.index];
  $('tt').textContent = t ? t.title : 'Nothing playing';
  $('ar').textContent = t ? t.artist : 'Search and add a song below';
  $('art').src = t ? t.thumb : ''; $('pp').textContent = state.playing ? '⏸' : '▶';
  $('ls').textContent = state.listeners + (state.listeners === 1 ? ' listening' : ' listening together');
  $('queue').innerHTML = '';
  state.queue.forEach((q, i) => $('queue').appendChild(row(q, () => send({ type: 'jump', index: i }), '✕', i === state.index, () => send({ type: 'remove', index: i }))));
  if ('mediaSession' in navigator && t) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: [{ src: t.thumb }] });
    navigator.mediaSession.setActionHandler('play', () => send({ type: 'play', pos: expected() }));
    navigator.mediaSession.setActionHandler('pause', () => send({ type: 'pause' }));
    navigator.mediaSession.setActionHandler('nexttrack', () => send({ type: 'next' }));
    navigator.mediaSession.setActionHandler('previoustrack', () => send({ type: 'prev' }));
  }
}
