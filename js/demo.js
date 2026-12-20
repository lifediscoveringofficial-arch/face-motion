// Mode démo : quand aucun visage n'est suivi, la tête enchaîne des
// grimaces toute seule, en déformant le visage neutre de référence.

const RIGHT_BROW = [46, 53, 52, 65, 55, 70, 63, 105, 66, 107];
const LEFT_BROW = [276, 283, 282, 295, 285, 300, 293, 334, 296, 336];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (t) => t * t * (3 - 2 * t);

// Suite d'expressions : [durée (s), réglages]
const SCRIPT = [
  [1.6, {}],
  [1.8, { jaw: 0.75, browUp: 1, blinkL: -0.4, blinkR: -0.4 }], // surprise
  [1.4, {}],
  [2.0, { smile: 1, jaw: 0.12, browUp: 0.3 }], // sourire
  [1.2, { smile: 0.6, blinkL: 1 }], // clin d'œil
  [1.2, {}],
  [1.8, { jaw: 0.55, tongue: 1 }], // langue
  [1.4, { pucker: 1, browUp: -0.6 }], // moue
  [1.6, { snarl: 1, browUp: -1, jaw: 0.08 }], // grimace
  [1.2, { blinkL: 1, blinkR: 1 }], // yeux fermés
];
const TOTAL = SCRIPT.reduce((s, [d]) => s + d, 0);

export class Demo {
  constructor(neutral) {
    this.n = neutral;
    this.out = new Float32Array(neutral.length);
    this.t = 0;
    const p = (i) => [neutral[i * 3], neutral[i * 3 + 1], neutral[i * 3 + 2]];
    this.sub = p(2);
    this.lipY = p(13)[1];
    this.mouth = [(p(61)[0] + p(291)[0]) / 2, (p(61)[1] + p(291)[1]) / 2, (p(13)[2] + p(14)[2]) / 2];
    this.cornerR = p(61);
    this.cornerL = p(291);
    this.eyeR = [(p(33)[0] + p(133)[0]) / 2, (p(159)[1] + p(145)[1]) / 2];
    this.eyeL = [(p(263)[0] + p(362)[0]) / 2, (p(386)[1] + p(374)[1]) / 2];
    this.browY = (p(105)[1] + p(334)[1]) / 2 - 0.08;
    this.brows = new Set([...RIGHT_BROW, ...LEFT_BROW]);
  }

  // Interpole les réglages selon le temps.
  weights(t) {
    let acc = 0;
    for (let i = 0; i < SCRIPT.length; i++) {
      const [d, w] = SCRIPT[i];
      if (t < acc + d) {
        const next = SCRIPT[(i + 1) % SCRIPT.length][1];
        const k = smooth(clamp01((t - acc - d * 0.6) / (d * 0.4)));
        const keys = new Set([...Object.keys(w), ...Object.keys(next)]);
        const out = {};
        for (const key of keys) out[key] = (w[key] || 0) * (1 - k) + (next[key] || 0) * k;
        return out;
      }
      acc += d;
    }
    return {};
  }

  step(dt) {
    this.t = (this.t + dt) % TOTAL;
    const w = this.weights(this.t);
    const pts = this.deform(w);
    const t = this.t;
    const yaw = Math.sin(t * 0.45) * 0.38;
    const pitch = Math.sin(t * 0.7) * 0.07 - (w.browUp || 0) * 0.05;
    const roll = Math.sin(t * 0.33) * 0.06 + (w.blinkL || 0) * 0.05;
    return {
      points: pts,
      euler: [pitch, yaw, roll],
      blend: { jawOpen: w.jaw || 0, tongueOut: w.tongue || 0 },
    };
  }

  deform(w) {
    const n = this.n, o = this.out;
    const jaw = (w.jaw || 0) * 0.5;
    const cj = Math.cos(jaw), sj = Math.sin(jaw);
    const py = this.sub[1] - 0.12, pz = this.sub[2] - 1.05;
    const count = n.length / 3;
    for (let i = 0; i < count; i++) {
      let x = n[i * 3], y = n[i * 3 + 1], z = n[i * 3 + 2];

      // Mâchoire : tout ce qui est sous la lèvre supérieure tourne.
      if (jaw) {
        const wy = clamp01((this.lipY - 0.015 - y) / 0.12);
        const wx = clamp01(1 - (Math.abs(x) - 0.6) / 0.35);
        const k = wy * wx;
        if (k > 0) {
          const dy = y - py, dz = z - pz;
          const ny = py + dy * cj - dz * sj;
          const nz = pz + dy * sj + dz * cj;
          y += (ny - y) * k; z += (nz - z) * k;
        }
      }

      // Sourire / rictus : coins de la bouche vers le haut et l'extérieur.
      const smile = w.smile || 0, snarl = w.snarl || 0;
      if (smile || snarl) {
        for (const [c, side] of [[this.cornerR, -1], [this.cornerL, 1]]) {
          const d = Math.hypot(x - c[0], y - c[1]);
          const k = clamp01(1 - d / 0.3);
          if (k > 0) {
            const s = smile + (side < 0 ? snarl : 0) * 0.9;
            x += side * 0.075 * s * k * k;
            y += 0.09 * s * k * k;
            z -= 0.03 * s * k * k;
          }
        }
        if (snarl && y > this.lipY - 0.02 && y < this.lipY + 0.16 && x < 0.05 && x > -0.35) {
          y += 0.035 * snarl * clamp01(1 - Math.abs(y - this.lipY - 0.05) / 0.12);
        }
      }

      // Moue : la bouche se resserre et avance.
      const pucker = w.pucker || 0;
      if (pucker) {
        const d = Math.hypot((x - this.mouth[0]) / 1.4, y - this.mouth[1]);
        const k = clamp01(1 - d / 0.25);
        if (k > 0) {
          x -= (x - this.mouth[0]) * 0.5 * pucker * k;
          z += 0.14 * pucker * k * k;
        }
      }

      // Sourcils et front.
      const brow = w.browUp || 0;
      if (brow && y > this.browY - 0.1) {
        let k = this.brows.has(i) ? 1 : clamp01((y - (this.browY - 0.1)) / 0.15) * clamp01(1 - (y - this.browY) / 0.6);
        if (brow < 0) k *= clamp01(1 - Math.abs(x) / 0.6) + 0.3;
        y += 0.07 * brow * k;
        if (brow < 0) x -= Math.sign(x) * 0.02 * -brow * k;
      }

      // Paupières.
      for (const [e, b] of [[this.eyeR, w.blinkR || 0], [this.eyeL, w.blinkL || 0]]) {
        if (!b) continue;
        const dx = (x - e[0]) / 0.2, dyUp = (y - e[1]) / 0.13;
        const r = Math.hypot(dx, dyUp);
        if (r < 1) {
          const k = clamp01((1 - r) / 0.55);
          if (y > e[1]) y -= (y - e[1] + 0.005) * Math.max(-0.5, b) * 0.95 * k;
          else y += (e[1] - y) * Math.max(0, b) * 0.3 * k;
        }
      }

      o[i * 3] = x; o[i * 3 + 1] = y; o[i * 3 + 2] = z;
    }
    return o;
  }
}
