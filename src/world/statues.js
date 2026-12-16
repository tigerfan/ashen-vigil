// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Monumental statues
//  Two colossal hooded/crowned guardian knights flanking the grand stair,
//  a towering veiled weeping saint cradling a lantern (left), and a fallen
//  colossal crowned head with a reaching hand (right).
//  API: createStatues({ quality }) -> { group, colliders, update, anchors }
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { WORLD } from '../config.js';
import { clamp, lerp, smoothstep, rng } from '../core/utils.js';
import {
  getMaterials, GeoBatch, boxGeo, loft, tubeAlong, latheGeo, sphereGeo, torusGeo,
  cylinderGeo, coneGeo, mergeGeos, archFrameShape, archShape, extrudeGeo,
} from './stone.js';

// ── vertex-colour tints: pale weathered limestone with waterline, moss & grime ──
function makeStatueTint({ base = [1.06, 1.02, 0.95], dampY = [-0.1, 1.5], mossAmp = 0.42, mossY = 4.5, grime = 0.25 } = {}) {
  return (x, y, z, out) => {
    const n = Math.sin(x * 0.57 + z * 0.49) * 0.5 + Math.sin(x * 0.23 - z * 0.31 + 1.2) * 0.35 + Math.sin(y * 0.41 + x * 0.17 + 0.4) * 0.3;
    let r = base[0] * (1 + 0.075 * n), g = base[1] * (1 + 0.075 * n), b = base[2] * (1 + 0.075 * n);
    // waterline damp & algae
    const wet = 1 - smoothstep(dampY[0], dampY[1], y);
    r = lerp(r, 0.42, wet * 0.72); g = lerp(g, 0.48, wet * 0.72); b = lerp(b, 0.5, wet * 0.72);
    // moss patches: heavy near the waterline, clumps on shoulders/up-facing ledges
    const mN = 0.5 + 0.5 * Math.sin(x * 0.71 + z * 0.53 + 0.7) * Math.sin(x * 0.29 - z * 0.43 + y * 0.23 + 0.4);
    const high = smoothstep(3.0, 6.0, y) * 0.14;
    const moss = clamp((1 - smoothstep(0.1, mossY, y)) * (0.18 + 0.82 * mN) * mossAmp + wet * 0.26 + high * mN * 0.5, 0, 0.88);
    r = lerp(r, 0.46, moss); g = lerp(g, 0.61, moss); b = lerp(b, 0.38, moss);
    // soot/grime in patches
    const gr = Math.max(0, Math.sin(x * 1.1 + z * 0.8 + y * 0.55)) * grime * 0.5;
    r *= 1 - gr; g *= 1 - gr; b *= 1 - gr;
    out[0] = r; out[1] = g; out[2] = b;
    return out;
  };
}
const tintStatue = makeStatueTint({ base: [1.07, 1.03, 0.96], dampY: [-0.2, 1.4], mossAmp: 0.36, mossY: 5.0, grime: 0.24 });
const tintStatueHigh = makeStatueTint({ base: [1.08, 1.04, 0.97], dampY: [-0.2, 1.8], mossAmp: 0.24, mossY: 4.6, grime: 0.22 });
const tintPlinth = makeStatueTint({ base: [0.86, 0.9, 0.9], dampY: [-0.6, 1.5], mossAmp: 1.0, mossY: 3.2, grime: 0.3 });
const tintRock = makeStatueTint({ base: [0.82, 0.86, 0.82], dampY: [-0.7, 1.0], mossAmp: 1.0, mossY: 2.4, grime: 0.3 });
const tintCrack = (x, y, z, o) => { o[0] = 0.3; o[1] = 0.32; o[2] = 0.33; return o; };

