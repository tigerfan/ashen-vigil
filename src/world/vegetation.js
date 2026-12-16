// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Overgrowth reclaimed by nature.
//  Owned by: nature.
//
//  createVegetation({ quality }) → { group, colliders, update(dt, t) }
//
//  Contents (all layer 0 → reflected in the water):
//    • 6 gnarled dead / golden trees at config.trees + 2 framing trees + far
//      background silhouettes: recursive tapered branch tubes merged into one
//      bark mesh (with root tangles), sparse autumn-gold/dark leaf-cluster cards.
//    • Ivy & creepers climbing the cathedral facade (z≈-21.8), towers, portal
//      arch, landing front, ruined arcade (x≈-26.8), right wall (x≈27.2) and
//      nave columns; hanging vine curtains; instanced alpha-tested ivy sprigs.
//    • Instanced grass tufts (blade geometry), reeds with seed heads in the
//      shallows, instanced fern fronds, merged shrub cards, water-lily pads and
//      blooms.
//    • Wind sway through a shared vertex-shader patch (uTime/uWindDir).
//
//  Placement keeps the causeway spine, stair/landing path, beacon radius 2.7,
//  statue footprints and tree trunks clear. Tree trunks expose circle colliders.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { WORLD, clamp, lerp, smoothstep, QUALITY } from '../config.js';
import { rng } from '../core/utils.js';
import {
  terrainHeight,
  fbmWorld,
  getBarkTextures,
  getLeafAtlas,
  leafCellUV,
  getIvyTexture,
  getFernTexture,
  getLilyPadTexture,
  getLilyFlowerTexture,
  shoreInfo,
} from './natureTextures.js';
import { BIG_ROCKS } from './terrain.js';

// ═════════════════════════════════════════════════════════════════════════════
//  Wind — shared uniforms + MeshStandardMaterial vertex patch
// ═════════════════════════════════════════════════════════════════════════════
const windUniforms = {
  uTime: { value: 0 },
  uWindDir: { value: new THREE.Vector2(0.82, 0.57).normalize() },
  uWindStrength: { value: 1.0 },
};

