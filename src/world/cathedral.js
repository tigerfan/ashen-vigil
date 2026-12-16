// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — The Cathedral of the Drowned Oath
//  Colossal ruined Gothic cathedral: west facade, portal, rose, twin towers,
//  grand stair & landing, nave interior with clustered piers, arcades,
//  triforium, clerestory, ribbed vaults, apse, altar & eclipse reliquary.
//  API: createCathedral({ quality }) -> { group, colliders, lights, update, anchors }
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { WORLD } from '../config.js';
import { clamp, lerp, smoothstep, rng } from '../core/utils.js';
import {
  getMaterials, GeoBatch, boxGeo, planeGeo, archCurve, archFrameShape, archSpandrelShape,
  wallWithArchHoles, extrudeGeo, loft, tubeAlong, latheGeo, sphereGeo, torusGeo, cylinderGeo,
  coneGeo, chainGeo, makeInstanced, polyShape, archOpeningPts, archShape, mergeGeos, archGlassGeo,
} from './stone.js';

const FZ = WORLD.facadeZ;           // -22
const FLOOR = WORLD.floorY;         // 1.9
const TOWER_X = WORLD.facade.towerX; // 15.2
const TOWER_HW = WORLD.facade.towerHalfWidth; // 4.6
const NAVE = WORLD.nave;
const COL_Z = NAVE.columnZs;
const COL_X = NAVE.columnX; // 7.2

// ── vertex-colour tint builders ──────────────────────────────────────────────
function makeTint({ base = [1, 1, 1], wetY = [0.2, 1.8], wet = [0.55, 0.61, 0.65], moss = [0.68, 0.84, 0.56], mossAmp = 0.35, mossY = [0.2, 4.0], vary = 0.1, grime = 0.15 } = {}) {
  return (x, y, z, out) => {
    const n = Math.sin(x * 0.43 + z * 0.31) * 0.5 + Math.sin(x * 0.17 - z * 0.23 + 1.3) * 0.35 + Math.sin(y * 0.37 + x * 0.11 + 0.4) * 0.25;
    const v = 1 + vary * n;
    let r = base[0] * v, g = base[1] * v, b = base[2] * v;
    const wetK = (1 - smoothstep(wetY[0], wetY[1], y)) * 0.62;
    r = lerp(r, wet[0], wetK); g = lerp(g, wet[1], wetK); b = lerp(b, wet[2], wetK);
    const mN = 0.5 + 0.5 * Math.sin(x * 0.61 + z * 0.47 + 1.1) * Math.sin(x * 0.27 - z * 0.39 + 0.4);
    const mossK = clamp((1 - smoothstep(mossY[0], mossY[1], y)) * (0.22 + 0.78 * mN) * mossAmp + grime * Math.max(0, Math.sin(x * 1.3 + z * 0.9 + y * 0.6)) * 0.35, 0, 0.92);
    r = lerp(r, moss[0], mossK); g = lerp(g, moss[1], mossK); b = lerp(b, moss[2], mossK);
    out[0] = r; out[1] = g; out[2] = b;
    return out;
  };
}
const tintExt = makeTint({ base: [0.97, 0.95, 0.91], wetY: [-0.3, 2.6], wet: [0.52, 0.58, 0.63], mossY: [0.2, 4.6], mossAmp: 0.52, vary: 0.1, grime: 0.24 });
const tintDark = makeTint({ base: [0.88, 0.92, 0.95], wetY: [-1.5, 1.3], wet: [0.42, 0.48, 0.52], mossY: [0.0, 2.8], mossAmp: 0.82, vary: 0.15, grime: 0.2 });
const tintPale = makeTint({ base: [1.05, 1.01, 0.94], wetY: [-0.4, 1.8], wet: [0.48, 0.54, 0.57], mossY: [0.2, 3.6], mossAmp: 0.36, vary: 0.07, grime: 0.26 });
const tintNave = makeTint({ base: [1.0, 0.97, 0.92], wetY: [-0.2, 2.2], wet: [0.56, 0.59, 0.61], mossY: [1.8, 3.0], mossAmp: 0.16, vary: 0.09, grime: 0.14 });
const tintNavePale = makeTint({ base: [1.1, 1.06, 0.97], wetY: [-0.2, 2.1], wet: [0.6, 0.62, 0.62], mossY: [1.8, 3.0], mossAmp: 0.14, vary: 0.06, grime: 0.14 });
const tintNaveDark = makeTint({ base: [0.8, 0.83, 0.85], wetY: [-0.2, 2.2], wet: [0.46, 0.5, 0.52], mossY: [1.8, 3.2], mossAmp: 0.22, vary: 0.1, grime: 0.16 });
const tintRubble = makeTint({ base: [0.86, 0.86, 0.82], wetY: [-0.4, 1.2], wet: [0.4, 0.46, 0.5], mossY: [0.0, 3.6], mossAmp: 0.8, vary: 0.18, grime: 0.25 });

/** Arch slab clipped at cutoffY (fills the region between arch and a horizontal bottom). */
function archSlabPts(halfW, springY, rise, cutoffY, seg = 14) {
  const full = archCurve(halfW, springY, rise, seg);
  const left = full.slice(0, seg + 1);
  const pts = [];
  for (let i = 0; i < left.length; i++) {
    const p = left[i];
    if (p[1] >= cutoffY) {
      if (pts.length === 0 && i > 0) {
        const q = left[i - 1];
        const t = (cutoffY - q[1]) / (p[1] - q[1] + 1e-9);
        pts.push([q[0] + (p[0] - q[0]) * t, cutoffY]);
      }
      pts.push(p);
    }
  }
  if (!pts.length) return null;
  if (pts[0][1] > cutoffY + 1e-4) {
    // arch entirely above cutoff — close at cutoff
    const p = pts[0];
    pts.unshift([p[0], cutoffY]);
  }
  const right = pts.slice(0, pts.length - 1).reverse().map(([x, y]) => [-x, y]);
  return [...pts, ...right];
}

/** Thin extruded pointed-arch slab (for dark window backs / recesses). */
function archSlabGeo(halfW, springY, rise, baseY, depth = 0.14, seg = 10) {
  return extrudeGeo(archShape(halfW, springY, rise, baseY, seg), depth, { curveSegments: seg });
}

/** Circular ring shape extruded along +Z. */
function ringExtrude(rIn, rOut, depth, seg = 48) {
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const h = new THREE.Path();
  h.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  s.holes.push(h);
  return extrudeGeo(s, depth, { curveSegments: seg });
}

