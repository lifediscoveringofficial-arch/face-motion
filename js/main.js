// Face Motion : la caméra frontale suit le visage et anime une tête 3D.

import { Avatar } from './avatar.js';
import { toHeadSpace, landmarksToP, FaceFilter } from './face-math.js';
import { CANONICAL } from './mesh-data.js';
import { Demo } from './demo.js';
import { Recorder, recordingSupported, extensionFor } from './recorder.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const ctx = stage.getContext('2d');
const video = $('video');
const glCanvas = document.createElement('canvas');
const avatar = new Avatar(glCanvas);
const filter = new FaceFilter();
const demo = new Demo(toHeadSpace(CANONICAL, 468).points);
const PREVIEW = window.previewMode === true; // aperçu sans caméra ni suivi

const LAYOUTS = [
  { id: 'medallion', name: 'Médaillon' },
  { id: 'split', name: 'Côte à côte' },
  { id: 'reel', name: 'Vidéo + 3D' },
  { id: 'avatar', name: 'Tête seule' },
];

const state = {
  tracker: null,
  source: null, // 'camera' | 'file' | null
  stream: null,
  layout: 0,
  mirror: true,
  lastVideoTime: -1,
  lastRaw: null,
  blend: {},
  found: false,
  lostFrames: 0,
  fps: 0,
};

// ---------- Réglages mémorisés ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('fm.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('fm.' + k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
};

function applySettings() {
  filter.amplify = +$('amp').value;
  filter.smoothing = +$('smooth').value;
  avatar.zoom = +$('zoom').value;
  state.mirror = $('mirror').checked;
  avatar.mirror = state.mirror;
  $('ampOut').textContent = filter.amplify.toFixed(1).replace('.', ',') + '×';
  $('smoothOut').textContent = Math.round(filter.smoothing * 100) + ' %';
  $('zoomOut').textContent = avatar.zoom.toFixed(1).replace('.', ',') + '×';
  lastSize = '';
  store.set('settings', { amp: filter.amplify, smooth: filter.smoothing, zoom: avatar.zoom, layout: state.layout, wire: avatar.showWire });
}

function loadSettings() {
  const s = store.get('settings', null);
  if (s) {
    $('amp').value = s.amp ?? 1;
    $('smooth').value = s.smooth ?? 0.5;
    $('zoom').value = s.zoom ?? 1;
    state.layout = Math.min(LAYOUTS.length - 1, s.layout ?? 0);
    setWire(s.wire ?? true);
  }
  $('layoutName').textContent = LAYOUTS[state.layout].name;
  applySettings();
}

function setWire(on) {
  avatar.setWire(on);
  $('btnWire').setAttribute('aria-pressed', String(on));
}

// ---------- Messages ----------
let toastTimer;
function toast(msg, ms = 3200) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

function setStatus(text, kind = '') {
  const s = $('status');
  s.className = 'pill ' + kind;
  s.querySelector('b').textContent = text;
}

// ---------- Sources vidéo ----------
function stopSource() {
  if (state.stream) state.stream.getTracks().forEach((t) => t.stop());
  state.stream = null;
  if (video.src && video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
  video.removeAttribute('src');
  video.srcObject = null;
  state.source = null;
  filter.reset();
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    toast("La caméra n'est pas accessible ici. Choisis plutôt une vidéo de ton visage.", 5000);
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
    stopSource();
    state.stream = stream;
    state.source = 'camera';
    video.srcObject = stream;
    await video.play();
    $('mirror').checked = true;
    applySettings();
    hideIntro();
  } catch (e) {
    console.warn(e);
    const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    toast(denied
      ? "L'accès à la caméra a été refusé ici. Tu peux choisir une vidéo de ton visage à la place."
      : "Impossible d'ouvrir la caméra. Tu peux choisir une vidéo de ton visage à la place.", 5500);
  }
}

function pickFile() {
  $('fileInput').value = '';
  $('fileInput').click();
}

