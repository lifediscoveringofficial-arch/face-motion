// Suivi du visage avec MediaPipe Face Landmarker, entièrement dans le navigateur.

import { FaceLandmarker, FilesetResolver } from '../vendor/mediapipe/vision_bundle.mjs';

const MODEL_URL = new URL('../models/face_landmarker.task', import.meta.url).href;
const WASM_URL = new URL('../vendor/mediapipe/wasm', import.meta.url).href;

async function fetchWithProgress(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Modèle introuvable (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 3758596;
  if (!res.body || !res.body.getReader) {
    const buf = new Uint8Array(await res.arrayBuffer());
    onProgress?.(1);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress?.(Math.min(1, got / total));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

export class Tracker {
  static async create(onProgress) {
    const [fileset, model] = await Promise.all([
      FilesetResolver.forVisionTasks(WASM_URL),
      fetchWithProgress(MODEL_URL, onProgress),
    ]);
    const options = (delegate) => ({
      baseOptions: { modelAssetBuffer: model.slice(), delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: false,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    let landmarker;
    let delegate = 'GPU';
    try {
      landmarker = await FaceLandmarker.createFromOptions(fileset, options('GPU'));
    } catch (e) {
      console.warn('GPU indisponible, passage sur le processeur', e);
      delegate = 'CPU';
      landmarker = await FaceLandmarker.createFromOptions(fileset, options('CPU'));
    }
    return new Tracker(landmarker, delegate);
  }

  constructor(landmarker, delegate) {
    this.landmarker = landmarker;
    this.delegate = delegate;
    this.lastTs = 0;
  }

  /** Renvoie { landmarks, blend } ou null si aucun visage. */
  detect(video) {
    let ts = performance.now();
    if (ts <= this.lastTs) ts = this.lastTs + 1;
    this.lastTs = ts;
    const r = this.landmarker.detectForVideo(video, ts);
    if (!r.faceLandmarks || !r.faceLandmarks.length) return null;
    const blend = {};
    const cats = r.faceBlendshapes?.[0]?.categories || [];
    for (const c of cats) blend[c.categoryName] = c.score;
    return { landmarks: r.faceLandmarks[0], blend };
  }
}