function applyWind(material, { amp = 0.15, flutter = 0.03, freq = 1.0, key = 'wind' } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindAmp = { value: amp };
    shader.uniforms.uWindFlutter = { value: flutter };
    shader.uniforms.uWindFreq = { value: freq };
    shader.vertexShader =
      /* glsl */ `
      uniform float uTime;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      uniform float uWindAmp;
      uniform float uWindFlutter;
      uniform float uWindFreq;
      attribute float aWeight;
      attribute float aPhase;
      ` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      {
        vec3 wOrigin;
        #ifdef USE_INSTANCING
          wOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          wOrigin = transformed;
        #endif
        float wPhase = aPhase + dot(wOrigin.xz, uWindDir) * 0.34;
        float wGust = 0.62 + 0.38 * sin(uTime * 0.43 + wOrigin.x * 0.11 + wOrigin.z * 0.09);
        float wSway = sin(uTime * 1.52 * uWindFreq + wPhase) * 0.66 + sin(uTime * 2.73 * uWindFreq + wPhase * 1.87 + 1.3) * 0.34;
        float wFlut = sin(uTime * 4.4 + wPhase * 3.13 + wOrigin.y * 0.7);
        float wA = aWeight * uWindStrength * wGust;
        transformed.x += (uWindDir.x * wSway * uWindAmp + wFlut * uWindFlutter) * wA;
        transformed.z += (uWindDir.y * wSway * uWindAmp + cos(uTime * 3.7 + wPhase * 2.31) * uWindFlutter) * wA;
        transformed.y += wFlut * uWindFlutter * 0.42 * wA;
      }
      `,
    );
  };
  material.customProgramCacheKey = () => `av-nature-${key}`;
  return material;
}

// ═════════════════════════════════════════════════════════════════════════════
//  Geometry builder (pos / normal / uv / color / wind weight / phase)
// ═════════════════════════════════════════════════════════════════════════════
class Builder {
  constructor() {
    this.p = []; this.n = []; this.u = []; this.c = []; this.w = []; this.ph = []; this.i = [];
  }
  vert(x, y, z, nx, ny, nz, u, v, r, g, b, weight = 0, phase = 0) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.u.push(u, v);
    this.c.push(r, g, b);
    this.w.push(weight);
    this.ph.push(phase);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aWeight', new THREE.Float32BufferAttribute(this.w, 1));
    g.setAttribute('aPhase', new THREE.Float32BufferAttribute(this.ph, 1));
    const count = this.p.length / 3;
    g.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();

/** Tapered tube along a polyline with per-ring radius & wind weight. */
function addTube(B, pts, radii, sides, colorFn, weights, opts = {}) {
  const { uTile = 1.3, vTile = 1.3, capEnd = false } = opts;
  const n = pts.length;
  if (n < 2) return;
  const tangents = [], normals = [], binormals = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    tangents.push(new THREE.Vector3().subVectors(b, a).normalize());
  }
  let up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const t = tangents[i];
    const nrm = new THREE.Vector3().crossVectors(t, up);
    if (nrm.lengthSq() < 1e-4) nrm.set(1, 0, 0);
    nrm.normalize();
    const bn = new THREE.Vector3().crossVectors(t, nrm).normalize();
    normals.push(nrm);
    binormals.push(bn);
    up = bn.clone();
  }
  let along = 0;
  const rings = [];
  let avgRadius = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], rad = radii[i];
    if (i > 0) along += pts[i].distanceTo(pts[i - 1]);
    avgRadius += rad;
    const w = Array.isArray(weights) ? weights[i] : (weights || 0);
    const ring = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = normals[i].x * ca + binormals[i].x * sa;
      const ny = normals[i].y * ca + binormals[i].y * sa;
      const nz = normals[i].z * ca + binormals[i].z * sa;
      const vx = p.x + nx * rad, vy = p.y + ny * rad, vz = p.z + nz * rad;
      const col = colorFn(vx, vy, vz, ny, i / (n - 1));
      ring.push(B.vert(vx, vy, vz, nx, ny, nz, (s / sides) * 2, along / vTile, col[0], col[1], col[2], w, 0));
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < sides; s++) {
      const s2 = (s + 1) % sides;
      B.quad(rings[i][s], rings[i][s2], rings[i + 1][s2], rings[i + 1][s]);
    }
  }
  if (capEnd) {
    const tip = pts[n - 1];
    const w = Array.isArray(weights) ? weights[n - 1] : (weights || 0);
    const col = colorFn(tip.x, tip.y, tip.z, 0.5, 1);
    const ci = B.vert(tip.x, tip.y, tip.z, tangents[n - 1].x, tangents[n - 1].y, tangents[n - 1].z, 0.5, along / vTile, col[0], col[1], col[2], w, 0);
    for (let s = 0; s < sides; s++) {
      B.tri(rings[n - 1][s], rings[n - 1][(s + 1) % sides], ci);
    }
  }
}

// ── Bark / vine colouring ─────────────────────────────────────────────────────
function treeBarkColor(vx, vy, vz, ny, t) {
  const n = fbmWorld(vx * 1.3 + 2.1, vz * 1.3 + 7.3, 2, 1211);
  let cr = 0.8 + 0.34 * n, cg = 0.77 + 0.32 * n, cb = 0.7 + 0.28 * n;
  // damp moss on upward surfaces & lower trunks
  const mossM = smoothstep(0.1, 0.82, ny) * (0.3 + 0.85 * fbmWorld(vx * 2.3 + 1, vz * 2.3 + 5, 2, 1223));
  cr = lerp(cr, 0.36 + 0.12 * n, mossM * 0.7);
  cg = lerp(cg, 0.52 + 0.14 * n, mossM * 0.7);
  cb = lerp(cb, 0.22, mossM * 0.7);
  // wet darkening near the waterline
  const wet = 1 - smoothstep(-0.02, 0.55, vy);
  cr *= 1 - wet * 0.46; cg *= 1 - wet * 0.42; cb *= 1 - wet * 0.36;
  return [cr, cg, cb];
}
function vineColor(vx, vy, vz, ny, t) {
  const n = fbmWorld(vx * 2.2 + 4.1, vy * 2.2 + vz * 1.4, 2, 1241);
  const cr = 0.52 + 0.3 * n, cg = 0.58 + 0.26 * n, cb = 0.36 + 0.16 * n;
  return [cr, cg, cb];
}

// ═════════════════════════════════════════════════════════════════════════════
//  Keep-out tables
// ═════════════════════════════════════════════════════════════════════════════
const STATUE_KEEPOUT = [
  { x: -12.6, z: -11.8, r: 3.35 },
  { x: 12.6, z: -11.8, r: 3.35 },
  { x: -20.2, z: 11.6, r: 4.55 },
  { x: 20.6, z: 16.8, r: 3.95 },
];
const BEACON_LIST = WORLD.beacons.filter((b) => b.id !== 'altar').map((b) => ({ x: b.x, z: b.z }));

// 6 trees from config + 2 golden framing trees + far background silhouettes.
const HERO_TREES = [
  ...WORLD.trees.map((t, i) => ({
    x: t.x, z: t.z, scale: t.scale, kind: t.kind, seed: 101 + i * 17, bg: false, fromConfig: true,
  })),
  { x: -19.4, z: 22.4, scale: 0.95, kind: 'gnarled', seed: 201, bg: false, extra: true },
  { x: 18.8, z: 29.6, scale: 0.9, kind: 'gnarled', seed: 211, bg: false, extra: true },
];
const BG_TREES = [
  { x: -43.5, z: 49.5, scale: 1.4, kind: 'gnarled', seed: 301, bg: true },
  { x: 42.5, z: 51.5, scale: 1.3, kind: 'dead', seed: 307, bg: true },
  { x: -44.0, z: 20.0, scale: 1.15, kind: 'dead', seed: 311, bg: true },
  { x: 45.0, z: 14.0, scale: 1.2, kind: 'gnarled', seed: 313, bg: true },
  { x: -38.0, z: -14.0, scale: 1.25, kind: 'gnarled', seed: 317, bg: true },
  { x: 39.0, z: -13.0, scale: 1.3, kind: 'dead', seed: 331, bg: true },
  { x: 28.5, z: 59.0, scale: 1.45, kind: 'dead', seed: 337, bg: true },
  { x: -40.8, z: 34.0, scale: 1.4, kind: 'gnarled', seed: 359, bg: true },
  { x: 40.4, z: 42.0, scale: 1.3, kind: 'dead', seed: 367, bg: true },
  { x: -24.5, z: 60.0, scale: 1.45, kind: 'gnarled', seed: 347, bg: true },
  { x: -35.5, z: 14.0, scale: 1.42, kind: 'gnarled', seed: 349, bg: true },
  { x: 35.2, z: 17.0, scale: 1.32, kind: 'dead', seed: 353, bg: true },
];
const ALL_TREE_KEEPOUT = [
  ...HERO_TREES.map((t) => ({ x: t.x, z: t.z, r: 0.85 * t.scale + 0.25 })),
  ...BG_TREES.map((t) => ({ x: t.x, z: t.z, r: 1.2 * t.scale })),
];

// ═════════════════════════════════════════════════════════════════════════════
//  Trees
// ═════════════════════════════════════════════════════════════════════════════
const GOLD_CELLS = [0, 1, 2, 3, 4, 5];
const GREEN_CELLS = [6, 7, 8];
const SPARSE_CELLS = [9, 10, 11];
const CRIMSON_CELLS = [12, 13];
const TWIG_CELLS = [14, 15];

function generateTree(barkB, folB, spec) {
  const r = rng(spec.seed);
  const kind = spec.kind || 'gnarled';
  const isGiant = kind === 'giant';
  const isDead = kind === 'dead';
  const bg = !!spec.bg;
  const scale = spec.scale || 1;
  const bx = spec.x, bz = spec.z;
  const baseY = terrainHeight(bx, bz);
  const H = (isGiant ? 9.6 : isDead ? 6.8 : 7.4) * scale;
  const trunkRad = (isGiant ? 1.02 : 0.68) * scale * (bg ? 0.76 : 1);
  const leanSign = Math.abs(bx) > 19 ? -Math.sign(bx) : 0;
  const leanX = (leanSign ? leanSign * (1.2 + r() * 1.0) : (r() - 0.5) * 1.2) * scale;
  const leanZ = (r() - 0.5) * 1.3 * scale;
  const crown = new THREE.Vector3(bx + leanX * 0.5, baseY + H * 0.74, bz + leanZ * 0.5);

  // ── trunk: leaning, twisted, buttressed at the waterline
  const trunkN = bg ? 5 : 8;
  const tPts = [], tR = [], tW = [];
  for (let i = 0; i <= trunkN; i++) {
    const t = i / trunkN;
    const gx = Math.sin(t * 3.5 + spec.seed * 0.7) * 0.54 * scale + Math.sin(t * 7.8 + 1.3) * 0.16 * scale;
    const gz = Math.cos(t * 3.0 + spec.seed * 0.4) * 0.48 * scale + Math.cos(t * 6.9) * 0.14 * scale;
    tPts.push(new THREE.Vector3(
      bx + leanX * t * t + gx * t,
      baseY - 0.42 + (H + 0.42) * t,
      bz + leanZ * t * t + gz * t,
    ));
    const flare = 1 + 0.52 * Math.pow(1 - t, 3);
    tR.push(trunkRad * (1 - 0.6 * t) * flare * (1 + 0.12 * Math.sin(t * 8.5 + spec.seed)) + 0.035);
    tW.push(0.02 + 0.3 * t * t);
  }
  addTube(barkB, tPts, tR, bg ? 6 : 8, treeBarkColor, tW, { vTile: 1.35 });

  // ── branches (recursive, gnarled, reaching outward)
  const tips = [];
  const mids = [];
  const maxDepth = bg ? 2 : 3;
  const sidesFor = (d) => (bg ? (d === 0 ? 4 : 3) : d === 0 ? 6 : 4);

  function grow(start, dir, len, rad, depth, baseW) {
    const segs = bg ? 3 : depth === 0 ? 5 : depth === 1 ? 4 : 3;
    const pts = [start.clone()];
    const rs = [rad];
    const ws = [baseW];
    const tipW = 0.42 + (depth / maxDepth) * 0.62;
    let p = start.clone();
    const d = dir.clone().normalize();
    let lastD = d.clone();
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      d.x += (r() - 0.5) * 0.72 + Math.sin(t * 4.6 + depth * 2.1 + spec.seed) * 0.32;
      d.z += (r() - 0.5) * 0.72 + Math.cos(t * 4.1 + depth * 1.7 + spec.seed) * 0.32;
      d.y += (r() - 0.5) * 0.26 + (depth === 0 ? 0.22 : 0.08);
      d.normalize();
      p = p.clone().addScaledVector(d, len / segs);
      pts.push(p);
      rs.push(rad * (1 - 0.76 * t) * (0.94 + 0.12 * Math.sin(t * 9 + depth)));
      ws.push(lerp(baseW, tipW, Math.pow(t, 1.6)));
      lastD = d;
    }
    addTube(barkB, pts, rs, sidesFor(depth), treeBarkColor, ws, { vTile: 1.3 });

    if (depth < maxDepth) {
      const nChild = depth === 0
        ? (bg ? 2 : 2 + (r() < 0.3 ? 1 : 0))
        : (bg ? 1 : 1 + (r() < 0.3 ? 1 : 0));
      for (let c = 0; c < nChild; c++) {
        const idx = 1 + Math.floor(r() * (segs - 1));
        const at = pts[idx];
        const outA = r() * Math.PI * 2;
        const spread = 0.55 + r() * 0.7;
        const nd = new THREE.Vector3(
          lastD.x * 0.38 + Math.cos(outA) * spread,
          Math.max(0.06, lastD.y * 0.48 + 0.38 + (r() - 0.5) * 0.32),
          lastD.z * 0.38 + Math.sin(outA) * spread,
        ).normalize();
        const clen = len * (0.68 + r() * 0.32) * (depth === 0 ? 0.9 : 0.76);
        grow(at, nd, clen, rs[idx] * 0.8, depth + 1, ws[idx]);
      }
    }
    if (depth >= 1) {
      const mi = Math.max(1, Math.round(segs * 0.55));
      mids.push({ pos: pts[mi].clone(), w: ws[mi] });
    }
    if (depth === maxDepth) {
      tips.push({ pos: p.clone(), dir: lastD.clone(), w: ws[segs] });
      // bare twigs reaching out for the gnarled silhouette
      const nTw = bg ? 0 : 1;
      for (let k = 0; k < nTw; k++) {
        const at = pts[1 + Math.floor(r() * (segs - 1))];
        const nd = new THREE.Vector3(lastD.x + (r() - 0.5) * 1.5, lastD.y + 0.2 + r() * 0.32, lastD.z + (r() - 0.5) * 1.5).normalize();
        const tw = [at.clone()];
        let tp = at.clone();
        for (let j = 0; j < 3; j++) {
          tp = tp.clone().addScaledVector(nd, 0.3 + r() * 0.24);
          tp.x += (r() - 0.5) * 0.3; tp.y += (r() - 0.5) * 0.22; tp.z += (r() - 0.5) * 0.3;
          tw.push(tp);
        }
        const w0 = ws[segs];
        addTube(barkB, tw, [0.036, 0.027, 0.018, 0.007], 4, treeBarkColor, [w0, w0, w0 * 1.08, w0 * 1.16], { vTile: 1.1 });
        tips.push({ pos: tp.clone(), dir: nd, w: w0 * 1.16 });
      }
    }
  }

  // primary limbs from the upper trunk + a twisting leader
  const nPrim = bg ? 3 : isDead ? 4 : 4 + (r() < 0.3 ? 1 : 0);
  for (let i = 0; i < nPrim; i++) {
    const ti = 0.5 + (i / nPrim) * 0.46 + (r() - 0.5) * 0.06;
    const idx = clamp(Math.round(ti * trunkN), 1, trunkN);
    const at = tPts[idx].clone();
    const az = (i / nPrim) * Math.PI * 2 + r() * 1.3 + 0.35;
    const nd = new THREE.Vector3(
      Math.cos(az) * (0.86 + r() * 0.42),
      0.5 + r() * 0.52,
      Math.sin(az) * (0.86 + r() * 0.42),
    ).normalize();
    const len = H * (0.44 + r() * 0.26) * (isDead ? 0.94 : 1);
    grow(at, nd, len, tR[idx] * (0.52 + r() * 0.18), 0, tW[idx]);
  }
  {
    const at = tPts[trunkN].clone();
    const nd = new THREE.Vector3(leanX * 0.22 + (r() - 0.5) * 0.55, 1, leanZ * 0.22 + (r() - 0.5) * 0.55).normalize();
    grow(at, nd, H * 0.32, tR[trunkN] * 1.08, 0, tW[trunkN]);
  }

  // ── roots: gnarled buttresses arching into the shallows
  if (!bg) {
    const nRoot = 5 + Math.floor(r() * 2);
    for (let i = 0; i < nRoot; i++) {
      const a = (i / nRoot) * Math.PI * 2 + r() * 0.55;
      const len = (1.7 + r() * 2.0) * scale;
      const segs = 7;
      const pts = [], rs = [], ws = [];
      const startY = baseY + 0.42 + (r() - 0.5) * 0.1;
      const arch = (0.42 + r() * 0.24) * scale;
      for (let j = 0; j <= segs; j++) {
        const t = j / segs;
        const dist = trunkRad * 0.45 + len * t;
        const sx = Math.cos(a) * dist + Math.sin(t * 4.5 + i * 1.7) * 0.38 * scale * t;
        const sz = Math.sin(a) * dist + Math.cos(t * 3.8 + i * 2.1) * 0.38 * scale * t;
        const x = bx + sx, z = bz + sz;
        const g = terrainHeight(x, z);
        let y;
        if (baseY < -0.1) {
          y = startY + Math.sin(Math.min(1, t * 1.16) * Math.PI) * arch - t * t * (0.92 + r() * 0.26);
          if (j === segs) y = Math.min(y, g + 0.05);
        } else {
          y = Math.max(g + 0.04, startY + Math.sin(t * Math.PI * 0.82) * (0.28 + r() * 0.15) - t * Math.max(0.05, startY - g + 0.06) * 0.92);
        }
        pts.push(new THREE.Vector3(x, y, z));
        rs.push(trunkRad * (0.56 - 0.46 * t) * (0.86 + 0.24 * Math.sin(t * 9 + i * 1.3)));
        ws.push(0);
      }
      addTube(barkB, pts, rs, 4, treeBarkColor, ws, { vTile: 1.2 });
    }
  }

  // ── foliage clusters: sparse, clustered at the branch tips (olive-gold / dark)
  const goldChance = isDead ? 0.32 : isGiant ? 0.95 : 0.86;
  const clusterSize = (isGiant ? 2.5 : isDead ? 1.65 : 2.1) * scale * (bg ? 1.35 : 1);
  const bgMul = bg ? 0.64 : 1.0;

  function addCluster(pos, sizeMul, kindHint, weight, emissionTint) {
    let cell, tint;
    if (kindHint === 'gold') {
      cell = GOLD_CELLS[Math.floor(r() * GOLD_CELLS.length)];
      const v = 0.72 + r() * 0.28;
      tint = [v * 1.03, v * 0.98, v * 0.86];
    } else if (kindHint === 'green') {
      cell = GREEN_CELLS[Math.floor(r() * GREEN_CELLS.length)];
      const v = 0.64 + r() * 0.24;
      tint = [v * 0.9, v * 1.0, v * 0.82];
    } else if (kindHint === 'crimson') {
      cell = CRIMSON_CELLS[Math.floor(r() * CRIMSON_CELLS.length)];
      const v = 0.66 + r() * 0.26;
      tint = [v, v * 0.93, v * 0.85];
    } else if (kindHint === 'sparse') {
      cell = SPARSE_CELLS[Math.floor(r() * SPARSE_CELLS.length)];
      const v = 0.72 + r() * 0.26;
      tint = [v * 1.0, v * 0.96, v * 0.86];
    } else {
      cell = TWIG_CELLS[Math.floor(r() * TWIG_CELLS.length)];
      const v = 0.58 + r() * 0.22;
      tint = [v, v * 0.95, v * 0.87];
    }
    const size = clusterSize * sizeMul * (0.84 + r() * 0.42) * bgMul;
    const nCards = 2;
    const baseYaw = r() * Math.PI * 2;
    const basePitch = (r() - 0.5) * 1.15;
    const off = new THREE.Vector3((r() - 0.5) * 0.7 * scale, (r() - 0.5) * 0.55 * scale, (r() - 0.5) * 0.7 * scale);
    for (let c = 0; c < nCards; c++) {
      const yaw = baseYaw + c * (Math.PI * 0.5 + (r() - 0.5) * 0.5);
      const pitch = basePitch + (r() - 0.5) * 0.4;
      const roll = (r() - 0.5) * 0.9;
      _e.set(pitch, yaw, roll, 'YXZ');
      _q.setFromEuler(_e);
      const right = _v.set(1, 0, 0).applyQuaternion(_q).clone();
      const up = _v2.set(0, 1, 0).applyQuaternion(_q).clone();
      const nrm = _v3.crossVectors(right, up).normalize();
      const out = new THREE.Vector3(pos.x - crown.x, (pos.y - crown.y) * 0.5 + 0.6, pos.z - crown.z).normalize();
      const sn = new THREE.Vector3(nrm.x * 0.55 + out.x * 0.6, nrm.y * 0.55 + out.y * 0.75, nrm.z * 0.55 + out.z * 0.6).normalize();
      const p0 = new THREE.Vector3().copy(pos).add(off);
      const cellUV = leafCellUV(cell);
      let u0 = cellUV.u0, u1 = cellUV.u1, v0 = cellUV.v0, v1 = cellUV.v1;
      if (r() < 0.5) { const t = u0; u0 = u1; u1 = t; }
      if (r() < 0.5) { const t = v0; v0 = v1; v1 = t; }
      const hx = _v.copy(right).multiplyScalar(size * 0.5);
      const hy = _v2.copy(up).multiplyScalar(size * 0.5);
      const corners = [
        [p0.x - hx.x - hy.x, p0.y - hx.y - hy.y, p0.z - hx.z - hy.z, u0, v0],
        [p0.x + hx.x - hy.x, p0.y + hx.y - hy.y, p0.z + hx.z - hy.z, u1, v0],
        [p0.x + hx.x + hy.x, p0.y + hx.y + hy.y, p0.z + hx.z + hy.z, u1, v1],
        [p0.x - hx.x + hy.x, p0.y - hx.y + hy.y, p0.z - hx.z + hy.z, u0, v1],
      ];
      const phase = r() * 6.28;
      const wgt = weight * (0.8 + r() * 0.35);
      const tr = tint[0] * emissionTint[0], tg = tint[1] * emissionTint[1], tb = tint[2] * emissionTint[2];
      const ids = corners.map((cn) => folB.vert(cn[0], cn[1], cn[2], sn.x, sn.y, sn.z, cn[3], cn[4], tr, tg, tb, wgt, phase));
      folB.quad(ids[0], ids[1], ids[2], ids[3]);
    }
  }

  const bgTint = bg ? [0.72, 0.68, 0.62] : [1, 1, 1];
  for (const tip of tips) {
    if (r() > goldChance) continue;
    let nClusters, kinds;
    if (isDead) {
      nClusters = 1 + (r() < 0.4 ? 1 : 0);
      kinds = ['twig', 'twig', 'crimson', 'sparse', 'twig'];
    } else if (isGiant) {
      nClusters = 2 + Math.floor(r() * 2);
      kinds = ['gold', 'gold', 'gold', 'green', 'sparse'];
    } else {
      nClusters = 1 + Math.floor(r() * 2);
      kinds = ['gold', 'gold', 'green', 'sparse'];
    }
    for (let c = 0; c < nClusters; c++) {
      const kh = kinds[Math.floor(r() * kinds.length)];
      addCluster(tip.pos, 0.9 + r() * 0.42, kh, tip.w, bgTint);
    }
  }
  for (const m of mids) {
    if (r() < (isDead ? 0.7 : 0.45)) continue;
    const kh = isDead ? (r() < 0.58 ? 'twig' : 'crimson') : (r() < 0.68 ? 'gold' : 'green');
    addCluster(m.pos, 0.82 + r() * 0.36, kh, m.w, bgTint);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  Ivy, creepers & hanging vines
// ═════════════════════════════════════════════════════════════════════════════
// Wall planes aligned to the real cathedral geometry (cathedral.js):
//   facade base wall & tower faces z≈-22/-21.9; portal porch rings project to
//   z≈-20.2; Gallery of Kings cornice at z≈-20.13; portal/tower buttresses at
//   z≈-20.64/-20.45 (stage 1); terrace retaining wall z≈-16; stair cheeks x≈±8.06.
const P_FACADE = { type: 'z', z: -21.86, nz: 1 };
const P_NICHE = { type: 'z', z: -21.76, nz: 1 };
const P_PORCH = { type: 'z', z: -20.16, nz: 1 };
const P_GALLERY = { type: 'z', z: -20.12, nz: 1 };
const P_GALLERY_IN = { type: 'z', z: -20.86, nz: 1 };
const P_BUTTRESS = { type: 'z', z: -20.5, nz: 1 };
const P_BUTTRESS_HI = { type: 'z', z: -20.94, nz: 1 };
const P_TERRACE = { type: 'z', z: -15.86, nz: 1 };
const P_PARAPET = { type: 'z', z: -16.18, nz: 1 };
const P_CHEEK_R = { type: 'x', x: 8.12, nx: 1 };
const P_CHEEK_L = { type: 'x', x: -8.12, nx: -1 };
const P_CHEEK_HANG_R = { type: 'x', x: 8.46, nx: 1 };
const P_CHEEK_HANG_L = { type: 'x', x: -8.46, nx: -1 };
const P_ARCADE = { type: 'x', x: -26.2, nx: 1 };
const P_RIGHTWALL = { type: 'x', x: 26.52, nx: -1 };

/** Approximate height of the outer portal arch (halfW 6.8, spring 6.5, apex 14.2). */
function outerArchY(ax) {
  const t = clamp(ax / 6.8, 0, 1);
  return 6.5 + 7.7 * Math.pow(Math.max(0, 1 - Math.pow(t, 1.9)), 0.85);
}

/** Real tower lancet / belfry / oculus openings on the facade (ax = |x|). */
function towerWindowBlocked(ax, y) {
  const dx = Math.abs(ax - 15.2);
  if (Math.abs(dx - 1.58) < 1.12 && ((y > 5.35 && y < 12.6) || (y > 16.3 && y < 26.65))) return true;
  if (Math.abs(dx - 1.6) < 0.88 && y > 31.0 && y < 36.65) return true;
  if (dx < 0.9 && (Math.abs(y - 15.35) < 0.98 || Math.abs(y - 35.2) < 0.98)) return true;
  return false;
}

const IVY_PALETTES = {
  deep: [0.34, 0.48, 0.27],
  green: [0.48, 0.67, 0.32],
  lush: [0.62, 0.83, 0.4],
  olive: [0.86, 0.8, 0.37],
  gold: [1.46, 1.06, 0.44],
  amber: [1.26, 0.82, 0.32],
};
function pickIvyColor(r, goldBias = 0) {
  const t = r();
  if (t < 0.05 + goldBias * 0.16) return [IVY_PALETTES.gold, 1.1];
  if (t < 0.13 + goldBias * 0.24) return [IVY_PALETTES.amber, 1.0];
  if (t < 0.3 + goldBias * 0.3) return [IVY_PALETTES.olive, 0.95];
  if (t < 0.55) return [IVY_PALETTES.lush, 0.95];
  if (t < 0.8) return [IVY_PALETTES.green, 0.9];
  return [IVY_PALETTES.deep, 0.85];
}

function wallPoint(plane, a, y, off) {
  if (plane.type === 'z') {
    return { x: a, y, z: plane.z + off * plane.nz, nx: 0, ny: 0.2, nz: plane.nz };
  }
  return { x: plane.x + off * plane.nx, y, z: a, nx: plane.nx, ny: 0.2, nz: 0 };
}

function generateIvy({ leaves, barkB }) {
  const r = rng(5501);

  /** Add one ivy sprig card on a wall plane (a = lateral coordinate, y = height). */
  function addLeaf(plane, a, y, off, size, tint, goldBias = 0, phase = 0) {
    const p = wallPoint(plane, a, y, off);
    const jn = 0.3;
    const n = new THREE.Vector3(p.nx + (r() - 0.5) * jn, 0.22 + (r() - 0.5) * 0.35, p.nz + (r() - 0.5) * jn).normalize();
    const upW = new THREE.Vector3(0, 1, 0);
    const t1 = new THREE.Vector3().crossVectors(upW, n).normalize();
    const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
    const ang = r() * Math.PI * 2;
    const right = new THREE.Vector3().copy(t1).multiplyScalar(Math.cos(ang)).addScaledVector(t2, Math.sin(ang));
    const up = new THREE.Vector3().copy(t1).multiplyScalar(-Math.sin(ang)).addScaledVector(t2, Math.cos(ang));
    const s = size * (0.78 + r() * 0.5);
    const m = new THREE.Matrix4().makeBasis(
      right.multiplyScalar(s), up.multiplyScalar(s), n.clone().multiplyScalar(s),
    );
    m.setPosition(p.x, p.y, p.z);
    leaves.push({
      m,
      r: tint[0] * (0.82 + r() * 0.34),
      g: tint[1] * (0.82 + r() * 0.34),
      b: tint[2] * (0.82 + r() * 0.34),
      gold: goldBias,
    });
  }

  /** Scatter a patchy mat over a rectangular wall region with optional predicate. */
  function mat(plane, x0, x1, y0, y1, attempts, densityFn, opts = {}) {
    const { sizeMin = 0.44, sizeMax = 0.68, off0 = 0.03, off1 = 0.2, spread = 0.82, gold = 0.15, max = 9999 } = opts;
    let placed = 0;
    for (let i = 0; i < attempts && placed < max; i++) {
      const x = lerp(x0, x1, r());
      const y = lerp(y0, y1, r());
      const d = densityFn(x, y);
      if (d <= 0 || r() > d) continue;
      const gb = typeof gold === 'function' ? gold(x, y) : gold;
      const n = 1 + (r() < 0.42 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        addLeaf(plane, x + (r() - 0.5) * spread, y + (r() - 0.5) * spread * 0.95, off0 + r() * (off1 - off0), sizeMin + r() * (sizeMax - sizeMin), pickIvyColor(r, gb)[0], gb);
        placed++;
      }
    }
    return placed;
  }

  /** A climbing vine stem: adds tube + leaves along a meandering path. */
  function climber(plane, pathFn, steps, opts = {}) {
    const { step = 0.34, leafProb = 0.8, spread = 0.7, sizeMin = 0.44, sizeMax = 0.68, gold = 0.18, off = 0.08, stem = true, stemR = 0.042, windW = 0.22 } = opts;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const q = pathFn(t);
      if (!q) continue;
      const p = wallPoint(plane, q.a, q.y, off + (q.off || 0) + 0.04 * Math.sin(t * 9 + (q.seed || 0)));
      pts.push(new THREE.Vector3(p.x, p.y, p.z));
      if (r() < leafProb) {
        const n = 1 + (r() < 0.35 ? 1 : 0);
        for (let k = 0; k < n; k++) {
          const gb = typeof gold === 'function' ? gold(q.a, q.y) : gold;
          addLeaf(plane, q.a + (r() - 0.5) * spread, q.y + (r() - 0.5) * spread * 0.9, off + 0.02 + r() * 0.14, sizeMin + r() * (sizeMax - sizeMin), pickIvyColor(r, gb)[0], gb);
        }
      }
    }
    if (stem && pts.length >= 2) {
      const radii = pts.map((_, i) => stemR * (1 - 0.62 * (i / (pts.length - 1))) + 0.01);
      addTube(barkB, pts, radii, 4, vineColor, new Array(pts.length).fill(windW), { vTile: 0.8 });
    }
  }

  // ══ 1. Tower faces (tower front z≈-21.9; window openings masked) ═══════════
  mat(P_FACADE, -18.68, 18.68, 2.0, 41.0, 5200, (x, y) => {
    const ax = Math.abs(x);
    if (ax < 11.72 || ax > 18.68) return 0;
    if (towerWindowBlocked(ax, y)) return 0;
    const n = fbmWorld(x * 0.32 + 1.7, y * 0.34 + 4.2, 3, 311);
    let d = smoothstep(0.36, 0.7, n) * 0.85;
    const dx = Math.abs(ax - 15.2);
    // vertical bands between the twin lancets (tower edges, central trumeau)
    let band = Math.exp(-Math.pow((dx - 2.72) / 0.46, 2)) * 0.95;
    band = Math.max(band, Math.exp(-Math.pow(dx / 0.44, 2)) * 0.9);
    band = Math.max(band, Math.exp(-Math.pow((dx - 1.58) / 1.5, 2)) * 0.28);
    d = d * 0.55 + band * 0.8;
    d += 0.5 * (1 - smoothstep(2.0, 6.2, y));
    d += 0.34 * Math.exp(-Math.pow((y - 13.4) / 1.5, 2));
    d += 0.3 * Math.exp(-Math.pow((y - 27.7) / 1.4, 2));
    d *= 1 - 0.62 * smoothstep(30, 41, y);
    return clamp(d, 0, 1) * 0.88;
  }, { sizeMin: 0.42, sizeMax: 0.68, max: 540, gold: (x, y) => clamp(smoothstep(10, 26, y) * 0.45 + smoothstep(11.5, 17, Math.abs(x)) * 0.3, 0, 0.8) });

  // Tower climbers in the safe vertical bands (edges + central trumeau)
  for (const sgn of [-1, 1]) {
    for (const [bandX, top, seed] of [[12.15, 12.2, 1], [12.35, 22.5, 2], [15.2, 13.0, 3], [15.25, 26.0, 4], [18.3, 12.4, 5], [18.2, 20.5, 6]]) {
      const cx = sgn * bandX;
      const y0 = 2.15;
      const amp = bandX === 15.2 || bandX === 15.25 ? 0.3 : 0.28;
      climber(P_FACADE, (t) => ({ a: cx + Math.sin(t * 5.2 + seed) * amp, y: y0 + (top - y0) * t, seed }), Math.round((top - y0) / 0.36), {
        step: 0.36, leafProb: 0.74, spread: 0.66, sizeMin: 0.44, sizeMax: 0.68,
        gold: clamp(smoothstep(10, 26, top) * 0.4, 0, 0.7),
      });
    }
  }

  // ══ 2. Blind-niche strip between portal porch and portal buttress ══════════
  for (const sgn of [-1, 1]) {
    mat(P_NICHE, sgn * 6.98, sgn * 8.84, 2.0, 14.2, 1400, (x, y) => {
      const ax = Math.abs(x);
      let d = 0.35 + 0.75 * smoothstep(0.38, 0.7, fbmWorld(x * 0.6 + 2.1, y * 0.55 + 1.3, 2, 333));
      d += 0.55 * (1 - smoothstep(2.0, 5.5, y));
      d += 0.35 * Math.exp(-Math.pow((y - 12.6) / 1.6, 2));
      d *= 0.55 + 0.45 * smoothstep(6.6, 8.3, ax);
      return clamp(d, 0, 1) * 0.72;
    }, { sizeMin: 0.42, sizeMax: 0.66, gold: 0.2, max: 130 });
    climber(P_NICHE, (t) => ({ a: sgn * (7.25 + 0.25 * Math.sin(t * 4 + sgn)), y: 2.1 + t * 10.6, seed: sgn }), 30, { step: 0.36, leafProb: 0.6, spread: 0.6 });
    climber(P_NICHE, (t) => ({ a: sgn * (8.55 + 0.16 * Math.sin(t * 5 + 2 + sgn)), y: 2.1 + t * 8.4, seed: 3 + sgn }), 24, { step: 0.36, leafProb: 0.55, spread: 0.55 });
  }

  // ══ 3. Portal porch: creepers garlanding the outer arch & jamb pedestals ════
  {
    // leafy garlands following the outer archivolt up to the crown
    for (const sgn of [-1, 1]) {
      for (const [t0, t1, seed] of [[0.0, 0.72, 1], [0.42, 0.97, 2]]) {
        climber(P_PORCH, (t) => {
          const tt = lerp(t0, t1, t);
          const ax = lerp(6.78, 0.4, tt);
          return { a: sgn * ax, y: outerArchY(ax) - 0.22 + Math.sin(tt * 7 + seed) * 0.12, seed: seed + sgn };
        }, Math.round((t1 - t0) * 22), {
          step: 0.3, leafProb: 0.9, spread: 0.72, sizeMin: 0.46, sizeMax: 0.72, stemR: 0.038, gold: (a, y) => clamp(smoothstep(9, 14, y) * 0.5, 0, 0.7),
        });
      }
    }
    // patchy mat along the jamb pedestals & lower arch sides
    mat(P_PORCH, -6.95, 6.95, 2.0, 11.6, 2200, (x, y) => {
      const ax = Math.abs(x);
      if (ax < 4.45 || y > outerArchY(ax) + 0.3) return 0;
      if (ax < 3.9 && y < 12.7) return 0;
      let d = 0.35 + 0.65 * smoothstep(0.38, 0.7, fbmWorld(x * 0.55 + 3.3, y * 0.5 + 2.7, 2, 351));
      d += 0.55 * (1 - smoothstep(2.0, 4.6, y));
      d *= 0.55 + 0.6 * smoothstep(5.4, 6.9, ax);
      return clamp(d, 0, 1) * 0.72;
    }, { sizeMin: 0.44, sizeMax: 0.7, gold: 0.16, max: 250 });
    // crown creepers (above y 12.9, across the arch top)
    mat(P_PORCH, -4.4, 4.4, 12.75, 14.1, 900, (x, y) => {
      const ax = Math.abs(x);
      if (y > outerArchY(ax) + 0.28 || y < outerArchY(ax) - 1.05) return 0;
      return 0.55 * (0.35 + 0.75 * smoothstep(0.36, 0.68, fbmWorld(x * 0.7 + 5, y * 0.7 + 1, 2, 367)));
    }, { sizeMin: 0.44, sizeMax: 0.68, gold: 0.24, max: 110 });
    // vines wrapping the two great jamb statues (in front of pedestals)
    for (const sgn of [-1, 1]) {
      climber(P_PORCH, (t) => ({ a: sgn * (6.42 + 0.32 * Math.sin(t * 5.5 + sgn * 2)), y: 1.98 + t * 5.4, off: 0.22 + t * 0.16, seed: sgn }), 20, {
        step: 0.28, leafProb: 0.85, spread: 0.62, sizeMin: 0.44, sizeMax: 0.68, stemR: 0.036,
      });
    }
  }

  // ══ 4. Gallery of Kings: balustrade & threaded-through arcade bays ══════════
  for (const sgn of [-1, 1]) {
    // balustrade front
    mat(P_GALLERY, sgn * 4.9, sgn * 8.86, 15.15, 16.15, 850, (x, y) => {
      const ax = Math.abs(x);
      let d = 0.3 + 0.8 * smoothstep(0.36, 0.7, fbmWorld(x * 0.75 + 4.2, y * 0.8 + 2.2, 2, 371));
      d *= 0.4 + 0.75 * smoothstep(5.0, 8.4, ax);
      return clamp(d, 0, 1) * 0.7;
    }, { sizeMin: 0.42, sizeMax: 0.64, gold: 0.25, off0: 0.02, off1: 0.18, max: 105 });
    // ivy threaded inside the gallery bays (in front of the kings)
    mat(P_GALLERY_IN, sgn * 5.1, sgn * 8.8, 16.35, 19.78, 950, (x, y) => {
      const ax = Math.abs(x);
      let d = smoothstep(0.42, 0.72, fbmWorld(x * 0.62 + 1.1, y * 0.7 + 3.7, 2, 383));
      d *= 0.35 + 0.8 * smoothstep(5.4, 8.6, ax);
      return clamp(d, 0, 1) * 0.62;
    }, { sizeMin: 0.4, sizeMax: 0.62, gold: 0.2, off0: 0.02, off1: 0.14, max: 105 });
  }

  // ══ 5. Portal & tower corner buttresses (stage 1 & 2) ═══════════════════════
  for (const sgn of [-1, 1]) {
    mat(P_BUTTRESS, sgn * 8.98, sgn * 11.56, 2.0, 14.42, 1700, (x, y) => {
      const ax = Math.abs(x);
      // main masses: portal buttress 8.85..10.55, tower corner 10.28..11.62
      let d = 0.35 + 0.72 * smoothstep(0.36, 0.7, fbmWorld(x * 0.55 + 2.2, y * 0.48 + 5.1, 2, 397));
      d += 0.55 * (1 - smoothstep(2.0, 5.2, y));
      d += 0.3 * Math.exp(-Math.pow((y - 13.4) / 1.5, 2));
      if (ax > 10.55 && ax < 11.6) d *= 1.05;
      return clamp(d, 0, 1) * 0.74;
    }, { sizeMin: 0.42, sizeMax: 0.66, gold: 0.18, max: 145 });
    mat(P_BUTTRESS, sgn * 18.86, sgn * 19.98, 2.0, 14.42, 700, (x, y) => {
      let d = 0.35 + 0.72 * smoothstep(0.36, 0.7, fbmWorld(x * 0.6 + 6.2, y * 0.48 + 1.1, 2, 409));
      d += 0.55 * (1 - smoothstep(2.0, 5.2, y));
      return clamp(d, 0, 1) * 0.74;
    }, { sizeMin: 0.42, sizeMax: 0.66, gold: 0.2, max: 70 });
    // stage 2 (set back 0.4m)
    mat(P_BUTTRESS_HI, sgn * 8.98, sgn * 11.5, 15.05, 27.9, 1200, (x, y) => {
      let d = smoothstep(0.42, 0.72, fbmWorld(x * 0.6 + 3.7, y * 0.5 + 2.3, 2, 421));
      d *= 0.55 + 0.6 * smoothstep(15.0, 22.0, y);
      return clamp(d, 0, 1) * 0.62;
    }, { sizeMin: 0.42, sizeMax: 0.64, gold: 0.22, max: 95 });
    mat(P_BUTTRESS_HI, sgn * 18.86, sgn * 19.98, 15.05, 27.9, 500, (x, y) => {
      let d = smoothstep(0.42, 0.72, fbmWorld(x * 0.62 + 5.7, y * 0.5 + 4.3, 2, 431));
      return clamp(d, 0, 1) * 0.6;
    }, { sizeMin: 0.42, sizeMax: 0.64, gold: 0.22, max: 40 });
  }
  // stage 1 buttress climbers
  for (const sgn of [-1, 1]) {
    for (const [bx, top, seed] of [[9.7, 13.0, 1], [10.95, 12.4, 2], [19.45, 11.8, 3]]) {
      climber(P_BUTTRESS, (t) => ({ a: sgn * (bx + 0.28 * Math.sin(t * 5 + seed * 2 + sgn)), y: 2.1 + t * (top - 2.1), seed }), Math.round((top - 2.1) / 0.34), {
        step: 0.34, leafProb: 0.72, spread: 0.66, sizeMin: 0.42, sizeMax: 0.66,
      });
    }
    for (const [bx, top, seed] of [[9.7, 26.4, 4], [10.95, 25.6, 5]]) {
      climber(P_BUTTRESS_HI, (t) => ({ a: sgn * (bx + 0.26 * Math.sin(t * 5 + seed + sgn)), y: 15.2 + t * (top - 15.2), seed }), Math.round((top - 15.2) / 0.4), {
        step: 0.4, leafProb: 0.58, spread: 0.58, sizeMin: 0.42, sizeMax: 0.64, gold: 0.24,
      });
    }
    // stage 3 upper buttress: thin climbing strands toward the pinnacles
    for (const [bx, y0, y1, seed] of [[9.7, 29.0, 39.8, 6], [10.95, 29.4, 41.0, 7], [19.45, 29.2, 40.4, 8]]) {
      const plane = { type: 'z', z: -21.14, nz: 1 };
      climber(plane, (t) => ({ a: sgn * (bx + 0.2 * Math.sin(t * 4 + seed + sgn)), y: y0 + t * (y1 - y0), seed }), Math.round((y1 - y0) / 0.46), {
        step: 0.46, leafProb: 0.5, spread: 0.5, sizeMin: 0.42, sizeMax: 0.62, stem: false, gold: 0.3,
      });
    }
  }

  // ══ 6. Terrace front retaining wall (z≈-16, |x| 8.2..20.6) ═════════════════
  for (const sgn of [-1, 1]) {
    mat(P_TERRACE, sgn * 8.6, sgn * 20.2, 0.3, 2.72, 1700, (x, y) => {
      const ax = Math.abs(x);
      let d = 0.32 + 0.75 * smoothstep(0.38, 0.7, fbmWorld(x * 0.5 + 1.9, y * 0.7 + 6.1, 2, 443));
      d += 0.55 * (1 - smoothstep(0.3, 1.2, y));
      d += 0.35 * smoothstep(17.6, 20.0, ax);
      return clamp(d, 0, 1) * 0.72;
    }, { sizeMin: 0.42, sizeMax: 0.68, gold: 0.18, max: 145 });
    for (const [bx, top, seed] of [[9.3, 2.5, 1], [11.6, 2.4, 2], [14.6, 2.3, 3], [17.6, 2.5, 4], [19.7, 2.2, 5]]) {
      climber(P_TERRACE, (t) => ({ a: sgn * (bx + 0.3 * Math.sin(t * 6 + seed + sgn)), y: 0.32 + t * (top - 0.32), seed }), Math.round((top - 0.32) / 0.34), {
        step: 0.34, leafProb: 0.72, spread: 0.62, sizeMin: 0.42, sizeMax: 0.66,
      });
    }
  }

  // ══ 7. Stair cheek outer faces (x ≈ ±8.06, z -16..-6) ═══════════════════════
  const cheekTop = (z) => {
    if (z <= -16) return 2.74;
    if (z >= -9) return lerp(2.74, 1.32, clamp((z + 16) / 7, 0, 1));
    return lerp(1.32, 1.0, clamp((z + 9) / 2.95, 0, 1));
  };
  for (const sgn of [-1, 1]) {
    const plane = sgn > 0 ? P_CHEEK_R : P_CHEEK_L;
    mat(plane, -15.5, -6.7, 0.3, 2.5, 1100, (z, y) => {
      if (y > cheekTop(z) - 0.24) return 0;
      let d = 0.35 + 0.72 * smoothstep(0.36, 0.7, fbmWorld(z * 0.62 + 5.1, y * 0.7 + 2.4, 2, 457));
      d += 0.5 * (1 - smoothstep(0.3, 1.1, y));
      d *= 0.5 + 0.65 * smoothstep(-7.6, -13.8, z); // denser toward the landing end
      return clamp(d, 0, 1) * 0.66;
    }, { sizeMin: 0.42, sizeMax: 0.64, gold: 0.16, max: 95 });
    for (const [z0, z1, seed] of [[-15.2, -8.2, 1], [-13.4, -9.4, 2]]) {
      climber(plane, (t) => {
        const z = lerp(z0, z1, t);
        return { a: z + 0.22 * Math.sin(t * 5 + seed), y: 0.35 + t * (cheekTop(z) - 0.55) * 0.92, seed };
      }, 22, { step: 0.32, leafProb: 0.72, spread: 0.58, sizeMin: 0.42, sizeMax: 0.64 });
    }
  }

  // ══ 8. Nave columns (glimpsed through the portal) ═══════════════════════════
  for (const cx of [-7.2, 7.2]) {
    for (const cz of [-29.0, -36.5]) {
      const count = 32;
      for (let i = 0; i < count; i++) {
        const ang = r() * Math.PI * 2;
        const y = 2.1 + r() * 4.0;
        const rad = 0.66 + r() * 0.14;
        const x = cx + Math.cos(ang) * rad, z = cz + Math.sin(ang) * rad;
        const n = new THREE.Vector3(Math.cos(ang), 0.25, Math.sin(ang)).normalize();
        const t1 = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
        const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
        const a = r() * Math.PI * 2;
        const right = new THREE.Vector3().copy(t1).multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a));
        const up = new THREE.Vector3().copy(t1).multiplyScalar(-Math.sin(a)).addScaledVector(t2, Math.cos(a));
        const s = 0.4 + r() * 0.16;
        const m = new THREE.Matrix4().makeBasis(right.multiplyScalar(s), up.multiplyScalar(s), n.clone().multiplyScalar(s));
        m.setPosition(x, y, z);
        const tint = pickIvyColor(r, 0.1)[0];
        leaves.push({ m, r: tint[0] * (0.8 + r() * 0.3), g: tint[1] * (0.8 + r() * 0.3), b: tint[2] * (0.8 + r() * 0.3), gold: 0.1 });
      }
    }
  }

  // ══ 9. Ruined arcade (x ≈ -26.8, z 0..27, h 8.5) ════════════════════════════
  {
    const stripCenters = [0.7, 5.2, 9.7, 14.2, 18.7, 23.2, 26.4];
    const stripDensity = (z) => {
      let s = 0;
      for (const c of stripCenters) s = Math.max(s, Math.exp(-Math.pow((z - c) / 0.95, 2)));
      return s;
    };
    mat(P_ARCADE, 0.2, 26.9, 0.25, 8.35, 1900, (z, y) => {
      let d = 0.82 * (1 - smoothstep(1.6, 2.8, y));
      d += 0.72 * smoothstep(5.6, 6.8, y);
      d += 0.62 * stripDensity(z) * (0.5 + 0.5 * smoothstep(0.3, 1.2, y));
      d *= 0.55 + 0.65 * fbmWorld(z * 0.42 + 2.2, y * 0.42 + 1.1, 2, 921);
      return clamp(d, 0, 1) * 0.72;
    }, { sizeMin: 0.44, sizeMax: 0.7, max: 320, gold: (z, y) => clamp(smoothstep(4.5, 8, y) * 0.4, 0, 0.7) });
    for (const z0 of stripCenters) {
      const top = 6.2 + r() * 1.8;
      climber(P_ARCADE, (t) => ({ a: z0 + 0.32 * Math.sin(t * 4.5 + z0), y: 0.32 + t * (top - 0.32), seed: z0 }), Math.round((top - 0.32) / 0.38), {
        step: 0.38, leafProb: 0.6, spread: 0.62, sizeMin: 0.44, sizeMax: 0.68, gold: 0.15,
      });
    }
  }

  // ══ 10. Broken right wall (x ≈ 27.2, z -4..19, h 7) ═════════════════════════
  {
    const stripCenters = [-3.1, 1.3, 5.8, 10.3, 14.8, 18.2];
    const stripDensity = (z) => {
      let s = 0;
      for (const c of stripCenters) s = Math.max(s, Math.exp(-Math.pow((z - c) / 0.9, 2)));
      return s;
    };
    mat(P_RIGHTWALL, -3.8, 18.9, 0.25, 6.55, 1400, (z, y) => {
      let d = 0.82 * (1 - smoothstep(1.5, 2.6, y));
      d += 0.72 * smoothstep(4.7, 5.8, y);
      d += 0.6 * stripDensity(z) * (0.5 + 0.5 * smoothstep(0.3, 1.2, y));
      d *= 0.55 + 0.65 * fbmWorld(z * 0.45 + 5.2, y * 0.45 + 3.1, 2, 933);
      return clamp(d, 0, 1) * 0.72;
    }, { sizeMin: 0.44, sizeMax: 0.68, max: 210, gold: (z, y) => clamp(smoothstep(4.0, 7, y) * 0.35, 0, 0.6) });
    for (const z0 of stripCenters) {
      const top = 5.0 + r() * 1.5;
      climber(P_RIGHTWALL, (t) => ({ a: z0 + 0.3 * Math.sin(t * 4.2 + z0), y: 0.32 + t * (top - 0.32), seed: z0 }), Math.round((top - 0.32) / 0.38), {
        step: 0.38, leafProb: 0.58, spread: 0.62, sizeMin: 0.44, sizeMax: 0.66, gold: 0.15,
      });
    }
  }

  // ══ 11. Hanging vine curtains ═══════════════════════════════════════════════
  const HANG = [
    // portal porch arch sides (never across the opening centre)
    { plane: P_PORCH, a: -4.9, y: 10.35, len: 2.8, n: 3 },
    { plane: P_PORCH, a: 4.95, y: 10.2, len: 2.5, n: 3 },
    { plane: P_PORCH, a: -5.65, y: 9.0, len: 2.2, n: 2 },
    { plane: P_PORCH, a: 5.7, y: 8.9, len: 2.8, n: 3 },
    // gallery cornice curtains (hang freely in front of the portal wall)
    { plane: P_GALLERY, a: -8.45, y: 14.95, len: 3.4, n: 4 },
    { plane: P_GALLERY, a: -7.1, y: 14.95, len: 2.7, n: 3 },
    { plane: P_GALLERY, a: 6.95, y: 14.95, len: 2.9, n: 3 },
    { plane: P_GALLERY, a: 8.45, y: 14.95, len: 3.5, n: 4 },
    // tower string courses (y 14.74 & 28.52)
    { plane: P_FACADE, a: -12.2, y: 14.62, len: 3.2, n: 3 },
    { plane: P_FACADE, a: -17.9, y: 14.62, len: 3.6, n: 3 },
    { plane: P_FACADE, a: 12.2, y: 14.62, len: 3.0, n: 3 },
    { plane: P_FACADE, a: 17.85, y: 14.62, len: 3.6, n: 3 },
    { plane: P_FACADE, a: -15.3, y: 28.4, len: 3.0, n: 3 },
    { plane: P_FACADE, a: 15.25, y: 28.4, len: 2.8, n: 3 },
    // buttress shoulders
    { plane: P_BUTTRESS, a: -9.7, y: 14.52, len: 2.3, n: 2 },
    { plane: P_BUTTRESS, a: 9.7, y: 14.52, len: 2.5, n: 2 },
    { plane: P_BUTTRESS, a: 19.45, y: 14.38, len: 2.7, n: 2 },
    { plane: P_BUTTRESS_HI, a: -9.7, y: 28.35, len: 2.7, n: 2 },
    { plane: P_BUTTRESS_HI, a: 9.7, y: 28.35, len: 2.9, n: 2 },
    { plane: P_BUTTRESS_HI, a: -10.95, y: 28.2, len: 2.3, n: 2 },
    // terrace parapet (z≈-16.2)
    { plane: P_PARAPET, a: 10.4, y: 2.88, len: 2.0, n: 3 },
    { plane: P_PARAPET, a: 13.2, y: 2.88, len: 2.4, n: 3 },
    { plane: P_PARAPET, a: 19.3, y: 2.88, len: 2.2, n: 3 },
    { plane: P_PARAPET, a: -10.6, y: 2.88, len: 2.1, n: 3 },
    { plane: P_PARAPET, a: -13.4, y: 2.88, len: 2.4, n: 3 },
    { plane: P_PARAPET, a: -19.2, y: 2.88, len: 2.3, n: 3 },
    // stair cheek coping
    { plane: P_CHEEK_HANG_R, a: -14.5, y: 2.62, len: 1.7, n: 2 },
    { plane: P_CHEEK_HANG_R, a: -11.8, y: 2.05, len: 1.4, n: 2 },
    { plane: P_CHEEK_HANG_L, a: -13.8, y: 2.45, len: 1.6, n: 2 },
    // arcade top
    { plane: P_ARCADE, a: 4.4, y: 8.15, len: 3.4, n: 3 },
    { plane: P_ARCADE, a: 13.6, y: 8.2, len: 4.0, n: 4 },
    { plane: P_ARCADE, a: 22.6, y: 8.05, len: 3.0, n: 3 },
    { plane: P_ARCADE, a: 18.2, y: 7.8, len: 2.7, n: 2 },
    // right wall top
    { plane: P_RIGHTWALL, a: -2.6, y: 6.7, len: 2.8, n: 3 },
    { plane: P_RIGHTWALL, a: 5.0, y: 6.85, len: 3.4, n: 3 },
    { plane: P_RIGHTWALL, a: 12.6, y: 6.55, len: 2.6, n: 3 },
  ];
  for (const h of HANG) {
    for (let s = 0; s < h.n; s++) {
      const a0 = h.a + (r() - 0.5) * 1.0;
      const len = h.len * (0.68 + r() * 0.56);
      const sway = 0.1 + r() * 0.16;
      const ph = r() * 6.28;
      const off0 = 0.1 + r() * 0.14;
      const steps = Math.max(4, Math.round(len / 0.26));
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const a = a0 + Math.sin(t * 3.4 + ph) * sway + Math.sin(t * 6.1 + ph * 2) * sway * 0.35;
        const y = h.y - len * t;
        const off = off0 + Math.sin(t * Math.PI) * 0.16 + t * 0.12;
        const p = wallPoint(h.plane, a, y, off);
        pts.push(new THREE.Vector3(p.x, p.y, p.z));
        const nL = 1 + (r() < 0.26 ? 1 : 0);
        for (let k = 0; k < nL; k++) {
          addLeaf(h.plane, a + (r() - 0.5) * 0.58, y + (r() - 0.5) * 0.46, off + 0.02 + r() * 0.1, 0.44 + r() * 0.22, pickIvyColor(r, 0.24)[0], 0.24);
        }
      }
      const radii = pts.map((_, i) => 0.036 * (1 - 0.7 * (i / steps)) + 0.008);
      const ws = pts.map((_, i) => 0.18 + 1.0 * Math.pow(i / steps, 1.3));
      addTube(barkB, pts, radii, 4, vineColor, ws, { vTile: 0.7 });
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  Ground vegetation placement
// ═════════════════════════════════════════════════════════════════════════════
function baseBlocked(x, z, { causeway = 3.05, stairs = 8.55, beacon = 2.75, statue = 0.2, tree = 0.75, rocks = true } = {}) {
  if (Math.abs(x) < causeway && z > -6.6 && z < 40.8) return true;
  if (Math.abs(x) < stairs && z > -22.6 && z < -5.8) return true;
  if (Math.abs(x) < 13.0 && z < -22.0) return true;
  if (Math.abs(x) > 37.0 || z > 53.0 || z < -7.2) return true;
  for (const b of BEACON_LIST) if (Math.hypot(x - b.x, z - b.z) < beacon) return true;
  for (const s of STATUE_KEEPOUT) if (Math.hypot(x - s.x, z - s.z) < s.r + statue) return true;
  if (rocks) for (const b of BIG_ROCKS) if (Math.hypot(x - b.x, z - b.z) < b.r * 0.88) return true;
  for (const t of ALL_TREE_KEEPOUT) if (Math.hypot(x - t.x, z - t.z) < t.r + tree) return true;
  // keep the graveyard interior & ruin bases from being swallowed
  if (x > 17.6 && x < 26.4 && z > -4.4 && z < 11.8) return true;
  return false;
}

function pickGrassColor(r, lush = 0.5, dry = 0.5) {
  // multiplier for the baked vertex gradient: damp greens → olive → dry gold
  const green = [0.58 + r() * 0.36, 0.78 + r() * 0.3, 0.42 + r() * 0.24];
  const gold = [1.0 + r() * 0.22, 0.86 + r() * 0.18, 0.5 + r() * 0.16];
  const t = clamp(dry * 0.86 + (1 - lush) * 0.22 - 0.12 + (r() - 0.5) * 0.35, 0, 1);
  return [lerp(green[0], gold[0], t), lerp(green[1], gold[1], t), lerp(green[2], gold[2], t)];
}

function generateGroundPlants({ grassList, reedList, fernList, lilyPads, lilyFlowers, maxGrass }) {
  const r = rng(8801);

  // ── Grass tufts on banks, shores & causeway margins ────────────────────────
  const addGrass = (x, z, scale = 1, lush = 0.55, dry = 0.35, yOff = 0) => {
    if (grassList.length >= maxGrass) return;
    if (Math.abs(x) > 46 || z > 62 || z < -24) return;
    const h = terrainHeight(x, z);
    if (h < -0.34) return;
    const col = pickGrassColor(r, lush, dry);
    grassList.push({
      x, y: Math.max(h, -0.32) - 0.02 + yOff, z,
      rotY: r() * Math.PI * 2,
      tiltX: (r() - 0.5) * 0.2, tiltZ: (r() - 0.5) * 0.2,
      scale: scale * (0.8 + r() * 1.05),
      scaleY: 0.7 + r() * 0.72,
      r: col[0], g: col[1], b: col[2],
    });
  };

  // 1) back bank (behind the start; visible when looking back and from above)
  for (let i = 0; i < 3600; i++) {
    const x = -32 + r() * 64;
    const z = 44.5 + r() * 14.5;
    if (Math.abs(x) < 3.3 && z < 41.4) continue;
    if (baseBlocked(x, z, { causeway: 3.12, tree: 0.7, beacon: 2.8, statue: 0.25 })) continue;
    const h = terrainHeight(x, z);
    if (h < -0.2) continue;
    const n = fbmWorld(x * 0.28 + 3, z * 0.28 + 1, 2, 1401);
    const density = 0.38 + 0.9 * n;
    if (r() > density * (0.72 + 0.45 * smoothstep(56, 46, z))) continue;
    const dry = clamp(smoothstep(0.35, 1.5, h) * 0.55 + r() * 0.35, 0, 1);
    addGrass(x, z, 1.1 + r() * 0.75, 0.7, dry);
  }
  // 2) side banks (left & right)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3400; i++) {
      const x = side * (28.9 + r() * 14.5);
      const z = -12 + r() * 62;
      if (baseBlocked(x, z, { causeway: 3.12, tree: 0.7, beacon: 2.8, statue: 0.25 })) continue;
      const h = terrainHeight(x, z);
      if (h < -0.2) continue;
      let dens = 0.42 + 0.9 * fbmWorld(x * 0.29 + 7, z * 0.29 + 5, 2, 1411);
      if (side < 0 && z > -0.5 && z < 27.5 && x > -29.0 && x < -25.2) dens *= 0.55;
      if (side > 0 && z > -4.5 && z < 19.5 && x > 26.0 && x < 29.0) dens *= 0.55;
      if (r() > dens * 0.78) continue;
      const dry = clamp(smoothstep(0.5, 2.0, h) * 0.55 + r() * 0.32, 0, 1);
      addGrass(x, z, 1.12 + r() * 0.85, 0.66, dry);
    }
  }
  // 3) front apron / shore flanking the stair & guardian statues
  for (let i = 0; i < 2400; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (8.8 + r() * 19.5);
    const z = -21.4 + r() * 15.4;
    if (baseBlocked(x, z, { stairs: 8.55, tree: 0.7, beacon: 2.8, statue: 0.3 })) continue;
    const h = terrainHeight(x, z);
    if (h < -0.2) continue;
    if (r() > (0.42 + 0.85 * fbmWorld(x * 0.38 + 2, z * 0.38 + 7, 2, 1423)) * 0.9) continue;
    const dry = clamp(smoothstep(0.15, 1.0, h) * 0.45 + r() * 0.35, 0, 1);
    addGrass(x, z, 1.05 + r() * 0.72, 0.76, dry);
  }
  // 4) causeway edge crack tufts + low sedge along the waterline (never on the walk spine)
  for (let i = 0; i < 280; i++) {
    const z = -5.7 + r() * 46.0;
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (2.36 + r() * 0.72);
    if (r() > 0.66) continue;
    addGrass(x, z, 0.4 + r() * 0.28, 0.8, 0.28);
  }
  for (let i = 0; i < 560; i++) {
    const z = 26.5 + r() * 15.2; // foreground shallow margins beside the start
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (3.15 + r() * 2.4);
    if (r() > 0.55) continue;
    if (baseBlocked(x, z, { causeway: 3.1, tree: 0.6, statue: 0.15 })) continue;
    addGrass(x, z, 0.62 + r() * 0.36, 0.86, 0.22);
  }
  for (let i = 0; i < 360; i++) {
    const z = -5.5 + r() * 32.0;
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (3.1 + r() * 2.0);
    if (r() > 0.5) continue;
    if (baseBlocked(x, z, { causeway: 3.08, tree: 0.6, statue: 0.15 })) continue;
    addGrass(x, z, 0.58 + r() * 0.34, 0.82, 0.24);
  }
  // 5) around hero trees, framing trees & rocks
  for (const t of HERO_TREES) {
    for (let i = 0; i < 16; i++) {
      const a = r() * Math.PI * 2, d = 1.0 + r() * 2.1;
      const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
      if (baseBlocked(x, z, { causeway: 3.1, tree: 0.55, statue: 0.2 })) continue;
      addGrass(x, z, 0.85 + r() * 0.55, 0.62, 0.42);
    }
  }
  for (const b of BIG_ROCKS) {
    for (let i = 0; i < 10; i++) {
      const a = r() * Math.PI * 2, d = b.r * (1.02 + r() * 0.85);
      const x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d;
      if (baseBlocked(x, z, { causeway: 3.1, tree: 0.65, statue: 0.2 })) continue;
      addGrass(x, z, 0.8 + r() * 0.5, 0.66, 0.4);
    }
  }
  // 5b) lush tussock clumps along the visible bank waterlines & terrace foot
  for (const [cx, cz, rad, cnt, sc] of [
    [-31.2, 20.0, 2.4, 22, 1.35], [-31.6, 13.5, 2.2, 18, 1.3], [-31.0, 28.0, 2.4, 20, 1.3], [-30.6, 37.5, 2.2, 18, 1.25],
    [30.8, 24.0, 2.4, 20, 1.35], [31.2, 15.0, 2.2, 18, 1.3], [30.6, 33.0, 2.2, 18, 1.25], [31.0, 8.0, 2.2, 16, 1.25],
    [31.4, 40.0, 2.2, 16, 1.25], [-31.4, 46.0, 2.2, 16, 1.2],
    [10.4, -8.2, 1.5, 12, 1.15], [-10.4, -8.2, 1.5, 12, 1.15], [14.6, -8.7, 1.6, 12, 1.15], [-14.6, -8.7, 1.6, 12, 1.15],
    [18.6, -9.0, 1.6, 12, 1.15], [-18.6, -9.0, 1.6, 12, 1.15], [22.4, -8.8, 1.6, 10, 1.1], [-22.4, -8.8, 1.6, 10, 1.1],
  ]) {
    for (let k = 0; k < cnt; k++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (baseBlocked(x, z, { causeway: 3.1, tree: 0.6, statue: 0.15 })) continue;
      addGrass(x, z, sc * (0.8 + r() * 0.6), 0.72, 0.2 + r() * 0.2);
    }
  }
  // 6) marsh grass fringes around the drowned graveyard & side shallows
  for (let i = 0; i < 260; i++) {
    const x = 13.5 + r() * 14.5;
    const z = -4.5 + r() * 18.5;
    if (x > 17.6 && x < 26.4 && z > -4.4 && z < 11.8) continue;
    if (baseBlocked(x, z, { tree: 0.65, statue: 0.2 })) continue;
    const h = terrainHeight(x, z);
    if (h > -0.05) continue;
    if (r() > 0.5) continue;
    addGrass(x, z, 0.7 + r() * 0.55, 0.8, 0.22);
  }

  // ── Reeds & rushes in the shallows ─────────────────────────────────────────
  const addReed = (x, z, scale = 1, tall = 1) => {
    // keep the start-view corridor & the immediate foreground clean
    if (Math.abs(x) > 36.5 || z > 46.2 || z < -7.4) return;
    if (z > 36.5 && Math.abs(x) < 6.2) return;
    if (z > 31.0 && Math.abs(x) < 5.2) return;
    if (baseBlocked(x, z, { causeway: 3.08, stairs: 8.6, tree: 0.62, statue: 0.15, beacon: 2.75 })) return;
    const h = terrainHeight(x, z);
    if (h > 0.42) return;
    const zLimit = z > 35 ? 0.72 : z > 30 ? 0.88 : 1.0;
    const dry = clamp((h + 0.45) / 0.9, 0, 1);
    const col = pickGrassColor(r, 0.32, 0.36 + dry * 0.26);
    reedList.push({
      x, y: Math.max(h, -0.36) - 0.02, z,
      rotY: r() * Math.PI * 2,
      tiltX: (r() - 0.5) * 0.15, tiltZ: (r() - 0.5) * 0.15,
      scale: scale * (0.82 + r() * 0.46),
      scaleY: (0.7 + r() * 0.56) * tall * zLimit,
      r: col[0], g: col[1], b: col[2],
    });
  };

  // cluster centres: [x, z, radius, count, tall]
  const reedClusters = [];
  // causeway flanking clumps: low framing near the start, taller mid-court
  const flank = [
    [-6.6, 36.6, 1.1, 9, 0.85], [6.8, 36.0, 1.1, 9, 0.85],
    [-7.4, 38.9, 1.3, 11, 0.95], [7.8, 38.3, 1.3, 11, 0.95],
    [-8.2, 35.2, 1.2, 9, 0.95], [8.6, 34.2, 1.2, 9, 0.95],
    [-6.0, 32.2, 1.2, 8, 0.95], [6.4, 31.2, 1.2, 8, 0.95],
    [-4.7, 29.8, 1.15, 8, 0.9], [5.1, 28.4, 1.15, 8, 0.9],
    [-5.8, 22.4, 1.25, 8, 0.88], [5.3, 20.6, 1.2, 8, 0.88],
    [-4.6, 14.4, 1.15, 7, 0.86], [4.8, 12.8, 1.2, 8, 0.86],
    [-5.7, 7.2, 1.2, 8, 0.84], [5.6, 5.8, 1.2, 7, 0.84],
    [-4.9, 0.8, 1.15, 7, 0.82], [4.7, -0.8, 1.15, 7, 0.82],
    [-5.1, -4.2, 1.2, 8, 0.82], [5.3, -4.6, 1.2, 8, 0.82],
  ];
  for (const f of flank) reedClusters.push(f);
  // back waterline
  for (const c of [[-11.2, 44.6], [11.8, 45.0], [-17.2, 44.0], [18.2, 44.4], [-23.0, 43.6], [24.0, 43.8], [-28.0, 45.4], [28.4, 45.2]]) {
    reedClusters.push([c[0], c[1], 1.9, 11, 1.0]);
  }
  // side bank waterline
  for (const z of [36.5, 31.0, 25.5, 20.0, 14.5, 9.0, 3.5, -1.5]) {
    reedClusters.push([-28.4 - r() * 1.6, z + (r() - 0.5) * 2.2, 1.9, 9, 0.98]);
    reedClusters.push([28.6 + r() * 1.6, z + 2.0 + (r() - 0.5) * 2.2, 1.9, 9, 0.98]);
  }
  // terrace foot & stair flanks
  for (const c of [[10.3, -8.5], [-10.3, -8.5], [12.8, -8.9], [-12.8, -8.9], [15.6, -9.0], [-15.6, -9.0], [18.6, -9.1], [-18.6, -9.1], [21.6, -8.9], [-21.6, -8.9]]) {
    reedClusters.push([c[0], c[1], 1.6, 8, 0.95]);
  }
  // around statue plinths
  for (const c of [[-20.2, 11.6, 5.2], [20.6, 16.8, 4.6]]) {
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + r() * 0.7;
      reedClusters.push([c[0] + Math.cos(a) * c[2], c[1] + Math.sin(a) * c[2], 1.5, 7, 0.92]);
    }
  }
  // around hero rocks & in-water trees
  for (const b of BIG_ROCKS) {
    if (b.z < -6 || b.z > 43) continue;
    for (let k = 0; k < 2; k++) {
      const a = r() * Math.PI * 2;
      reedClusters.push([b.x + Math.cos(a) * (b.r + 1.15), b.z + Math.sin(a) * (b.r + 1.15), 0.95, 5, 0.86]);
    }
  }
  for (const t of HERO_TREES) {
    if (terrainHeight(t.x, t.z) > 0.2) continue;
    for (let k = 0; k < 2; k++) {
      const a = r() * Math.PI * 2;
      reedClusters.push([t.x + Math.cos(a) * 1.9, t.z + Math.sin(a) * 1.9, 1.0, 5, 0.86]);
    }
  }
  // front shore
  for (const c of [[10.6, -7.6], [14.8, -8.0], [18.8, -8.2], [22.6, -7.8], [-10.6, -7.6], [-14.8, -8.0], [-18.8, -8.2], [-22.6, -7.8], [9.6, -7.0], [-9.6, -7.0]]) {
    reedClusters.push([c[0], c[1], 1.6, 8, 0.92]);
  }
  // beacon fringes (just outside the 2.75 m keep-out)
  for (const b of BEACON_LIST) {
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + r() * 0.5;
      reedClusters.push([b.x + Math.cos(a) * 3.35, b.z + Math.sin(a) * 3.35, 0.65, 3, 0.8]);
    }
  }
  for (const c of reedClusters) {
    const [cx, cz, rad, count, tall] = c;
    for (let k = 0; k < count; k++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad;
      addReed(cx + Math.cos(a) * d, cz + Math.sin(a) * d, 0.86 + r() * 0.38, tall);
    }
  }

  // ── Ferns on banks, around roots, ruins & the apron ────────────────────────
  const fernSpots = [];
  const tryFern = (x, z, scale) => {
    if (baseBlocked(x, z, { causeway: 3.2, stairs: 8.9, tree: 0.8, beacon: 2.9, statue: 0.35 })) return;
    const h = terrainHeight(x, z);
    if (h < -0.12 || h > 4.2) return;
    fernSpots.push({ x, z, y: h, scale });
  };
  for (let i = 0; i < 70; i++) {
    const x = -30 + r() * 60, z = 45.8 + r() * 10.5;
    if (r() > 0.4 + 0.4 * fbmWorld(x * 0.3 + 4, z * 0.3, 2, 1511)) continue;
    tryFern(x, z, 0.8 + r() * 0.7);
  }
  for (let i = 0; i < 110; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (29.4 + r() * 11.0), z = -6 + r() * 52;
    if (r() > 0.38 + 0.45 * fbmWorld(x * 0.33 + 1, z * 0.33 + 8, 2, 1523)) continue;
    tryFern(x, z, 0.85 + r() * 0.75);
  }
  for (let i = 0; i < 100; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (9.6 + r() * 17), z = -20.5 + r() * 13.5;
    if (r() > 0.42 + 0.4 * fbmWorld(x * 0.4 + 5, z * 0.4, 2, 1531)) continue;
    tryFern(x, z, 0.85 + r() * 0.75);
  }
  for (const t of HERO_TREES) {
    for (let k = 0; k < 4; k++) {
      const a = r() * Math.PI * 2, d = 0.9 + r() * 1.6;
      tryFern(t.x + Math.cos(a) * d, t.z + Math.sin(a) * d, 0.75 + r() * 0.55);
    }
  }
  for (const b of BIG_ROCKS) {
    for (let k = 0; k < 2; k++) {
      const a = r() * Math.PI * 2, d = b.r * (1.1 + r() * 0.7);
      tryFern(b.x + Math.cos(a) * d, b.z + Math.sin(a) * d, 0.7 + r() * 0.5);
    }
  }
  for (let i = 0; i < 24; i++) {
    const x = 26.2 + r() * 4.5, z = -5 + r() * 19;
    tryFern(x, z, 0.8 + r() * 0.55);
  }
  for (const f of fernSpots) {
    const nF = 5 + Math.floor(r() * 3);
    for (let k = 0; k < nF; k++) {
      const yaw = (k / nF) * Math.PI * 2 + r() * 0.6;
      const tilt = 0.6 + r() * 0.55;
      const sc = f.scale * (0.7 + r() * 0.55);
      const shade = 0.74 + r() * 0.38;
      fernList.push({
        x: f.x + Math.cos(yaw) * 0.06, y: f.y - 0.03, z: f.z + Math.sin(yaw) * 0.06,
        rotY: yaw, tiltX: tilt, rollZ: (r() - 0.5) * 0.35,
        scale: sc, scaleY: sc * (0.9 + r() * 0.3),
        r: shade * 0.9, g: shade * 1.0, b: shade * 0.8,
      });
    }
  }

  // ── Water lilies ───────────────────────────────────────────────────────────
  const lilyClusters = [
    [-22.8, 36.2, 3.6, 15], [-15.6, 31.2, 3.2, 12], [11.8, 32.4, 3.2, 13],
    [18.6, 28.2, 3.2, 12], [-24.4, 23.6, 2.6, 9], [24.6, 27.0, 2.6, 9],
    [-6.2, 42.9, 2.2, 8], [7.8, 43.2, 2.4, 9], [-12.6, 42.4, 2.2, 7],
    [13.2, 42.0, 2.2, 8], [-23.8, 5.4, 2.4, 7], [24.8, 20.6, 2.4, 7],
    [15.2, 22.6, 2.2, 6], [-8.4, 26.4, 2.0, 6], [9.0, 24.6, 2.0, 6],
  ];
  const padTried = [];
  for (const [cx, cz, rad, count] of lilyClusters) {
    let placed = 0;
    for (let i = 0; i < count * 8 && placed < count; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (Math.abs(x) > 36 || z > 51.5 || z < -7) continue;
      if (baseBlocked(x, z, { causeway: 3.25, stairs: 8.8, beacon: 2.85, statue: 0.65, tree: 0.9, rocks: true })) continue;
      if (terrainHeight(x, z) > -0.2) continue;
      if (shoreInfo(x, z) < 0.55) continue;
      if (padTried.some((p) => Math.hypot(p.x - x, p.z - z) < 0.46)) continue;
      padTried.push({ x, z });
      const s = 0.36 + r() * 0.36;
      const shade = 0.76 + r() * 0.36;
      lilyPads.push({
        x, y: 0.02 + r() * 0.012, z,
        rotY: r() * Math.PI * 2, scale: s,
        r: shade * (0.84 + r() * 0.2), g: shade * 0.98, b: shade * (0.72 + r() * 0.18),
      });
      placed++;
    }
    if (placed > 5) {
      for (let k = 0; k < 2; k++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad * 0.8;
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (baseBlocked(x, z, { causeway: 3.3, beacon: 2.9, statue: 0.8, tree: 1.0 })) continue;
        if (terrainHeight(x, z) > -0.2) continue;
        lilyFlowers.push({
          x, y: 0.035, z, rotY: r() * Math.PI * 2,
          scale: 0.3 + r() * 0.14,
          r: 0.94 + r() * 0.1, g: 0.88 + r() * 0.08, b: 0.8 + r() * 0.08,
        });
      }
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  Geometry factories for instanced plants
// ═════════════════════════════════════════════════════════════════════════════
function buildGrassGeometry(blades = 6) {
  const r = rng(8802);
  const B = new Builder();
  const cBase = [0.07, 0.095, 0.04];
  const cTip = [0.56, 0.5, 0.23];
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + (r() - 0.5) * 0.9;
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz, pz = dx;
    const lean = 0.45 + r() * 0.95;
    const h = 0.36 + r() * 0.46;
    const w = 0.013 + r() * 0.011; // half width → 2.6–4.8 cm blades
    const ox = dx * (0.02 + r() * 0.13), oz = dz * (0.02 + r() * 0.13);
    const phase = r() * 6.28;
    const N = [dx * 0.28, 0.92, dz * 0.28];
    const nl = Math.hypot(N[0], N[1], N[2]);
    N[0] /= nl; N[1] /= nl; N[2] /= nl;
    const tipX = ox + dx * lean * h * 0.78;
    const tipY = h * (1 - 0.1 * lean);
    const tipZ = oz + dz * lean * h * 0.78;
    const tw = w * 0.14;
    const bL = B.vert(ox - px * w, 0, oz - pz * w, N[0], N[1], N[2], 0, 0, cBase[0], cBase[1], cBase[2], 0, phase);
    const bR = B.vert(ox + px * w, 0, oz + pz * w, N[0], N[1], N[2], 1, 0, cBase[0], cBase[1], cBase[2], 0, phase);
    const tL = B.vert(tipX - px * tw, tipY, tipZ - pz * tw, N[0], N[1], N[2], 0.5, 1, cTip[0], cTip[1], cTip[2], 1, phase);
    const tR = B.vert(tipX + px * tw, tipY, tipZ + pz * tw, N[0], N[1], N[2], 0.55, 1, cTip[0], cTip[1], cTip[2], 1, phase);
    B.quad(bL, bR, tR, tL);
  }
  return B.build();
}

function buildReedGeometry() {
  const r = rng(8803);
  const B = new Builder();
  const cBase = [0.055, 0.08, 0.036];
  const cTip = [0.54, 0.48, 0.225];
  const blades = 5;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + (r() - 0.5) * 0.85;
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz, pz = dx;
    const lean = 0.18 + r() * 0.45;
    const h = 0.92 + r() * 0.8;
    const w = 0.006 + r() * 0.005; // half width → 1.2–2.2 cm slim blades
    const ox = dx * (0.03 + r() * 0.14), oz = dz * (0.03 + r() * 0.14);
    const phase = r() * 6.28;
    const N = [dx * 0.25, 0.93, dz * 0.25];
    const nl = Math.hypot(N[0], N[1], N[2]);
    N[0] /= nl; N[1] /= nl; N[2] /= nl;
    const tipX = ox + dx * lean * h * 0.86 + Math.sin(b * 2.1) * 0.03;
    const tipY = h * (1 - 0.09 * lean);
    const tipZ = oz + dz * lean * h * 0.86 + Math.cos(b * 1.7) * 0.03;
    const tw = w * 0.12;
    const bL = B.vert(ox - px * w, 0, oz - pz * w, N[0], N[1], N[2], 0, 0, cBase[0], cBase[1], cBase[2], 0, phase);
    const bR = B.vert(ox + px * w, 0, oz + pz * w, N[0], N[1], N[2], 1, 0, cBase[0], cBase[1], cBase[2], 0, phase);
    const tL = B.vert(tipX - px * tw, tipY, tipZ - pz * tw, N[0], N[1], N[2], 0.5, 1, cTip[0], cTip[1], cTip[2], 1, phase);
    const tR = B.vert(tipX + px * tw, tipY, tipZ + pz * tw, N[0], N[1], N[2], 0.55, 1, cTip[0], cTip[1], cTip[2], 1, phase);
    B.quad(bL, bR, tR, tL);
  }
  // seed heads: slim stems with a small drooping brown-gold plume
  const nHeads = 2;
  for (let k = 0; k < nHeads; k++) {
    const a = r() * Math.PI * 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const hStem = 0.95 + r() * 0.6;
    const lean = 0.12 + r() * 0.24;
    const bx = dx * (0.04 + r() * 0.1), bz = dz * (0.04 + r() * 0.1);
    const tx = bx + dx * lean * hStem, tz = bz + dz * lean * hStem;
    const phase = r() * 6.28;
    const headCol = [0.34, 0.24, 0.11];
    const headHi = [0.58, 0.43, 0.2];
    const hw = 0.006;
    const px = -dz, pz = dx;
    const s0L = B.vert(bx - px * hw, 0, bz - pz * hw, px, 0.2, pz, 0, 0, cBase[0], cBase[1], cBase[2], 0, phase);
    const s0R = B.vert(bx + px * hw, 0, bz + pz * hw, px, 0.2, pz, 1, 0, cBase[0], cBase[1], cBase[2], 0, phase);
    const s1L = B.vert(tx - px * hw * 0.8, hStem, tz - pz * hw * 0.8, px, 0.2, pz, 0, 0.7, cTip[0] * 0.8, cTip[1] * 0.8, cTip[2] * 0.8, 0.72, phase);
    const s1R = B.vert(tx + px * hw * 0.8, hStem, tz + pz * hw * 0.8, px, 0.2, pz, 1, 0.7, cTip[0] * 0.8, cTip[1] * 0.8, cTip[2] * 0.8, 0.72, phase);
    B.quad(s0L, s0R, s1R, s1L);
    const pLen = 0.18 + r() * 0.1;
    const pW = 0.024 + r() * 0.012;
    const droopX = dx * 0.32 * pLen, droopZ = dz * 0.32 * pLen;
    for (let c = 0; c < 2; c++) {
      const ang = a + c * Math.PI * 0.5 + 0.3;
      const rpx = -Math.sin(ang), rpz = Math.cos(ang);
      const nt = [px * 0.4, 0.9, pz * 0.4];
      const p0 = B.vert(tx - rpx * 0.008, hStem - 0.03, tz - rpz * 0.008, nt[0], nt[1], nt[2], 0, 0, headCol[0], headCol[1], headCol[2], 0.85, phase);
      const p1 = B.vert(tx + rpx * 0.008, hStem - 0.03, tz + rpz * 0.008, nt[0], nt[1], nt[2], 1, 0, headCol[0], headCol[1], headCol[2], 0.85, phase);
      const p2 = B.vert(tx + droopX * 0.45 + rpx * pW, hStem + pLen * 0.46, tz + droopZ * 0.45 + rpz * pW, nt[0], nt[1], nt[2], 1, 0.55, headHi[0], headHi[1], headHi[2], 1.0, phase);
      const p3 = B.vert(tx + droopX * 0.45 - rpx * pW, hStem + pLen * 0.46, tz + droopZ * 0.45 - rpz * pW, nt[0], nt[1], nt[2], 0, 0.55, headHi[0], headHi[1], headHi[2], 1.0, phase);
      const p4 = B.vert(tx + droopX - rpx * 0.004, hStem + pLen * 0.97, tz + droopZ - rpz * 0.004, nt[0], nt[1], nt[2], 0.5, 1, headHi[0] * 0.82, headHi[1] * 0.82, headHi[2] * 0.82, 1.08, phase);
      B.quad(p0, p1, p2, p3);
      B.tri(p3, p2, p4);
    }
  }
  return B.build();
}

function buildFernGeometry() {
  // one frond, growing along +Y, curving forward (+Z) & drooping at the tip
  const W = 0.6, Hh = 1.0;
  const cols = 1, rows = 4;
  const B = new Builder();
  const grid = [];
  for (let j = 0; j <= rows; j++) {
    const row = [];
    const y = j / rows;
    for (let i = 0; i <= cols; i++) {
      const x = i / cols;
      const lx = (x - 0.5) * W * (0.75 + 0.25 * Math.sin(y * Math.PI));
      const ly = Hh * (y - 0.2 * y * y * y);
      const lz = 0.42 * Math.pow(y, 1.7);
      const wgt = Math.pow(y, 1.6);
      const n = [0.15, 0.85, 0.45];
      row.push(B.vert(lx, ly, lz, n[0], n[1], n[2], x, y, 1, 1, 1, wgt, 0));
    }
    grid.push(row);
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i + 1], d = grid[j + 1][i];
      B.quad(a, b, c, d);
    }
  }
  return B.build();
}

function buildIvyCardGeometry() {
  // unit quad, centred, uv 0..1; rigid flutter (weight 1) with per-instance phase from origin
  const B = new Builder();
  const n = [0, 0.25, 1];
  const a = B.vert(-0.5, -0.5, 0, n[0], n[1], n[2], 0, 0, 1, 1, 1, 1, 0);
  const b = B.vert(0.5, -0.5, 0, n[0], n[1], n[2], 1, 0, 1, 1, 1, 1, 0);
  const c = B.vert(0.5, 0.5, 0, n[0], n[1], n[2], 1, 1, 1, 1, 1, 1, 0);
  const d = B.vert(-0.5, 0.5, 0, n[0], n[1], n[2], 0, 1, 1, 1, 1, 1, 0);
  B.quad(a, b, c, d);
  return B.build();
}

function buildLilyPadGeometry() {
  const B = new Builder();
  // flat quad in XZ, centred
  const a = B.vert(-0.5, 0, -0.5, 0, 1, 0, 0, 0, 1, 1, 1, 0, 0);
  const b = B.vert(0.5, 0, -0.5, 0, 1, 0, 1, 0, 1, 1, 1, 0, 0);
  const c = B.vert(0.5, 0, 0.5, 0, 1, 0, 1, 1, 1, 1, 1, 0, 0);
  const d = B.vert(-0.5, 0, 0.5, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0);
  B.quad(a, d, c, b);
  return B.build();
}

function buildLilyFlowerGeometry() {
  // two crossed quads, slightly splayed, for a 3D blossom
  const B = new Builder();
  const h = 0.34, w = 0.3;
  for (let k = 0; k < 2; k++) {
    const a = k * Math.PI * 0.5 + 0.4;
    const rx = Math.cos(a) * w * 0.5, rz = Math.sin(a) * w * 0.5;
    const nx = -Math.sin(a) * 0.5, nz = Math.cos(a) * 0.5;
    const p0 = B.vert(-rx, 0, -rz, nx, 0.6, nz, 0, 0, 1, 1, 1, 0, 0);
    const p1 = B.vert(rx, 0, rz, nx, 0.6, nz, 1, 0, 1, 1, 1, 0, 0);
    const p2 = B.vert(rx * 0.65, h, rz * 0.65, nx, 0.6, nz, 1, 1, 1, 1, 1, 0, 0);
    const p3 = B.vert(-rx * 0.65, h, -rz * 0.65, nx, 0.6, nz, 0, 1, 1, 1, 1, 0, 0);
    B.quad(p0, p1, p2, p3);
  }
  return B.build();
}

// ═════════════════════════════════════════════════════════════════════════════
//  Shrubs (merged alpha cards into the foliage mesh)
// ═════════════════════════════════════════════════════════════════════════════
function addShrub(folB, x, z, scale, seed, opts = {}) {
  const r = rng(seed);
  const h = terrainHeight(x, z);
  const baseY = Math.max(h, -0.32) + 0.02;
  const height = (0.55 + r() * 0.7) * scale;
  const radius = (0.55 + r() * 0.55) * scale;
  const nCards = 9 + Math.floor(r() * 5);
  const goldBias = opts.gold ?? 0.22;
  const shadeBase = opts.shade ?? (0.72 + r() * 0.3);
  for (let i = 0; i < nCards; i++) {
    const a = r() * Math.PI * 2;
    const rr = Math.pow(r(), 0.7) * radius;
    const yy = Math.pow(r(), 0.8) * height;
    const pos = new THREE.Vector3(x + Math.cos(a) * rr, baseY + 0.12 + yy, z + Math.sin(a) * rr);
    const isGold = r() < goldBias;
    const cell = isGold
      ? GOLD_CELLS[Math.floor(r() * GOLD_CELLS.length)]
      : GREEN_CELLS[Math.floor(r() * GREEN_CELLS.length)];
    const size = (0.62 + r() * 0.62) * scale;
    const yaw = r() * Math.PI * 2;
    const pitch = (r() - 0.5) * 0.9;
    const roll = (r() - 0.5) * 0.8;
    _e.set(pitch, yaw, roll, 'YXZ');
    _q.setFromEuler(_e);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(_q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(_q);
    const nrm = new THREE.Vector3().crossVectors(right, up).normalize();
    const out = new THREE.Vector3(Math.cos(a) * 0.6, 0.75, Math.sin(a) * 0.6).normalize();
    const sn = new THREE.Vector3(nrm.x * 0.5 + out.x * 0.65, nrm.y * 0.5 + out.y * 0.8, nrm.z * 0.5 + out.z * 0.65).normalize();
    const cellUV = leafCellUV(cell);
    let u0 = cellUV.u0, u1 = cellUV.u1, v0 = cellUV.v0, v1 = cellUV.v1;
    if (r() < 0.5) { const t = u0; u0 = u1; u1 = t; }
    if (r() < 0.5) { const t = v0; v0 = v1; v1 = t; }
    const shade = shadeBase * (0.82 + r() * 0.36);
    const tr = shade * (isGold ? 1.02 : 0.92), tg = shade * (isGold ? 0.98 : 1.0), tb = shade * (isGold ? 0.86 : 0.82);
    const hx = right.multiplyScalar(size * 0.5), hy = up.multiplyScalar(size * 0.5);
    const corners = [
      [pos.x - hx.x - hy.x, pos.y - hx.y - hy.y, pos.z - hx.z - hy.z, u0, v0],
      [pos.x + hx.x - hy.x, pos.y + hx.y - hy.y, pos.z + hx.z - hy.z, u1, v0],
      [pos.x + hx.x + hy.x, pos.y + hx.y + hy.y, pos.z + hx.z + hy.z, u1, v1],
      [pos.x - hx.x + hy.x, pos.y - hx.y + hy.y, pos.z - hx.z + hy.z, u0, v1],
    ];
    const phase = r() * 6.28;
    const wgt = 0.55 + r() * 0.45;
    const ids = corners.map((cn) => folB.vert(cn[0], cn[1], cn[2], sn.x, sn.y, sn.z, cn[3], cn[4], tr, tg, tb, wgt, phase));
    folB.quad(ids[0], ids[1], ids[2], ids[3]);
  }
}

function generateShrubs(folB) {
  const r = rng(6601);
  const spots = [];
  const tryAdd = (x, z, scale, gold = 0.22, shade) => {
    if (baseBlocked(x, z, { causeway: 3.3, stairs: 8.9, tree: 1.1, beacon: 2.95, statue: 0.4, rocks: true })) return;
    const h = terrainHeight(x, z);
    if (h < -0.1 || h > 4.5) return;
    spots.push({ x, z, scale, gold, shade });
  };
  // banks: clustered patches
  for (let i = 0; i < 260; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (29.8 + r() * 11.5), z = -8 + r() * 58;
    if (r() > 0.42 + 0.4 * fbmWorld(x * 0.3 + 9, z * 0.3 + 2, 2, 1611)) continue;
    tryAdd(x, z, 0.95 + r() * 0.95, 0.16 + r() * 0.32);
  }
  // back bank
  for (let i = 0; i < 130; i++) {
    const x = -31 + r() * 62, z = 45.8 + r() * 10.0;
    if (r() > 0.4 + 0.42 * fbmWorld(x * 0.31 + 3, z * 0.31 + 6, 2, 1621)) continue;
    tryAdd(x, z, 0.8 + r() * 0.8, 0.18 + r() * 0.3);
  }
  // front apron & facade foot (dense framing beside the stairs)
  for (let i = 0; i < 190; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (9.8 + r() * 17.0), z = -21.2 + r() * 13.4;
    if (r() > 0.45 + 0.42 * fbmWorld(x * 0.36 + 6, z * 0.36 + 1, 2, 1633)) continue;
    tryAdd(x, z, 1.0 + r() * 0.95, 0.22 + r() * 0.36);
  }
  // around hero trees & rocks
  for (const t of HERO_TREES) {
    for (let k = 0; k < 2; k++) {
      const a = r() * Math.PI * 2, d = 1.4 + r() * 1.6;
      tryAdd(t.x + Math.cos(a) * d, t.z + Math.sin(a) * d, 0.7 + r() * 0.6, 0.2 + r() * 0.3);
    }
  }
  for (const b of BIG_ROCKS) {
    if (b.z < -6 || b.z > 43) continue;
    for (let k = 0; k < 1; k++) {
      const a = r() * Math.PI * 2, d = b.r + 0.9 + r() * 0.8;
      tryAdd(b.x + Math.cos(a) * d, b.z + Math.sin(a) * d, 0.6 + r() * 0.5, 0.2 + r() * 0.35);
    }
  }
  // graveyard fringe on the right bank edge & along the ruins
  for (let i = 0; i < 26; i++) {
    tryAdd(26.4 + r() * 4.0, -5 + r() * 20, 0.7 + r() * 0.6, 0.2 + r() * 0.3);
  }
  let seed = 7100;
  for (const s of spots) addShrub(folB, s.x, s.z, s.scale, seed++, { gold: s.gold, shade: s.shade });
  return spots.length;
}

// ═════════════════════════════════════════════════════════════════════════════
//  Factory
// ═════════════════════════════════════════════════════════════════════════════
export function createVegetation({ quality = 'high' } = {}) {
  const qName = QUALITY[quality] ? quality : 'high';
  const q = QUALITY[qName];
  const isLow = qName === 'low';
  const isMed = qName === 'medium';
  const group = new THREE.Group();
  group.name = 'Vegetation';

  // ── Textures & materials ──────────────────────────────────────────────────
  const barkTex = getBarkTextures();
  const leafAtlas = getLeafAtlas();
  const ivyTex = getIvyTexture();
  const fernTex = getFernTexture();
  const lilyPadTex = getLilyPadTexture();
  const lilyFlowerTex = getLilyFlowerTexture();

  const barkMat = applyWind(new THREE.MeshStandardMaterial({
    name: 'TreeBarkVines',
    map: barkTex.map,
    normalMap: barkTex.normalMap,
    roughnessMap: barkTex.roughnessMap,
    roughness: 0.96,
    metalness: 0.0,
    vertexColors: true,
    normalScale: new THREE.Vector2(1.25, 1.25),
    envMapIntensity: 0.5,
  }), { amp: 0.2, flutter: 0.025, freq: 0.85, key: 'bark' });

  const leafMat = applyWind(new THREE.MeshStandardMaterial({
    name: 'FoliageCards',
    map: leafAtlas,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
    vertexColors: true,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: leafAtlas,
    emissiveIntensity: 0.07,
    envMapIntensity: 0.42,
  }), { amp: 0.17, flutter: 0.055, freq: 1.0, key: 'leaf' });

  const ivyMat = applyWind(new THREE.MeshStandardMaterial({
    name: 'IvySprigs',
    map: ivyTex,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.8,
    metalness: 0.0,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: ivyTex,
    emissiveIntensity: 0.06,
    envMapIntensity: 0.45,
  }), { amp: 0.045, flutter: 0.025, freq: 1.15, key: 'ivy' });

  const fernMat = applyWind(new THREE.MeshStandardMaterial({
    name: 'FernFronds',
    map: fernTex,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.0,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: fernTex,
    emissiveIntensity: 0.05,
    envMapIntensity: 0.4,
  }), { amp: 0.13, flutter: 0.04, freq: 1.1, key: 'fern' });

  const grassMat = applyWind(new THREE.MeshStandardMaterial({
    name: 'GrassAndReeds',
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.32,
  }), { amp: 0.14, flutter: 0.035, freq: 1.25, key: 'grass' });

  const lilyPadMat = new THREE.MeshStandardMaterial({
    name: 'LilyPads',
    map: lilyPadTex,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.36,
    metalness: 0.0,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: lilyPadTex,
    emissiveIntensity: 0.07,
    envMapIntensity: 0.75,
  });
  const lilyFlowerMat = new THREE.MeshStandardMaterial({
    name: 'LilyBlooms',
    map: lilyFlowerTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.6,
    metalness: 0.0,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: lilyFlowerTex,
    emissiveIntensity: 0.12,
    envMapIntensity: 0.4,
  });

  // ── Builders + generated data ─────────────────────────────────────────────
  const barkB = new Builder();
  const folB = new Builder();
  const ivyLeaves = [];

  for (const t of HERO_TREES) generateTree(barkB, folB, t);
  for (const t of BG_TREES) generateTree(barkB, folB, t);
  generateIvy({ leaves: ivyLeaves, barkB });
  const shrubCount = generateShrubs(folB);

  const grassList = [], reedList = [], fernList = [], lilyPads = [], lilyFlowers = [];
  const maxGrass = isLow ? 1700 : isMed ? 2350 : 3050;
  generateGroundPlants({ grassList, reedList, fernList, lilyPads, lilyFlowers, maxGrass });

  // ── 1. Bark mesh (trees + roots + vine stems) ─────────────────────────────
  {
    const geo = barkB.build();
    const mesh = new THREE.Mesh(geo, barkMat);
    mesh.name = 'TreesRootsVines';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.layers.set(0);
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  // ── 2. Foliage cards mesh (tree canopies + shrubs) ────────────────────────
  {
    const geo = folB.build();
    const mesh = new THREE.Mesh(geo, leafMat);
    mesh.name = 'TreeFoliageAndShrubs';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.layers.set(0);
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  // ── 3. Instanced ivy sprigs ───────────────────────────────────────────────
  if (ivyLeaves.length) {
    const geo = buildIvyCardGeometry();
    const mesh = new THREE.InstancedMesh(geo, ivyMat, ivyLeaves.length);
    mesh.name = 'IvyLeaves';
    const col = new THREE.Color();
    for (let i = 0; i < ivyLeaves.length; i++) {
      const L = ivyLeaves[i];
      mesh.setMatrixAt(i, L.m);
      col.setRGB(L.r, L.g, L.b);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.layers.set(0);
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  // ── Helper for plant InstancedMeshes ──────────────────────────────────────
  function makePlantInstances(name, geo, mat, list, { castShadow = false, receiveShadow = true } = {}) {
    if (!list.length) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.name = name;
    const col = new THREE.Color();
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      _e.set(it.tiltX || 0, it.rotY || 0, it.rollZ || 0, 'YXZ');
      _q.setFromEuler(_e);
      _v.set(it.x, it.y, it.z);
      _v2.set(it.scale, it.scale * (it.scaleY ?? 1), it.scale);
      _m.compose(_v, _q, _v2);
      mesh.setMatrixAt(i, _m);
      if (it.r !== undefined) {
        col.setRGB(it.r, it.g, it.b);
        mesh.setColorAt(i, col);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.layers.set(0);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  // 4. Grass tufts
  const grassGeo = buildGrassGeometry(isLow ? 4 : 4);
  makePlantInstances('GrassTufts', grassGeo, grassMat, grassList);
  // 5. Reeds
  const reedGeo = buildReedGeometry();
  makePlantInstances('Reeds', reedGeo, grassMat, reedList);
  // 6. Ferns
  const fernGeo = buildFernGeometry();
  makePlantInstances('Ferns', fernGeo, fernMat, fernList);
  // 7. Water lilies
  makePlantInstances('LilyPads', buildLilyPadGeometry(), lilyPadMat, lilyPads);
  makePlantInstances('LilyBlooms', buildLilyFlowerGeometry(), lilyFlowerMat, lilyFlowers);

  // ── Colliders: tree trunks (hero + framing trees) ─────────────────────────
  const colliders = HERO_TREES.map((t) => ({
    type: 'circle',
    x: t.x,
    z: t.z,
    r: clamp(0.72 * t.scale + 0.1, 0.6, 1.05),
  }));

  // ── Stats for debug / reporting ───────────────────────────────────────────
  const stats = {
    trees: HERO_TREES.length + BG_TREES.length,
    ivyLeaves: ivyLeaves.length,
    grass: grassList.length,
    reeds: reedList.length,
    ferns: fernList.length,
    lilyPads: lilyPads.length,
    lilyBlooms: lilyFlowers.length,
    shrubs: shrubCount,
    barkTris: barkB.i.length / 3,
    foliageTris: folB.i.length / 3,
  };

  function update(dt, t) {
    windUniforms.uTime.value = t;
    // gentle breeze breathing
    windUniforms.uWindStrength.value = 0.85 + 0.25 * Math.sin(t * 0.21) + 0.1 * Math.sin(t * 0.53 + 1.2);
  }

  return { group, colliders, update, stats, windUniforms };
}

export { HERO_TREES, BG_TREES };
