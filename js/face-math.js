// Passage des points du visage (image) vers un repère "tête" stable,
// plus le lissage et l'amplification des expressions.
// Aucun accès au DOM ici : ce module se teste seul.

const N = 478; // 468 points du visage + 10 points des iris

// Points rigides qui servent à poser le repère de la tête.
const EYE_R = 33, EYE_L = 263, FOREHEAD = 10, NOSE_BRIDGE = 5;
const TILT = 0.3361; // ~19,3°, mesuré sur le visage de référence
const TILT_C = Math.cos(TILT), TILT_S = Math.sin(TILT);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const pt = (arr, i) => [arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]];

// Matrice de rotation (colonnes x, y, z) vers quaternion [x, y, z, w].
function basisToQuat(x, y, z) {
  const m00 = x[0], m10 = x[1], m20 = x[2];
  const m01 = y[0], m11 = y[1], m21 = y[2];
  const m02 = z[0], m12 = z[1], m22 = z[2];
  const tr = m00 + m11 + m22;
  let qx, qy, qz, qw;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    qw = 0.25 / s; qx = (m21 - m12) * s; qy = (m02 - m20) * s; qz = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    qw = (m21 - m12) / s; qx = 0.25 * s; qy = (m01 + m10) / s; qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    qw = (m02 - m20) / s; qx = (m01 + m10) / s; qy = 0.25 * s; qz = (m12 + m21) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    qw = (m10 - m01) / s; qx = (m02 + m20) / s; qy = (m12 + m21) / s; qz = 0.25 * s;
  }
  return [qx, qy, qz, qw];
}

/**
 * P : Float32Array de points en 3D (x droite, y haut, z vers la caméra).
 * Renvoie les points dans le repère de la tête (unité = écart entre les coins
 * externes des yeux, origine entre les yeux) et la rotation de la tête.
 */
export function toHeadSpace(P, count = P.length / 3) {
  const r = pt(P, EYE_R), l = pt(P, EYE_L);
  const mid = scale([r[0] + l[0], r[1] + l[1], r[2] + l[2]], 0.5);
  let x = sub(l, r);
  const s = len(x) || 1;
  x = scale(x, 1 / s);
  let y = sub(pt(P, FOREHEAD), pt(P, NOSE_BRIDGE));
  y = sub(y, scale(x, dot(y, x)));
  y = scale(y, 1 / (len(y) || 1));
  const z0 = cross(x, y);
  // Le repère yeux/front penche vers l'arrière : on le redresse pour qu'un
  // visage neutre de face donne une tête droite.
  y = [y[0] * TILT_C + z0[0] * TILT_S, y[1] * TILT_C + z0[1] * TILT_S, y[2] * TILT_C + z0[2] * TILT_S];
  const z = cross(x, y);
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const d = [P[i * 3] - mid[0], P[i * 3 + 1] - mid[1], P[i * 3 + 2] - mid[2]];
    out[i * 3] = dot(d, x) / s;
    out[i * 3 + 1] = dot(d, y) / s;
    out[i * 3 + 2] = dot(d, z) / s;
  }
  return { points: out, quat: basisToQuat(x, y, z) };
}

/** Points MediaPipe normalisés (0..1) vers le repère 3D de l'image. */
export function landmarksToP(landmarks, width, height) {
  const n = Math.min(landmarks.length, N);
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = landmarks[i];
    P[i * 3] = (p.x - 0.5) * width;
    P[i * 3 + 1] = -(p.y - 0.5) * height;
    P[i * 3 + 2] = -p.z * width;
  }
  return P;
}

function slerp(a, b, t) {
  let [ax, ay, az, aw] = a;
  let [bx, by, bz, bw] = b;
  let c = ax * bx + ay * by + az * bz + aw * bw;
  if (c < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; c = -c; }
  let k0 = 1 - t, k1 = t;
  if (c < 0.9995) {
    const o = Math.acos(c), so = Math.sin(o);
    k0 = Math.sin((1 - t) * o) / so; k1 = Math.sin(t * o) / so;
  }
  const q = [ax * k0 + bx * k1, ay * k0 + by * k1, az * k0 + bz * k1, aw * k0 + bw * k1];
  const n = Math.hypot(...q) || 1;
  return q.map((v) => v / n);
}

/**
 * Lisse les points et la rotation d'une image à l'autre, et amplifie
 * l'écart au visage neutre quand on le demande.
 */
export class FaceFilter {
  constructor() {
    this.points = null;
    this.quat = null;
    this.neutral = null;
    this.smoothing = 0.5; // 0 = brut, 0.9 = très lisse
    this.amplify = 1;
    this._autoFrames = [];
  }

  reset() {
    this.points = null;
    this.quat = null;
    this._autoFrames = [];
  }

  setNeutral(points) {
    this.neutral = points ? Float32Array.from(points) : null;
  }

  push(points, quat) {
    // Visage neutre pris automatiquement sur les premières images.
    if (!this.neutral) {
      this._autoFrames.push(points);
      if (this._autoFrames.length >= 20) {
        const avg = new Float32Array(points.length);
        for (const f of this._autoFrames) for (let i = 0; i < avg.length; i++) avg[i] += f[i];
        for (let i = 0; i < avg.length; i++) avg[i] /= this._autoFrames.length;
        this.neutral = avg;
        this._autoFrames = [];
      }
    }
    let target = points;
    if (this.neutral && this.amplify !== 1 && this.neutral.length === points.length) {
      target = new Float32Array(points.length);
      for (let i = 0; i < points.length; i++) {
        target[i] = this.neutral[i] + (points[i] - this.neutral[i]) * this.amplify;
      }
    }
    const a = 1 - Math.min(0.95, Math.max(0, this.smoothing));
    if (!this.points || this.points.length !== target.length) {
      this.points = Float32Array.from(target);
      this.quat = quat.slice();
    } else {
      for (let i = 0; i < target.length; i++) this.points[i] += (target[i] - this.points[i]) * a;
      this.quat = slerp(this.quat, quat, a);
    }
    return { points: this.points, quat: this.quat };
  }
}