export function createCathedral({ quality = 'high' } = {}) {
  const q = quality || 'high';
  const det = q === 'low' ? 0.55 : q === 'medium' ? 0.8 : 1;
  const M = getMaterials();
  const B = new GeoBatch(M);
  const colliders = [];
  const lights = [];
  const group = new THREE.Group();
  group.name = 'cathedral';
  const animated = [];
  const rnd = rng(20261215);

  // default tint used by `put`
  const defaultTint = {
    stone: tintExt, stoneDark: tintDark, stonePale: tintPale, stoneFloor: tintDark, stoneRubble: tintRubble,
  };
  function put(mat, geo, opts = {}) {
    if (!opts.tint && !opts.tintFn && defaultTint[mat]) opts.tintFn = defaultTint[mat];
    B.add(mat, geo, opts);
  }
  function putBox(mat, x, y, z, w, h, d, opts = {}) {
    put(mat, boxGeo(w, h, d, { uvOffset: opts.uvOffset ?? (x * 0.37 + y * 0.19 + z * 0.53) }), { pos: [x, y, z], ...opts });
  }

  // ── sculpt helpers ─────────────────────────────────────────────────────────
  /** Small robed saint / king figure; local unit height scaled by h. */
  function addRobeFigure(x, y, z, h, o = {}) {
    const mat = o.mat || 'stonePale';
    const tf = o.tintFn || tintPale;
    const rr = rng(o.seed || 7);
    const det = o.detail || 'mid';
    const lo = det === 'low';
    const seg = lo ? 8 : (det === 'high' ? 16 : 12);
    B.push({ pos: [x, y, z], rot: [o.tiltX || 0, o.yaw || 0, o.tiltZ || 0], scale: h });
    try {
      const rings = lo ? [
        { y: 0.0, rx: 0.19, rz: 0.15, fold: 0.2, foldFreq: 8, foldPhase: rr() * 6, foldSharp: 1.2 },
        { y: 0.22, rx: 0.16, rz: 0.12, fold: 0.2, foldFreq: 8, foldPhase: 0.9, foldSharp: 1.2 },
        { y: 0.45, rx: 0.12, rz: 0.095, fold: 0.14, foldFreq: 7, foldPhase: 1.4 },
        { y: 0.66, rx: 0.12, rz: 0.088, fold: 0.05, foldFreq: 6, foldPhase: 2.2, p: 2.3 },
        { y: 0.78, rx: 0.13, rz: 0.088, fold: 0.04, foldFreq: 6, p: 2.5 },
        { y: 0.835, rx: 0.055, rz: 0.055 },
      ] : [
        { y: 0.0, rx: 0.19, rz: 0.15, fold: 0.2, foldFreq: 9, foldPhase: rr() * 6, foldSharp: 1.2 },
        { y: 0.07, rx: 0.185, rz: 0.14, fold: 0.22, foldFreq: 9, foldPhase: 0.4, foldSharp: 1.2 },
        { y: 0.22, rx: 0.16, rz: 0.12, fold: 0.2, foldFreq: 8, foldPhase: 0.9, foldSharp: 1.2 },
        { y: 0.4, rx: 0.13, rz: 0.1, fold: 0.16, foldFreq: 8, foldPhase: 1.4 },
        { y: 0.55, rx: 0.105, rz: 0.085, fold: 0.1, foldFreq: 7, foldPhase: 1.9 },
        { y: 0.66, rx: 0.115, rz: 0.085, fold: 0.05, foldFreq: 6, foldPhase: 2.2, p: 2.3 },
        { y: 0.75, rx: 0.135, rz: 0.09, fold: 0.04, foldFreq: 6, p: 2.5 },
        { y: 0.8, rx: 0.075, rz: 0.065, fold: 0.02 },
        { y: 0.835, rx: 0.055, rz: 0.055 },
      ];
      B.add(mat, loft(rings, { segments: seg, capTop: true, capBottom: true }), { tintFn: tf });
      if (!lo) {
        // mantle / cloak
        B.add(mat, loft([
          { y: 0.44, rx: 0.14, rz: 0.115, fold: 0.18, foldFreq: 7, foldPhase: 1.1 },
          { y: 0.62, rx: 0.15, rz: 0.11, fold: 0.12, foldFreq: 7, foldPhase: 0.3 },
          { y: 0.76, rx: 0.155, rz: 0.105, fold: 0.06, foldFreq: 6 },
          { y: 0.815, rx: 0.085, rz: 0.07, fold: 0 },
        ], { segments: seg, capTop: false, capBottom: false }), { tintFn: tf });
      }
      if (!o.headless) {
        // head
        B.add(mat, sphereGeo(0.06, 0.078, 0.062, lo ? 8 : 10, lo ? 6 : 7), { pos: [0, 0.9, 0.015], tintFn: tf });
        if (!lo) B.add(mat, coneGeo(0.013, 0.036, 5), { pos: [0, 0.892, 0.068], rot: [Math.PI / 2, 0, 0], tintFn: tf });
        // hood / veil
        B.add(mat, loft([
          { y: 0.8, rx: 0.098, rz: 0.088, fold: 0.05, foldFreq: 6, foldPhase: 0.5 },
          { y: 0.865, rx: 0.108, rz: 0.098, fold: 0.03 },
          { y: 0.94, rx: 0.088, rz: 0.08, fold: 0.02 },
          { y: 0.99, rx: 0.032, rz: 0.03 },
        ], { segments: lo ? 8 : 10, capTop: true, capBottom: false }), { pos: [0, 0, -0.014], tintFn: tf });
        if (o.crown) {
          B.add(o.crownMat || mat, latheGeo([[0.086, 0.955], [0.094, 0.985], [0.088, 0.995], [0.08, 0.985]], { segments: lo ? 8 : 10 }), { tintFn: tf });
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2 + 0.3;
            B.add(o.crownMat || mat, coneGeo(0.018, 0.075, 4), { pos: [Math.cos(a) * 0.086, 1.02, Math.sin(a) * 0.086], tintFn: tf });
          }
        }
        if (o.halo) {
          B.add(mat, torusGeo(0.145, 0.014, 18, 6), { pos: [0, 0.92, -0.07], tintFn: tf });
        }
      }
      // arms
      const arms = o.arms || 'pray';
      const arm = (sx, pts) => {
        B.add(mat, tubeAlong(pts, [0.034, 0.03, 0.022], { sides: lo ? 5 : 6, uvScale: 0.5 }), { tintFn: tf });
        if (!lo) { const e = pts[pts.length - 1]; B.add(mat, sphereGeo(0.03, 0.032, 0.03, 6, 5), { pos: [e[0], e[1], e[2]], tintFn: tf }); }
      };
      if (arms === 'pray') {
        arm(-1, [[-0.125, 0.72, 0.02], [-0.135, 0.61, 0.09], [-0.035, 0.545, 0.14]]);
        arm(1, [[0.125, 0.72, 0.02], [0.135, 0.61, 0.09], [0.035, 0.545, 0.14]]);
      } else if (arms === 'sword') {
        arm(-1, [[-0.125, 0.72, 0.02], [-0.12, 0.6, 0.12], [-0.025, 0.6, 0.165]]);
        arm(1, [[0.125, 0.72, 0.02], [0.12, 0.6, 0.12], [0.025, 0.6, 0.165]]);
        // sword point-down
        B.add(mat, boxGeo(0.038, 0.52, 0.018), { pos: [0, 0.4, 0.17], tintFn: tf });
        B.add(mat, boxGeo(0.16, 0.028, 0.03), { pos: [0, 0.61, 0.17], tintFn: tf });
        B.add(mat, sphereGeo(0.024, 0.024, 0.024, 8, 6), { pos: [0, 0.66, 0.17], tintFn: tf });
      } else if (arms === 'staff') {
        arm(-1, [[-0.125, 0.72, 0.02], [-0.135, 0.6, 0.08], [-0.155, 0.58, 0.11]]);
        arm(1, [[0.125, 0.72, 0.02], [0.15, 0.64, 0.09], [0.165, 0.62, 0.1]]);
        B.add(mat, cylinderGeo(0.012, 0.014, 0.95, 6), { pos: [0.17, 0.5, 0.1], tintFn: tf });
        B.add(mat, torusGeo(0.04, 0.012, 10, 5), { pos: [0.17, 0.985, 0.1], tintFn: tf });
      } else if (arms === 'broken') {
        // right arm cradling, left arm broken at elbow
        arm(-1, [[-0.125, 0.72, 0.02], [-0.15, 0.63, 0.06]]);
        arm(1, [[0.125, 0.72, 0.02], [0.13, 0.6, 0.1], [0.04, 0.55, 0.14]]);
      } else if (arms === 'down') {
        arm(-1, [[-0.125, 0.72, 0.02], [-0.15, 0.56, 0.02], [-0.145, 0.44, 0.04]]);
        arm(1, [[0.125, 0.72, 0.02], [0.15, 0.56, 0.02], [0.145, 0.44, 0.04]]);
      }
    } finally { B.pop(); }
  }

  /** Gothic pinnacle: stepped shaft, crocketed spire, finial. */
  function addPinnacle(x, y, z, w, h, o = {}) {
    const mat = o.mat || 'stonePale';
    const tf = o.tintFn || (mat === 'stonePale' ? tintPale : tintExt);
    const placed = o.world !== false;
    if (!placed) B.push({ pos: [x, y, z], rot: [0, o.yaw || 0, 0] });
    else B.push({ pos: [x, y, z], rot: [0, o.yaw || 0, 0] });
    try {
      const baseH = Math.min(0.7, h * 0.14);
      B.add(mat, boxGeo(w, baseH, w), { pos: [0, baseH / 2, 0], tintFn: tf });
      B.add(mat, boxGeo(w * 1.18, 0.18, w * 1.18), { pos: [0, baseH + 0.09, 0], tintFn: tf });
      // shaft: 4-sided tapered
      const shaftH = h * 0.58;
      const g = cylinderGeo(w * 0.13, w * 0.52, shaftH, 4);
      B.add(mat, g, { pos: [0, baseH + 0.18 + shaftH / 2, 0], rot: [0, Math.PI / 4, 0], tintFn: tf });
      // crockets on 4 edges (low-poly buds)
      const nCr = Math.max(2, Math.round(shaftH / 1.25));
      for (let e = 0; e < 4; e++) {
        const a = e * Math.PI / 2 + Math.PI / 4;
        for (let k = 1; k <= nCr; k++) {
          const t = k / (nCr + 1);
          const yy = baseH + 0.18 + shaftH * t;
          const rad = lerp(w * 0.52, w * 0.13, t) * 1.16;
          const gx = Math.cos(a) * rad, gz = Math.sin(a) * rad;
          B.add(mat, coneGeo(Math.min(0.11, w * 0.2), Math.min(0.3, w * 0.55), 4), { pos: [gx, yy + 0.06, gz], rot: [0.6, -a, 0], tintFn: tf });
        }
      }
      // spire tip + finial
      const tipH = h * 0.32;
      B.add(mat, cylinderGeo(0.02, w * 0.15, tipH, 6), { pos: [0, baseH + 0.18 + shaftH + tipH / 2, 0], tintFn: tf });
      B.add(mat, sphereGeo(0.13, 0.13, 0.13, 6, 4), { pos: [0, baseH + 0.18 + shaftH + tipH + 0.06, 0], tintFn: tf });
      if (o.cross) {
        B.add(mat, boxGeo(0.07, 0.8, 0.07), { pos: [0, baseH + 0.18 + shaftH + tipH + 0.4, 0], tintFn: tf });
        B.add(mat, boxGeo(0.42, 0.07, 0.07), { pos: [0, baseH + 0.18 + shaftH + tipH + 0.5, 0], tintFn: tf });
      }
    } finally { B.pop(); }
  }

  /** Crouching gargoyle / grotesque. */
  function addGargoyle(x, y, z, yaw = 0, s = 1, o = {}) {
    const mat = o.mat || 'stonePale';
    const tf = o.tintFn || tintPale;
    B.push({ pos: [x, y, z], rot: [0, yaw, 0], scale: s });
    try {
      // body leaning out
      B.add(mat, loft([
        { y: 0, rx: 0.22, rz: 0.2, fold: 0.1, foldFreq: 6 },
        { y: 0.25, rx: 0.26, rz: 0.22, fold: 0.08, foldFreq: 6 },
        { y: 0.5, rx: 0.2, rz: 0.18, fold: 0.05 },
        { y: 0.68, rx: 0.11, rz: 0.1 },
      ], { segments: 10, capTop: true, capBottom: true }), { pos: [0, 0, 0], rot: [0.5, 0, 0], tintFn: tf });
      // head with snout
      B.add(mat, sphereGeo(0.19, 0.17, 0.22, 10, 7), { pos: [0, 0.55, 0.68], tintFn: tf });
      B.add(mat, coneGeo(0.1, 0.3, 6), { pos: [0, 0.52, 0.92], rot: [Math.PI / 2, 0, 0], tintFn: tf });
      // horns / ears
      for (const sx of [-1, 1]) {
        B.add(mat, coneGeo(0.055, 0.32, 5), { pos: [sx * 0.14, 0.7, 0.6], rot: [-0.5, 0, -sx * 0.5], tintFn: tf });
        // wings folded
        B.add(mat, coneGeo(0.2, 0.62, 4), { pos: [sx * 0.26, 0.42, -0.1], rot: [-0.7, 0, sx * 0.9], tintFn: tf });
      }
      // legs & claws gripping
      for (const sx of [-1, 1]) {
        B.add(mat, tubeAlong([[sx * 0.16, 0.1, 0.0], [sx * 0.2, 0.16, 0.42], [sx * 0.2, 0.06, 0.66]], 0.06, { sides: 6 }), { tintFn: tf });
      }
      // tail curling back
      B.add(mat, tubeAlong([[0, 0.12, -0.18], [0.08, 0.24, -0.5], [0.2, 0.4, -0.7], [0.14, 0.56, -0.86]], [0.07, 0.055, 0.04, 0.015], { sides: 6 }), { tintFn: tf });
    } finally { B.pop(); }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  A. PODIUM — landing, grand stairs, side terraces, retaining walls, parapets
  // ═══════════════════════════════════════════════════════════════════════════
  function buildPodium() {
    // foundation under whole landing/terrace/facade
    putBox('stoneDark', 0, 0.15, -19.2, 41.6, 3.0, 6.6, { tintFn: tintDark });
    // landing slab (top y = 1.9 exactly)
    put('stoneFloor', boxGeo(16.4, 0.3, 6.0, { uvOffset: 0.2 }), { pos: [0, FLOOR - 0.15, -19.0], tintFn: tintDark });
    // side terraces (|x| 8.2..20.6, z -22..-16)
    for (const s of [-1, 1]) {
      putBox('stoneDark', s * 14.4, 0.2, -19.0, 12.4, 3.4, 6.0, { tintFn: tintDark });
      put('stoneFloor', boxGeo(12.4, 0.14, 5.94, { uvOffset: 1.3 }), { pos: [s * 14.4, FLOOR - 0.07, -19.0], tintFn: tintDark });
      // front retaining wall relief at z = -16 (face +Z): buttress strips & blind arches
      for (const bx of [11.2, 17.2, 20.2]) {
        putBox('stoneDark', s * bx, 0.45, -15.86, 0.95, 3.1, 0.34, { tintFn: tintDark });
        putBox('stonePale', s * bx, 2.06, -15.86, 1.08, 0.2, 0.42, { tintFn: tintPale });
      }
      for (const bx of [12.9, 15.4, 18.9]) {
        // blind pointed arch panel on retaining wall
        const fr = archFrameShape(0.62, 0.86, 1.05, 0.5, 0.62, 0.35, 8);
        const g = extrudeGeo(fr, 0.16, { curveSegments: 8 });
        put('stonePale', g, { pos: [s * bx, 0, -16.04], tintFn: tintPale });
        // dark recess inside
        put('stoneDark', archSlabGeo(0.61, 1.05, 0.5, 0.35, 0.1), { pos: [s * bx, 0, -15.99], tintFn: (x, y, z, o) => { o[0] = 0.3; o[1] = 0.34; o[2] = 0.36; return o; } });
      }
      // parapet along terrace front (z=-16.24), from x 9.6..20.45
      const pStart = 9.6, pEnd = 20.45;
      putBox('stoneDark', s * ((pStart + pEnd) / 2), FLOOR + 0.45, -16.24, pEnd - pStart, 0.9, 0.46, { tintFn: tintDark });
      putBox('stonePale', s * ((pStart + pEnd) / 2), FLOOR + 0.96, -16.24, pEnd - pStart + 0.14, 0.16, 0.6, { tintFn: tintPale });
      // blind trefoil arcade panels on parapet outer face
      for (let k = 0; k < 6; k++) {
        const px = 10.45 + k * 1.72;
        put('stonePale', torusGeo(0.24, 0.07, 14, 6), { pos: [s * px, FLOOR + 0.5, -16.0], tintFn: tintPale });
        putBox('stoneDark', s * px, FLOOR + 0.5, -16.02, 0.16, 0.72, 0.1, { tintFn: tintDark });
      }
      // posts/pinnacles on parapet
      for (const px of [9.62, 13.0, 16.42, 20.42]) {
        putBox('stoneDark', s * px, FLOOR + 0.62, -16.24, 0.62, 1.24, 0.62, { tintFn: tintDark });
        putBox('stonePale', s * px, FLOOR + 1.3, -16.24, 0.76, 0.16, 0.76, { tintFn: tintPale });
        B.push({ pos: [s * px, FLOOR + 1.38, -16.24] });
        addPinnacle(0, 0, 0, 0.52, 1.7, { mat: 'stonePale', tintFn: tintPale });
        B.pop();
      }
      // outer side parapet (along x = ±20.42, z -22..-16.4)
      putBox('stoneDark', s * 20.42, FLOOR + 0.42, -19.1, 0.46, 0.84, 5.8, { tintFn: tintDark });
      putBox('stonePale', s * 20.42, FLOOR + 0.9, -19.1, 0.58, 0.16, 5.9, { tintFn: tintPale });
      // landing side kerb + newel posts (x=±8.2)
      for (const zc of [-16.15, -19.1, -21.85]) {
        putBox('stoneDark', s * 8.34, FLOOR + 0.55, zc, 0.56, 1.1, 0.56, { tintFn: tintDark });
        putBox('stonePale', s * 8.34, FLOOR + 1.13, zc, 0.68, 0.14, 0.68, { tintFn: tintPale });
        B.push({ pos: [s * 8.34, FLOOR + 1.2, zc] });
        addPinnacle(0, 0, 0, 0.46, 1.45, { mat: 'stonePale', tintFn: tintPale });
        B.pop();
      }
      putBox('stoneDark', s * 8.34, FLOOR + 0.18, -19.0, 0.34, 0.36, 5.4, { tintFn: tintDark });
      putBox('stonePale', s * 8.34, FLOOR + 0.4, -19.0, 0.46, 0.1, 5.5, { tintFn: tintPale });
    }
    // threshold strip between landing and stairs
    put('stoneFloor', boxGeo(14.4, 0.06, 0.5, { uvOffset: 2.1 }), { pos: [0, FLOOR - 0.03, -15.95], tintFn: tintDark });

    // ── grand stairs: 16 steps, z -6 → -16, rise 0.11 each, tread 0.625 ─────
    const steps = 16;
    const run = 0.625, rise = 0.11;
    const stairTint = (x, y, z, out) => {
      const edge = Math.abs(x) / 7.2;
      const mossN = 0.5 + 0.5 * Math.sin(x * 0.8 + z * 0.6);
      const wet = 0.72 + 0.28 * smoothstep(0.2, 1.0, edge); // worn damp centre
      let r = wet, g = wet, b = wet * 1.02;
      const moss = clamp(smoothstep(0.55, 0.96, edge) * (0.5 + 0.5 * mossN) * 0.75 + (z > -7.2 ? 0.2 : 0), 0, 0.85);
      r = lerp(r, 0.66, moss); g = lerp(g, 0.82, moss); b = lerp(b, 0.56, moss);
      out[0] = r; out[1] = g; out[2] = b; return out;
    };
    for (let i = 0; i < steps; i++) {
      const top = WORLD.stairs.bottomY + rise * (i + 1);
      const zFront = -6 - run * i;
      const zc = zFront - run / 2;
      // stone body
      putBox('stoneDark', 0, top - 0.07 - 0.16, zc, 14.4, 0.32, run + 0.02, { tintFn: stairTint });
      // worn tread slab
      put('stoneFloor', boxGeo(14.4, 0.085, run + 0.05, { uvOffset: i * 0.47 }), { pos: [0, top - 0.0425, zc + 0.012], tintFn: stairTint });
      // small nosing moulding on some steps (pale stone)
      if (i % 4 === 0) put('stonePale', boxGeo(14.5, 0.06, 0.1), { pos: [0, top - 0.03, zFront + 0.03], tintFn: stairTint });
    }
    // cheek walls / balustrades flanking stairs
    const cheekShapePts = [[-16.0, -1.3], [-6.05, -1.3], [-6.05, 1.0], [-9.0, 1.32], [-16.0, 2.74]];
    for (const s of [-1, 1]) {
      const shape = polyShape(cheekShapePts);
      const g = extrudeGeo(shape, 0.86, { curveSegments: 2 });
      // local x -> world z, local z -> -world x; place so x spans 7.2..8.06 (right) or -8.06..-7.2 (left)
      put('stoneDark', g, { pos: [s > 0 ? 8.06 : -7.2, 0, 0], rot: [0, -Math.PI / 2, 0], tintFn: tintDark });
      // sloped pale coping
      const cop = polyShape([[-16.0, 2.7], [-9.0, 1.28], [-6.05, 0.96], [-6.05, 1.13], [-9.0, 1.45], [-16.0, 2.9]]);
      put('stonePale', extrudeGeo(cop, 1.0, { curveSegments: 2 }), { pos: [s > 0 ? 8.13 : -7.13, 0, 0], rot: [0, -Math.PI / 2, 0], tintFn: tintPale });
      // blind gothic panels on outer cheek face
      for (let k = 0; k < 5; k++) {
        const z = -7.4 - k * 1.65;
        const yTop = lerp(1.1, 2.75, (z + 6.05) / -9.95) - 0.35;
        const yBase = Math.max(0.25, yTop - 1.15);
        const fr = archFrameShape(0.28, yBase + 0.55, 0.2, 0.4, 0.24, yBase, 6);
        put('stonePale', extrudeGeo(fr, 0.12, { curveSegments: 6 }), { pos: [s * 8.08, 0, z], rot: [0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0], tintFn: tintPale });
      }
      // newel posts: bottom & top
      for (const [nz, ny, nh] of [[-6.5, 0.86, 1.35], [-15.7, 2.45, 1.35]]) {
        putBox('stonePale', s * 7.64, ny, nz, 0.92, nh, 0.92, { tintFn: tintPale });
        putBox('stonePale', s * 7.64, ny + nh / 2 + 0.08, nz, 1.08, 0.16, 1.08, { tintFn: tintPale });
        B.push({ pos: [s * 7.64, ny + nh / 2 + 0.14, nz] });
        addPinnacle(0, 0, 0, 0.68, 1.35, { mat: 'stonePale', tintFn: tintPale });
        B.pop();
      }
      // rubble chips near stair edges (outside the walking path)
      for (const [rx, rz, rs] of [[s * 6.55, -8.3, 0.34], [s * 6.8, -11.6, 0.3], [s * 5.9, -14.2, 0.26], [s * 6.9, -6.7, 0.3]]) {
        const stairY = lerp(WORLD.stairs.topY, WORLD.stairs.bottomY, clamp((rz - WORLD.stairs.topZ) / (WORLD.stairs.bottomZ - WORLD.stairs.topZ), 0, 1));
        put('stoneRubble', boxGeo(rs * 2.2, rs * 1.2, rs * 1.7), { pos: [rx, stairY + rs * 0.35, rz], rot: [0.12, rx * 0.8, 0.18], tintFn: tintRubble });
      }
    }
    // colliders: stair rails, landing side blocks
    colliders.push(
      { type: 'box', minX: 7.2, maxX: 8.35, minZ: -16.3, maxZ: -5.8, tag: 'stairRail' },
      { type: 'box', minX: -8.35, maxX: -7.2, minZ: -16.3, maxZ: -5.8, tag: 'stairRail' },
      { type: 'box', minX: 8.2, maxX: 20.9, minZ: -22.3, maxZ: -15.85, tag: 'terrace' },
      { type: 'box', minX: -20.9, maxX: -8.2, minZ: -22.3, maxZ: -15.85, tag: 'terrace' },
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  B. WEST FACADE — portal, gallery, rose, gable, buttresses, towers, spire
  // ═══════════════════════════════════════════════════════════════════════════
  const P_SPRING = 6.5, P_RISE0 = 4.7, P_RING_W = 0.72, P_RING_D = 0.36, P_RINGS = 5;

  function buildPortal() {
    const spring = P_SPRING;
    // portal orders (telescoping archivolts receding to the wall opening |x|<=3.2, apex 11.2)
    for (let i = 0; i < P_RINGS; i++) {
      const wIn = 3.2 + i * P_RING_W;
      const wOut = wIn + P_RING_W;
      const riseIn = P_RISE0 + i * 0.6;
      const riseOut = riseIn + 0.6;
      const z0 = FZ + i * P_RING_D;
      const zF = z0 + P_RING_D;
      const shape = archFrameShape(wIn, wOut, spring, riseIn, riseOut, FLOOR, 12);
      put('stonePale', extrudeGeo(shape, P_RING_D, { curveSegments: 12 }), { pos: [0, 0, z0], tintFn: tintPale });
      // roll moulding along outer front edge
      const rollPts = archCurve(wOut - 0.09, spring, riseOut - 0.08, 12).map(([x, y]) => [x, y, zF + 0.035]);
      put('stonePale', tubeAlong(rollPts, 0.085, { sides: 8, caps: true, uvScale: 0.7 }), { tintFn: tintPale });
      // inner bead along inner front edge
      const beadPts = archCurve(wIn + 0.07, spring, riseIn + 0.06, 12).map(([x, y]) => [x, y, zF + 0.02]);
      put('stonePale', tubeAlong(beadPts, 0.055, { sides: 6, caps: true, uvScale: 0.7 }), { tintFn: tintPale });
      // jamb colonnettes on front face (orders 0..3)
      if (i < P_RINGS - 1) {
        for (const s of [-1, 1]) {
          const x = s * (wIn + 0.16);
          put('stonePale', latheGeo([[0.13, 0], [0.13, 0.16], [0.09, 0.24], [0.09, 0.42], [0.11, 0.5]], { segments: 10 }), { pos: [x, FLOOR, zF + 0.03], tintFn: tintPale });
          put('stonePale', cylinderGeo(0.075, 0.09, spring - FLOOR - 1.0, 8), { pos: [x, (spring + FLOOR) / 2 + 0.42, zF + 0.03], tintFn: tintPale });
          put('stonePale', latheGeo([[0.075, 0], [0.1, 0.08], [0.15, 0.18], [0.15, 0.28], [0.16, 0.34], [0.2, 0.42]], { segments: 10 }), { pos: [x, spring - 0.58, zF + 0.03], tintFn: tintPale });
          putBox('stonePale', x, spring + 0.02, zF + 0.03, 0.42, 0.16, 0.38, { tintFn: tintPale });
        }
      }
    }
    // crockets along outermost hood mould
    for (const s of [-1, 1]) {
      const arch = archCurve(6.8, spring, 4.7 + 3.0, 14);
      for (let k = 2; k < 11; k++) {
        const p = arch[s < 0 ? k : arch.length - 1 - k];
        if (!p) continue;
        B.add('stonePale', sphereGeo(0.14, 0.2, 0.14, 6, 5), { pos: [p[0] * 1.015, p[1] + 0.1, -20.08], tintFn: tintPale });
      }
    }
    // lintel + tympanum inside the wall thickness
    put('stonePale', boxGeo(6.55, 0.55, 0.62), { pos: [0, 8.02, -23.02], tintFn: tintPale });
    // frieze band of small quatrefoils on lintel
    for (let k = -2; k <= 2; k++) {
      put('stonePale', torusGeo(0.14, 0.045, 10, 5), { pos: [k * 1.15, 8.02, -22.68], tintFn: tintPale });
      put('stonePale', sphereGeo(0.06, 0.06, 0.05, 6, 5), { pos: [k * 1.15, 8.02, -22.68], tintFn: tintPale });
    }
    const tymPts = archSlabPts(3.12, spring, P_RISE0 - 0.02, 8.28, 14);
    if (tymPts) {
      const tymShape = polyShape(tymPts);
      put('stonePale', extrudeGeo(tymShape, 0.42, { curveSegments: 10 }), { pos: [0, 0, -23.3], tintFn: tintPale });
      // tympanum relief: central veiled figure in mandorla, flanking angels, crowd
      B.push({ pos: [0, 8.35, -22.84] });
      // mandorla disc
      B.add('stonePale', latheGeo([[0.82, 0], [0.86, 0.06], [0.8, 0.12], [0.6, 0.14]], { segments: 20 }), { rot: [Math.PI / 2, 0, 0], pos: [0, 1.75, -0.02], tintFn: tintPale });
      B.pop();
      addRobeFigure(0, 8.55, -22.72, 1.85, { detail: 'mid', crown: true, arms: 'pray', halo: true, tintFn: tintPale, seed: 4 });
      addRobeFigure(-1.42, 8.7, -22.76, 1.15, { detail: 'low', arms: 'pray', yaw: 0.2, tintFn: tintPale, seed: 5, tiltZ: 0.08 });
      addRobeFigure(1.42, 8.7, -22.76, 1.15, { detail: 'low', arms: 'pray', yaw: -0.2, tintFn: tintPale, seed: 6, tiltZ: -0.08 });
      addRobeFigure(-0.68, 8.98, -22.78, 0.8, { detail: 'low', arms: 'pray', tintFn: tintPale, seed: 8 });
      addRobeFigure(0.68, 8.98, -22.78, 0.8, { detail: 'low', arms: 'pray', tintFn: tintPale, seed: 9 });
      // small arch band inside tympanum
      const innerArc = archCurve(2.35, 8.55, 2.35, 10).map(([x, y]) => [x, y, -22.84]);
      put('stonePale', tubeAlong(innerArc, 0.07, { sides: 6 }), { tintFn: tintPale });
      // pierced trefoil lighting in tympanum centre (dim warm glow)
      put('ember', new THREE.CircleGeometry(0.16, 12), { pos: [0, 10.35, -22.86], tint: [1, 0.8, 0.55] });
    }
    // jamb figures on the outermost porch front (ring 4): pedestals, figures, canopies
    for (const s of [-1, 1]) {
      const jx = s * 6.38;
      putBox('stonePale', jx, FLOOR + 0.46, -19.94, 0.96, 0.92, 0.72, { tintFn: tintPale });
      putBox('stonePale', jx, FLOOR + 0.95, -19.94, 1.08, 0.14, 0.84, { tintFn: tintPale });
      addRobeFigure(jx, FLOOR + 1.02, -19.9, 2.7, { crown: s < 0, arms: s < 0 ? 'sword' : 'pray', yaw: -s * 0.12, tintFn: tintPale, seed: 12 + s });
      // canopy: gablet + pinnacle
      B.push({ pos: [jx, FLOOR + 3.72, -19.9] });
      B.add('stonePale', boxGeo(1.02, 0.2, 0.86), { pos: [0, 0.1, 0], tintFn: tintPale });
      B.add('stonePale', extrudeGeo(polyShape([[-0.55, 0.22], [0, 0.92], [0.55, 0.22]]), 0.42, { curveSegments: 2 }), { pos: [0, 0, 0], tintFn: tintPale });
      B.pop();
      addPinnacle(jx, FLOOR + 4.62, -19.9, 0.46, 1.15, { mat: 'stonePale', tintFn: tintPale });
    }
    // outer arch spandrel reliefs: quatrefoil discs between arch and gallery cornice
    for (const s of [-1, 1]) {
      for (const [qx, qy] of [[7.55, 12.7], [9.0, 13.3]]) {
        B.push({ pos: [s * qx, qy, -21.92], rot: [0, 0, 0] });
        B.add('stonePale', torusGeo(0.34, 0.1, 16, 6), { tintFn: tintPale });
        B.add('stonePale', sphereGeo(0.15, 0.15, 0.1, 8, 6), { tintFn: tintPale });
        B.pop();
      }
    }
    // great doors, swung inward (wood + iron straps + ring handles + carving)
    const doorLeaf = (s) => {
      // hinge position; leaf extends from hinge toward -s (center) when closed; rotate inward around hinge
      const hx = s * 3.1, hz = -22.62;
      const openAngle = 1.5; // ~86° inward
      // closed direction: (-s, 0, 0); after rotating by openAngle toward -Z (inward):
      // dir = (-s * cos(a), 0, -sin(a))
      const dx = -s * Math.cos(openAngle), dz = -Math.sin(openAngle);
      const yaw = Math.atan2(-dz, dx); // rotation Y that maps local +X to (dx, dz): local x -> (cosθ, -sinθ) => θ = atan2(-dz, dx)
      B.push({ pos: [hx, FLOOR, hz], rot: [0, yaw, 0] });
      const leafW = 3.0, leafH = 6.35;
      B.add('wood', boxGeo(leafW, leafH, 0.17), { pos: [leafW / 2, leafH / 2, 0], tintFn: (x, y, z, o) => { o[0] = 0.8; o[1] = 0.72; o[2] = 0.66; return o; } });
      // recessed carved panels
      for (let k = 0; k < 4; k++) {
        const py = 0.85 + k * 1.42;
        B.add('wood', boxGeo(1.9, 1.05, 0.08), { pos: [leafW / 2, py, 0.115], tintFn: (x, y, z, o) => { o[0] = 0.74; o[1] = 0.68; o[2] = 0.64; return o; } });
        B.add('iron', boxGeo(2.0, 0.09, 0.06), { pos: [leafW / 2, py + 0.58, 0.13] });
        B.add('iron', boxGeo(2.0, 0.09, 0.06), { pos: [leafW / 2, py - 0.58, 0.13] });
        B.add('iron', boxGeo(0.09, 1.1, 0.06), { pos: [leafW / 2 - 0.95, py, 0.13] });
        B.add('iron', boxGeo(0.09, 1.1, 0.06), { pos: [leafW / 2 + 0.95, py, 0.13] });
      }
      // iron straps and studs
      for (const sy of [0.55, 2.1, 3.7, 5.3, 6.1]) {
        B.add('iron', boxGeo(3.0, 0.16, 0.07), { pos: [leafW / 2, sy, 0.12] });
        for (let k = 0; k < 8; k++) B.add('iron', sphereGeo(0.055, 0.055, 0.045, 6, 5), { pos: [0.22 + k * 0.37, sy, 0.165] });
      }
      // ring handle
      B.add('iron', torusGeo(0.24, 0.045, 16, 7), { pos: [leafW - 0.45, 3.05, 0.2] });
      B.add('iron', sphereGeo(0.1, 0.1, 0.06, 8, 6), { pos: [leafW - 0.45, 3.34, 0.16] });
      B.pop();
      return { dx, dz };
    };
    doorLeaf(-1); doorLeaf(1);
    colliders.push(
      { type: 'box', minX: -20.8, maxX: -3.2, minZ: -23.6, maxZ: -21.75, tag: 'facadeWall' },
      { type: 'box', minX: 3.2, maxX: 20.8, minZ: -23.6, maxZ: -21.75, tag: 'facadeWall' },
      { type: 'box', minX: -4.4, maxX: -3.0, minZ: -25.9, maxZ: -22.4, tag: 'doorLeaf' },
      { type: 'box', minX: 3.0, maxX: 4.4, minZ: -25.9, maxZ: -22.4, tag: 'doorLeaf' },
    );
  }

  function buildGalleryRoseGable() {
    // ── Gallery of Kings: y 14.65..20.0, x -8.9..8.9, in front of wall ──────
    const gx = 8.9; // half span
    // dark recessed back wall
    putBox('stoneDark', 0, 17.35, -21.72, gx * 2 + 0.4, 4.6, 0.42, { tintFn: (x, y, z, o) => { o[0] = 0.55; o[1] = 0.58; o[2] = 0.62; return o; } });
    // cornice below (with corbels) and above
    putBox('stonePale', 0, 14.92, -20.98, gx * 2 + 1.5, 0.52, 1.7, { tintFn: tintPale });
    putBox('stonePale', 0, 14.58, -21.32, gx * 2 + 1.1, 0.26, 1.1, { tintFn: tintPale });
    for (let k = 0; k < 23; k++) {
      const bx = -gx - 0.4 + k * ((gx * 2 + 0.8) / 22);
      putBox('stonePale', bx, 14.44, -21.24, 0.32, 0.36, 0.62, { tintFn: tintPale });
      put('stonePale', coneGeo(0.16, 0.36, 4), { pos: [bx, 14.24, -21.34], rot: [Math.PI, 0, Math.PI / 4], tintFn: tintPale });
    }
    putBox('stonePale', 0, 19.82, -20.98, gx * 2 + 1.6, 0.46, 1.75, { tintFn: tintPale });
    putBox('stonePale', 0, 20.1, -21.24, gx * 2 + 1.2, 0.22, 1.2, { tintFn: tintPale });
    // balustrade on gallery cornice front
    for (let k = 0; k <= 22; k++) {
      const bx = -gx - 0.4 + k * ((gx * 2 + 0.8) / 22);
      put('stonePale', latheGeo([[0.1, 0], [0.13, 0.12], [0.07, 0.34], [0.13, 0.56], [0.11, 0.68], [0.14, 0.76]], { segments: 8 }), { pos: [bx, 15.18, -20.28], tintFn: tintPale });
    }
    putBox('stonePale', 0, 16.02, -20.28, gx * 2 + 1.1, 0.13, 0.3, { tintFn: tintPale });
    // 11 canopied niches with kings
    const bays = 11;
    const span = gx * 2;
    const bayW = span / bays;
    for (let k = 0; k <= bays; k++) {
      const cx = -gx + k * bayW;
      // colonnette
      put('stonePale', cylinderGeo(0.12, 0.15, 3.3, 8), { pos: [cx, 17.25, -21.04], tintFn: tintPale });
      put('stonePale', latheGeo([[0.16, 0], [0.2, 0.12], [0.14, 0.2], [0.19, 0.32], [0.24, 0.42]], { segments: 8 }), { pos: [cx, 18.85, -21.04], tintFn: tintPale });
      putBox('stonePale', cx, 18.98, -21.04, 0.5, 0.16, 0.5, { tintFn: tintPale });
      if (k < bays) {
        const bcx = cx + bayW / 2;
        // arch opening frame
        const fr = archFrameShape(bayW / 2 - 0.2, bayW / 2 - 0.03, 17.75, 1.0, 1.12, 15.6, 8);
        put('stonePale', extrudeGeo(fr, 0.24, { curveSegments: 8 }), { pos: [bcx, 0, -21.16], tintFn: tintPale });
        // small gable canopy above niche
        const gable = polyShape([[-0.58, 0], [0, 0.56], [0.58, 0]]);
        put('stonePale', extrudeGeo(gable, 0.3, { curveSegments: 2 }), { pos: [bcx, 19.2, -21.1], tintFn: tintPale });
        for (const sx of [-1, 1]) B.add('stonePale', sphereGeo(0.085, 0.11, 0.085, 6, 5), { pos: [bcx + sx * 0.42, 19.46, -20.95], tintFn: tintPale });
        B.add('stonePale', sphereGeo(0.07, 0.1, 0.07, 6, 5), { pos: [bcx, 19.84, -20.95], tintFn: tintPale });
        // corbel under figure
        putBox('stonePale', bcx, 15.72, -21.35, 1.0, 0.34, 0.76, { tintFn: tintPale });
        put('stonePale', coneGeo(0.3, 0.42, 4), { pos: [bcx, 15.36, -21.35], rot: [Math.PI, 0.78, 0], tintFn: tintPale });
        // king figure (some ruined: headless / leaning)
        const unlucky = (k === 3 || k === 7 || k === 9);
        const missingHead = (k === 3 || k === 9);
        addRobeFigure(bcx, 15.9, -21.36, 1.98, {
          detail: 'low', crown: !missingHead, arms: unlucky ? 'broken' : (k % 3 === 0 ? 'sword' : (k % 3 === 1 ? 'pray' : 'staff')),
          headless: missingHead, tiltZ: unlucky ? (k === 7 ? 0.16 : 0.05) : (rnd() - 0.5) * 0.05, yaw: (rnd() - 0.5) * 0.16,
          tintFn: tintPale, seed: 100 + k, halo: false,
        });
      }
    }
    // gallery was set at z -21..-21.4 in front of the main wall (main wall front -22) — add solid backing behind cornice
    // ── Rose window: centre (0, 25.5, -21.2), radius 5.4 ─────────────────────
    const RC = { x: 0, y: 25.5, z: -21.2, r: 5.4 };
    // wall with circular hole
    const rw = polyShape([[-10.6, 20.0], [10.6, 20.0], [10.6, 31.6], [-10.6, 31.6]]);
    const hole = new THREE.Path(); hole.absarc(0, 25.5, 5.48, 0, Math.PI * 2, true); rw.holes.push(hole);
    put('stone', extrudeGeo(rw, 1.4, { curveSegments: 40 }), { pos: [0, 0, -23.4], tintFn: tintExt });
    // pointed arch frame around rose (pale stone), projecting
    const archFr = archFrameShape(8.2, 8.95, 21.0, 10.6, 11.1, 20.05, 14);
    put('stonePale', extrudeGeo(archFr, 0.86, { curveSegments: 14 }), { pos: [0, 0, -22.04], tintFn: tintPale });
    // hood moulding + crockets on arch frame
    for (const s of [-1, 1]) {
      const arc = archCurve(9.0, 21.0, 11.0, 16);
      for (let k = 0; k < 8; k++) {
        const p = arc[s < 0 ? k + 1 : arc.length - 2 - k];
        if (p && p[1] > 21.2) B.add('stonePale', sphereGeo(0.15, 0.22, 0.15, 6, 5), { pos: [p[0] * 1.01, p[1] + 0.08, -21.15], tintFn: tintPale });
      }
    }
    // circular frame moldings
    put('stonePale', ringExtrude(5.42, 5.82, 0.8, 48), { pos: [0, 25.5, -22.0], tintFn: tintPale });
    put('stonePale', ringExtrude(5.82, 6.16, 1.1, 48), { pos: [0, 25.5, -22.0], tintFn: tintPale });
    put('stonePale', ringExtrude(6.16, 6.58, 1.42, 48), { pos: [0, 25.5, -22.0], tintFn: tintPale });
    // outer carved rosettes around ring
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2 + 0.13;
      B.add('stonePale', sphereGeo(0.27, 0.27, 0.16, 6, 4), { pos: [Math.cos(a) * 6.62, 25.5 + Math.sin(a) * 6.62, -20.76], tintFn: tintPale });
      B.add('stonePale', torusGeo(0.24, 0.07, 8, 4), { pos: [Math.cos(a) * 6.62, 25.5 + Math.sin(a) * 6.62, -20.5], tintFn: tintPale });
    }
    // glowing glass disc at z=-21.2
    const glassGeo = new THREE.CircleGeometry(RC.r, Math.max(48, Math.round(72 * det)));
    put('glassRose', glassGeo, { pos: [RC.x, RC.y, RC.z], tint: undefined, noTint: true });
    // tracery in front of glass (z ≈ -20.95 .. -20.6)
    const traceryZ = -20.84;
    // spokes
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      B.push({ pos: [0, 25.5, traceryZ], rot: [0, 0, a] });
      B.add('stonePale', boxGeo(0.24, 4.25, 0.36), { pos: [0, 2.82, 0], tintFn: tintPale });
      B.pop();
    }
    // rings in front
    for (const [rIn, rOut, d, zz] of [[1.56, 1.84, 0.42, -21.02], [3.1, 3.34, 0.34, -20.94], [4.84, 5.12, 0.46, -20.9], [0.42, 0.86, 0.46, -20.98]]) {
      put('stonePale', ringExtrude(rIn, rOut, d, 48), { pos: [0, 25.5, zz], tintFn: tintPale });
    }
    // hub boss
    put('stoneDark', cylinderGeo(0.42, 0.5, 0.34, 16), { pos: [0, 25.5, -20.84], rot: [Math.PI / 2, 0, 0], tintFn: tintDark });
    put('stonePale', sphereGeo(0.24, 0.24, 0.2, 10, 7), { pos: [0, 25.5, -20.64], tintFn: tintPale });
    // trefoil cusps between spokes at r≈3.95
    for (let k = 0; k < 12; k++) {
      const a = ((k + 0.5) / 12) * Math.PI * 2;
      B.push({ pos: [Math.cos(a) * 3.95, 25.5 + Math.sin(a) * 3.95, -20.88], rot: [0, 0, a] });
      B.add('stonePale', sphereGeo(0.26, 0.34, 0.18, 6, 4), { tintFn: tintPale });
      B.add('stonePale', sphereGeo(0.15, 0.17, 0.16, 5, 3), { pos: [0.28, 0.1, 0], tintFn: tintPale });
      B.add('stonePale', sphereGeo(0.15, 0.17, 0.16, 5, 3), { pos: [-0.28, 0.1, 0], tintFn: tintPale });
      B.pop();
    }
    // spandrel relief rosettes between arch and wall edges
    for (const s of [-1, 1]) {
      for (const [qx, qy, qr] of [[9.75, 21.8, 0.52], [9.55, 24.9, 0.42], [8.9, 19.7, 0.36]]) {
        B.push({ pos: [s * qx, qy, -21.95] });
        B.add('stonePale', torusGeo(qr, qr * 0.28, 16, 6), { tintFn: tintPale });
        B.add('stonePale', sphereGeo(qr * 0.5, qr * 0.5, qr * 0.3, 8, 6), { tintFn: tintPale });
        B.pop();
      }
    }

    // ── Gable: base 31.6, apex 37.0, x ±9.8 ─────────────────────────────────
    const gablePts = [[-9.8, 31.55], [9.8, 31.55], [9.8, 32.35], [0, 37.0], [-9.8, 32.35]];
    put('stone', extrudeGeo(polyShape(gablePts), 0.95, { curveSegments: 2 }), { pos: [0, 0, -22.02], tintFn: tintExt });
    // raking cornice tubes
    for (const s of [-1, 1]) {
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        pts.push([s * lerp(9.75, 0.0, t), lerp(32.4, 37.02, t) + 0.12, -21.0]);
      }
      put('stonePale', tubeAlong(pts, 0.2, { sides: 8, caps: true, uvScale: 0.7 }), { tintFn: tintPale });
      // crockets along slope
      for (let k = 1; k <= 8; k++) {
        const t = k / 9.2;
        const px = s * lerp(9.55, 0.35, t), py = lerp(32.75, 36.95, t) + 0.28;
        B.add('stonePale', sphereGeo(0.16, 0.26, 0.16, 6, 5), { pos: [px, py, -20.98], rot: [0, 0, -s * 0.72], tintFn: tintPale });
      }
    }
    // oculus in gable
    put('stoneDark', cylinderGeo(1.0, 1.0, 0.3, 20), { pos: [0, 34.15, -21.32], rot: [Math.PI / 2, 0, 0], tintFn: tintDark });
    put('stonePale', torusGeo(0.92, 0.19, 24, 8), { pos: [0, 34.15, -21.05], tintFn: tintPale });
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI / 3 + 0.4;
      B.push({ pos: [0, 34.15, -21.12], rot: [0, 0, a] });
      B.add('stonePale', boxGeo(0.13, 1.5, 0.2), { tintFn: tintPale });
      B.pop();
    }
    put('stonePale', sphereGeo(0.24, 0.24, 0.16, 10, 7), { pos: [0, 34.15, -21.02], tintFn: tintPale });
    // gable apex finial + cross
    putBox('stonePale', 0, 37.0, -21.5, 0.6, 0.7, 0.6, { tintFn: tintPale });
    put('stonePale', cylinderGeo(0.14, 0.2, 2.3, 8), { pos: [0, 38.2, -21.5], tintFn: tintPale });
    put('stonePale', boxGeo(1.35, 0.18, 0.2), { pos: [0, 38.65, -21.5], tintFn: tintPale });
    for (const sx of [-1, 1]) put('stonePale', sphereGeo(0.17, 0.17, 0.17, 8, 6), { pos: [sx * 0.72, 38.65, -21.5], tintFn: tintPale });
    put('gold', sphereGeo(0.22, 0.22, 0.22, 12, 8), { pos: [0, 38.65, -21.42] });
    // gable corner pinnacles
    for (const s of [-1, 1]) {
      addPinnacle(s * 9.55, 31.7, -21.25, 1.0, 7.2, { mat: 'stonePale', tintFn: tintPale, cross: true });
    }
  }

  function buildPortalButtresses() {
    for (const s of [-1, 1]) {
      const bx = s * 9.7;
      // stage 1
      putBox('stone', bx, 8.3, -21.32, 1.7, 12.8, 1.36, { tintFn: tintExt });
      putBox('stonePale', bx, 14.76, -21.28, 1.9, 0.24, 1.56, { tintFn: tintPale });
      // stage 2
      putBox('stone', bx, 17.45, -21.52, 1.48, 5.4, 0.96, { tintFn: tintExt });
      putBox('stonePale', bx, 20.24, -21.48, 1.68, 0.24, 1.16, { tintFn: tintPale });
      // stage 3
      putBox('stone', bx, 26.0, -21.62, 1.24, 11.6, 0.76, { tintFn: tintExt });
      putBox('stonePale', bx, 31.86, -21.58, 1.46, 0.26, 0.96, { tintFn: tintPale });
      // pinnacle
      B.push({ pos: [bx, 31.98, -21.66] });
      addPinnacle(0, 0, 0, 1.12, 8.2, { mat: 'stonePale', tintFn: tintPale, cross: true });
      B.pop();
      // niche on stage 1 front: y 3.3..6.6
      const ny0 = 3.25, ny1 = 6.45, nw = 0.62;
      const recess = archShape(nw, ny1 - 0.95, 0.95, ny0, 10);
      put('stoneDark', extrudeGeo(recess, 0.12), { pos: [bx, 0, -20.63], tintFn: (x, y, z, o) => { o[0] = 0.34; o[1] = 0.37; o[2] = 0.4; return o; } });
      const nf = archFrameShape(nw, nw + 0.28, ny1 - 0.95, 0.95, 1.1, ny0, 10);
      put('stonePale', extrudeGeo(nf, 0.3, { curveSegments: 10 }), { pos: [bx, 0, -20.68], tintFn: tintPale });
      // colonnettes in niche
      for (const sx of [-1, 1]) {
        put('stonePale', cylinderGeo(0.07, 0.085, ny1 - ny0 - 0.6, 8), { pos: [bx + sx * (nw + 0.12), (ny0 + ny1) / 2, -20.36], tintFn: tintPale });
        put('stonePale', latheGeo([[0.08, 0], [0.11, 0.08], [0.16, 0.2], [0.17, 0.3], [0.21, 0.38]], { segments: 8 }), { pos: [bx + sx * (nw + 0.12), ny1 - 0.72, -20.36], tintFn: tintPale });
      }
      putBox('stonePale', bx, ny0 - 0.08, -20.36, 1.35, 0.24, 0.8, { tintFn: tintPale });
      // statue in niche
      addRobeFigure(bx, ny0 + 0.04, -20.34, 2.72, { crown: s < 0, arms: s < 0 ? 'pray' : 'sword', tintFn: tintPale, seed: 31 + s, yaw: -s * 0.1 });
      // canopy above niche
      B.push({ pos: [bx, ny1 + 0.68, -20.62] });
      B.add('stonePale', boxGeo(1.5, 0.22, 0.9), { pos: [0, 0.11, 0], tintFn: tintPale });
      B.add('stonePale', extrudeGeo(polyShape([[-0.75, 0.22], [0, 0.95], [0.75, 0.22]]), 0.4, { curveSegments: 2 }), { pos: [0, 0.22, -0.1], tintFn: tintPale });
      B.pop();
      addPinnacle(bx, ny1 + 1.38, -20.56, 0.52, 1.7, { mat: 'stonePale', tintFn: tintPale });
      // blind arcade panels below niche (y 2.1..2.9)
      for (const dy of [2.32, 2.72]) {
        putBox('stonePale', bx, dy, -20.62, 1.36, 0.08, 0.14, { tintFn: tintPale });
      }
      // narrow wall strip between portal (6.8) and buttress (8.85): blind niches
      for (const [ny, nh] of [[3.5, 3.1], [8.4, 3.7], [15.6, 3.0]]) {
        const ax = s * 7.82;
        const fr = archFrameShape(0.55, 0.74, ny + nh - 0.85, 0.85, 1.02, ny, 8);
        put('stonePale', extrudeGeo(fr, 0.22, { curveSegments: 8 }), { pos: [ax, 0, -22.02], tintFn: tintPale });
        put('stoneDark', archSlabGeo(0.54, ny + nh - 0.85, 0.85, ny, 0.1), { pos: [ax, 0, -21.99], tintFn: (x, y, z, o) => { o[0] = 0.36; o[1] = 0.39; o[2] = 0.42; return o; } });
        put('stonePale', cylinderGeo(0.07, 0.085, nh - 0.95, 8), { pos: [ax, ny + (nh - 0.95) / 2, -21.82], tintFn: tintPale });
        if (ny < 9) {
          addRobeFigure(ax, ny + 0.05, -21.72, 2.25, { detail: 'low', arms: ny < 5 ? 'pray' : 'staff', tintFn: tintPale, seed: 55 + ny });
        }
        B.push({ pos: [ax, ny + nh - 0.1, -21.88] });
        B.add('stonePale', extrudeGeo(polyShape([[-0.45, 0], [0, 0.5], [0.45, 0]]), 0.24, { curveSegments: 2 }), { tintFn: tintPale });
        B.pop();
      }
    }
  }

  function buildTower(side, ruined) {
    const cx = side * TOWER_X;
    const innerX = cx - side * (TOWER_HW - 0.35);
    const outerX = cx + side * (TOWER_HW - 0.35);
    const topY = ruined ? 34.3 : 42.0;
    // main shaft
    putBox('stone', cx, (FLOOR + topY) / 2, -26.7, TOWER_HW * 2, topY - FLOOR, 9.6, { tintFn: tintExt });
    // plinth course
    putBox('stoneDark', cx, FLOOR + 0.35, -26.65, TOWER_HW * 2 + 0.5, 0.7, 9.9, { tintFn: tintDark });
    putBox('stonePale', cx, FLOOR + 0.76, -26.65, TOWER_HW * 2 + 0.62, 0.16, 10.0, { tintFn: tintPale });
    // corner buttresses on front face (projecting toward +Z)
    for (const bx of [innerX, outerX]) {
      // stage 1
      putBox('stone', bx, 8.3, -21.2, 1.34, 12.8, 1.5, { tintFn: tintExt });
      putBox('stonePale', bx, 14.74, -21.16, 1.52, 0.22, 1.66, { tintFn: tintPale });
      // stage 2
      putBox('stone', bx, 21.6, -21.42, 1.16, 13.4, 1.04, { tintFn: tintExt });
      putBox('stonePale', bx, 28.5, -21.38, 1.36, 0.24, 1.22, { tintFn: tintPale });
      // stage 3
      putBox('stone', bx, ruined ? 31.4 : 35.3, -21.58, 0.96, ruined ? 6.2 : 13.6, 0.8, { tintFn: tintExt });
      if (!ruined) putBox('stonePale', bx, 42.1, -21.54, 1.16, 0.24, 0.98, { tintFn: tintPale });
      // blind arch panel on stage 1 front
      const fr = archFrameShape(0.34, 0.63, 4.4, 1.5, 1.66, 2.9, 8);
      put('stonePale', extrudeGeo(fr, 0.16, { curveSegments: 8 }), { pos: [bx, 0, -20.47], tintFn: tintPale });
      put('stoneDark', archSlabGeo(0.33, 4.4, 1.5, 2.9, 0.1), { pos: [bx, 0, -20.44], tintFn: (x, y, z, o) => { o[0] = 0.36; o[1] = 0.39; o[2] = 0.42; return o; } });
    }
    // string courses
    for (const sy of [14.74, 28.52]) {
      putBox('stonePale', cx, sy, -21.78, TOWER_HW * 2 + 0.2, 0.36, 0.38, { tintFn: tintPale });
      putBox('stoneDark', cx, sy - 0.3, -21.84, TOWER_HW * 2 + 0.1, 0.24, 0.28, { tintFn: tintDark });
    }
    if (!ruined) {
      putBox('stonePale', cx, 40.9, -21.78, TOWER_HW * 2 + 0.2, 0.42, 0.44, { tintFn: tintPale });
      for (let k = 0; k < 9; k++) {
        const bx = cx - 3.9 + k * 0.975;
        putBox('stonePale', bx, 40.5, -21.9, 0.34, 0.34, 0.5, { tintFn: tintPale });
        put('stonePale', coneGeo(0.14, 0.32, 4), { pos: [bx, 40.24, -22.0], rot: [Math.PI, 0, Math.PI / 4], tintFn: tintPale });
      }
    }
    // ── lower twin lancet windows (y 5.6..12.2) ─────────────────────────────
    for (const wx of [cx - 1.58, cx + 1.58]) {
      // dark backing recess
      put('stoneDark', archSlabGeo(0.68, 9.9, 2.5, 5.62, 0.08), { pos: [wx, 0, -21.9], tintFn: (x, y, z, o) => { o[0] = 0.18; o[1] = 0.2; o[2] = 0.23; return o; } });
      // glass
      if (ruined) put('glassLancetBroken', archGlassGeo(0.68, 9.9, 2.5, 5.62, 8), { pos: [wx, 0, -21.78], noTint: true });
      else put('glassAisle', archGlassGeo(0.68, 9.9, 2.5, 5.62, 8), { pos: [wx, 0, -21.78], noTint: true });
      // arch surround
      const fr = archFrameShape(0.68, 0.96, 9.9, 2.5, 2.76, 5.62, 10);
      put('stonePale', extrudeGeo(fr, 0.36, { curveSegments: 10 }), { pos: [wx, 0, -21.9], tintFn: tintPale });
      // mullion + quatrefoil
      putBox('stonePale', wx, 7.95, -21.78, 0.13, 4.6, 0.2, { tintFn: tintPale });
      put('stonePale', torusGeo(0.33, 0.08, 16, 6), { pos: [wx, 10.9, -21.76], tintFn: tintPale });
      putBox('stonePale', wx, 5.52, -21.66, 1.8, 0.2, 0.62, { tintFn: tintPale });
    }
    // ── mid belfry openings (y 16.5..26.4): louvred dark lancets ────────────
    for (const wx of [cx - 1.62, cx + 1.62]) {
      put('stoneDark', archSlabGeo(0.8, 22.4, 4.0, 16.55, 0.12), { pos: [wx, 0, -21.87], tintFn: (x, y, z, o) => { o[0] = 0.1; o[1] = 0.11; o[2] = 0.13; return o; } });
      // louvre slats (angled wood/iron)
      for (let k = 0; k < 9; k++) {
        const sy = 17.2 + k * 0.95;
        B.add('wood', boxGeo(1.48, 0.1, 0.26), { pos: [wx, sy, -21.76], rot: [0.62, 0, 0], tintFn: (x, y, z, o) => { o[0] = 0.5; o[1] = 0.46; o[2] = 0.42; return o; } });
      }
      const fr = archFrameShape(0.8, 1.12, 22.4, 4.0, 4.34, 16.55, 10);
      put('stonePale', extrudeGeo(fr, 0.42, { curveSegments: 10 }), { pos: [wx, 0, -21.92], tintFn: tintPale });
      // jamb colonnettes
      for (const sx of [-1, 1]) {
        put('stonePale', cylinderGeo(0.085, 0.1, 5.5, 8), { pos: [wx + sx * 0.9, 19.8, -21.62], tintFn: tintPale });
        put('stonePale', latheGeo([[0.1, 0], [0.14, 0.1], [0.19, 0.24], [0.2, 0.34], [0.24, 0.44]], { segments: 8 }), { pos: [wx + sx * 0.9, 22.5, -21.62], tintFn: tintPale });
      }
      putBox('stonePale', wx, 16.4, -21.7, 2.2, 0.24, 0.72, { tintFn: tintPale });
    }
    // central shaft / trumeau between belfry openings
    put('stonePale', cylinderGeo(0.24, 0.3, 10.2, 10), { pos: [cx, 21.7, -21.62], tintFn: tintPale });
    put('stonePale', latheGeo([[0.26, 0], [0.36, 0.18], [0.5, 0.4], [0.46, 0.56], [0.58, 0.72]], { segments: 12 }), { pos: [cx, 26.58, -21.62], tintFn: tintPale });
    // quatrefoil oculus band under belfry
    B.push({ pos: [cx, 15.35, -21.84] });
    B.add('stonePale', torusGeo(0.52, 0.14, 18, 7), { tintFn: tintPale });
    B.add('stoneDark', sphereGeo(0.46, 0.46, 0.14, 12, 8), { tintFn: (x, y, z, o) => { o[0] = 0.2; o[1] = 0.22; o[2] = 0.25; return o; } });
    for (let k = 0; k < 4; k++) { B.add('stonePale', sphereGeo(0.17, 0.24, 0.14, 6, 5), { pos: [Math.cos(k * Math.PI / 2 + 0.785) * 0.3, Math.sin(k * Math.PI / 2 + 0.785) * 0.3, -0.02], tintFn: tintPale }); }
    B.pop();

    if (!ruined) {
      // upper stage: two narrow lancets + small rose oculus
      for (const wx of [cx - 1.6, cx + 1.6]) {
        put('stoneDark', archSlabGeo(0.48, 36.4, 2.4, 31.2, 0.08), { pos: [wx, 0, -21.9], tintFn: (x, y, z, o) => { o[0] = 0.15; o[1] = 0.17; o[2] = 0.2; return o; } });
        const fr = archFrameShape(0.48, 0.7, 36.4, 2.4, 2.6, 31.2, 8);
        put('stonePale', extrudeGeo(fr, 0.32, { curveSegments: 8 }), { pos: [wx, 0, -21.9], tintFn: tintPale });
        put('glassLancetBroken', archGlassGeo(0.48, 36.4, 2.4, 31.2, 8), { pos: [wx, 0, -21.78], noTint: true });
        putBox('stonePale', wx, 31.4, -21.68, 1.4, 0.2, 0.54, { tintFn: tintPale });
      }
      B.push({ pos: [cx, 35.2, -21.84] });
      B.add('stonePale', torusGeo(0.62, 0.16, 18, 7), { tintFn: tintPale });
      B.add('stoneDark', sphereGeo(0.55, 0.55, 0.14, 12, 8), { tintFn: (x, y, z, o) => { o[0] = 0.22; o[1] = 0.25; o[2] = 0.28; return o; } });
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3;
        B.add('stonePale', boxGeo(0.11, 0.86, 0.2), { rot: [0, 0, a], tintFn: tintPale });
      }
      put('stonePale', sphereGeo(0.19, 0.19, 0.15, 8, 6), { pos: [0, 0, 0.08], tintFn: tintPale });
      B.pop();
      // top parapet & corner pinnacles
      putBox('stone', cx, 42.35, -26.7, TOWER_HW * 2, 0.9, 9.6, { tintFn: tintExt });
      putBox('stonePale', cx, 42.85, -26.7, TOWER_HW * 2 + 0.34, 0.24, 9.94, { tintFn: tintPale });
      // parapet crenel posts
      for (let k = 0; k < 7; k++) {
        const px = cx - 3.9 + k * 1.3;
        putBox('stone', px, 43.3, -21.95, 0.62, 0.9, 0.62, { tintFn: tintExt });
        putBox('stonePale', px, 43.8, -21.95, 0.74, 0.14, 0.74, { tintFn: tintPale });
      }
      for (const [px, pz] of [[cx - 3.95, -22.15], [cx + 3.95, -22.15], [cx - 3.95, -31.25], [cx + 3.95, -31.25]]) {
        putBox('stone', px, 43.2, pz, 1.3, 1.6, 1.3, { tintFn: tintExt });
        addPinnacle(px, 43.95, pz, 1.15, 4.5, { mat: 'stonePale', tintFn: tintPale, cross: true });
      }
      // small front-face pinnacles
      for (const px of [cx - 1.5, cx + 1.5]) {
        addPinnacle(px, 43.05, -21.93, 0.74, 3.3, { mat: 'stonePale', tintFn: tintPale });
      }
      // ── octagonal spire (42.3 → 56.4) with ribs, crockets, lucarnes, cross ─
      const spBase = 42.28, spTip = 56.4;
      const profile = [[4.45, 42.28], [4.2, 43.0], [3.72, 45.2], [3.0, 48.2], [2.06, 51.6], [1.12, 54.6], [0.32, 56.25], [0.06, 56.42]];
      const spireG = latheGeo(profile, { segments: 8, uvScale: 1 });
      put('stoneDark', spireG, { pos: [cx, 0, -26.7], rot: [0, Math.PI / 8, 0], tintFn: (x, y, z, o) => { const n = 0.9 + 0.2 * Math.sin(x * 0.7 + z * 0.6); o[0] = 0.54 * n; o[1] = 0.6 * n; o[2] = 0.66 * n; return o; } });
      // 8 ribs along spire edges + crockets
      const ridgeAngles = [];
      for (let k = 0; k < 8; k++) ridgeAngles.push(Math.PI / 8 + k * Math.PI / 4);
      for (const a of ridgeAngles) {
        const pts = profile.slice(0, -1).map(([r, y]) => [cx + Math.cos(a) * (r + 0.03), y, -26.7 + Math.sin(a) * (r + 0.03)]);
        put('stonePale', tubeAlong(pts, 0.16, { sides: 6, uvScale: 0.6 }), { tintFn: tintPale });
        for (let k = 2; k < profile.length - 2; k++) {
          const [r, y] = profile[k];
          const rr = r + 0.24;
          B.add('stonePale', sphereGeo(0.18, 0.28, 0.18, 6, 5), { pos: [cx + Math.cos(a) * rr, y + 0.28, -26.7 + Math.sin(a) * rr], rot: [0, -a, 0.2], tintFn: tintPale });
        }
      }
      // lucarnes (gabled dormers) at spire base, four cardinal sides
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        const lx = cx + Math.cos(a) * 3.3, lz = -26.7 + Math.sin(a) * 3.3;
        B.push({ pos: [lx, 43.1, lz], rot: [0, -a + Math.PI / 2, 0] });
        B.add('stonePale', boxGeo(1.28, 2.0, 1.1), { pos: [0, 1.0, 0], tintFn: tintPale });
        B.add('stoneDark', archSlabGeo(0.32, 1.6, 0.5, 0.35, 0.12), { pos: [0, 0.3, 0.56], tintFn: (x, y, z, o) => { o[0] = 0.14; o[1] = 0.16; o[2] = 0.19; return o; } });
        B.add('stonePale', extrudeGeo(polyShape([[-0.85, 0], [0, 1.15], [0.85, 0]]), 1.3, { curveSegments: 2 }), { pos: [0, 2.0, -0.12], tintFn: tintPale });
        B.add('stonePale', sphereGeo(0.13, 0.18, 0.13, 6, 5), { pos: [0, 3.25, 0.4], tintFn: tintPale });
        B.pop();
      }
      // cross on spire top
      putBox('stonePale', cx, 57.0, -26.7, 0.34, 0.9, 0.34, { tintFn: tintPale });
      put('stonePale', cylinderGeo(0.13, 0.18, 2.4, 8), { pos: [cx, 58.0, -26.7], tintFn: tintPale });
      put('stonePale', boxGeo(1.4, 0.18, 0.2), { pos: [cx, 58.45, -26.7], tintFn: tintPale });
      for (const sx of [-1, 1]) put('stonePale', sphereGeo(0.18, 0.18, 0.18, 8, 6), { pos: [cx + sx * 0.74, 58.45, -26.7], tintFn: tintPale });
      put('gold', sphereGeo(0.25, 0.25, 0.25, 12, 8), { pos: [cx, 58.45, -26.62] });
    } else {
      // ── ruined right tower: jagged broken crown, exposed timbers, rubble ──
      // surviving outer corner mass (tall)
      putBox('stone', outerX, 36.2, -23.4, 2.5, 6.0, 2.9, { tintFn: tintExt });
      putBox('stone', outerX - 0.2, 39.6, -24.2, 1.9, 1.8, 2.1, { tintFn: tintExt, rot: [0, 0.2, 0.06] });
      // front-left surviving wall
      putBox('stone', innerX + 0.4, 35.9, -22.6, 2.6, 3.4, 1.8, { tintFn: tintExt });
      putBox('stone', innerX + 0.9, 37.4, -22.7, 1.5, 1.4, 1.4, { tintFn: tintExt, rot: [0, 0, 0.12] });
      // back surviving mass
      putBox('stone', cx - 0.5, 35.9, -28.6, 6.4, 3.6, 4.8, { tintFn: tintExt });
      putBox('stone', cx - 1.8, 37.5, -28.2, 2.8, 1.8, 3.0, { tintFn: tintExt, rot: [0.08, 0.3, -0.1] });
      // low ragged mid-front wall
      putBox('stone', cx + 0.4, 34.9, -22.1, 3.2, 1.5, 0.9, { tintFn: tintExt });
      putBox('stone', cx + 0.7, 35.7, -22.2, 1.6, 1.2, 0.8, { tintFn: tintExt, rot: [0, 0, -0.2] });
      // scattered broken blocks on top
      const rrb = rng(4411);
      for (let k = 0; k < 12; k++) {
        const bx = cx + (rrb() - 0.5) * 7.6, bz = -22.3 - rrb() * 2.6;
        const by = 34.6 + rrb() * 2.0;
        const s = 0.4 + rrb() * 0.7;
        put('stoneRubble', boxGeo(s * 1.8, s * 1.2, s * 1.5), { pos: [bx, by, bz], rot: [rrb() * 0.6, rrb() * 3, rrb() * 0.5], tintFn: tintRubble });
      }
      // exposed broken timbers leaning out
      for (const [tx, ty, tz, rx, ry, rz, len] of [[innerX + 0.3, 35.1, -22.8, 0.5, 0.3, 0.75, 4.2], [cx + 0.8, 34.9, -23.1, -0.3, 0.2, -0.45, 3.6], [outerX - 0.4, 37.2, -22.6, 0.25, 0.3, 0.95, 3.2]]) {
        B.add('wood', boxGeo(0.28, len, 0.28), { pos: [tx, ty + 0.6, tz], rot: [rx, ry, rz], tintFn: (x, y, z, o) => { o[0] = 0.62; o[1] = 0.54; o[2] = 0.46; return o; } });
      }
      // broken gargoyle stub / corbel
      addGargoyle(cx + 2.6, 33.9, -21.6, 0.3, 1.05, { mat: 'stonePale', tintFn: tintPale });
      // broken corner pinnacle stump
      putBox('stonePale', innerX, 36.9, -22.15, 1.1, 2.2, 1.1, { tintFn: tintPale });
      putBox('stonePale', innerX + 0.1, 38.2, -22.15, 0.8, 0.9, 0.8, { tintFn: tintPale, rot: [0, 0.2, 0.18] });
    }

    // outer side face (visible from the flanks): buttress + blind lancets
    const sideX = side * (TOWER_X + TOWER_HW);
    const sideRot = side > 0 ? Math.PI / 2 : -Math.PI / 2; // local +z → outward
    for (const wz of [-25.4, -29.2]) {
      const fr = archFrameShape(0.62, 0.9, 10.3, 2.4, 2.64, 6.2, 8);
      put('stonePale', extrudeGeo(fr, 0.26, { curveSegments: 8 }), { pos: [sideX, 0, wz], rot: [0, sideRot, 0], tintFn: tintPale });
      put('stoneDark', archSlabGeo(0.61, 10.3, 2.4, 6.2, 0.12), { pos: [sideX + side * 0.03, 0, wz], rot: [0, sideRot, 0], tintFn: (x, y, z, o) => { o[0] = 0.2; o[1] = 0.22; o[2] = 0.25; return o; } });
      // mid-height blind lancet above
      const fr2 = archFrameShape(0.5, 0.74, 23.0, 3.2, 3.44, 17.6, 8);
      put('stonePale', extrudeGeo(fr2, 0.24, { curveSegments: 8 }), { pos: [sideX, 0, wz], rot: [0, sideRot, 0], tintFn: tintPale });
      put('stoneDark', archSlabGeo(0.49, 23.0, 3.2, 17.6, 0.12), { pos: [sideX + side * 0.03, 0, wz], rot: [0, sideRot, 0], tintFn: (x, y, z, o) => { o[0] = 0.16; o[1] = 0.18; o[2] = 0.21; return o; } });
    }
    // outer-face buttress strip
    putBox('stone', sideX + side * 0.3, 7.6, -27.3, 0.8, 11.4, 1.4, { tintFn: tintExt });
    putBox('stonePale', sideX + side * 0.3, 13.4, -27.3, 0.94, 0.2, 1.54, { tintFn: tintPale });
    // gargoyles at tower shoulders
    addGargoyle(outerX + side * 0.15, 28.7, -21.4, side > 0 ? 0.3 : -0.3, 1.15, { mat: 'stonePale', tintFn: tintPale });
    addGargoyle(innerX - side * 0.1, 28.7, -21.3, side > 0 ? -0.35 : 0.35, 1.05, { mat: 'stonePale', tintFn: tintPale });
  }

  function buildFacade() {
    buildPortal();
    buildGalleryRoseGable();
    buildPortalButtresses();
    buildTower(-1, false);
    buildTower(1, true);
    // central facade wall backing for portal zone below rose: filled by lower wall built in buildPortalWall
    // colliders: facade wall handled in portal; add tower bases (behind wall anyway)
  }

  // lower wall & spandrel construction (needs to exist before portal/portal-buttress)
  function buildFacadeWall() {
    // lower wall from y=1.9 to 20.0 with portal arch opening (|x|<=3.2, spring 6.5, apex 11.2)
    const shape = archSpandrelShape(10.6, P_SPRING, 20.0, 3.2, P_RISE0, 12);
    put('stone', extrudeGeo(shape, 1.4, { curveSegments: 10 }), { pos: [0, 0, -23.4], tintFn: tintExt });
    for (const s of [-1, 1]) {
      putBox('stone', s * 6.9, 4.2, -22.7, 7.4, 4.6, 1.4, { tintFn: tintExt });
    }
    // central bay side walls behind buttresses (x 8.85..10.6 from z=-22 back to -31.5) — towers cover
    // base course across central bay
    putBox('stoneDark', 0, FLOOR + 0.3, -21.88, 21.2, 0.6, 0.42, { tintFn: tintDark });
    putBox('stonePale', 0, FLOOR + 0.65, -21.82, 21.3, 0.16, 0.52, { tintFn: tintPale });
    // wall top cornice below gable / above rose
    putBox('stonePale', 0, 31.78, -21.86, 21.4, 0.36, 0.56, { tintFn: tintPale });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  C. NAVE EXTERIOR — aisle walls, clerestory, buttresses, flyers, roofs, apse
  // ═══════════════════════════════════════════════════════════════════════════
  const APSE_PTS = [[-7.2, -76.5], [-7.9, -78.8], [-5.6, -81.3], [0, -82.6], [5.6, -81.3], [7.9, -78.8], [7.2, -76.5]];
  const AISLE_BAYS = [
    { z0: -31.5, z1: -29.0, win: false },
    { z0: -29.0, z1: -36.5, win: true, zc: -32.75, broken: false },
    { z0: -36.5, z1: -44.0, win: true, zc: -40.25, broken: true },
    { z0: -44.0, z1: -51.5, win: true, zc: -47.75, broken: false },
    { z0: -51.5, z1: -59.0, win: true, zc: -55.25, broken: true },
    { z0: -59.0, z1: -66.5, win: true, zc: -62.75, broken: false },
    { z0: -66.5, z1: -74.0, win: true, zc: -70.25, broken: false },
    { z0: -74.0, z1: -76.5, win: false },
  ];
  const CLER_BAYS = [
    { z0: -22.0, z1: -29.0, zc: -25.5, broken: false },
    { z0: -29.0, z1: -36.5, zc: -32.75, broken: false },
    { z0: -36.5, z1: -44.0, zc: -40.25, broken: false },
    { z0: -44.0, z1: -51.5, zc: -47.75, broken: true },
    { z0: -51.5, z1: -59.0, zc: -55.25, broken: true },
    { z0: -59.0, z1: -66.5, zc: -62.75, broken: false },
    { z0: -66.5, z1: -76.5, zc: -71.5, broken: false },
  ];
  const COLLAPSED_BAYS = [3, 4]; // bays 3,4 (z -44..-59) roof & vault collapsed
  const AISLE_OUT_X = 11.6, AISLE_WALL_T = 1.4; // inner face 11.6, outer 13.0
  const CLER_IN_X = 7.2, CLER_T = 0.9;

  function buildNaveExterior() {
    for (const side of [-1, 1]) {
      // ── aisle outer walls with lancet windows ────────────────────────────
      for (const bay of AISLE_BAYS) {
        const L = bay.z1 - bay.z0;
        const shape = bay.win
          ? wallWithArchHoles(L / 2, FLOOR - 0.1, 14.25, [{ halfW: 1.15, springY: 5.5, rise: 5.0, baseY: 4.2, cx: bay.zc - (bay.z0 + bay.z1) / 2 }], 10)
          : polyShape([[-L / 2, FLOOR - 0.1], [L / 2, FLOOR - 0.1], [L / 2, 14.25], [-L / 2, 14.25]]);
        const g = extrudeGeo(shape, AISLE_WALL_T, { curveSegments: 10 });
        // local x = world z (centered at bay center), local z → world -x
        const zc = (bay.z0 + bay.z1) / 2;
        put('stone', g, { pos: [side > 0 ? AISLE_OUT_X + AISLE_WALL_T : -AISLE_OUT_X, 0, zc], rot: [0, -Math.PI / 2, 0], tintFn: side > 0 ? tintExt : tintExt });
        if (bay.win) {
          const gx = side * 12.3;
          const gm = bay.broken ? 'glassLancetBroken' : 'glassAisle';
          // glass plane spanning opening bounding box
          put(gm, archGlassGeo(1.15, 5.5, 5.0, 4.2, 10), { pos: [gx, 0, bay.zc], rot: [0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0], noTint: true });
          // stone surround on outer face
          for (const face of [0, 1]) {
            const px = side > 0 ? (face === 0 ? 13.02 : 11.58) : (face === 0 ? -13.02 : -11.58);
            const fr = archFrameShape(1.15, 1.44, 5.5, 5.0, 5.28, 4.2, 10);
            put('stonePale', extrudeGeo(fr, 0.22, { curveSegments: 10 }), { pos: [px, 0, bay.zc], rot: [0, face === 0 ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : (side > 0 ? -Math.PI / 2 : Math.PI / 2), 0], ...(face === 1 ? {} : {}), tintFn: tintPale });
          }
          // mullion + quatrefoil
          putBox('stonePale', gx, 7.1, bay.zc, 0.13, 5.2, 0.24, { tintFn: tintPale });
          put('stonePale', torusGeo(0.42, 0.09, 16, 6), { pos: [gx, 9.7, bay.zc], rot: [0, Math.PI / 2, 0], tintFn: tintPale });
        }
      }
      // ── aisle buttresses & flying buttresses ─────────────────────────────
      for (const bz of [-36.5, -44.0, -51.5, -59.0, -66.5, -74.0]) {
        const bx = side * 13.45;
        // pier
        putBox('stone', bx, 6.4, bz, 1.0, 9.2, 1.15, { tintFn: tintExt });
        putBox('stone', bx + side * 0.22, 10.85, bz, 0.66, 4.0, 0.94, { tintFn: tintExt });
        putBox('stonePale', bx + side * 0.22, 12.94, bz, 0.9, 0.26, 1.16, { tintFn: tintPale });
        put('stonePale', extrudeGeo(polyShape([[-0.55, 0], [0, 0.9], [0.55, 0]]), 0.5, { curveSegments: 2 }), { pos: [bx + side * 0.22, 13.06, bz - 0.25], rot: [0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0], tintFn: tintPale });
        addPinnacle(bx + side * 0.22, 13.06, bz, 0.72, 3.6, { mat: 'stonePale', tintFn: tintPale, cross: true });
        // flyer arching to clerestory (mirrored explicitly via sign on x)
        const zc = bz;
        const flyPts = [];
        for (let k = 0; k <= 8; k++) {
          const t = k / 8;
          flyPts.push([side * lerp(13.3, 8.15, t), lerp(13.2, 19.9, t) + Math.sin(t * Math.PI) * 1.5]);
        }
        const fShape = new THREE.Shape();
        const topPts = flyPts.map(([x, y]) => [x, y + 0.42]);
        const botPts = flyPts.map(([x, y]) => [x, y - 0.32]);
        fShape.moveTo(topPts[0][0], topPts[0][1]);
        for (let k = 1; k < topPts.length; k++) fShape.lineTo(topPts[k][0], topPts[k][1]);
        for (let k = botPts.length - 1; k >= 0; k--) fShape.lineTo(botPts[k][0], botPts[k][1]);
        fShape.closePath();
        const fg = extrudeGeo(fShape, 0.46, { curveSegments: 2 });
        put('stonePale', fg, { pos: [0, 0, zc - 0.23], tintFn: tintPale });
      }
    }
    // ── clerestory walls with tall lancet windows (both sides) ──────────────
    for (const side of [-1, 1]) {
      for (const bay of CLER_BAYS) {
        const L = bay.z1 - bay.z0;
        const zc = (bay.z0 + bay.z1) / 2;
        const shape = wallWithArchHoles(L / 2, 12.0, 25.5, [{ halfW: 1.35, springY: 17.4, rise: 5.4, baseY: 15.5, cx: bay.zc - zc }], 12);
        const g = extrudeGeo(shape, CLER_T, { curveSegments: 12 });
        put(side > 0 ? 'stone' : 'stone', g, { pos: [side > 0 ? CLER_IN_X + CLER_T : -CLER_IN_X, 0, zc], rot: [0, -Math.PI / 2, 0], tintFn: tintExt });
        const gx = side * 7.65;
        const gm = bay.broken ? 'glassLancetBroken' : 'glassLancet';
        put(gm, archGlassGeo(1.35, 17.4, 5.4, 15.5, 10), { pos: [gx, 0, bay.zc], rot: [0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0], noTint: true });
        // outer-face surround (visible from flanks / overview)
        const pxOut = side * (7.2 + CLER_T + 0.02);
        const fr = archFrameShape(1.35, 1.64, 17.4, 5.4, 5.68, 15.5, 12);
        put('stonePale', extrudeGeo(fr, 0.24, { curveSegments: 12 }), { pos: [pxOut, 0, bay.zc], rot: [0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0], tintFn: tintPale });
      }
    }
    // ── main roof: ridge y=30, eaves y=25.4 at x=±9.4; collapsed z -45..-57 ──
    const roofTint = (x, y, z, o) => { const n = 0.85 + 0.25 * Math.sin(z * 0.7 + x); o[0] = 0.5 * n; o[1] = 0.56 * n; o[2] = 0.62 * n; return o; };
    const ROOF = { ridge: 30.0, eaveY: 25.45, eaveX: 9.4 };
    const roofSlope = (x) => { const t = Math.abs(x) / ROOF.eaveX; return ROOF.ridge + (ROOF.eaveY - ROOF.ridge) * t; };
    // roof surfaces for intact z spans
    for (const [za, zb] of [[-22.0, -45.2], [-56.8, -83.0]]) {
      for (const side of [-1, 1]) {
        // quad strip
        const x0 = 0, x1 = side * (ROOF.eaveX + 0.28);
        const y0 = ROOF.ridge + 0.22, y1 = ROOF.eaveY + 0.02;
        const geo = new THREE.BufferGeometry();
        const pos = [x0, y0, za, x1, y1, za, x0, y0, zb, x1, y1, zb];
        const uv = [0, za * 0.5, 6, za * 0.5, 0, zb * 0.5, 6, zb * 0.5];
        const idx = side > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2];
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx); geo.computeVertexNormals();
        // fix winding so normals point outward/up
        put('stone', geo, { tintFn: roofTint, noTint: false });
      }
      // ridge cresting
      for (let z = za + 0.8; z < zb - 0.5; z += 1.6) {
        putBox('stonePale', 0, ROOF.ridge + 0.6, z, 0.16, 0.7, 0.5, { tintFn: tintPale });
        B.add('stonePale', sphereGeo(0.13, 0.2, 0.13, 6, 5), { pos: [0, ROOF.ridge + 1.03, z], tintFn: tintPale });
      }
    }
    // broken rafters & roof fragments at the collapsed gap (z -45..-57)
    const rrb = rng(5521);
    for (let k = 0; k < 9; k++) {
      const z = -45.4 - k * 1.3 - rrb() * 0.4;
      for (const side of [-1, 1]) {
        const len = 5.5 + rrb() * 4.5;
        const xOut = side * (2.0 + rrb() * 5.5);
        const ySlope = roofSlope(xOut) - 0.45;
        // angled broken rafter sticking out/down
        B.add('wood', boxGeo(0.26, 0.24, len), { pos: [xOut * 0.72, ySlope - 0.25 - rrb() * 0.5, z + (rrb() - 0.5) * 0.7], rot: [(rrb() - 0.5) * 0.5, side * (0.4 + rrb() * 0.5), side * (0.5 + rrb() * 0.45)], tintFn: (x, y, z2, o) => { o[0] = 0.55; o[1] = 0.48; o[2] = 0.4; return o; } });
      }
    }
    // jagged roof edge stones at the gap borders
    for (const [za, zb] of [[-45.2, -44.9], [-57.1, -56.8]]) {
      for (const side of [-1, 1]) {
        for (let k = 0; k < 7; k++) {
          const xx = side * (0.8 + k * 1.3);
          const y = roofSlope(xx);
          put('stoneRubble', boxGeo(1.0 + rrb() * 0.6, 0.5 + rrb() * 0.7, 0.7), { pos: [xx, y + 0.05, (za + zb) / 2 + (rrb() - 0.5) * 0.6], rot: [rrb() * 0.4, rrb(), rrb() * 0.5], tintFn: tintRubble });
        }
      }
    }
    // ── flèche over the choir (z=-63, ridge 30 → 43.5) ──────────────────────
    {
      putBox('stone', 0, 31.0, -63.0, 2.6, 2.2, 2.6, { tintFn: tintExt });
      putBox('stonePale', 0, 32.15, -63.0, 3.0, 0.24, 3.0, { tintFn: tintPale });
      const prof = [[1.35, 32.2], [1.2, 33.0], [0.98, 35.0], [0.7, 37.4], [0.42, 39.8], [0.16, 41.8], [0.03, 42.6]];
      put('stoneDark', latheGeo(prof, { segments: 8 }), { pos: [0, 0, -63], rot: [0, Math.PI / 8, 0], tintFn: roofTint });
      for (let k = 0; k < 8; k++) {
        const a = Math.PI / 8 + k * Math.PI / 4;
        const pts = prof.slice(0, -1).map(([r, y]) => [Math.cos(a) * (r + 0.02), y, -63 + Math.sin(a) * (r + 0.02)]);
        put('stonePale', tubeAlong(pts, 0.085, { sides: 6, uvScale: 0.6 }), { tintFn: tintPale });
      }
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        B.push({ pos: [Math.cos(a) * 1.0, 32.6, -63 + Math.sin(a) * 1.0], rot: [0, -a + Math.PI / 2, 0] });
        B.add('stonePale', extrudeGeo(polyShape([[-0.62, 0], [0, 0.8], [0.62, 0]]), 0.9, { curveSegments: 2 }), { pos: [0, 0, -0.1], tintFn: tintPale });
        B.add('stonePale', boxGeo(0.9, 0.7, 0.8), { pos: [0, 0.35, 0.02], tintFn: tintPale });
        B.pop();
      }
      put('stonePale', cylinderGeo(0.07, 0.09, 1.7, 6), { pos: [0, 43.4, -63], tintFn: tintPale });
      put('stonePale', boxGeo(0.85, 0.11, 0.12), { pos: [0, 43.75, -63], tintFn: tintPale });
      put('gold', sphereGeo(0.14, 0.14, 0.14, 8, 6), { pos: [0, 43.75, -62.93] });
    }
    // ── aisle lean-to roofs: from outer wall top (13.0, 14.4) to clerestory (8.2, 17.3), broken gaps ──
    const aisleRoofSpans = {
      '-1': [[-31.5, -45.5], [-53.0, -76.5]],
      '1': [[-31.5, -49.0], [-57.0, -76.5]],
    };
    for (const side of [-1, 1]) {
      const spans = aisleRoofSpans[String(side)];
      for (const [za, zb] of spans) {
        const geo = new THREE.BufferGeometry();
        const xa = side * 13.06, ya = 14.42, xb = side * 8.18, yb = 17.26;
        const pos = [xa, ya, za, xb, yb, za, xa, ya, zb, xb, yb, zb];
        const uv = [0, za * 0.4, 3.4, za * 0.4, 0, zb * 0.4, 3.4, zb * 0.4];
        const idx = side > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2];
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx); geo.computeVertexNormals();
        put('stone', geo, { tintFn: roofTint });
      }
      // exposed rafters at aisle roof gaps
      const gaps = side < 0 ? [[-45.5, -53.0]] : [[-49.0, -57.0]];
      for (const [ga, gb] of gaps) {
        for (let z = ga - 0.5; z > gb + 0.3; z -= 1.1) {
          B.add('wood', boxGeo(0.22, 0.2, 4.9), { pos: [side * 10.6, 15.7 + (rrb() - 0.5) * 0.5, z], rot: [0.2, 0, side * 0.66], tintFn: (x, y, z2, o) => { o[0] = 0.55; o[1] = 0.48; o[2] = 0.4; return o; } });
        }
        // jagged edge rubble
        for (let k = 0; k < 6; k++) {
          put('stoneRubble', boxGeo(1.1, 0.5 + rrb() * 0.6, 0.8), { pos: [side * (9.2 + rrb() * 3.4), 15.0 + rrb() * 2.2, (k % 2 ? ga : gb) + (rrb() - 0.5) * 0.7], rot: [rrb(), rrb() * 2, rrb()], tintFn: tintRubble });
        }
      }
    }
  }

  function buildApseExterior() {
    // apse walls with tall glowing lancet windows
    const segs = [];
    for (let i = 0; i < APSE_PTS.length - 1; i++) {
      const A = APSE_PTS[i], Bp = APSE_PTS[i + 1];
      const dx = Bp[0] - A[0], dz = Bp[1] - A[1];
      const L = Math.hypot(dx, dz);
      const theta = Math.atan2(-dz, -dx); // local x along A→B, local z outward
      segs.push({ A, Bp, dx, dz, L, theta, mx: (A[0] + Bp[0]) / 2, mz: (A[1] + Bp[1]) / 2 });
    }
    const WINS = [
      { w: 1.25, sill: 6.6, spring: 17.0, rise: 4.5, glass: 'glassAisle' },
      { w: 2.0, sill: 6.4, spring: 16.6, rise: 4.8, glass: 'glassApse' },
      { w: 2.85, sill: 6.2, spring: 16.2, rise: 5.2, glass: 'glassApse' },
      { w: 2.85, sill: 6.2, spring: 16.2, rise: 5.2, glass: 'glassApse' },
      { w: 2.0, sill: 6.4, spring: 16.6, rise: 4.8, glass: 'glassApse' },
      { w: 1.25, sill: 6.6, spring: 17.0, rise: 4.5, glass: 'glassAisle' },
    ];
    segs.forEach((sg, i) => {
      const win = WINS[i];
      const hw = win.w / 2;
      const shape = wallWithArchHoles(sg.L / 2, FLOOR, 25.4, [{ halfW: hw, springY: win.spring, rise: win.rise, baseY: win.sill, cx: 0 }], 12);
      const g = extrudeGeo(shape, 1.25, { curveSegments: 12 });
      // local x → edge direction, local z → outward; place midpoint at inner face
      put('stone', g, { pos: [sg.mx, 0, sg.mz], rot: [0, sg.theta, 0], tintFn: tintExt });
      // glass plane in mid-wall, facing inward (+ local z toward center is negative z local)
      const gx = sg.mx + Math.sin(sg.theta) * 0.42, gz = sg.mz + Math.cos(sg.theta) * 0.42;
      put(win.glass, archGlassGeo(hw, win.spring, win.rise, win.sill, 10), { pos: [gx, 0, gz], rot: [0, sg.theta, 0], noTint: true });
      // stone arch surround on inner face
      const fr = archFrameShape(hw, hw + 0.24, win.spring, win.rise, win.rise + 0.24, win.sill, 12);
      put('stonePale', extrudeGeo(fr, 0.22, { curveSegments: 12 }), { pos: [sg.mx - Math.sin(sg.theta) * 0.22, 0, sg.mz - Math.cos(sg.theta) * 0.22], rot: [0, sg.theta, 0], tintFn: tintNavePale });
      // exterior buttress at segment joints
      const butt = [[-7.9, -78.8], [-5.6, -81.3], [5.6, -81.3], [7.9, -78.8]];
      for (const [bx, bz] of butt) {
        // radial buttress from polygon vertex
        const rr = Math.hypot(bx, bz + 76.5) || 1;
        const nx = bx / rr, nz = (bz + 76.5) / rr;
        putBox('stone', bx + nx * 0.55, 7.2, bz + nz * 0.55, 1.0, 10.6, 1.5, { rot: [0, Math.atan2(nx, nz), 0], tintFn: tintExt });
        putBox('stone', bx + nx * 0.85, 14.8, bz + nz * 0.85, 0.8, 5.0, 1.1, { rot: [0, Math.atan2(nx, nz), 0], tintFn: tintExt });
        addPinnacle(bx + nx * 1.05, 17.3, bz + nz * 1.05, 0.8, 3.8, { mat: 'stonePale', tintFn: tintPale, cross: true });
      }
      // wall top cornice
      putBox('stonePale', sg.mx, 25.5, sg.mz, sg.L + 0.2, 0.36, 1.4, { rot: [0, sg.theta, 0], tintFn: tintPale });
    });
    // apse exterior roof (half-cone)
    const roofG = latheGeo([[0.2, 28.4], [2.6, 26.8], [5.6, 25.0], [7.4, 23.8]], { segments: 8 });
    put('stoneDark', roofG, { pos: [0, 0, -76.6], rot: [0, Math.PI / 8, 0], tintFn: (x, y, z, o) => { o[0] = 0.48; o[1] = 0.54; o[2] = 0.6; return o; } });
    // apse arch exterior spandrel (above z=-76.5, x ±8.1)
    const sp = archSpandrelShape(8.2, 19.0, 26.6, 7.2, 5.5, 12);
    put('stone', extrudeGeo(sp, 0.9, { curveSegments: 12 }), { pos: [0, 0, -77.4], tintFn: tintExt });
    // gable-ish pediment above apse arch? small cross finial at apse roof
    put('stonePale', cylinderGeo(0.12, 0.16, 2.2, 8), { pos: [0, 29.4, -80.0], tintFn: tintPale });
    put('stonePale', boxGeo(1.1, 0.16, 0.18), { pos: [0, 29.8, -80.0], tintFn: tintPale });
    put('gold', sphereGeo(0.2, 0.2, 0.2, 10, 7), { pos: [0, 29.8, -79.9] });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  D. INTERIOR — nave, aisles, vaults, apse, altar & eclipse reliquary
  // ═══════════════════════════════════════════════════════════════════════════
  const VAULT_SPRING = 19.0, VAULT_RIDGE = 24.5, AISLE_SPRING = 8.4, AISLE_RIDGE = 10.6;
  const vProf = (t) => 1 - Math.pow(Math.min(1, Math.abs(t)), 2.2);
  const NAVE_BAYS = [
    { z0: -23.4, z1: -29.0, broken: false, glass: 'glassLancet' },
    { z0: -29.0, z1: -36.5, broken: false, glass: 'glassLancet' },
    { z0: -36.5, z1: -44.0, broken: false, glass: 'glassLancet' },
    { z0: -44.0, z1: -51.5, broken: true, glass: 'glassLancetBroken' },
    { z0: -51.5, z1: -59.0, broken: true, glass: 'glassLancetBroken' },
    { z0: -59.0, z1: -66.5, broken: false, glass: 'glassLancet' },
    { z0: -66.5, z1: -76.5, broken: false, glass: 'glassLancet' },
  ];
  const darkNiche = (x, y, z, o) => { o[0] = 0.25; o[1] = 0.28; o[2] = 0.31; return o; };
  const darkApse = (x, y, z, o) => { o[0] = 0.3; o[1] = 0.31; o[2] = 0.34; return o; };
  const candleTint = (x, y, z, o) => { o[0] = 0.98; o[1] = 0.92; o[2] = 0.82; return o; };

  function vaultSurface(x, z, xc, xh, zc, zh, spring, ridge) {
    const px = vProf((x - xc) / xh), pz = vProf((z - zc) / zh);
    return spring + (ridge - spring) * (px + pz - px * pz);
  }
  function addVaultWeb(bay, xc, xh, spring, ridge, mat, tint, nx = 6, nz = 4) {
    const zc = (bay.z0 + bay.z1) / 2, zh = (bay.z1 - bay.z0) / 2;
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= nz; j++) {
      const z = bay.z0 + (bay.z1 - bay.z0) * (j / nz);
      for (let i = 0; i <= nx; i++) {
        const x = xc - xh + 2 * xh * (i / nx);
        const y = vaultSurface(x, z, xc, xh, zc, zh, spring, ridge);
        pos.push(x, y, z); uv.push(x * 0.7, z * 0.7);
      }
    }
    const W = nx + 1;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    put(mat, g, { tintFn: tint });
  }
  function ribTube(pts, r, sides = 6, mat = 'stonePale', tf = tintNavePale) {
    put(mat, tubeAlong(pts, r, { sides, uvScale: 0.6 }), { tintFn: tf });
  }
  function addTransverseArch(z, xc, xh, spring, ridge, r = 0.22, mat = 'stonePale', tf = tintNavePale) {
    const pts = [];
    for (let k = 0; k <= 9; k++) {
      const t = -1 + 2 * k / 9;
      pts.push([xc + xh * t, spring + (ridge - spring) * vProf(t) - 0.04, z]);
    }
    ribTube(pts, r, 7, mat, tf);
  }
  function addCandle(x, y, z, h, r = 0.05, holder = 0.05) {
    if (holder > 0) put('iron', cylinderGeo(r * 1.7, r * 2.1, holder, 6), { pos: [x, y + holder / 2, z] });
    put('wax', cylinderGeo(r * 0.82, r, h, 6), { pos: [x, y + holder + h / 2, z], tintFn: candleTint });
    put('flame', coneGeo(r * 0.72, h * 0.42 + 0.1, 5), { pos: [x, y + holder + h + 0.08 + h * 0.16, z], tint: [1, 0.8, 0.5] });
  }
  function addCandleCluster(x, y, z, n, spread = 0.4, seed = 1) {
    const rr = rng(seed * 97 + 3);
    for (let i = 0; i < n; i++) {
      const a = rr() * 6.2832, rad = rr() * spread;
      addCandle(x + Math.cos(a) * rad, y, z + Math.sin(a) * rad, 0.12 + rr() * 0.32, 0.028 + rr() * 0.026, 0.04);
    }
  }

  function addNaveColumn(x, z) {
    const tf = tintNavePale;
    put('stonePale', latheGeo([[1.16, 0], [1.16, 0.12], [1.04, 0.18], [1.04, 0.42], [0.92, 0.5], [0.88, 0.62]], { segments: 8 }), { pos: [x, FLOOR, z], tintFn: tf });
    put('stonePale', cylinderGeo(0.48, 0.53, 3.9, 10), { pos: [x, FLOOR + 0.62 + 1.95, z], tintFn: tf });
    const shafts = [[0.5, 0.5, 0.17, 3.5], [-0.5, 0.5, 0.17, 3.5], [0.5, -0.5, 0.17, 3.5], [-0.5, -0.5, 0.17, 3.5], [0.66, 0, 0.15, 3.25], [-0.66, 0, 0.15, 3.25], [0, 0.66, 0.15, 3.25], [0, -0.66, 0.15, 3.25]];
    for (const [dx, dz, r, h] of shafts) {
      put('stonePale', cylinderGeo(r * 0.88, r, h, 6), { pos: [x + dx, FLOOR + 0.62 + h / 2, z + dz], tintFn: tf });
      put('stonePale', torusGeo(r + 0.02, 0.04, 8, 4), { pos: [x + dx, FLOOR + 2.58, z + dz], rot: [Math.PI / 2, 0, 0], tintFn: tf });
    }
    put('stonePale', latheGeo([[0.74, 0], [0.82, 0.1], [0.93, 0.3], [1.0, 0.46], [1.0, 0.56]], { segments: 10 }), { pos: [x, FLOOR + 4.52, z], tintFn: tf });
    put('stonePale', boxGeo(2.1, 0.3, 2.1), { pos: [x, FLOOR + 5.0, z], tintFn: tf });
    put('gold', torusGeo(0.5, 0.028, 12, 4), { pos: [x, FLOOR + 0.66, z], rot: [Math.PI / 2, 0, 0] });
    // upper vault shaft on the nave face
    put('stonePale', cylinderGeo(0.15, 0.19, 3.4, 8), { pos: [x - Math.sign(x) * 0.12, 17.3, z], tintFn: tf });
    put('stonePale', latheGeo([[0.18, 0], [0.24, 0.1], [0.32, 0.26], [0.4, 0.42], [0.46, 0.52]], { segments: 8 }), { pos: [x - Math.sign(x) * 0.12, 18.62, z], tintFn: tf });
    put('stonePale', boxGeo(0.62, 0.16, 0.72), { pos: [x - Math.sign(x) * 0.12, 18.56, z], tintFn: tf });
    colliders.push({ type: 'circle', x, z, r: 1.15, camera: true, h: 14, tag: 'column' });
  }

  function addCenser(x, z, drop, phase = 0) {
    const g = new THREE.Group();
    g.position.set(x, VAULT_RIDGE - 0.2, z);
    const parts = [];
    const chainLen = drop - 0.9;
    parts.push(chainGeo(chainLen, { linkR: 0.16, tubeR: 0.032, spacing: 0.56 }));
    const rod = cylinderGeo(0.035, 0.05, 0.64, 6); rod.translate(0, -0.32, 0); parts.push(rod);
    const bodyY = -drop;
    const body = latheGeo([[0.03, -0.44], [0.16, -0.36], [0.3, -0.24], [0.4, -0.08], [0.43, 0.1], [0.35, 0.23], [0.22, 0.29], [0.21, 0.35], [0.35, 0.52], [0.18, 0.64], [0.07, 0.68], [0.02, 0.78]], { segments: 12 });
    body.scale(0.76, 0.76, 0.76);
    body.translate(0, bodyY, 0); parts.push(body);
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3;
      const pts = [];
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const rr = lerp(0.33, 0.07, t);
        pts.push([Math.cos(a) * rr, bodyY + 0.32 + t * 0.6, Math.sin(a) * rr]);
      }
      parts.push(tubeAlong(pts, 0.02, { sides: 5 }));
    }
    const ring = torusGeo(0.09, 0.028, 8, 4); ring.translate(0, -chainLen - 0.04, 0); parts.push(ring);
    const mesh = new THREE.Mesh(mergeGeos(parts), M.bronze);
    mesh.castShadow = true; mesh.receiveShadow = true;
    const emberG = mergeGeos([sphereGeo(0.24, 0.17, 0.24, 8, 6).translate(0, bodyY + 0.12, 0), torusGeo(0.34, 0.05, 12, 5).rotateX(Math.PI / 2).translate(0, bodyY + 0.1, 0)]);
    const ember = new THREE.Mesh(emberG, M.ember);
    g.add(mesh, ember);
    group.add(g);
    animated.push((dt, t) => {
      g.rotation.x = Math.sin(t * 0.52 + phase) * 0.05;
      g.rotation.z = Math.cos(t * 0.41 + phase * 1.7) * 0.04;
    });
  }

  function buildInterior() {
    // ── floors ──────────────────────────────────────────────────────────────
    put('stoneFloor', boxGeo(23.2, 0.3, 53.1, { uvOffset: 0.4 }), { pos: [0, FLOOR - 0.15, -49.95], tintFn: tintNaveDark });
    // apse floor polygon
    {
      const pts = APSE_PTS.map(([x, z]) => [x, -z]);
      const g = new THREE.ShapeGeometry(polyShape(pts), 2);
      g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.8, uv.getY(i) * 0.8);
      put('stoneFloor', g, { pos: [0, FLOOR, 0], tintFn: tintNaveDark });
    }
    // threshold under the portal & landing runner
    put('stoneFloor', boxGeo(6.9, 0.3, 1.9, { uvOffset: 0.8 }), { pos: [0, FLOOR - 0.15, -22.55], tintFn: tintNaveDark });
    // crimson runners: landing + nave
    {
      const mkRunner = (w, len, cx, cz, vRep) => {
        const g = new THREE.PlaneGeometry(w, len, 1, 8);
        g.rotateX(-Math.PI / 2);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * vRep);
        // slight drape/waviness along length
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), z = p.getZ(i);
          p.setY(i, 0.012 + 0.014 * Math.sin(z * 1.7) + 0.01 * Math.sin(x * 2.2 + z * 0.6));
        }
        g.computeVertexNormals();
        put('carpet', g, { pos: [cx, FLOOR + 0.004, cz], noTint: true, tintFn: (x, y, z, o) => { const n = 0.72 + 0.12 * Math.sin(z * 1.3 + x * 0.7); o[0] = n; o[1] = n * 0.94; o[2] = n * 0.9; return o; } });
      };
      mkRunner(3.1, 48.2, 0, -47.85, 10.2);
      mkRunner(3.0, 5.9, 0, -19.2, 1.3);
    }

    // ── clustered columns & responds ────────────────────────────────────────
    for (const z of COL_Z) for (const sx of [-1, 1]) addNaveColumn(sx * COL_X, z);
    // west responds & apse responds (engaged half-piers)
    for (const sx of [-1, 1]) {
      for (const [rz, rTop] of [[-23.72, 7.02], [-76.24, 7.02]]) {
        put('stonePale', latheGeo([[0.92, 0], [0.92, 0.12], [0.82, 0.18], [0.82, 0.38], [0.72, 0.46]], { segments: 8 }), { pos: [sx * 7.2, FLOOR, rz], tintFn: tintNavePale });
        put('stonePale', cylinderGeo(0.44, 0.48, 3.88, 8), { pos: [sx * 7.2, FLOOR + 0.46 + 1.94, rz], tintFn: tintNavePale });
        put('stonePale', latheGeo([[0.62, 0], [0.72, 0.12], [0.84, 0.34], [0.92, 0.5], [0.94, 0.58]], { segments: 8 }), { pos: [sx * 7.2, FLOOR + 4.34, rz], tintFn: tintNavePale });
        put('stonePale', boxGeo(1.55, 0.28, 1.55), { pos: [sx * 7.2, FLOOR + 4.9, rz], tintFn: tintNavePale });
        // upper shaft to vault springing
        put('stonePale', cylinderGeo(0.14, 0.18, 3.3, 6), { pos: [sx * 7.16, 17.3, rz], tintFn: tintNavePale });
        put('stonePale', latheGeo([[0.17, 0], [0.23, 0.1], [0.3, 0.24], [0.38, 0.38], [0.44, 0.48]], { segments: 8 }), { pos: [sx * 7.16, 18.6, rz], tintFn: tintNavePale });
      }
    }

    // ── arcade walls: spandrels + triforium + clerestory inner dressings ────
    for (const side of [-1, 1]) {
      const rotIn = side > 0 ? -Math.PI / 2 : Math.PI / 2; // local +z → inward (toward nave centre)
      const pxOut = side > 0 ? 8.1 : -7.2;                // local z 0..0.9 → x 7.2..8.1 (right) / -7.2..-8.1 (left)
      for (const bay of NAVE_BAYS) {
        const len = bay.z1 - bay.z0;
        const zc = (bay.z0 + bay.z1) / 2;
        const half = len / 2;
        // arcade spandrel (spring 7.0 → 12.05)
        const sp = archSpandrelShape(half, 7.0, 12.08, half - 0.85, 5.0, 8);
        put('stone', extrudeGeo(sp, 0.9, { curveSegments: 8 }), { pos: [pxOut, 0, zc], rot: [0, -Math.PI / 2, 0], tintFn: tintNave });
        // archivolt ring on the nave face (pale stone, projecting)
        const ringShape = archFrameShape(half - 0.92, half - 0.72, 7.0, 5.12, 5.28, 7.05, 8);
        put('stonePale', extrudeGeo(ringShape, 0.2, { curveSegments: 8 }), { pos: [side * 7.2, 0, zc], rot: [0, rotIn, 0], tintFn: tintNavePale });
        // triforium cornices
        putBox('stonePale', side * 6.98, 12.3, zc, 0.44, 0.44, len + 0.2, { tintFn: tintNavePale });
        putBox('stonePale', side * 6.99, 15.12, zc, 0.46, 0.36, len + 0.2, { tintFn: tintNavePale });
        // triforium blind arcade
        const nN = Math.max(2, Math.round(len / 2.15));
        for (let k = 0; k < nN; k++) {
          const cx = bay.z0 + (k + 0.5) * len / nN;
          const hw = (len / nN) * 0.35;
          const baseY = 12.64, springY = 13.78, rise = 0.8;
          put('stoneDark', archSlabGeo(hw, springY, rise, baseY, 0.06, 6), { pos: [side * 7.2, 0, cx], rot: [0, rotIn, 0], tintFn: darkNiche });
          put('stonePale', extrudeGeo(archFrameShape(hw, hw + 0.14, springY, rise, rise + 0.12, baseY, 6), 0.15, { curveSegments: 6 }), { pos: [side * 7.13, 0, cx], rot: [0, rotIn, 0], tintFn: tintNavePale });
          put('stonePale', torusGeo(hw * 0.44, 0.055, 8, 4), { pos: [side * 7.07, springY - 0.16, cx], rot: [0, rotIn, 0], tintFn: tintNavePale });
        }
        // clerestory inner dressings (window centres come from CLER_BAYS)
        const cb = CLER_BAYS.find((b) => Math.abs((b.z0 + b.z1) / 2 - zc) < 2.2);
        if (cb) {
          put('stonePale', extrudeGeo(archFrameShape(1.35, 1.63, 17.4, 5.4, 5.66, 15.5, 8), 0.2, { curveSegments: 8 }), { pos: [side * 7.2, 0, cb.zc], rot: [0, rotIn, 0], tintFn: tintNavePale });
          putBox('stonePale', side * 7.14, 17.95, cb.zc, 0.12, 4.8, 0.22, { tintFn: tintNavePale });
          put('stonePale', torusGeo(0.42, 0.085, 12, 5), { pos: [side * 7.11, 21.2, cb.zc], rot: [0, rotIn, 0], tintFn: tintNavePale });
          putBox('stonePale', side * 7.12, 15.43, cb.zc, 0.34, 0.18, 3.05, { tintFn: tintNavePale });
        }
      }

      // ── aisle outer wall inner dressings ────────────────────────────────
      for (const bay of AISLE_BAYS) {
        if (!bay.win) continue;
        const rotA = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        put('stonePale', extrudeGeo(archFrameShape(1.15, 1.42, 5.5, 5.0, 5.25, 4.2, 8), 0.18, { curveSegments: 8 }), { pos: [side * 11.6, 0, bay.zc], rot: [0, rotA, 0], tintFn: tintNavePale });
        putBox('stonePale', side * 11.53, 7.05, bay.zc, 0.11, 5.0, 0.2, { tintFn: tintNavePale });
        putBox('stonePale', side * 11.52, 4.14, bay.zc, 0.32, 0.18, 2.7, { tintFn: tintNavePale });
      }
      // pale string courses & wall shafts along the aisle outer wall
      for (const sy of [4.02, 11.35]) {
        putBox('stonePale', side * 11.5, sy, -54.0, 0.3, 0.24, 44.5, { tintFn: tintNavePale });
      }
      for (const sz of [-36.5, -44.0, -51.5, -59.0, -66.5, -74.0]) {
        put('stonePale', cylinderGeo(0.16, 0.2, 5.2, 6), { pos: [side * 11.42, 5.2, sz], tintFn: tintNavePale });
        put('stonePale', latheGeo([[0.18, 0], [0.26, 0.1], [0.34, 0.26], [0.4, 0.38], [0.44, 0.46]], { segments: 6 }), { pos: [side * 11.42, 7.62, sz], tintFn: tintNavePale });
        putBox('stonePale', side * 11.42, 2.36, sz, 0.56, 0.82, 0.62, { tintFn: tintNavePale });
      }
      // tower inner walls (entry bays): pale blind arches
      for (const tz of [-24.7, -28.2]) {
        const rotT = side > 0 ? -Math.PI / 2 : Math.PI / 2; // right tower inner face at +10.6 faces -X
        put('stonePale', extrudeGeo(archFrameShape(0.98, 1.3, 8.4, 2.8, 3.08, 3.2, 8), 0.24, { curveSegments: 8 }), { pos: [side * 10.72, 0, tz], rot: [0, rotT, 0], tintFn: tintNavePale });
        put('stoneDark', archSlabGeo(0.97, 8.4, 2.8, 3.2, 0.08, 8), { pos: [side * 10.7, 0, tz], rot: [0, rotT, 0], tintFn: darkNiche });
        put('stonePale', cylinderGeo(0.09, 0.11, 4.8, 6), { pos: [side * 10.56, 5.64, tz], tintFn: tintNavePale });
        put('stonePale', torusGeo(0.42, 0.08, 10, 4), { pos: [side * 10.56, 9.9, tz], rot: [0, rotT, 0], tintFn: tintNavePale });
        putBox('stonePale', side * 10.55, 3.16, tz, 0.34, 0.22, 2.1, { tintFn: tintNavePale });
      }
    }

    // ── aisle vaults ────────────────────────────────────────────────────────
    for (const side of [-1, 1]) {
      // entry bay under the tower (narrower: x 7.2..10.6)
      addVaultWeb({ z0: -22.0, z1: -31.5 }, 8.9, 1.7, 8.4, 10.2, 'stone', tintNave, 4, 4);
      addTransverseArch(-31.5, 8.9, 1.7, 8.4, 10.2, 0.16, 'stonePale', tintNavePale);
      for (const bay of AISLE_BAYS) {
        addVaultWeb(bay, 9.4, 2.2, AISLE_SPRING, AISLE_RIDGE, 'stone', tintNave, 4, 3);
        // longitudinal wall ribs
        for (const wx of [7.38, 11.42]) {
          const pts = [];
          for (let k = 0; k <= 5; k++) {
            const t = -1 + 2 * k / 5;
            const z = bay.z0 + (bay.z1 - bay.z0) * (k / 5);
            const y = AISLE_SPRING + (AISLE_RIDGE - AISLE_SPRING) * vProf(t) - 0.03;
            pts.push([wx, y, z]);
          }
          ribTube(pts, 0.11, 5, 'stonePale', tintNavePale);
        }
      }
      for (const z of [-29.0, -36.5, -44.0, -51.5, -59.0, -66.5, -74.0, -76.5]) addTransverseArch(z, 9.4, 2.2, AISLE_SPRING, AISLE_RIDGE, 0.14, 'stonePale', tintNavePale);
    }

    // ── nave vault: transverse arches, webs, ribs, bosses ───────────────────
    for (const z of [-29.0, -36.5, -44.0, -51.5, -59.0, -66.5, -76.5]) addTransverseArch(z, 0, 7.2, VAULT_SPRING, VAULT_RIDGE, 0.24);
    for (const bay of NAVE_BAYS) {
      if (bay.broken) continue;
      const zc = (bay.z0 + bay.z1) / 2, zh = (bay.z1 - bay.z0) / 2;
      addVaultWeb(bay, 0, 7.2, VAULT_SPRING, VAULT_RIDGE, 'stone', tintNave, 6, 4);
      // diagonal ribs
      for (const sgn of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 7; k++) {
          const s = 1 - k / 7;
          const x = sgn * 7.2 * s, z = zc + (sgn > 0 ? zh : -zh) * s;
          const p = vProf(s);
          pts.push([x, VAULT_SPRING + (VAULT_RIDGE - VAULT_SPRING) * (2 * p - p * p) - 0.04, z]);
        }
        ribTube(pts, 0.17, 6, 'stonePale', tintNavePale);
      }
      // wall ribs (formerets)
      for (const sgn of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 7; k++) {
          const t = -1 + 2 * k / 7;
          pts.push([sgn * 7.08, VAULT_SPRING + (VAULT_RIDGE - VAULT_SPRING) * vProf(t) - 0.03, zc + zh * t]);
        }
        ribTube(pts, 0.16, 6, 'stonePale', tintNavePale);
      }
      // ridge rib + boss
      const rpts = [];
      for (let k = 0; k <= 3; k++) rpts.push([0, VAULT_RIDGE - 0.09, bay.z0 + (bay.z1 - bay.z0) * k / 3]);
      ribTube(rpts, 0.12, 6, 'stonePale', tintNavePale);
      put('stonePale', latheGeo([[0.02, -0.62], [0.14, -0.48], [0.34, -0.3], [0.46, -0.12], [0.5, 0.02]], { segments: 10 }), { pos: [0, VAULT_RIDGE - 0.02, zc], tintFn: tintNavePale });
      put('gold', sphereGeo(0.1, 0.12, 0.1, 8, 6), { pos: [0, VAULT_RIDGE - 0.68, zc] });
      // gold rosette on boss underside
      put('stonePale', torusGeo(0.36, 0.08, 12, 5), { pos: [0, VAULT_RIDGE - 0.24, zc], rot: [Math.PI / 2, 0, 0], tintFn: tintNavePale });
    }
    // broken vault remains in the collapsed bays: hanging rib stubs & rubble
    {
      const rr = rng(8821);
      for (const zc of [-47.75, -55.25]) {
        for (const sgn of [-1, 1]) {
          // broken diagonal stub from springer
          const pts = [];
          for (let k = 0; k <= 3; k++) {
            const s = 1 - k * 0.18;
            const p = vProf(s);
            pts.push([sgn * 7.2 * s, VAULT_SPRING + (VAULT_RIDGE - VAULT_SPRING) * (2 * p - p * p) - 0.04, zc + sgn * 3.2 * s]);
          }
          B.add('stonePale', tubeAlong(pts, [0.17, 0.16, 0.14, 0.09], { sides: 6 }), { tintFn: tintNavePale });
        }
        for (let k = 0; k < 10; k++) {
          const x = (rr() - 0.5) * 11.5;
          if (Math.abs(x) < 3.6) continue;
          put('stoneRubble', boxGeo(0.7 + rr() * 1.1, 0.45 + rr() * 0.7, 0.7 + rr() * 0.8), { pos: [x, 2.3 + rr() * 0.5, zc + (rr() - 0.5) * 5.2], rot: [rr() * 0.6, rr() * 3, rr() * 0.5], tintFn: tintRubble });
        }
        // hanging masonry chunks near springers
        for (const sgn of [-1, 1]) {
          put('stoneRubble', boxGeo(1.0, 0.8, 0.9), { pos: [sgn * 6.4, 16.4 + rr() * 1.3, zc + (rr() - 0.5) * 1.4], rot: [rr() * 0.6, rr() * 2, rr() * 0.8], tintFn: tintRubble });
        }
      }
      // floor rubble piles beside the collapsed bay (clear of central aisle)
      for (const [rx, rz, n] of [[-5.6, -47.6, 6], [5.6, -47.2, 5], [-5.4, -55.2, 6], [5.5, -55.6, 5]]) {
        const rr2 = rng(Math.floor(Math.abs(rx * 31 + rz * 7)));
        for (let k = 0; k < n; k++) {
          const s = 0.4 + rr2() * 0.7;
          put('stoneRubble', boxGeo(s * 0.9, s * 0.65, s * 0.7), { pos: [rx + (rr2() - 0.5) * 1.6, FLOOR + s * 0.3, rz + (rr2() - 0.5) * 1.7], rot: [rr2() * 0.7, rr2() * 3, rr2() * 0.6], tintFn: tintRubble });
        }
        colliders.push({ type: 'circle', x: rx, z: rz, r: 1.05, camera: false, tag: 'rubble' });
      }
    }

    // ── apse: arch, semi-dome, ribs ─────────────────────────────────────────
    {
      // apse arch rib at z=-76.5 (matches apse wall spandrel)
      addTransverseArch(-76.5, 0, 7.2, VAULT_SPRING, VAULT_RIDGE, 0.28, 'stonePale', tintNavePale);
      // engaged responds at apse arch
      for (const sx of [-1, 1]) {
        put('stonePale', cylinderGeo(0.22, 0.28, 3.6, 8), { pos: [sx * 7.0, 17.2, -76.58], tintFn: tintNavePale });
        put('stonePale', latheGeo([[0.26, 0], [0.34, 0.12], [0.44, 0.3], [0.52, 0.46], [0.56, 0.56]], { segments: 8 }), { pos: [sx * 7.0, 18.5, -76.58], tintFn: tintNavePale });
      }
      // semi-dome web
      const C = { x: 0, z: -76.5 };
      const RINGS = 5, PHS = 12, PHMAX = 1.28;
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= RINGS; i++) {
        const r = 0.35 + (7.55 - 0.35) * (i / RINGS);
        for (let j = 0; j <= PHS; j++) {
          const ph = -PHMAX + 2 * PHMAX * (j / PHS);
          const x = C.x + Math.sin(ph) * r, z = C.z - Math.cos(ph) * r;
          const y = 19.0 + 5.5 * Math.cos((r / 7.65) * Math.PI * 0.5);
          pos.push(x, y, z); uv.push(x * 0.7, z * 0.7);
        }
      }
      const W = PHS + 1;
      for (let i = 0; i < RINGS; i++) for (let j = 0; j < PHS; j++) {
        const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      // check normal: ensure normals face down/inward (flip if up)
      const n = g.attributes.normal;
      if (n.getY(0) > 0) { for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); }
      put('stone', g, { tintFn: darkApse });
      // radial ribs
      for (const [ph, rad] of [[-1.05, 0.17], [-0.52, 0.18], [0, 0.2], [0.52, 0.18], [1.05, 0.17]]) {
        const pts = [];
        for (let k = 0; k <= 6; k++) {
          const r = 7.5 - 7.1 * (k / 6);
          const x = C.x + Math.sin(ph) * r, z = C.z - Math.cos(ph) * r;
          const y = 19.0 + 5.5 * Math.cos((r / 7.65) * Math.PI * 0.5) - 0.05;
          pts.push([x, y, z]);
        }
        ribTube(pts, rad, 6, 'stonePale', tintNavePale);
      }
      put('stonePale', latheGeo([[0.02, -0.7], [0.16, -0.54], [0.38, -0.32], [0.52, -0.12], [0.58, 0.04]], { segments: 10 }), { pos: [0, 24.5, -76.9], tintFn: tintNavePale });
      put('gold', sphereGeo(0.13, 0.15, 0.13, 8, 6), { pos: [0, 23.74, -76.9] });
    }

    // ── altar dais, altar, reredos, eclipse reliquary, veiled queen ─────────
    {
      // dais steps
      putBox('stonePale', 0, FLOOR + 0.13, -72.14, 10.3, 0.26, 0.52, { tintFn: tintNavePale });
      putBox('stonePale', 0, FLOOR + 0.26, -74.3, 9.2, 0.52, 3.85, { tintFn: tintNavePale });
      put('stoneFloor', boxGeo(8.9, 0.07, 3.55, { uvOffset: 0.6 }), { pos: [0, FLOOR + 0.555, -74.3], tintFn: tintNaveDark });
      const topY = FLOOR + 0.59; // 2.49
      // altar table
      putBox('stonePale', 0, topY + 0.5, -73.6, 5.0, 1.0, 1.5, { tintFn: tintNavePale });
      putBox('stonePale', 0, topY + 1.06, -73.6, 5.56, 0.18, 2.02, { tintFn: tintNavePale });
      // carved front: three blind arches + gold eclipse disc
      for (const bx of [-1.72, 0, 1.72]) {
        const fr = archFrameShape(0.56, 0.74, topY + 0.86, 0.52, 0.64, topY + 0.16, 6);
        put('stonePale', extrudeGeo(fr, 0.14, { curveSegments: 6 }), { pos: [bx, 0, -72.84], tintFn: tintNavePale });
        put('stoneDark', archSlabGeo(0.55, topY + 0.86, 0.52, topY + 0.16, 0.08, 6), { pos: [bx, 0, -72.83], tintFn: darkNiche });
      }
      // altar frontal cloth (crimson, gold border) draped over the front & top
      {
        const g = new THREE.PlaneGeometry(4.9, 0.94, 8, 2);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), 0.16 + uv.getY(i) * 0.42);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, 0.05 * Math.sin(p.getX(i) * 2.2) + 0.03 * Math.sin(p.getX(i) * 5.1 + 1));
        g.computeVertexNormals();
        put('carpet', g, { pos: [0, topY + 0.8, -72.78], noTint: true, tintFn: (x, y, z, o) => { o[0] = 0.82; o[1] = 0.74; o[2] = 0.7; return o; } });
        const gt = new THREE.PlaneGeometry(4.9, 1.1);
        gt.rotateX(-Math.PI / 2);
        const uvt = gt.attributes.uv;
        for (let i = 0; i < uvt.count; i++) uvt.setXY(i, uvt.getX(i), 0.55 + uvt.getY(i) * 0.3);
        put('carpet', gt, { pos: [0, topY + 1.16, -73.35], noTint: true, tintFn: (x, y, z, o) => { o[0] = 0.8; o[1] = 0.72; o[2] = 0.68; return o; } });
      }
      // altar candles & candlesticks
      const rr = rng(9911);
      for (const cx of [-2.05, -1.25, -0.45, 0.45, 1.25, 2.05]) {
        addCandle(cx, topY + 1.16, -73.05 - (Math.abs(cx) < 1 ? 0.18 : 0), 0.38 + rr() * 0.3, 0.055 + rr() * 0.02, 0.07);
      }
      for (const sx of [-1, 1]) {
        // tall candlestick
        put('iron', latheGeo([[0.24, 0], [0.26, 0.06], [0.1, 0.16], [0.07, 0.36], [0.1, 0.5], [0.05, 0.58]], { segments: 8 }), { pos: [sx * 2.35, topY + 1.16, -73.85] });
        put('iron', cylinderGeo(0.035, 0.05, 1.0, 6), { pos: [sx * 2.35, topY + 1.66, -73.85] });
        put('iron', latheGeo([[0.05, 0], [0.16, 0.06], [0.2, 0.12], [0.16, 0.16]], { segments: 8 }), { pos: [sx * 2.35, topY + 2.14, -73.85] });
        addCandle(sx * 2.35, topY + 2.3, -73.85, 0.62, 0.07, 0);
        // floor candelabra beside the dais
        put('iron', latheGeo([[0.32, 0], [0.34, 0.08], [0.12, 0.2], [0.07, 0.5], [0.09, 1.2], [0.05, 1.55]], { segments: 8 }), { pos: [sx * 3.7, topY, -72.85] });
        for (const [ax, az] of [[-0.34, 0], [0.34, 0], [0, 0.28]]) {
          put('iron', tubeAlong([[0, 0, 0], [ax * 0.5, 0.18, az * 0.5], [ax, 0.3, az]], 0.028, { sides: 5 }), { pos: [sx * 3.7, topY + 1.55, -72.85] });
          addCandle(sx * 3.7 + ax, topY + 1.82, -72.85 + az, 0.3, 0.045, 0.03);
        }
      }

      // ── reredos screen & eclipse reliquary ────────────────────────────────
      const rY = topY;
      const rZ = -78.1;
      // backing: dark recess inside central arch
      put('stoneDark', archSlabGeo(2.9, 7.0, 4.55, rY + 0.2, 0.24, 12), { pos: [0, 0, -78.86], tintFn: darkApse });
      // side panels
      for (const sx of [-1, 1]) {
        putBox('stonePale', sx * 3.72, rY + 4.3, -78.45, 1.48, 8.2, 0.62, { tintFn: tintNavePale });
        putBox('stonePale', sx * 3.72, rY + 0.2, -78.32, 1.9, 0.42, 1.1, { tintFn: tintNavePale });
        putBox('stonePale', sx * 3.72, rY + 8.34, -78.32, 2.0, 0.34, 1.15, { tintFn: tintNavePale });
        // two niches per side panel
        for (const [ny, nh] of [[rY + 0.65, 3.0], [rY + 4.05, 3.2]]) {
          const fr = archFrameShape(0.42, 0.58, ny + nh - 0.75, 0.75, 0.9, ny, 6);
          put('stonePale', extrudeGeo(fr, 0.16, { curveSegments: 6 }), { pos: [sx * 3.72, 0, -78.16], tintFn: tintNavePale });
          put('stoneDark', archSlabGeo(0.41, ny + nh - 0.75, 0.75, ny, 0.08, 6), { pos: [sx * 3.72, 0, -78.14], tintFn: darkNiche });
          addRobeFigure(sx * 3.72, ny + 0.06, -78.0, nh - 0.82, { detail: 'low', crown: true, arms: 'pray', tintFn: tintNavePale, seed: 300 + sx * 7 + ny });
          // canopy gable
          B.push({ pos: [sx * 3.72, ny + nh + 0.02, -78.2] });
          B.add('stonePale', extrudeGeo(polyShape([[-0.62, 0], [0, 0.66], [0.62, 0]]), 0.34, { curveSegments: 2 }), { tintFn: tintNavePale });
          B.pop();
        }
        put('gold', coneGeo(0.23, 0.7, 4), { pos: [sx * 3.72, rY + 8.72, -78.25], rot: [0, Math.PI / 4, 0] });
      }
      // outer arch frame
      put('stonePale', extrudeGeo(archFrameShape(2.9, 3.5, 7.0, 4.55, 5.0, rY + 0.2, 12), 0.56, { curveSegments: 12 }), { pos: [0, 0, -78.86], tintFn: tintNavePale });
      // top cornice + pinnacles
      putBox('stonePale', 0, rY + 9.14, -78.4, 9.0, 0.44, 1.05, { tintFn: tintNavePale });
      putBox('stonePale', 0, rY + 9.62, -78.5, 8.2, 0.34, 0.86, { tintFn: tintNavePale });
      for (const px of [-4.35, -1.85, 1.85, 4.35]) {
        addPinnacle(px, rY + 9.75, -78.45, px === 1.85 || px === -1.85 ? 0.58 : 0.68, 3.3, { mat: 'stonePale', tintFn: tintNavePale, cross: Math.abs(px) > 3 });
      }
      // eclipse reliquary: golden ring, dark orb, glowing corona, rays
      const ecY = 9.35, ecZ = -78.02;
      put('gold', torusGeo(2.38, 0.21, 32, 8), { pos: [0, ecY, ecZ] });
      put('iron', torusGeo(2.63, 0.07, 32, 5), { pos: [0, ecY, ecZ - 0.06] });
      put('stoneDark', sphereGeo(1.72, 1.72, 0.72, 24, 12), { pos: [0, ecY, ecZ - 0.14], tintFn: (x, y, z, o) => { o[0] = 0.13; o[1] = 0.12; o[2] = 0.13; return o; } });
      put('stoneDark', sphereGeo(1.2, 1.2, 0.52, 20, 10), { pos: [0, ecY, ecZ - 0.12], tintFn: (x, y, z, o) => { o[0] = 0.06; o[1] = 0.055; o[2] = 0.06; return o; } });
      // glowing corona crescent
      put('glow', torusGeo(1.48, 0.075, 28, 6, 4.6), { pos: [0, ecY, ecZ - 0.02], rot: [0, 0, -0.55], tint: [1, 0.82, 0.55] });
      put('glow', torusGeo(1.8, 0.035, 28, 5), { pos: [0, ecY, ecZ - 0.05], tint: [1, 0.62, 0.32] });
      // rays
      for (let k = 0; k < 24; k++) {
        const a = k * Math.PI * 2 / 24 + 0.13;
        const long = k % 2 === 0;
        const r0 = 2.66, r1 = long ? 3.35 : 3.02;
        B.push({ pos: [Math.cos(a) * (r0 + r1) / 2, ecY + Math.sin(a) * (r0 + r1) / 2, ecZ - 0.08], rot: [0, 0, a - Math.PI / 2] });
        B.add('gold', coneGeo(long ? 0.15 : 0.1, r1 - r0, 4), { tint: undefined });
        B.pop();
      }
      // small orbiting eclipse orbs on the ring
      for (const a of [0.6, 2.4, 4.1, 5.5]) {
        put('gold', sphereGeo(0.2, 0.2, 0.14, 8, 6), { pos: [Math.cos(a) * 2.38, ecY + Math.sin(a) * 2.38, ecZ + 0.2] });
      }
      // veiled queen statue in front of the eclipse
      putBox('stonePale', 0, rY + 0.24, -77.14, 1.4, 0.48, 1.1, { tintFn: tintNavePale });
      putBox('stonePale', 0, rY + 0.52, -77.14, 1.66, 0.14, 1.32, { tintFn: tintNavePale });
      addRobeFigure(0, rY + 0.58, -77.12, 4.35, { detail: 'high', crown: true, arms: 'pray', halo: true, tintFn: tintNavePale, seed: 777 });
      // glowing orb cradled in her hands
      put('gold', torusGeo(0.3, 0.065, 16, 6), { pos: [0, rY + 3.0, -76.82] });
      put('glow', sphereGeo(0.17, 0.17, 0.17, 10, 7), { pos: [0, rY + 3.0, -76.82], tint: [1, 0.82, 0.55] });
      // small candles at the reredos base
      addCandleCluster(-2.86, rY, -77.32, 7, 0.45, 31);
      addCandleCluster(2.86, rY, -77.32, 7, 0.45, 32);
      addCandleCluster(-4.4, rY, -77.6, 5, 0.36, 33);
      addCandleCluster(4.4, rY, -77.6, 5, 0.36, 34);
    }

    // ── votive candles at column bases & beside the aisle ────────────────────
    addCandleCluster(-6.3, FLOOR + 0.05, -59.0, 8, 0.42, 41);
    addCandleCluster(6.3, FLOOR + 0.05, -36.5, 8, 0.42, 42);
    addCandleCluster(-6.4, FLOOR + 0.05, -29.1, 6, 0.38, 43);
    // small offering bowls
    for (const [bx, bz] of [[-6.35, -58.6], [6.35, -36.1]]) {
      put('bronze', latheGeo([[0.1, 0], [0.22, 0.06], [0.28, 0.16], [0.26, 0.2], [0.22, 0.16], [0.12, 0.1]], { segments: 12 }), { pos: [bx, FLOOR + 0.02, bz] });
    }

    // ── hanging censers ──────────────────────────────────────────────────────
    addCenser(-1.25, -32.75, 14.6, 0.0);
    addCenser(1.15, -40.25, 14.9, 1.7);

    // ── interior colliders ───────────────────────────────────────────────────
    colliders.push(
      { type: 'box', minX: 11.45, maxX: 13.4, minZ: -83.6, maxZ: -31.4, tag: 'aisleWall' },
      { type: 'box', minX: -13.4, maxX: -11.45, minZ: -83.6, maxZ: -31.4, tag: 'aisleWall' },
      { type: 'box', minX: 10.5, maxX: 13.4, minZ: -31.6, maxZ: -21.9, tag: 'towerBase' },
      { type: 'box', minX: -13.4, maxX: -10.5, minZ: -31.6, maxZ: -21.9, tag: 'towerBase' },
      { type: 'box', minX: -5.25, maxX: 5.25, minZ: -76.4, maxZ: -71.8, tag: 'altarDais' },
      { type: 'box', minX: -6.6, maxX: 6.6, minZ: -83.6, maxZ: -81.5, tag: 'apseWall' },
      { type: 'box', minX: -8.8, maxX: -6.5, minZ: -82.2, maxZ: -76.4, tag: 'apseWall' },
      { type: 'box', minX: 6.5, maxX: 8.8, minZ: -82.2, maxZ: -76.4, tag: 'apseWall' },
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  BUILD
  // ═══════════════════════════════════════════════════════════════════════════
  const tBuild = performance.now();
  const phases = {};
  const runPhase = (name, fn) => { const t0 = performance.now(); const tr0 = B.tris; fn(); phases[name] = { tris: Math.round(B.tris - tr0), ms: Math.round(performance.now() - t0) }; };
  runPhase('podium', buildPodium);
  runPhase('facadeWall', buildFacadeWall);
  runPhase('facade', buildFacade);
  runPhase('naveExterior', buildNaveExterior);
  runPhase('apseExterior', buildApseExterior);
  runPhase('interior', buildInterior);
  const tMerge = performance.now();
  const meshes = B.build(group, { name: 'cathedral', castMaterials: ['stone', 'stoneDark', 'wood'] });
  const mergeMs = Math.round(performance.now() - tMerge);

  // colliders inside facade (portal sides etc. added in buildPortal)
  // lights (descriptors for lead's atmosphere; intensities in candela for decay=2)
  lights.push(
    { type: 'point', x: 0, y: 9.5, z: -79.2, color: 0xffc070, intensity: 85, distance: 30, decay: 2, flicker: true, name: 'apseGlow' },
    { type: 'point', x: 0, y: 4.0, z: -73.2, color: 0xff9a4a, intensity: 30, distance: 15, decay: 2, flicker: true, name: 'altarCandles' },
    { type: 'point', x: 0, y: 5.2, z: -25.0, color: 0xffa860, intensity: 24, distance: 13, decay: 2, flicker: false, name: 'portalGlow' },
    { type: 'point', x: 0, y: 25.5, z: -19.4, color: 0xffc27a, intensity: 42, distance: 17, decay: 2, flicker: false, name: 'roseGlow' },
  );
  const anchors = {
    rose: new THREE.Vector3(0, 25.5, -21.2),
    portal: new THREE.Vector3(0, FLOOR, -22.0),
    landing: new THREE.Vector3(0, FLOOR, -19.0),
    altar: new THREE.Vector3(0, 3.0, -73.6),
    apse: new THREE.Vector3(0, 10.0, -82.0),
    beaconAltar: new THREE.Vector3(0, 2.9, -68.4),
  };
  const stats = { buildMs: Math.round(performance.now() - tBuild), mergeMs, tris: Math.round(B.tris), verts: B.verts, meshes: meshes.length, colliders: colliders.length, phases };

  function update(dt, t) {
    for (const fn of animated) fn(dt, t);
  }

  return { group, colliders, lights, update, anchors, stats };
}