async function startFile(file) {
  if (!file) return;
  stopSource();
  state.source = 'file';
  video.src = URL.createObjectURL(file);
  video.loop = true;
  video.muted = true;
  try { await video.play(); } catch (e) { console.warn(e); }
  // Une vidéo de la pellicule s'affiche telle quelle, sans miroir.
  $('mirror').checked = false;
  applySettings();
  hideIntro();
}

function hideIntro() {
  $('intro').hidden = true;
}

// ---------- Disposition et dessin ----------
let lastSize = '';
function resizeStage() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = Math.round(stage.clientWidth * dpr);
  let h = Math.round(stage.clientHeight * dpr);
  const max = 1600;
  if (Math.max(w, h) > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
  if (stage.width !== w || stage.height !== h) { stage.width = w; stage.height = h; lastSize = ''; }
  return dpr * (w / (stage.clientWidth * dpr || 1));
}

function computeLayout(W, H, px) {
  const id = LAYOUTS[state.layout].id;
  const barH = ($('bar').getBoundingClientRect().height + 12) * px;
  const m = 14 * px;
  const full = { x: 0, y: 0, w: W, h: H, shape: 'rect' };
  if (id === 'split') {
    if (H >= W) return { video: { x: 0, y: 0, w: W, h: H / 2, shape: 'rect' }, avatar: { x: 0, y: H / 2, w: W, h: H / 2, shape: 'rect' } };
    return { video: { x: 0, y: 0, w: W / 2, h: H, shape: 'rect' }, avatar: { x: W / 2, y: 0, w: W / 2, h: H, shape: 'rect' } };
  }
  if (id === 'medallion') {
    const d = Math.min(W, H) * 0.34;
    return { avatar: full, video: { x: m, y: H - barH - d, w: d, h: d, shape: 'circle' } };
  }
  if (id === 'reel') {
    const w = Math.min(W, H) * 0.42;
    const h = w * 1.18;
    return { video: full, avatar: { x: m, y: H - barH - h, w, h, shape: 'round', fill: true } };
  }
  return { avatar: full, video: null };
}

function clip(r, px) {
  ctx.beginPath();
  if (r.shape === 'circle') ctx.arc(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, 0, Math.PI * 2);
  else if (r.shape === 'round') ctx.roundRect ? ctx.roundRect(r.x, r.y, r.w, r.h, 18 * px) : ctx.rect(r.x, r.y, r.w, r.h);
  else ctx.rect(r.x, r.y, r.w, r.h);
}

function drawBackground(r) {
  const g = ctx.createRadialGradient(r.x + r.w / 2, r.y + r.h * 0.4, 0, r.x + r.w / 2, r.y + r.h * 0.4, Math.max(r.w, r.h) * 0.75);
  g.addColorStop(0, '#2a2c33');
  g.addColorStop(1, '#0d0e11');
  ctx.fillStyle = g;
  ctx.fillRect(r.x, r.y, r.w, r.h);
}

