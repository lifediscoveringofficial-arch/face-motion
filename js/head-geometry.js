// Construit la tête complète : le masque du visage (468 points suivis)
// prolongé par un crâne généré à partir du contour du visage.
// Module sans Three.js ni DOM, pour pouvoir le tester seul.

import { TRIS, OVAL } from './mesh-data.js';

export const FACE_COUNT = 468;
export const RINGS = 9;
const O = OVAL.length;
export const VERT_COUNT = FACE_COUNT + RINGS * O + 1;
const CAP = VERT_COUNT - 1;

// Profondeur du crâne derrière le contour du visage (unité : écart des yeux).
export const SKULL = { depth: 1.6, lift: 0.42, bulgeTop: 0.55, bulgeSide: 0.2, bulgeLow: -0.08 };

const ringIndex = (k, j) => (k === 0 ? OVAL[j % O] : FACE_COUNT + (k - 1) * O + (j % O));

export function buildIndex() {
  const idx = Array.from(TRIS);
  for (let k = 0; k < RINGS; k++) {
    for (let j = 0; j < O; j++) {
      const a = ringIndex(k, j), b = ringIndex(k, j + 1);
      const c = ringIndex(k + 1, j), d = ringIndex(k + 1, j + 1);
      idx.push(a, b, c, b, d, c);
    }
  }
  for (let j = 0; j < O; j++) idx.push(ringIndex(RINGS, j), ringIndex(RINGS, j + 1), CAP);
  return new Uint32Array(idx);
}

export function buildEdges(index) {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    for (let e = 0; e < 3; e++) {
      const a = t[e], b = t[(e + 1) % 3];
      const key = a < b ? a * 4096 + b : b * 4096 + a;
      if (!seen.has(key)) { seen.add(key); out.push(a, b); }
    }
  }
  return new Uint32Array(out);
}

/** Remplit pos (Float32Array VERT_COUNT*3) à partir des points de la tête. */
export function fillPositions(pos, pts) {
  pos.set(pts.subarray(0, FACE_COUNT * 3));
  let cx = 0, cy = 0, cz = 0;
  for (const i of OVAL) { cx += pts[i * 3]; cy += pts[i * 3 + 1]; cz += pts[i * 3 + 2]; }
  cx /= O; cy /= O; cz /= O;
  const zBack = cz - SKULL.depth;
  for (let j = 0; j < O; j++) {
    const i = OVAL[j];
    const px = pts[i * 3], py = pts[i * 3 + 1], pz = pts[i * 3 + 2];
    const dx = px - cx, dy = py - cy;
    const dl = Math.hypot(dx, dy) || 1;
    const up = dy / dl;
    const bulge = up > 0
      ? SKULL.bulgeSide + (SKULL.bulgeTop - SKULL.bulgeSide) * up
      : SKULL.bulgeSide + (SKULL.bulgeLow - SKULL.bulgeSide) * -up;
    for (let k = 1; k <= RINGS; k++) {
      const t = (k / (RINGS + 1)) * (Math.PI / 2);
      const r = Math.cos(t) + bulge * Math.sin(2 * t);
      const lift = SKULL.lift * Math.sin(t);
      const o = (FACE_COUNT + (k - 1) * O + j) * 3;
      pos[o] = cx + dx * r;
      pos[o + 1] = cy + lift + dy * r;
      pos[o + 2] = pz + (zBack - pz) * Math.sin(t);
    }
  }
  pos[CAP * 3] = cx;
  pos[CAP * 3 + 1] = cy + SKULL.lift;
  pos[CAP * 3 + 2] = zBack;
}
