// La tête 3D (Three.js) : masque du visage suivi + crâne, yeux, dents,
// langue, cou et épaules, en gris "pâte à modeler" avec maillage visible.

import * as THREE from 'three';
import { FACE_COUNT, VERT_COUNT, buildIndex, buildEdges, fillPositions } from './head-geometry.js';
import { INNER_LIPS } from './mesh-data.js';

const CLAY = 0xa4a8ae;
const WIRE = 0x2b2e34;

const v3 = (pts, i) => new THREE.Vector3(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);

function teethArc(radius, tube, height) {
  const g = new THREE.TorusGeometry(radius, tube, 6, 28, Math.PI);
  g.rotateX(Math.PI / 2); // l'arc s'ouvre vers l'arrière
  g.scale(1, height / tube, 1);
  return g;
}

export class Avatar {
  constructor(canvas) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
    this.zoom = 1;
    this.mirror = true;
    this.showWire = true;
    this._initRenderer(canvas);
    this._initLights();
    this._initModel();
  }

  _initRenderer(canvas) {
    if (!canvas) return; // tests hors navigateur
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
  }

  _initLights() {
    this.scene.add(new THREE.HemisphereLight(0xe8eef6, 0x1c1d21, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(2.5, 3, 5);
    const rim = new THREE.DirectionalLight(0xcfe0ff, 1.6);
    rim.position.set(-4, 2.5, -3);
    const fill = new THREE.DirectionalLight(0xfff3e6, 0.5);
    fill.position.set(-3, -1, 4);
    this.scene.add(key, rim, fill);
  }

  _initModel() {
    const clay = new THREE.MeshStandardMaterial({
      color: CLAY, roughness: 0.62, metalness: 0, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    const wireMat = new THREE.LineBasicMaterial({ color: WIRE, transparent: true, opacity: 0.38 });
    this.wireMat = wireMat;

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.head = new THREE.Group();
    this.root.add(this.head);

    // Tête : masque + crâne, positions mises à jour à chaque image.
    this.positions = new Float32Array(VERT_COUNT * 3);
    const posAttr = new THREE.BufferAttribute(this.positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const index = buildIndex();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', posAttr);
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.headGeo = geo;
    this.headMesh = new THREE.Mesh(geo, clay);
    this.headMesh.frustumCulled = false;
    this.head.add(this.headMesh);

    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', posAttr);
    wireGeo.setIndex(new THREE.BufferAttribute(buildEdges(index), 1));
    this.wire = new THREE.LineSegments(wireGeo, wireMat);
    this.wire.frustumCulled = false;
    this.head.add(this.wire);

    // Intérieur de la bouche.
    this.cavity = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 1, side: THREE.BackSide })
    );
    this.head.add(this.cavity);

    const toothMat = new THREE.MeshStandardMaterial({ color: 0xe4e6e8, roughness: 0.35 });
    this.upperTeeth = new THREE.Mesh(teethArc(0.24, 0.035, 0.07), toothMat);
    this.head.add(this.upperTeeth);

    // Mâchoire : pivote vers l'avant de l'oreille.
    this.jaw = new THREE.Group();
    this.head.add(this.jaw);
    this.lowerTeeth = new THREE.Mesh(teethArc(0.225, 0.033, 0.06), toothMat);
    this.jaw.add(this.lowerTeeth);
    this.tongue = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 12),
      new THREE.MeshStandardMaterial({ color: 0x9a7f82, roughness: 0.5 })
    );
    this.tongue.scale.set(0.16, 0.055, 0.24);
    this.jaw.add(this.tongue);

    // Yeux.
    const white = new THREE.MeshStandardMaterial({ color: 0xd6d9dc, roughness: 0.25 });
    const irisMat = new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.4, side: THREE.DoubleSide });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x08080a, side: THREE.DoubleSide });
    this.eyeR = 0.125;
    this.eyes = [0, 1].map(() => {
      const g = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.SphereGeometry(this.eyeR, 24, 16), white);
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.055, 24), irisMat);
      iris.position.z = this.eyeR * 0.985;
      const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.024, 20), pupilMat);
      pupil.position.z = this.eyeR * 0.995;
      g.add(ball, iris, pupil);
      this.head.add(g);
      return g;
    });

    // Cou et épaules (suivent la tête en partie).
    this.bust = new THREE.Group();
    this.root.add(this.bust);
    const neckGeo = new THREE.CylinderGeometry(0.47, 0.56, 1.5, 28, 4, true);
    const neck = new THREE.Mesh(neckGeo, clay);
    neck.position.set(0, -1.62, -0.66);
    const shGeo = new THREE.SphereGeometry(1, 36, 18);
    const shoulders = new THREE.Mesh(shGeo, clay);
    shoulders.scale.set(2.2, 0.62, 1.0);
    shoulders.position.set(0, -2.45, -0.65);
    this.bust.add(neck, shoulders);
    for (const m of [neck, shoulders]) {
      const w = new THREE.LineSegments(new THREE.WireframeGeometry(m.geometry), wireMat);
      w.position.copy(m.position);
      w.scale.copy(m.scale);
      this.bust.add(w);
      this.bustWire = (this.bustWire || []).concat(w);
    }
  }

  setWire(on) {
    this.showWire = on;
    this.wire.visible = on;
    for (const w of this.bustWire) w.visible = on;
  }

  /**
   * points : points de la tête (repère tête, unité = écart des yeux), 468 ou 478.
   * quat : rotation de la tête [x, y, z, w].
   * blend : { nom: score } issus de MediaPipe (jawOpen, tongueOut...).
   */
  update(points, quat, blend = {}) {
    fillPositions(this.positions, points);
    this.headGeo.attributes.position.needsUpdate = true;
    this.headGeo.computeVertexNormals();
    this.headGeo.computeBoundingSphere();

    const q = new THREE.Quaternion(quat[0], quat[1], quat[2], quat[3]);
    this.head.quaternion.copy(q);
    this.bust.quaternion.copy(new THREE.Quaternion().slerp(q, 0.3));
    this.root.scale.x = this.mirror ? -1 : 1;

    const jawOpen = blend.jawOpen || 0;
    const subnasal = v3(points, 2);

    // Dents du haut : fixées au crâne, sous le nez.
    this.upperTeeth.position.set(subnasal.x, subnasal.y - 0.145, subnasal.z - 0.41);

    // Mâchoire.
    this.jaw.position.set(subnasal.x, subnasal.y - 0.12, subnasal.z - 1.05);
    this.jaw.rotation.set(jawOpen * 0.5, (blend.jawLeft || 0) * 0.12 - (blend.jawRight || 0) * 0.12, 0);
    this.lowerTeeth.position.set(0, -0.135, 0.6 + (blend.jawForward || 0) * 0.06);
    const tOut = blend.tongueOut || 0;
    this.tongue.position.set(0, -0.12 + tOut * 0.05, 0.5 + tOut * 0.42);

    // Bouche : cavité sombre derrière les lèvres.
    const c = new THREE.Vector3();
    for (const i of INNER_LIPS) c.add(v3(points, i));
    c.multiplyScalar(1 / INNER_LIPS.length);
    this.cavity.position.set(c.x, c.y - 0.04 - jawOpen * 0.12, c.z - 0.33);
    this.cavity.scale.set(0.34, 0.2 + jawOpen * 0.26, 0.3);

    // Yeux : centrés entre les coins, orientés vers l'iris quand il est suivi.
    const corners = [[33, 133], [263, 362]];
    const hasIris = points.length >= 478 * 3;
    const irises = hasIris ? [v3(points, 468), v3(points, 473)] : null;
    corners.forEach(([a, b], k) => {
      const e = v3(points, a).add(v3(points, b)).multiplyScalar(0.5);
      e.z -= this.eyeR * 0.62;
      e.y -= 0.01;
      const eye = this.eyes[k];
      eye.position.copy(e);
      let dir = new THREE.Vector3(0, 0, 1);
      if (irises) {
        const near = irises.slice().sort((p1, p2) => p1.distanceTo(e) - p2.distanceTo(e))[0];
        dir = near.clone().sub(e);
        dir.z = Math.max(dir.z, 0.05);
        dir.normalize();
        // gain : l'iris bouge peu en image, on accentue un peu le regard
        dir.x *= 1.6; dir.y *= 1.6; dir.normalize();
      }
      eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    });
  }

  setSize(w, h) {
    if (!this.renderer) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    // En format étroit on recule pour garder toute la tête.
    const narrow = this.camera.aspect < 0.75 ? 0.75 / this.camera.aspect : 1;
    const d = (9.2 * Math.min(narrow, 1.6)) / this.zoom;
    this.camera.position.set(0, -0.35, d);
    this.camera.lookAt(0, -0.55, 0);
    this.camera.updateProjectionMatrix();
  }

  render() {
    if (this.renderer) this.renderer.render(this.scene, this.camera);
  }
}

export { FACE_COUNT };