function drawVideo(r, px) {
  ctx.save();
  clip(r, px);
  ctx.clip();
  ctx.fillStyle = '#16171b';
  ctx.fillRect(r.x, r.y, r.w, r.h);
  const vw = video.videoWidth, vh = video.videoHeight;
  if (vw && vh) {
    const k = Math.max(r.w / vw, r.h / vh);
    const dw = vw * k, dh = vh * k;
    ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
    if (state.mirror) ctx.scale(-1, 1);
    ctx.drawImage(video, -dw / 2, -dh / 2, dw, dh);
  } else {
    ctx.fillStyle = '#6b6f77';
    ctx.font = `${13 * px}px Figtree, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('Pas de vidéo', r.x + r.w / 2, r.y + r.h / 2);
  }
  ctx.restore();
  if (r.shape !== 'rect') {
    ctx.save(); clip(r, px); ctx.lineWidth = 2.5 * px; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke(); ctx.restore();
  }
}

function drawAvatar(r, px) {
  const key = `${Math.round(r.w)}x${Math.round(r.h)}`;
  if (key !== lastSize) { avatar.setSize(Math.round(r.w), Math.round(r.h)); lastSize = key; }
  avatar.render();
  ctx.save();
  clip(r, px);
  ctx.clip();
  drawBackground(r);
  ctx.drawImage(glCanvas, r.x, r.y, r.w, r.h);
  ctx.restore();
  if (r.shape !== 'rect') {
    ctx.save(); clip(r, px); ctx.lineWidth = 2.5 * px; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke(); ctx.restore();
  }
}

// ---------- Boucle ----------
let prev = performance.now();
let fpsAcc = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - prev) / 1000);
  prev = now;

  const ready = video.readyState >= 2 && video.videoWidth > 0;
  let tracked = false;
  if (state.tracker && ready && state.source) {
    const t = video.currentTime;
    if (state.source === 'camera' || t !== state.lastVideoTime) {
      state.lastVideoTime = t;
      let res = null;
      try { res = state.tracker.detect(video); } catch (e) { console.warn(e); }
      if (res) {
        const P = landmarksToP(res.landmarks, video.videoWidth, video.videoHeight);
        const { points, quat } = toHeadSpace(P);
        state.lastRaw = points;
        const f = filter.push(points, quat);
        const a = 1 - Math.min(0.9, filter.smoothing);
        for (const k in res.blend) state.blend[k] = (state.blend[k] ?? res.blend[k]) + (res.blend[k] - (state.blend[k] ?? res.blend[k])) * a;
        avatar.update(f.points, f.quat, state.blend);
        state.found = true;
        state.lostFrames = 0;
        tracked = true;
        fpsAcc += dt; fpsN++;
      } else {
        state.lostFrames++;
        if (state.lostFrames > 15) state.found = false;
      }
    } else if (state.found) {
      tracked = true; // même image vidéo : on garde la pose
    }
  }
  if (!state.found && !tracked) {
    const d = demo.step(dt);
    const [x, y, z] = d.euler;
    // Euler XYZ vers quaternion
    const c1 = Math.cos(x / 2), s1 = Math.sin(x / 2), c2 = Math.cos(y / 2), s2 = Math.sin(y / 2), c3 = Math.cos(z / 2), s3 = Math.sin(z / 2);
    const q = [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
    avatar.update(d.points, q, d.blend);
  }

  if (fpsAcc > 0.5) { state.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  updateStatus();

  const px = resizeStage();
  const W = stage.width, H = stage.height;
  const L = computeLayout(W, H, px);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d0e11';
  ctx.fillRect(0, 0, W, H);
  // Le grand cadre d'abord, puis le médaillon par-dessus.
  const big = L.video && L.video.shape === 'rect' && L.avatar.shape !== 'rect' ? 'video' : 'avatar';
  const order = L.video ? (big === 'video' ? ['video', 'avatar'] : ['avatar', 'video']) : ['avatar'];
  if (LAYOUTS[state.layout].id === 'split') order.splice(0, order.length, 'video', 'avatar');
  for (const part of order) part === 'video' ? drawVideo(L.video, px) : drawAvatar(L.avatar, px);

  if (recorder.active) {
    const s = Math.floor(recorder.elapsed());
    $('timer').querySelector('b').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s >= 60) toggleRecord();
  }
  requestAnimationFrame(frame);
}

function updateStatus() {
  if (!state.tracker) return;
  if (!state.source) setStatus('Prêt', '');
  else if (state.found) setStatus(`Visage suivi · ${state.fps || '…'} i/s`, 'on');
  else setStatus('Aucun visage', 'warn');
}

// ---------- Enregistrement ----------
const recorder = new Recorder(stage);
let lastBlob = null;

async function toggleRecord() {
  if (!recordingSupported(stage)) { toast("L'enregistrement vidéo n'est pas pris en charge par ce navigateur."); return; }
  if (recorder.active) {
    $('btnRec').classList.remove('on');
    $('timer').hidden = true;
    const blob = await recorder.stop();
    if (!blob || !blob.size) { toast("La vidéo est vide, réessaie."); return; }
    lastBlob = blob;
    const rv = $('resultVideo');
    if (rv.src) URL.revokeObjectURL(rv.src);
    rv.src = URL.createObjectURL(blob);
    $('btnShare').hidden = !canShareFile(blob);
    $('result').hidden = false;
    $('sheet').hidden = true;
  } else {
    try {
      recorder.start();
      $('btnRec').classList.add('on');
      $('timer').hidden = false;
    } catch (e) {
      console.warn(e);
      toast("Impossible de démarrer l'enregistrement ici.");
    }
  }
}

function fileFor(blob) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const name = `face-motion-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${extensionFor(blob)}`;
  return new File([blob], name, { type: blob.type });
}

function canShareFile(blob) {
  try { return !!navigator.canShare && navigator.canShare({ files: [fileFor(blob)] }); } catch { return false; }
}

async function saveVideo() {
  if (!lastBlob) return;
  const file = fileFor(lastBlob);
  // Hôte qui gère lui-même les téléchargements (aperçu intégré).
  if (typeof window.hostSaveFile === 'function') {
    try { await window.hostSaveFile(file.name, lastBlob); return; } catch (e) { console.warn(e); }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

async function shareVideo() {
  if (!lastBlob) return;
  try { await navigator.share({ files: [fileFor(lastBlob)], title: 'Face Motion' }); } catch (e) { if (e.name !== 'AbortError') toast('Partage impossible ici.'); }
}

// ---------- Commandes ----------
$('btnCamIntro').onclick = startCamera;
$('btnCam').onclick = startCamera;
$('btnFileIntro').onclick = pickFile;
$('btnFile').onclick = pickFile;
$('fileInput').onchange = (e) => startFile(e.target.files[0]);
$('btnLayout').onclick = () => {
  state.layout = (state.layout + 1) % LAYOUTS.length;
  $('layoutName').textContent = LAYOUTS[state.layout].name;
  lastSize = '';
  applySettings();
};
$('btnWire').onclick = () => { setWire(!avatar.showWire); applySettings(); };
$('btnNeutral').onclick = () => {
  if (!state.lastRaw || !state.found) { toast("Mets ton visage face à la caméra, détendu, puis touche « Neutre »."); return; }
  filter.setNeutral(state.lastRaw);
  toast('Visage neutre enregistré.');
};
$('btnSettings').onclick = () => { $('sheet').hidden = !$('sheet').hidden; $('result').hidden = true; };
$('btnClose').onclick = () => { $('sheet').hidden = true; };
$('btnRec').onclick = toggleRecord;
$('btnSave').onclick = saveVideo;
$('btnShare').onclick = shareVideo;
$('btnResultClose').onclick = () => { $('result').hidden = true; };
for (const id of ['amp', 'smooth', 'zoom', 'mirror']) $(id).addEventListener('input', applySettings);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { $('sheet').hidden = true; $('result').hidden = true; }
});

// ---------- Démarrage ----------
if (PREVIEW) {
  for (const id of ['btnCamIntro', 'btnCam', 'btnFile']) $(id).hidden = true;
  $('btnFileIntro').textContent = 'Voir la démo';
  $('btnFileIntro').className = 'primary';
  $('btnFileIntro').onclick = hideIntro;
}
loadSettings();
requestAnimationFrame(frame);

async function loadTracker() {
  if (PREVIEW) {
    $('load').hidden = true;
    $('loadText').textContent = "Dans cet aperçu, la caméra et le suivi du visage sont bloqués : la tête joue une démo. Le suivi en direct marche une fois l'app en ligne.";
    setStatus('Démo', '');
    return;
  }
  const { Tracker } = await import('./tracker.js');
  return Tracker.create((p) => { $('loadBar').style.width = Math.round(p * 100) + '%'; });
}

loadTracker().then((t) => {
  if (!t) return;
  state.tracker = t;
  $('loadBar').style.width = '100%';
  $('loadText').textContent = 'Suivi du visage prêt.';
  setStatus('Prêt');
}).catch((e) => {
  console.error(e);
  $('loadText').textContent = "Le suivi du visage n'a pas pu se charger sur ce navigateur.";
  setStatus('Suivi indisponible', 'warn');
});

if (!PREVIEW && 'serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* pas de mode hors ligne ici */ });
}