export function createStatues({ quality = 'high' } = {}) {
  const q = quality || 'high';
  const det = q === 'low' ? 0.65 : q === 'medium' ? 0.85 : 1;
  const M = getMaterials();
  const B = new GeoBatch(M);
  const group = new THREE.Group();
  group.name = 'statues';
  const colliders = [];
  const rnd = rng(77031);
  const SEG = (n) => Math.max(6, Math.round(n * det));

  // ═══════════════════════════════════════════════════════════════════════════
  //  SCULPT HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Sculpted classical head in local space: centred at origin, ~2.3 units tall
   * (chin ≈ -1.0, crown ≈ +1.35), facing +Z. Use B.push({pos, rot, scale}).
   */
  function sculptHead(o = {}) {
    const mat = o.mat || 'stonePale';
    const tf = o.tintFn || tintStatue;
    const seg = SEG(20);
    // cranium + face mass
    B.add(mat, loft([
      { y: -1.04, rx: 0.24, rz: 0.32, cz: 0.1, fold: 0.02, foldFreq: 8 },
      { y: -0.88, rx: 0.46, rz: 0.52, cz: 0.08, fold: 0.03, foldFreq: 8 },
      { y: -0.62, rx: 0.6, rz: 0.68, cz: 0.04, fold: 0.04, foldFreq: 9 },
      { y: -0.32, rx: 0.69, rz: 0.8, cz: 0.01, fold: 0.04, foldFreq: 9 },
      { y: 0.04, rx: 0.77, rz: 0.88, cz: 0.0, fold: 0.03, foldFreq: 9 },
      { y: 0.42, rx: 0.82, rz: 0.92, cz: -0.02, fold: 0.03, foldFreq: 8 },
      { y: 0.8, rx: 0.82, rz: 0.9, cz: -0.04, fold: 0.03, foldFreq: 8 },
      { y: 1.1, rx: 0.68, rz: 0.76, cz: -0.06, fold: 0.03, foldFreq: 7 },
      { y: 1.34, rx: 0.34, rz: 0.4, cz: -0.06, fold: 0.02 },
    ], { segments: seg, capTop: true, capBottom: true }), { tintFn: tf });
    // brows, closed eyelids, cheekbones, ears
    for (const s of [-1, 1]) {
      B.add(mat, tubeAlong([[s * 0.07, 0.42, 0.87], [s * 0.34, 0.5, 0.84], [s * 0.6, 0.42, 0.68]], [0.09, 0.115, 0.08], { sides: 8 }), { tintFn: tf });
      B.add(mat, sphereGeo(0.2, 0.085, 0.12, 10, 6), { pos: [s * 0.36, 0.22, 0.82], rot: [0.15, s * 0.3, 0], tintFn: tf });
      B.add(mat, sphereGeo(0.22, 0.17, 0.16, 10, 6), { pos: [s * 0.47, -0.1, 0.68], rot: [0, s * 0.45, 0], tintFn: tf });
      if (!o.noEars) B.add(mat, sphereGeo(0.1, 0.27, 0.17, 8, 6), { pos: [s * 0.84, 0.12, 0.0], tintFn: tf });
      // eye-bag / cheek crease
      B.add(mat, tubeAlong([[s * 0.18, 0.04, 0.86], [s * 0.34, 0.02, 0.86], [s * 0.5, -0.04, 0.74]], [0.045, 0.055, 0.04], { sides: 6 }), { tintFn: tf });
    }
    // nose
    B.add(mat, tubeAlong([[0, 0.42, 0.86], [0, 0.2, 0.94], [0, -0.06, 1.0], [0, -0.28, 1.05]], [0.09, 0.12, 0.155, 0.185], { sides: 8 }), { tintFn: tf });
    B.add(mat, sphereGeo(0.19, 0.13, 0.16, 10, 6), { pos: [0, -0.32, 1.02], tintFn: tf });
    for (const s of [-1, 1]) B.add(mat, sphereGeo(0.1, 0.09, 0.11, 8, 6), { pos: [s * 0.16, -0.36, 0.94], tintFn: tf });
    // lips
    B.add(mat, tubeAlong([[-0.26, -0.58, 0.77], [-0.1, -0.54, 0.88], [0, -0.56, 0.9], [0.1, -0.54, 0.88], [0.26, -0.58, 0.77]], [0.05, 0.075, 0.085, 0.075, 0.05], { sides: 7 }), { tintFn: tf });
    B.add(mat, tubeAlong([[-0.2, -0.69, 0.76], [0, -0.73, 0.86], [0.2, -0.69, 0.76]], [0.05, 0.085, 0.05], { sides: 7 }), { tintFn: tf });
    // chin
    B.add(mat, sphereGeo(0.27, 0.21, 0.23, 10, 7), { pos: [0, -0.9, 0.65], tintFn: tf });
    if (o.beard) {
      // thick sculpted beard: layered locks flowing from jaw
      const rr = rng(o.seed || 5);
      for (let k = 0; k < 16; k++) {
        const a = -1.15 + (k / 15) * 2.3; // across jaw front
        const sx = Math.sin(a) * 0.62;
        const sz = 0.58 + Math.cos(a) * 0.2;
        const len = 0.65 + rr() * 0.75 + Math.cos(a) * 0.25;
        const pts = [
          [sx, -0.62 - rr() * 0.15, sz],
          [sx * 1.04, -0.62 - len * 0.45, sz + 0.12 + rr() * 0.08],
          [sx * 0.88, -0.62 - len * 0.8, sz + 0.06 + rr() * 0.1],
          [sx * 0.72, -0.62 - len, sz + 0.02],
        ];
        B.add(mat, tubeAlong(pts, [0.14, 0.13, 0.1, 0.045], { sides: 7 }), { tintFn: tf });
      }
      // moustache
      for (const s of [-1, 1]) B.add(mat, tubeAlong([[s * 0.06, -0.47, 0.86], [s * 0.24, -0.52, 0.86], [s * 0.42, -0.74, 0.74], [s * 0.46, -1.0, 0.68]], [0.09, 0.11, 0.09, 0.045], { sides: 7 }), { tintFn: tf });
    }
    if (o.hair) {
      // curled locks around the sides & back of the cranium
      const rr = rng(o.seed || 9);
      for (let k = 0; k < 22; k++) {
        const a = rr() * Math.PI * 2;
        if (Math.cos(a) > 0.38 && rr() < 0.9) continue; // keep the face clear
        const yy = -0.15 + rr() * 1.35;
        const rad = 0.86 + rr() * 0.12;
        const x = Math.sin(a) * rad, z = Math.cos(a) * rad * 0.92 - 0.02;
        B.add(mat, sphereGeo(0.15 + rr() * 0.1, 0.13 + rr() * 0.07, 0.15 + rr() * 0.09, 7, 5), { pos: [x * 0.97, yy, z - 0.04], rot: [rr(), rr(), rr()], tintFn: tf });
      }
    }
    if (o.veil) {
      // veil framing the face: drape over crown, down the sides
      B.add(mat, loft([
        { y: 0.72, rx: 0.92, rz: 0.9, cz: -0.08, fold: 0.07, foldFreq: 8 },
        { y: 0.98, rx: 0.9, rz: 0.88, cz: -0.08, fold: 0.06, foldFreq: 8 },
        { y: 1.2, rx: 0.74, rz: 0.74, cz: -0.1, fold: 0.05, foldFreq: 7 },
        { y: 1.36, rx: 0.46, rz: 0.46, cz: -0.12, fold: 0.03 },
        { y: 1.46, rx: 0.14, rz: 0.16, cz: -0.14 },
      ], { segments: SEG(18), capTop: true, capBottom: false }), { tintFn: tf });
      for (const s of [-1, 1]) {
        B.add(mat, tubeAlong([[s * 0.82, 0.55, 0.15], [s * 0.98, 0.0, 0.22], [s * 1.02, -0.7, 0.16], [s * 0.94, -1.3, 0.02]], [0.2, 0.24, 0.22, 0.12], { sides: 8 }), { tintFn: tf });
      }
    }
    if (o.crown) {
      const cr = o.crownR || 0.72, cy = o.crownY || 0.98;
      const broken = o.crownBroken || [];
      // band
      B.add(o.crownMat || 'gold', torusGeo(cr, 0.1, 24, 6), { pos: [0, cy, -0.04], rot: [Math.PI / 2, 0, 0], tint: o.crownTint });
      B.add(o.crownMat || 'gold', torusGeo(cr * 0.97, 0.06, 24, 5), { pos: [0, cy + 0.14, -0.04], rot: [Math.PI / 2, 0, 0], tint: o.crownTint });
      for (let k = 0; k < 10; k++) {
        if (broken.includes(k)) continue;
        const a = (k / 10) * Math.PI * 2;
        const tall = k % 2 === 0 ? 0.62 : 0.38;
        const px = Math.sin(a) * cr, pz = Math.cos(a) * cr - 0.04;
        B.add(o.crownMat || 'gold', coneGeo(0.115, tall, 4), { pos: [px, cy + 0.2 + tall * 0.45, pz], rot: [0.14 * Math.cos(a), a, -0.14 * Math.sin(a)], tint: o.crownTint });
        B.add(o.crownMat || 'gold', sphereGeo(0.075, 0.085, 0.075, 6, 5), { pos: [px * 1.04, cy + 0.24 + tall * 0.92, pz * 1.04], tint: o.crownTint });
      }
      // front gem
      B.add('stoneDark', sphereGeo(0.11, 0.14, 0.08, 8, 6), { pos: [0, cy + 0.05, cr + 0.02], tint: [0.5, 0.12, 0.12] });
      B.add('gold', torusGeo(0.15, 0.04, 12, 5), { pos: [0, cy + 0.05, cr + 0.05] });
    }
  }

  /** Deep jagged crack line across a surface. */
  function addCrack(pts, r = 0.055, tf = tintCrack) {
    B.add('stonePale', tubeAlong(pts, r, { sides: 5 }), { tintFn: tf });
  }

  /** Jagged broken stone chunk (chipped armor / masonry). */
  function addChunk(x, y, z, s, rx = 0, ry = 0, rz = 0, mat = 'stonePale', tf = tintStatue) {
    B.add(mat, coneGeo(s * 0.62, s * 1.25, 5), { pos: [x, y, z], rot: [rx, ry, rz], tintFn: tf });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  1. GUARDIAN KNIGHTS  (colossal hooded/crowned sentinels on drowned plinths)
  // ═══════════════════════════════════════════════════════════════════════════
  function buildGuardian(side, damaged) {
    const cfg = side < 0 ? WORLD.statues.guardianLeft : WORLD.statues.guardianRight;
    const px = cfg.x, pz = cfg.z;
    const plinthTop = 2.62;
    // ── drowned octagonal plinth ───────────────────────────────────────────
    B.push({ pos: [px, 0, pz], rot: [0, Math.PI / 8, 0] });
    B.add('stoneDark', latheGeo([
      [2.42, -0.85], [2.42, -0.3], [2.3, -0.12], [2.3, 0.34], [2.08, 0.46], [2.08, 0.95],
      [1.88, 1.08], [1.88, 2.12], [2.06, 2.24], [2.06, 2.5], [1.9, 2.62],
    ], { segments: 8 }), { tintFn: tintPlinth });
    // carved front tablet: eclipse emblem on the plinth face
    B.add('stonePale', boxGeo(1.72, 1.5, 0.16), { pos: [0, 1.62, 1.78], tintFn: tintStatue });
    B.add('stoneDark', sphereGeo(0.5, 0.5, 0.1, 16, 8), { pos: [0, 1.62, 1.86], tintFn: (x, y, z, o) => { o[0] = 0.32; o[1] = 0.3; o[2] = 0.26; return o; } });
    B.add('gold', torusGeo(0.52, 0.09, 22, 6), { pos: [0, 1.62, 1.88] });
    for (let k = 0; k < 12; k++) {
      const a = k * Math.PI / 6;
      B.add('gold', coneGeo(0.07, 0.28, 4), { pos: [Math.sin(a) * 0.76, 1.62 + Math.cos(a) * 0.76, 1.86], rot: [0, 0, -a] });
    }
    // inscription band
    for (let k = 0; k < 7; k++) {
      const ix = -0.78 + k * 0.26;
      B.add('stonePale', boxGeo(0.09, 0.26, 0.08), { pos: [ix, 0.86, 1.96], rot: [0, 0, (k % 3 - 1) * 0.3], tintFn: tintStatue });
    }
    B.pop();
    // rubble at the plinth foot
    for (let k = 0; k < 5; k++) {
      const a = rnd() * 6.2832, rr = 2.5 + rnd() * 0.7;
      B.add('stoneRubble', coneGeo(0.28 + rnd() * 0.35, 0.5 + rnd() * 0.4, 5), { pos: [px + Math.cos(a) * rr, 0.05 + rnd() * 0.25, pz + Math.sin(a) * rr], rot: [rnd(), rnd() * 3, rnd()], tintFn: tintRock });
    }
    if (damaged) {
      // collapsed plinth corner
      B.add('stoneRubble', coneGeo(0.7, 0.9, 5), { pos: [px + 1.9, 1.3, pz + 0.9], rot: [0.4, 0.6, 0.5], tintFn: tintRock });
      B.add('stoneRubble', coneGeo(0.5, 0.7, 5), { pos: [px + 2.3, 0.5, pz + 1.6], rot: [0.1, 1.4, 0.2], tintFn: tintRock });
    }

    // ── figure (local feet at y=0, facing +Z, height ≈ 9.7) ────────────────
    B.push({ pos: [px, plinthTop, pz], rot: [0, -side * 0.14, 0] });
    const tf = tintStatueHigh;
    // great cloak / armoured skirt: deep vertical folds
    B.add('stonePale', loft([
      { y: 0.02, rx: 2.12, rz: 1.72, fold: 0.2, foldFreq: 11, foldPhase: 0.3, foldSharp: 1.15 },
      { y: 0.14, rx: 2.08, rz: 1.68, fold: 0.24, foldFreq: 11, foldPhase: 0.5, foldSharp: 1.15 },
      { y: 1.0, rx: 1.92, rz: 1.52, fold: 0.24, foldFreq: 11, foldPhase: 0.8, foldSharp: 1.15 },
      { y: 2.3, rx: 1.72, rz: 1.34, fold: 0.22, foldFreq: 10, foldPhase: 1.2, foldSharp: 1.15 },
      { y: 3.5, rx: 1.5, rz: 1.15, fold: 0.17, foldFreq: 9, foldPhase: 1.6 },
      { y: 4.5, rx: 1.24, rz: 0.98, fold: 0.12, foldFreq: 8, foldPhase: 2.0 },
      { y: 5.2, rx: 1.08, rz: 0.86, fold: 0.07, foldFreq: 7, foldPhase: 2.2, p: 2.4 },
      { y: 6.0, rx: 1.18, rz: 0.88, fold: 0.05, foldFreq: 6, p: 2.5 },
      { y: 6.72, rx: 1.58, rz: 0.94, fold: 0.04, foldFreq: 6, p: 2.6 },
      { y: 7.0, rx: 1.0, rz: 0.72, fold: 0.02 },
      { y: 7.15, rx: 0.56, rz: 0.52, fold: 0 },
    ], { segments: SEG(22), capTop: true, capBottom: true }), { tintFn: tf });
    // outer mantle hanging from the shoulders
    B.add('stonePale', loft([
      { y: 4.55, rx: 1.55, rz: 1.22, cz: -0.12, fold: 0.22, foldFreq: 9, foldPhase: 0.4, foldSharp: 1.2 },
      { y: 5.5, rx: 1.74, rz: 1.16, cz: -0.16, fold: 0.16, foldFreq: 9, foldPhase: 0.9 },
      { y: 6.62, rx: 1.98, rz: 1.06, cz: -0.1, fold: 0.1, foldFreq: 8, foldPhase: 1.3 },
      { y: 7.05, rx: 1.46, rz: 0.84, cz: -0.04, fold: 0.05, foldFreq: 7 },
      { y: 7.2, rx: 0.62, rz: 0.56, cz: 0.0, fold: 0.02 },
    ], { segments: SEG(20), capTop: false, capBottom: false }), { tintFn: tf });
    // cuirass: breastplate + central keel + belt
    B.add('stonePale', sphereGeo(1.02, 0.86, 0.44, 18, 12), { pos: [0, 6.18, 0.66], tintFn: tf });
    B.add('stonePale', tubeAlong([[0, 6.82, 0.92], [0, 6.2, 1.02], [0, 5.5, 0.92], [0, 5.15, 0.8]], [0.14, 0.16, 0.13, 0.08], { sides: 7 }), { tintFn: tf });
    for (const s of [-1, 1]) {
      B.add('stonePale', tubeAlong([[s * 0.62, 6.72, 0.66], [s * 0.82, 6.0, 0.74], [s * 0.62, 5.3, 0.72]], [0.1, 0.12, 0.08], { sides: 6 }), { tintFn: tf });
    }
    B.add('stonePale', torusGeo(1.1, 0.13, 20, 6), { pos: [0, 5.12, 0.02], rot: [Math.PI / 2, 0, 0], tintFn: tf });
    // gold belt clasp (eclipse sigil)
    B.add('gold', torusGeo(0.26, 0.07, 16, 6), { pos: [0, 5.12, 0.94] });
    B.add('stoneDark', sphereGeo(0.17, 0.17, 0.07, 10, 6), { pos: [0, 5.12, 0.96], tintFn: (x, y, z, o) => { o[0] = 0.18; o[1] = 0.15; o[2] = 0.12; return o; } });
    // tabard hanging down the front with folds + emblem
    B.add('stonePale', loft([
      { y: 2.4, rx: 0.52, rz: 0.11, cz: 1.0, fold: 0.1, foldFreq: 5, foldPhase: 0.3 },
      { y: 3.3, rx: 0.56, rz: 0.12, cz: 1.0, fold: 0.12, foldFreq: 5, foldPhase: 0.7 },
      { y: 4.3, rx: 0.62, rz: 0.13, cz: 0.98, fold: 0.12, foldFreq: 5, foldPhase: 1.1 },
      { y: 5.05, rx: 0.56, rz: 0.12, cz: 0.94, fold: 0.08, foldFreq: 5, foldPhase: 1.4 },
    ], { segments: SEG(14), capTop: true, capBottom: true }), { tintFn: tf });
    B.add('gold', torusGeo(0.28, 0.06, 18, 6), { pos: [0, 3.95, 1.15] });
    B.add('stoneDark', sphereGeo(0.2, 0.2, 0.06, 10, 6), { pos: [0, 3.95, 1.17], tintFn: (x, y, z, o) => { o[0] = 0.2; o[1] = 0.16; o[2] = 0.12; return o; } });
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      B.add('gold', boxGeo(0.035, 0.2, 0.05), { pos: [Math.sin(a) * 0.42, 3.95 + Math.cos(a) * 0.42, 1.14], rot: [0, 0, -a] });
    }

    // legs / greaves / sabatons peeking from under the robes
    for (const s of [-1, 1]) {
      B.add('stonePale', loft([
        { y: 0.12, rx: 0.4, rz: 0.44, cz: 1.02 },
        { y: 0.55, rx: 0.44, rz: 0.48, cz: 0.98 },
        { y: 1.15, rx: 0.42, rz: 0.46, cz: 0.9 },
        { y: 1.75, rx: 0.46, rz: 0.46, cz: 0.78 },
        { y: 2.1, rx: 0.48, rz: 0.48, cz: 0.7 },
      ], { segments: 10, capTop: true, capBottom: true }), { pos: [s * 0.86, 0, 0], tintFn: tf });
      // sabaton toe
      B.add('stonePale', loft([
        { y: 0.02, rx: 0.46, rz: 0.62, cz: 1.38 },
        { y: 0.18, rx: 0.42, rz: 0.58, cz: 1.34 },
        { y: 0.42, rx: 0.34, rz: 0.44, cz: 1.18 },
      ], { segments: 10, capTop: true, capBottom: true }), { pos: [s * 0.86, 0, 0], tintFn: tf });
      // knee cop
      B.add('stonePale', sphereGeo(0.45, 0.42, 0.4, 12, 8), { pos: [s * 0.86, 2.14, 0.86], tintFn: tf });
      B.add('stonePale', coneGeo(0.16, 0.42, 6), { pos: [s * 0.86, 2.32, 1.16], rot: [0.6, 0, 0], tintFn: tf });
    }

    // pauldrons (layered plates + spikes)
    const mkPauldron = (s, scale = 1) => {
      B.add('stonePale', sphereGeo(0.92 * scale, 0.62 * scale, 0.92 * scale, 14, 9), { pos: [s * 1.62, 6.78, 0.02], rot: [0, 0, -s * 0.24], tintFn: tf });
      B.add('stonePale', sphereGeo(0.82 * scale, 0.38 * scale, 0.8 * scale, 12, 8), { pos: [s * 1.86, 6.36, 0.02], rot: [0, 0, -s * 0.44], tintFn: tf });
      B.add('stonePale', sphereGeo(0.66 * scale, 0.3 * scale, 0.66 * scale, 12, 8), { pos: [s * 2.0, 6.05, 0.02], rot: [0, 0, -s * 0.58], tintFn: tf });
      // crest spike
      B.add('stonePale', tubeAlong([[s * 1.86, 6.98, 0.0], [s * 2.14, 7.46, -0.02], [s * 2.3, 7.95, -0.08]], [0.2, 0.14, 0.035], { sides: 6 }), { tintFn: tf });
      B.add('stonePale', torusGeo(0.6 * scale, 0.1, 14, 5), { pos: [s * 1.72, 6.86, 0.02], rot: [0.4, 0, -s * 0.3], tintFn: tf });
    };
    mkPauldron(1);
    if (damaged) {
      // shattered left pauldron: broken plates & exposed arm stump
      B.add('stonePale', sphereGeo(0.7, 0.46, 0.7, 12, 8), { pos: [-1.58, 6.68, 0.02], rot: [0, 0, 0.3], tintFn: tf });
      addChunk(-2.0, 6.2, 0.3, 0.7, 0.5, 0.8, 0.9);
      addChunk(-2.1, 5.75, 0.2, 0.55, 1.1, 0.2, 0.5);
      // broken upper arm stub
      B.add('stonePale', tubeAlong([[-1.42, 6.48, 0.12], [-1.78, 5.86, 0.46], [-1.9, 5.42, 0.52]], [0.44, 0.4, 0.3], { sides: 8 }), { tintFn: tf });
      addChunk(-1.98, 5.22, 0.5, 0.55, 2.5, 0.2, 0.4);
      addCrack([[-1.2, 6.9, 0.6], [-0.8, 6.3, 1.0], [-0.42, 5.6, 0.96], [-0.2, 4.7, 0.9]], 0.06);
      addCrack([[0.95, 7.25, 0.28], [0.72, 6.9, 0.6], [0.88, 6.4, 0.62]], 0.045);
    } else {
      mkPauldron(-1);
    }
    // right arm (both hands rest on the sword pommel)
    B.add('stonePale', tubeAlong([[1.42, 6.55, 0.2], [1.68, 5.62, 0.62], [0.92, 5.42, 0.98], [0.4, 5.98, 1.1]], [0.44, 0.43, 0.36, 0.3], { sides: 8 }), { tintFn: tf });
    B.add('stonePale', sphereGeo(0.42, 0.4, 0.42, 10, 8), { pos: [1.66, 5.62, 0.62], tintFn: tf });
    B.add('stonePale', tubeAlong([[0.78, 5.42, 0.98], [0.5, 5.7, 1.08], [0.32, 6.0, 1.12]], [0.25, 0.24, 0.22], { sides: 7 }), { tintFn: tf });
    if (!damaged) {
      B.add('stonePale', tubeAlong([[-1.42, 6.55, 0.2], [-1.68, 5.62, 0.62], [-0.92, 5.42, 0.98], [-0.4, 5.98, 1.1]], [0.44, 0.43, 0.36, 0.3], { sides: 8 }), { tintFn: tf });
      B.add('stonePale', sphereGeo(0.42, 0.4, 0.42, 10, 8), { pos: [-1.66, 5.62, 0.62], tintFn: tf });
      B.add('stonePale', tubeAlong([[-0.78, 5.42, 0.98], [-0.5, 5.7, 1.08], [-0.32, 6.0, 1.12]], [0.25, 0.24, 0.22], { sides: 7 }), { tintFn: tf });
      B.add('stonePale', sphereGeo(0.3, 0.32, 0.3, 9, 7), { pos: [-0.34, 6.14, 1.12], tintFn: tf });
    }
    // gauntlets on the grip
    B.add('stonePale', sphereGeo(0.33, 0.36, 0.32, 10, 7), { pos: [0.36, 6.14, 1.12], tintFn: tf });
    B.add('stonePale', sphereGeo(0.28, 0.3, 0.28, 9, 7), { pos: [0.28, 5.82, 1.13], tintFn: tf });
    // vambrace cuffs
    B.add('stonePale', torusGeo(0.32, 0.09, 12, 5), { pos: [0.58, 5.72, 1.06], rot: [0.5, 0, 0.4], tintFn: tf });

    // hood + head + crown
    B.add('stonePale', torusGeo(0.62, 0.16, 16, 6), { pos: [0, 7.18, 0.0], rot: [Math.PI / 2, 0, 0], tintFn: tf });
    B.add('stonePale', loft([
      { y: 6.86, rx: 0.88, rz: 0.82, cz: 0.0, fold: 0.07, foldFreq: 8, foldPhase: 0.4 },
      { y: 7.24, rx: 0.93, rz: 0.88, cz: -0.04, fold: 0.06, foldFreq: 8, foldPhase: 0.7 },
      { y: 7.78, rx: 0.87, rz: 0.83, cz: -0.1, fold: 0.05, foldFreq: 7 },
      { y: 8.34, rx: 0.66, rz: 0.68, cz: -0.16, fold: 0.04, foldFreq: 6 },
      { y: 8.82, rx: 0.42, rz: 0.46, cz: -0.22, fold: 0.03 },
      { y: 9.18, rx: 0.18, rz: 0.22, cz: -0.26 },
      { y: 9.36, rx: 0.03, rz: 0.04, cz: -0.28 },
    ], { segments: SEG(20), capTop: true, capBottom: false }), { tintFn: tf });
    // deep shadowed cowl rim
    B.add('stonePale', torusGeo(0.7, 0.14, 18, 6), { pos: [0, 7.52, 0.5], rot: [0.18, 0, 0], tintFn: tf });
    // face inside the cowl
    B.push({ pos: [0, 7.68, 0.38], rot: [0.1, 0, 0], scale: 0.5 });
    sculptHead({ beard: true, seed: 21 + (side > 0 ? 5 : 0), tintFn: tf, crown: false, noEars: true });
    B.pop();
    // crown over the cowl
    const brokenPts = damaged ? [1, 2, 6] : [];
    B.add('gold', torusGeo(0.64, 0.085, 22, 6), { pos: [0, 7.98, -0.04], rot: [Math.PI / 2, 0, 0] });
    B.add('gold', torusGeo(0.6, 0.055, 22, 5), { pos: [0, 8.1, -0.04], rot: [Math.PI / 2, 0, 0] });
    for (let k = 0; k < 9; k++) {
      if (brokenPts.includes(k)) continue;
      const a = (k / 9) * Math.PI * 2;
      const tall = k === 0 ? 0.72 : (k % 2 === 0 ? 0.52 : 0.34);
      const cx = Math.sin(a) * 0.66, cz = Math.cos(a) * 0.66 - 0.04;
      B.add('gold', coneGeo(0.1, tall, 4), { pos: [cx, 8.16 + tall * 0.45, cz], rot: [0.12 * Math.cos(a), a, -0.12 * Math.sin(a)] });
      B.add('gold', sphereGeo(0.065, 0.08, 0.065, 6, 5), { pos: [cx * 1.04, 8.18 + tall * 0.92, cz * 1.04] });
    }
    B.add('gold', torusGeo(0.17, 0.05, 12, 5), { pos: [0, 8.02, 0.64] });
    B.add('stoneDark', sphereGeo(0.1, 0.13, 0.07, 8, 6), { pos: [0, 8.02, 0.67], tintFn: (x, y, z, o) => { o[0] = 0.5; o[1] = 0.1; o[2] = 0.1; return o; } });

    // greatsword point-down, resting on the plinth
    const sx = 0, sz = 1.14;
    B.add('stonePale', boxGeo(0.66, 4.05, 0.16), { pos: [sx, 3.46, sz], tintFn: tf });
    B.add('stonePale', coneGeo(0.32, 0.98, 4), { pos: [sx, 0.88, sz], rot: [Math.PI, Math.PI / 4, 0], tintFn: tf });
    B.add('stoneDark', boxGeo(0.15, 3.5, 0.19), { pos: [sx, 3.55, sz], tintFn: (x, y, z, o) => { o[0] = 0.42; o[1] = 0.42; o[2] = 0.4; return o; } });
    B.add('gold', boxGeo(0.055, 2.6, 0.04), { pos: [sx, 3.4, sz + 0.1] });
    // crossguard with drooping quillons
    B.add('stonePale', boxGeo(1.86, 0.28, 0.36), { pos: [sx, 5.52, sz], tintFn: tf });
    for (const s of [-1, 1]) {
      B.add('stonePale', tubeAlong([[s * 0.84, 5.52, sz], [s * 1.12, 5.44, sz], [s * 1.32, 5.24, sz], [s * 1.4, 4.98, sz]], [0.17, 0.15, 0.12, 0.06], { sides: 7 }), { tintFn: tf });
      B.add('gold', sphereGeo(0.09, 0.09, 0.09, 7, 5), { pos: [s * 0.74, 5.52, sz + 0.16] });
    }
    B.add('gold', torusGeo(0.2, 0.06, 14, 5), { pos: [sx, 5.52, sz + 0.18] });
    B.add('stoneDark', sphereGeo(0.13, 0.13, 0.06, 8, 6), { pos: [sx, 5.52, sz + 0.2], tintFn: (x, y, z, o) => { o[0] = 0.2; o[1] = 0.16; o[2] = 0.1; return o; } });
    // grip & pommel
    B.add('stonePale', cylinderGeo(0.14, 0.17, 0.9, 8), { pos: [sx, 6.0, sz] });
    B.add('stonePale', sphereGeo(0.28, 0.3, 0.28, 10, 8), { pos: [sx, 6.48, sz], tintFn: tf });
    B.add('gold', torusGeo(0.3, 0.07, 16, 6), { pos: [sx, 6.48, sz] });
    B.add('gold', sphereGeo(0.1, 0.1, 0.1, 8, 6), { pos: [sx, 6.48, sz + 0.24] });

    // extra damage: cracks & missing chips on the twin
    if (damaged) {
      addCrack([[0.9, 4.2, 0.75], [0.55, 3.4, 1.05], [0.7, 2.5, 1.1], [0.4, 1.7, 1.25]], 0.07);
      addChunk(2.18, 5.98, 0.3, 0.55, 0.7, 0.3, 0.5);
      addChunk(-0.95, 8.7, 0.35, 0.36, 0.6, 0.2, 0.4);
      addCrack([[0.28, 8.55, 0.28], [0.48, 8.0, 0.5], [0.4, 7.55, 0.48]], 0.04);
    } else {
      // chipped sword edge & plinth cracks
      addChunk(0.36, 2.3, 1.14, 0.26, 0.2, 0.4, 0.2);
      addCrack([[-1.3, 1.9, 1.1], [-1.05, 1.2, 1.35], [-1.15, 0.5, 1.55]], 0.06);
    }
    B.pop();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  2. THE WEEPING SAINT  (veiled queen, lantern, broken arm, halo & crown)
  // ═══════════════════════════════════════════════════════════════════════════
  let lanternLight = null;
  function buildSaint() {
    const cfg = WORLD.statues.weepingSaint;
    const px = cfg.x, pz = cfg.z;
    const baseTop = 0.94;
    const H = 14.35;
    const yaw = 0.56;
    const tf = tintStatueHigh;
    const f = (v) => v * H;
    // craggy rock & carved base emerging from the flood
    B.push({ pos: [px, 0, pz], rot: [0, yaw * 0.4, 0] });
    B.add('stoneDark', latheGeo([
      [3.15, -0.9], [3.2, -0.35], [2.96, 0.0], [2.82, 0.36], [2.54, 0.58], [2.28, 0.74], [2.02, 0.86], [1.9, 1.02],
    ], { segments: 12 }), { tintFn: tintRock });
    for (let k = 0; k < 10; k++) {
      const a = k * 0.66 + 0.3, rr = 2.6 + (k % 3) * 0.46;
      B.add('stoneRubble', coneGeo(0.6 + (k % 3) * 0.18, 0.75 + (k % 2) * 0.4, 6), { pos: [Math.cos(a) * rr, 0.12 + (k % 2) * 0.18, Math.sin(a) * rr], rot: [0.3 * k, k * 1.1, 0.2], tintFn: tintRock });
    }
    // carved octagonal foot
    B.add('stonePale', latheGeo([[2.15, 0.86], [2.18, 1.02], [2.02, 1.14], [1.9, 1.36], [1.72, 1.52]], { segments: 8 }), { rot: [0, Math.PI / 8, 0], tintFn: tintStatue });
    B.pop();

    // ── figure local (feet at y=0, h=14.35; radii & offsets scaled by H) ────
    B.push({ pos: [px, baseTop, pz], rot: [0, yaw, 0] });
    // long flowing robe with deep folds; gentle forward lean built into the spine
    const rings = [
      { y: f(0.0), rx: f(0.245), rz: f(0.205), cx: 0, cz: f(-0.02), fold: 0.24, foldFreq: 11, foldPhase: 0.3, foldSharp: 1.15 },
      { y: f(0.045), rx: f(0.248), rz: f(0.208), cx: 0, cz: f(-0.015), fold: 0.27, foldFreq: 11, foldPhase: 0.5, foldSharp: 1.15 },
      { y: f(0.14), rx: f(0.23), rz: f(0.19), cx: 0, cz: 0, fold: 0.25, foldFreq: 10, foldPhase: 0.9, foldSharp: 1.15 },
      { y: f(0.28), rx: f(0.205), rz: f(0.17), cx: f(0.005), cz: f(0.012), fold: 0.22, foldFreq: 10, foldPhase: 1.3, foldSharp: 1.15 },
      { y: f(0.43), rx: f(0.172), rz: f(0.145), cx: f(0.01), cz: f(0.028), fold: 0.18, foldFreq: 9, foldPhase: 1.7 },
      { y: f(0.54), rx: f(0.145), rz: f(0.12), cx: f(0.012), cz: f(0.04), fold: 0.13, foldFreq: 8, foldPhase: 2.0 },
      { y: f(0.63), rx: f(0.125), rz: f(0.105), cx: f(0.012), cz: f(0.045), fold: 0.08, foldFreq: 7, foldPhase: 2.2, p: 2.2 },
      { y: f(0.7), rx: f(0.15), rz: f(0.11), cx: f(0.008), cz: f(0.045), fold: 0.06, foldFreq: 7, foldPhase: 2.4, p: 2.3 },
      { y: f(0.76), rx: f(0.21), rz: f(0.125), cx: 0, cz: f(0.04), fold: 0.05, foldFreq: 6, foldPhase: 2.6, p: 2.5 },
      { y: f(0.8), rx: f(0.14), rz: f(0.105), cx: 0, cz: f(0.035), fold: 0.03 },
      { y: f(0.835), rx: f(0.078), rz: f(0.076), cx: 0, cz: f(0.03), fold: 0 },
    ];
    B.add('stonePale', loft(rings, { segments: SEG(26), capTop: true, capBottom: true }), { tintFn: tf });

    // over-mantle & veil cascading from the crown down the back & shoulders
    B.add('stonePale', loft([
      { y: f(0.34), rx: f(0.245), rz: f(0.2), cz: f(-0.05), fold: 0.22, foldFreq: 9, foldPhase: 0.5, foldSharp: 1.2 },
      { y: f(0.5), rx: f(0.235), rz: f(0.19), cz: f(-0.04), fold: 0.18, foldFreq: 9, foldPhase: 1.0 },
      { y: f(0.63), rx: f(0.205), rz: f(0.165), cz: f(-0.02), fold: 0.14, foldFreq: 8, foldPhase: 1.5 },
      { y: f(0.72), rx: f(0.255), rz: f(0.16), cz: 0, fold: 0.1, foldFreq: 8, foldPhase: 1.9 },
      { y: f(0.79), rx: f(0.245), rz: f(0.17), cz: 0, fold: 0.08, foldFreq: 8, foldPhase: 2.2 },
      { y: f(0.855), rx: f(0.21), rz: f(0.175), cz: 0, fold: 0.06, foldFreq: 7, foldPhase: 2.5 },
      { y: f(0.92), rx: f(0.17), rz: f(0.16), cz: 0, fold: 0.04, foldFreq: 6 },
      { y: f(0.975), rx: f(0.11), rz: f(0.115), cz: f(-0.005), fold: 0.02 },
      { y: f(1.01), rx: f(0.035), rz: f(0.045), cz: f(-0.01), fold: 0 },
    ], { segments: SEG(24), capTop: true, capBottom: false }), { tintFn: tf });
    // girdle, gold trim & jewel
    B.add('stonePale', torusGeo(f(0.155), f(0.032), 20, 5), { pos: [f(0.01), f(0.655), f(0.06)], rot: [0.2, 0, 0.1], tintFn: tf });
    B.add('gold', torusGeo(f(0.115), f(0.03), 16, 5), { pos: [f(0.02), f(0.66), f(0.095)], rot: [0.2, 0, 0.1] });
    B.add('glow', sphereGeo(0.11, 0.13, 0.08, 8, 6), { pos: [f(0.02), f(0.66), f(0.12)], tint: [1, 0.8, 0.5] });
    B.add('gold', torusGeo(f(0.24), f(0.024), 26, 5), { pos: [0, f(0.016), f(-0.02)], rot: [Math.PI / 2, 0, 0], tint: [0.75, 0.68, 0.56] });

    // head (bowed), crown, halo
    B.push({ pos: [f(0.015), f(0.895), f(0.09)], rot: [0.32, 0, 0.07], scale: 0.86 });
    sculptHead({ veil: true, tintFn: tf, crown: false, noEars: true });
    // sorrowful crown
    B.add('gold', torusGeo(0.72, 0.09, 24, 6), { pos: [0, 0.98, -0.04], rot: [Math.PI / 2, 0, 0] });
    B.add('gold', torusGeo(0.68, 0.055, 24, 5), { pos: [0, 1.1, -0.04], rot: [Math.PI / 2, 0, 0] });
    for (let k = 0; k < 10; k++) {
      if (k === 4) continue; // broken fleuron
      const a = (k / 10) * Math.PI * 2;
      const tall = k === 0 ? 0.86 : (k % 2 === 0 ? 0.6 : 0.38);
      const cx = Math.sin(a) * 0.72, cz = Math.cos(a) * 0.72 - 0.04;
      B.add('gold', coneGeo(0.12, tall, 4), { pos: [cx, 1.16 + tall * 0.45, cz], rot: [0.15 * Math.cos(a), a, -0.15 * Math.sin(a)] });
      B.add('gold', sphereGeo(0.075, 0.09, 0.075, 6, 5), { pos: [cx * 1.05, 1.2 + tall * 0.92, cz * 1.05] });
    }
    B.add('gold', torusGeo(0.19, 0.055, 14, 5), { pos: [0, 1.05, 0.72] });
    B.add('stoneDark', sphereGeo(0.11, 0.14, 0.07, 8, 6), { pos: [0, 1.05, 0.75], tintFn: (x, y, z, o) => { o[0] = 0.5; o[1] = 0.1; o[2] = 0.12; return o; } });
    B.pop();

    // halo: great broken ring behind the head with rays
    {
      const hy = f(0.945) + 0.15, hz = f(-0.15);
      B.add('gold', torusGeo(2.28, 0.13, 40, 7, 5.1), { pos: [f(0.02), hy, hz], rot: [0, 0, 0.65] });
      B.add('gold', torusGeo(2.52, 0.05, 40, 5, 4.6), { pos: [f(0.02), hy, hz - 0.03], rot: [0, 0, 0.9] });
      for (let k = 0; k < 16; k++) {
        if (k === 5 || k === 6) continue;
        const a = 0.65 + (k / 16) * Math.PI * 2;
        const r0 = 2.62, r1 = k % 2 === 0 ? 3.42 : 3.08;
        B.add('gold', coneGeo(k % 2 === 0 ? 0.15 : 0.1, r1 - r0, 4), { pos: [f(0.02) + Math.cos(a) * (r0 + r1) / 2, hy + Math.sin(a) * (r0 + r1) / 2, hz + 0.02], rot: [0, 0, a - Math.PI / 2] });
      }
    }

    // right arm cradling the lantern; left arm broken below the elbow
    const ash = [f(0.2), f(0.73), f(0.04)];
    // right arm
    B.add('stonePale', tubeAlong([[f(0.17), f(0.73), f(0.04)], [f(0.215), f(0.645), f(0.15)], [f(0.16), f(0.575), f(0.3)], [f(0.085), f(0.56), f(0.33)]], [f(0.048), f(0.044), f(0.038), f(0.032)], { sides: 9 }), { tintFn: tf });
    B.add('stonePale', sphereGeo(f(0.09), f(0.085), f(0.085), 9, 7), { pos: [f(0.25), f(0.645), f(0.14)], tintFn: tf });
    B.add('stonePale', tubeAlong([[f(0.17), f(0.75), 0], [f(0.23), f(0.675), f(0.125)], [f(0.18), f(0.61), f(0.26)]], [f(0.058), f(0.05), f(0.04)], { sides: 8 }), { tintFn: tf });
    // left arm: shattered at the forearm
    B.add('stonePale', tubeAlong([[-f(0.17), f(0.73), f(0.04)], [-f(0.215), f(0.65), f(0.12)], [-f(0.235), f(0.59), f(0.16)]], [f(0.048), f(0.044), f(0.036)], { sides: 8 }), { tintFn: tf });
    addChunk(-f(0.24), f(0.555), f(0.17), f(0.075), 2.6, 0.4, 0.5);
    addChunk(-f(0.245), f(0.535), f(0.18), f(0.05), 1.2, 0.9, 0.2);
    B.add('stonePale', tubeAlong([[-f(0.17), f(0.75), 0], [-f(0.225), f(0.68), f(0.1)], [-f(0.23), f(0.63), f(0.14)]], [f(0.058), f(0.05), f(0.04)], { sides: 8 }), { tintFn: tf });
    // hand cradling the lantern ring
    B.add('stonePale', sphereGeo(f(0.095), f(0.1), f(0.095), 10, 7), { pos: [f(0.075), f(0.555), f(0.34)], tintFn: tf });
    for (const dx of [-f(0.05), 0, f(0.05)]) B.add('stonePale', tubeAlong([[f(0.075) + dx, f(0.555), f(0.34)], [f(0.065) + dx * 1.4, f(0.53), f(0.39)], [f(0.06) + dx * 1.4, f(0.5), f(0.41)]], [f(0.026), f(0.024), f(0.018)], { sides: 7 }), { tintFn: tf });

    // ── lantern (bronze cage + glowing core), scaled 2.0× ────────────────────
    const lx = f(0.02), ly = f(0.45), lz = f(0.36);
    B.push({ pos: [lx, ly, lz], scale: 2.0 });
    B.add('bronze', latheGeo([[0.02, 0.42], [0.1, 0.4], [0.2, 0.33], [0.26, 0.24], [0.28, 0.16], [0.26, 0.14], [0.22, 0.16]], { segments: 14 }));
    B.add('bronze', latheGeo([[0.04, -0.45], [0.16, -0.42], [0.26, -0.36], [0.3, -0.28], [0.28, -0.24], [0.24, -0.26]], { segments: 14 }));
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3;
      const pts = [];
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        const rr = 0.16 + Math.sin(t * Math.PI) * 0.19;
        pts.push([Math.cos(a) * rr, -0.32 + t * 0.68, Math.sin(a) * rr]);
      }
      B.add('bronze', tubeAlong(pts, 0.026, { sides: 6 }));
    }
    B.add('bronze', torusGeo(0.2, 0.03, 16, 5), { pos: [0, 0.38, 0], rot: [Math.PI / 2, 0, 0] });
    B.add('bronze', torusGeo(0.28, 0.032, 16, 5), { pos: [0, -0.3, 0], rot: [Math.PI / 2, 0, 0] });
    for (let k = 0; k < 4; k++) B.add('bronze', torusGeo(0.045, 0.015, 8, 4), { pos: [0.01, 0.46 + k * 0.075, -0.005], rot: [0, k % 2 ? Math.PI / 2 : 0, 0] });
    B.add('bronze', torusGeo(0.085, 0.024, 12, 5), { pos: [0, 0.78, 0], rot: [Math.PI / 2, 0, 0] });
    B.add('glow', sphereGeo(0.22, 0.34, 0.22, 12, 8), { pos: [0, 0.02, 0], tint: [1, 0.82, 0.5] });
    B.add('flame', coneGeo(0.12, 0.46, 7), { pos: [0, 0.12, 0], tint: [1, 0.88, 0.6] });
    B.pop();
    // hand ring to lantern
    B.add('bronze', torusGeo(0.09, 0.03, 12, 5), { pos: [f(0.075), f(0.56), f(0.42)] });

    // cracks & mossy growth on the robes
    addCrack([[f(0.55), f(0.7), f(0.5)], [f(0.42), f(0.52), f(0.66)], [f(0.55), f(0.32), f(0.7)]], 0.07);
    addCrack([[-f(0.6), f(0.46), f(0.55)], [-f(0.42), f(0.3), f(0.68)], [-f(0.5), f(0.12), f(0.74)]], 0.08);
    addChunk(f(0.42), f(0.1), f(0.76), 0.34, 0.4, 0.4, 0.6);
    B.pop();

    // lantern point light (embedded in group → auto-added with group)
    const wx = px + Math.sin(yaw) * lz + Math.cos(yaw) * lx;
    const wz = pz + Math.cos(yaw) * lz - Math.sin(yaw) * lx;
    const wy = baseTop + ly;
    lanternLight = new THREE.PointLight(0xffa552, 68, 34, 2);
    lanternLight.position.set(wx, wy + 0.1, wz);
    lanternLight.castShadow = false;
    group.add(lanternLight);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  3. THE BROKEN COLOSSUS  (fallen crowned head + reaching hand, half-drowned)
  // ═══════════════════════════════════════════════════════════════════════════
  function buildColossus() {
    const cfg = WORLD.statues.brokenColossus;
    const cx = cfg.x, cz = cfg.z;
    const tf = tintStatue;
    // ── fallen head: lying on its side, face turned up toward the court ─────
    B.push({ pos: [cx - 0.35, 2.25, cz - 0.25], rot: [-0.5, -0.98, 0.42], scale: 1.86 });
    sculptHead({
      hair: true, beard: true, crown: true, seed: 33, tintFn: tf,
      crownR: 0.74, crownY: 0.98, crownBroken: [2, 3, 7],
    });
    B.pop();
    // deep crack down the face + chipped brow
    addCrack([[cx - 1.55, 3.9, cz + 1.1], [cx - 1.2, 3.1, cz + 1.5], [cx - 1.35, 2.4, cz + 1.6]], 0.09, tintCrack);
    addChunk(cx - 1.1, 4.4, cz + 1.0, 0.42, 0.3, 0.7, 0.5);
    // fallen crown fragment & masonry in the shallows
    B.add('gold', torusGeo(0.55, 0.085, 20, 6, 2.6), { pos: [cx + 1.5, 0.22, cz - 2.35], rot: [1.35, 0.4, 0.2] });
    for (let k = 0; k < 4; k++) {
      const a = k * 1.4 + 0.4;
      B.add('gold', coneGeo(0.11, 0.5, 4), { pos: [cx + 1.5 + Math.cos(a) * 0.55, 0.28 + (k % 2) * 0.1, cz - 2.35 + Math.sin(a) * 0.55], rot: [1.3, a, 0.2] });
    }
    // broken shoulder / neck stump & rubble around the head
    B.add('stonePale', loft([
      { y: -0.4, rx: 1.25, rz: 1.05, fold: 0.16, foldFreq: 7, foldPhase: 0.4 },
      { y: 0.35, rx: 1.1, rz: 0.9, fold: 0.14, foldFreq: 7, foldPhase: 0.8 },
      { y: 0.9, rx: 0.85, rz: 0.72, fold: 0.1, foldFreq: 6 },
    ], { segments: 14, capTop: true, capBottom: true }), { pos: [cx - 1.75, 0.55, cz - 1.2], rot: [0.35, 0.3, -0.3], tintFn: tintRock });
    for (let k = 0; k < 10; k++) {
      const a = k * 0.66 + 0.2, rr = 2.1 + (k % 3) * 0.5;
      B.add('stoneRubble', coneGeo(0.34 + (k % 3) * 0.17, 0.55 + (k % 2) * 0.35, 5), { pos: [cx + Math.cos(a) * rr, 0.04 + (k % 2) * 0.18, cz + Math.sin(a) * rr], rot: [0.3 * k, k * 1.3, 0.25], tintFn: tintRock });
    }
    // ── reaching hand & forearm thrust up from the water ─────────────────────
    B.push({ pos: [cx + 1.35, 0.0, cz + 1.42], rot: [0, -0.58, -0.2], scale: 1.14 });
    // forearm (thick, half-drowned)
    B.add('stonePale', loft([
      { y: -0.85, rx: 0.7, rz: 0.62, cx: 0, cz: 0, fold: 0.1, foldFreq: 7, foldPhase: 0.5 },
      { y: -0.2, rx: 0.64, rz: 0.58, cx: 0.02, cz: 0.02, fold: 0.08, foldFreq: 7, foldPhase: 0.8 },
      { y: 0.5, rx: 0.55, rz: 0.5, cx: 0.02, cz: 0.04, fold: 0.06, foldFreq: 6 },
      { y: 1.15, rx: 0.46, rz: 0.42, cx: 0.0, cz: 0.08, fold: 0.04, foldFreq: 6 },
      { y: 1.7, rx: 0.44, rz: 0.38, cx: 0.0, cz: 0.14, fold: 0.03 },
      { y: 2.02, rx: 0.46, rz: 0.34, cx: 0.0, cz: 0.2, fold: 0.02 },
    ], { segments: SEG(18), capTop: false, capBottom: true }), { tintFn: tf });
    // wrist tendons
    for (const s of [-1, 1]) B.add('stonePale', tubeAlong([[s * 0.22, 1.5, 0.3], [s * 0.2, 1.95, 0.36], [s * 0.18, 2.3, 0.42]], [0.08, 0.075, 0.06], { sides: 6 }), { tintFn: tf });
    // palm
    B.add('stonePale', sphereGeo(0.56, 0.62, 0.32, 16, 11), { pos: [0, 2.44, 0.34], rot: [-0.28, 0, 0], tintFn: tf });
    B.add('stonePale', sphereGeo(0.44, 0.38, 0.26, 12, 8), { pos: [0.06, 2.74, 0.52], rot: [-0.32, 0, 0], tintFn: tf });
    // fingers: spread, straining upward toward the cathedral
    const fingers = [
      { x: -0.36, len: 0.98, curl: 0.32, spread: -0.2 },
      { x: -0.13, len: 1.12, curl: 0.24, spread: -0.07 },
      { x: 0.12, len: 1.16, curl: 0.26, spread: 0.06 },
      { x: 0.36, len: 1.0, curl: 0.34, spread: 0.2 },
    ];
    for (const fg of fingers) {
      const b0 = [fg.x, 2.86, 0.58];
      const b1 = [fg.x + fg.spread * 0.58, 3.32, 0.68 - fg.curl * 0.2];
      const b2 = [fg.x + fg.spread * 1.1, 3.72, 0.7 - fg.curl * 0.55];
      const b3 = [fg.x + fg.spread * 1.3, 3.72 + fg.len * 0.62, 0.68 - fg.curl * 0.85];
      B.add('stonePale', tubeAlong([b0, b1, b2, b3], [0.15, 0.145, 0.125, 0.085], { sides: 8 }), { tintFn: tf });
      B.add('stonePale', sphereGeo(0.145, 0.15, 0.14, 9, 6), { pos: b1, tintFn: tf });
      B.add('stonePale', sphereGeo(0.125, 0.13, 0.12, 9, 6), { pos: b2, tintFn: tf });
      B.add('stonePale', sphereGeo(0.09, 0.1, 0.095, 8, 6), { pos: b3, tintFn: tf });
    }
    // thumb
    B.add('stonePale', tubeAlong([[-0.46, 2.42, 0.36], [-0.76, 2.66, 0.46], [-0.94, 2.96, 0.5], [-0.98, 3.2, 0.46]], [0.16, 0.15, 0.125, 0.09], { sides: 8 }), { tintFn: tf });
    B.add('stonePale', sphereGeo(0.13, 0.14, 0.13, 8, 6), { pos: [-0.78, 2.68, 0.46], tintFn: tf });
    // ancient wrist band / manacle
    B.add('gold', torusGeo(0.5, 0.085, 20, 6), { pos: [0, 1.38, 0.06], rot: [0.08, 0, 0] });
    B.add('gold', torusGeo(0.47, 0.055, 20, 5), { pos: [0, 1.62, 0.09], rot: [0.08, 0, 0] });
    for (let k = 0; k < 6; k++) B.add('gold', sphereGeo(0.07, 0.07, 0.07, 6, 5), { pos: [Math.cos(k * 1.05) * 0.5, 1.5, 0.06 + Math.sin(k * 1.05) * 0.5] });
    // chipped fingertips & cracks
    addCrack([[0.22, 2.2, 0.42], [0.35, 2.8, 0.52], [0.28, 3.35, 0.6]], 0.05);
    addChunk(0.72, 3.52, 0.62, 0.18, 0.3, 0.4, 0.4);
    B.pop();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  BUILD
  // ═══════════════════════════════════════════════════════════════════════════
  const t0 = performance.now();
  buildGuardian(-1, false);
  buildGuardian(1, true);
  buildSaint();
  buildColossus();

  // colliders per config
  for (const [key, cfg] of Object.entries(WORLD.statues)) {
    colliders.push({ type: 'circle', x: cfg.x, z: cfg.z, r: cfg.collider ?? 2.8, camera: true, h: 16, tag: key });
  }

  const meshes = B.build(group, { name: 'statues', castMaterials: ['stonePale', 'stoneDark'] });
  const buildMs = Math.round(performance.now() - t0);
  const stats = { buildMs, tris: Math.round(B.tris), meshes: meshes.length };

  let elapsed = 0;
  function update(dt, t) {
    elapsed = t;
    if (lanternLight) {
      const fl = 0.86 + 0.1 * Math.sin(t * 6.1) + 0.05 * Math.sin(t * 13.7 + 1.2) + 0.03 * Math.sin(t * 23.1);
      lanternLight.intensity = 62 * fl;
    }
  }

  return {
    group, colliders, update, stats,
    anchors: {
      lantern: lanternLight ? lanternLight.position.clone() : new THREE.Vector3(-18.4, 7.6, 13.9),
      guardians: [new THREE.Vector3(WORLD.statues.guardianLeft.x, 10, WORLD.statues.guardianLeft.z), new THREE.Vector3(WORLD.statues.guardianRight.x, 10, WORLD.statues.guardianRight.z)],
    },
  };
}
