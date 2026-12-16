// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Ruins & props of the drowned court
//  Ornate braziers at fireAnchors, graveyard, ruined arcade, broken wall,
//  broken gate behind the start, causeway framing posts & iron lamps, tattered
//  banners, shrines, chains and rubble.
//  API: createProps({ quality }) -> { group, colliders, fireAnchors, lights, update }
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { WORLD, getGroundHeight } from '../config.js';
import { clamp, lerp, smoothstep, rng } from '../core/utils.js';
import {
  getMaterials, GeoBatch, boxGeo, loft, tubeAlong, latheGeo, sphereGeo, torusGeo,
  cylinderGeo, coneGeo, mergeGeos, archFrameShape, archShape, extrudeGeo, polyShape,
  archCurve, chainGeo, archSlabGeo,
} from './stone.js';

function makeTint({ base = [0.95, 0.93, 0.88], wetY = [-0.5, 1.4], wet = [0.46, 0.52, 0.54], moss = [0.52, 0.68, 0.42], mossAmp = 0.5, mossY = 3.2, vary = 0.12 } = {}) {
  return (x, y, z, out) => {
    const n = Math.sin(x * 0.51 + z * 0.37) * 0.5 + Math.sin(x * 0.19 - z * 0.27 + 1.1) * 0.35 + Math.sin(y * 0.43 + x * 0.13 + 0.3) * 0.25;
    let r = base[0] * (1 + vary * n), g = base[1] * (1 + vary * n), b = base[2] * (1 + vary * n);
    const wetK = (1 - smoothstep(wetY[0], wetY[1], y)) * 0.72;
    r = lerp(r, wet[0], wetK); g = lerp(g, wet[1], wetK); b = lerp(b, wet[2], wetK);
    const mN = 0.5 + 0.5 * Math.sin(x * 0.67 + z * 0.53 + 0.6) * Math.sin(x * 0.29 - z * 0.41 + y * 0.3 + 0.5);
    const mossK = clamp((1 - smoothstep(0.1, mossY, y)) * (0.2 + 0.8 * mN) * mossAmp + wetK * 0.35, 0, 0.9);
    r = lerp(r, moss[0], mossK); g = lerp(g, moss[1], mossK); b = lerp(b, moss[2], mossK);
    out[0] = r; out[1] = g; out[2] = b;
    return out;
  };
}
const tintRuin = makeTint({ base: [1.0, 0.97, 0.92], wetY: [-0.5, 1.6], wet: [0.46, 0.52, 0.55], mossAmp: 0.62, mossY: 3.4, vary: 0.13 });
const tintPaleProp = makeTint({ base: [1.02, 0.98, 0.9], wetY: [-0.5, 1.0], wet: [0.48, 0.53, 0.54], mossAmp: 0.48, mossY: 2.4, vary: 0.1 });
const tintDarkProp = makeTint({ base: [0.86, 0.9, 0.92], wetY: [-0.8, 1.0], wet: [0.38, 0.44, 0.47], mossAmp: 0.9, mossY: 2.0, vary: 0.16 });
const tintRubbleProp = makeTint({ base: [0.86, 0.85, 0.8], wetY: [-0.6, 0.9], wet: [0.4, 0.46, 0.48], mossAmp: 0.85, mossY: 2.2, vary: 0.18 });
const tintGrav = makeTint({ base: [0.92, 0.92, 0.86], wetY: [-0.5, 1.0], wet: [0.42, 0.47, 0.48], mossAmp: 0.76, mossY: 2.2, vary: 0.14 });
const darkVoid = (x, y, z, o) => { o[0] = 0.22; o[1] = 0.24; o[2] = 0.26; return o; };

export function createProps({ quality = 'high' } = {}) {
  const q = quality || 'high';
  const det = q === 'low' ? 0.6 : q === 'medium' ? 0.82 : 1;
  const M = getMaterials();
  const B = new GeoBatch(M);
  const group = new THREE.Group();
  group.name = 'props';
  const colliders = [];
  const fireAnchors = [];
  const lights = [];
  const rnd = rng(90317);
  const SEG = (n) => Math.max(5, Math.round(n * det));
  const banners = [];
  const chainsG = [];

  // ═══════════════════════════════════════════════════════════════════════════
  //  BRAZIERS (config.fireAnchors)
  // ═══════════════════════════════════════════════════════════════════════════
  function addBrazier(x, y, z, s = 1) {
    // y = bowl-top / flame anchor height (≈3.05, base at 1.9)
    const baseY = y - 1.15 * s;
    const bw = 0.56 * s; // bowl radius
    // octagonal carved pedestal
    B.add('stoneDark', latheGeo([
      [0.62 * s, 0], [0.62 * s, 0.08 * s], [0.52 * s, 0.14 * s], [0.52 * s, 0.3 * s],
      [0.42 * s, 0.38 * s], [0.34 * s, 0.46 * s], [0.34 * s, 0.7 * s], [0.44 * s, 0.78 * s], [0.44 * s, 0.86 * s],
    ], { segments: 8 }), { pos: [x, baseY, z], rot: [0, Math.PI / 8, 0], tintFn: tintDarkProp });
    // gothic buttress fins around pedestal
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      B.add('stonePale', boxGeo(0.16 * s, 0.62 * s, 0.26 * s), { pos: [x + Math.cos(a) * 0.47 * s, baseY + 0.48 * s, z + Math.sin(a) * 0.47 * s], rot: [0, -a, 0], tintFn: tintPaleProp });
    }
    // gold band on the shaft
    B.add('gold', torusGeo(0.36 * s, 0.035 * s, 16, 5), { pos: [x, baseY + 0.62 * s, z], rot: [Math.PI / 2, 0, 0] });
    // bronze bowl (lathe, flaring)
    B.add('bronze', latheGeo([
      [0.16 * s, 0.84 * s], [0.28 * s, 0.88 * s], [0.42 * s, 0.94 * s], [0.54 * s, 1.02 * s], [0.6 * s, 1.1 * s], [0.62 * s, 1.16 * s], [0.58 * s, 1.17 * s], [0.52 * s, 1.1 * s],
    ], { segments: 20 }), { pos: [x, baseY, z] });
    // rim ring + decorative beasts / hooks
    B.add('gold', torusGeo(0.6 * s, 0.035 * s, 22, 5), { pos: [x, baseY + 1.15 * s, z], rot: [Math.PI / 2, 0, 0] });
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + 0.4;
      B.add('iron', torusGeo(0.075 * s, 0.022 * s, 8, 4), { pos: [x + Math.cos(a) * 0.61 * s, baseY + 1.05 * s, z + Math.sin(a) * 0.61 * s], rot: [0, -a, 0] });
      B.add('bronze', coneGeo(0.07 * s, 0.22 * s, 4), { pos: [x + Math.cos(a) * 0.66 * s, baseY + 1.12 * s, z + Math.sin(a) * 0.66 * s], rot: [0, -a, -0.5] });
    }
    // coals & embers inside the bowl
    for (let k = 0; k < 9; k++) {
      const a = rnd() * 6.2832, rr = rnd() * 0.4 * s;
      B.add('stoneRubble', sphereGeo(0.09 * s + rnd() * 0.07 * s, 0.07 * s, 0.09 * s, 6, 4), { pos: [x + Math.cos(a) * rr, baseY + 1.09 * s + rnd() * 0.05 * s, z + Math.sin(a) * rr], tintFn: (px, py, pz, o) => { o[0] = 0.16; o[1] = 0.11; o[2] = 0.08; return o; } });
    }
    B.add('ember', sphereGeo(0.34 * s, 0.16 * s, 0.34 * s, 10, 6), { pos: [x, baseY + 1.1 * s, z], tint: [1, 0.72, 0.42] });
    B.add('flame', coneGeo(0.2 * s, 0.5 * s, 6), { pos: [x, baseY + 1.24 * s, z], tint: [1, 0.85, 0.55] });
    colliders.push({ type: 'circle', x, z, r: 0.62 * s, camera: false, tag: 'brazier' });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  CAUSEWAY FRAMING: posts, broken balustrade, iron lamp posts
  // ═══════════════════════════════════════════════════════════════════════════
  function addPost(x, z, h, broken = false, mat = 'stoneDark') {
    const y = 0.1;
    B.add(mat, boxGeo(0.46, h, 0.46), { pos: [x, y + h / 2, z], rot: [0, rnd() * 0.3, 0], tintFn: tintDarkProp });
    B.add('stonePale', boxGeo(0.58, 0.14, 0.58), { pos: [x, y + h + 0.05, z], tintFn: tintPaleProp });
    if (!broken) {
      B.add('stonePale', loft([
        { y: 0, rx: 0.2, rz: 0.2 },
        { y: 0.14, rx: 0.23, rz: 0.23, fold: 0.05, foldFreq: 6 },
        { y: 0.36, rx: 0.16, rz: 0.16, fold: 0.04, foldFreq: 6 },
        { y: 0.56, rx: 0.06, rz: 0.06 },
      ], { segments: 8, capTop: true, capBottom: true }), { pos: [x, y + h + 0.12, z], tintFn: tintPaleProp });
      B.add('stonePale', sphereGeo(0.09, 0.12, 0.09, 6, 5), { pos: [x, y + h + 0.74, z], tintFn: tintPaleProp });
    } else {
      B.add('stoneRubble', coneGeo(0.24, 0.4, 5), { pos: [x, y + h + 0.12, z], rot: [0.2, rnd(), 0.15], tintFn: tintRubbleProp });
    }
  }
  function addLampPost(x, z, anchorY, face = 1) {
    const y = 0.12;
    // stone base
    B.add('stoneDark', latheGeo([[0.42, 0], [0.42, 0.14], [0.32, 0.22], [0.26, 0.34], [0.22, 0.5], [0.2, 0.62]], { segments: 8 }), { pos: [x, y, z], tintFn: tintDarkProp });
    // iron pole
    B.add('iron', cylinderGeo(0.06, 0.085, 2.5, 8), { pos: [x, y + 0.5 + 1.25, z] });
    B.add('iron', torusGeo(0.1, 0.03, 12, 5), { pos: [x, y + 1.1, z], rot: [Math.PI / 2, 0, 0] });
    B.add('iron', torusGeo(0.1, 0.03, 12, 5), { pos: [x, y + 2.4, z], rot: [Math.PI / 2, 0, 0] });
    // ornate bracket toward the causeway
    const dx = -face;
    B.add('iron', tubeAlong([[x, y + 2.9, z], [x + dx * 0.34, y + 3.16, z], [x + dx * 0.66, y + 3.08, z], [x + dx * 0.76, y + 2.86, z]], [0.055, 0.05, 0.04, 0.03], { sides: 6 }));
    B.add('iron', tubeAlong([[x, y + 3.05, z], [x + dx * 0.36, y + 3.32, z], [x + dx * 0.58, y + 3.28, z]], [0.032, 0.026, 0.02], { sides: 5 }));
    // hanging lantern cage
    const lx = x + dx * 0.76, lz = z, ly = y + 2.68;
    B.add('iron', cylinderGeo(0.012, 0.012, 0.24, 5), { pos: [lx, ly + 0.26, lz] });
    B.add('iron', latheGeo([[0.05, 0.16], [0.14, 0.12], [0.2, 0.03], [0.21, -0.03], [0.19, -0.05]], { segments: 8 }), { pos: [lx, ly, lz] });
    B.add('iron', latheGeo([[0.16, -0.3], [0.2, -0.24], [0.21, -0.18], [0.19, -0.16]], { segments: 8 }), { pos: [lx, ly, lz] });
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + 0.4;
      B.add('iron', tubeAlong([[lx + Math.cos(a) * 0.19, ly - 0.2, lz + Math.sin(a) * 0.19], [lx + Math.cos(a) * 0.24, ly - 0.02, lz + Math.sin(a) * 0.24], [lx + Math.cos(a) * 0.19, ly + 0.14, lz + Math.sin(a) * 0.19]], 0.016, { sides: 5 }));
    }
    B.add('glow', sphereGeo(0.13, 0.17, 0.13, 10, 7), { pos: [lx, ly - 0.08, lz], tint: [1, 0.8, 0.5] });
    B.add('flame', coneGeo(0.07, 0.24, 6), { pos: [lx, ly - 0.05, lz], tint: [1, 0.86, 0.58] });
    // anchor: lead adds flame/light/embers at this point
    fireAnchors.push({ x: lx, y: ly - 0.02, z: lz, scale: 0.62, color: 0xffa24e, intensity: 0.8 });
    colliders.push({ type: 'circle', x, z, r: 0.4, camera: false, tag: 'lampPost' });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  RUINED POINTED ARCADE (left, x ≈ -26.8, z 0..24.5, height ~8.5)
  // ═══════════════════════════════════════════════════════════════════════════
  function addArcade() {
    const AX = -26.9;
    const piZ = [0.6, 5.5, 10.4, 15.3, 20.2, 24.7];
    const archSpring = 5.3, apexY = 8.4;
    // back wall remnant (outer side)
    B.add('stone', boxGeo(1.0, 2.7, 24.4), { pos: [AX - 1.55, 0.9, 12.2], rot: [0, 0, 0.03], tintFn: tintRuin });
    B.add('stone', boxGeo(0.8, 1.0, 6.2), { pos: [AX - 1.5, 2.8, 8.4], rot: [0.02, 0, 0.1], tintFn: tintRuin });
    // piers
    piZ.forEach((pz, i) => {
      const h = [7.4, 8.2, 8.6, 8.3, 6.4, 4.0][i];
      // stepped base
      B.add('stoneDark', boxGeo(1.5, 0.9, 1.8), { pos: [AX, 0.25, pz], tintFn: tintDarkProp });
      B.add('stonePale', boxGeo(1.62, 0.18, 1.92), { pos: [AX, 0.76, pz], tintFn: tintPaleProp });
      // pier shaft
      B.add('stone', boxGeo(1.12, h, 1.36), { pos: [AX, 0.8 + h / 2, pz], tintFn: tintRuin });
      // engaged colonnettes
      for (const dz of [-0.58, 0.58]) {
        B.add('stonePale', cylinderGeo(0.15, 0.18, h - 0.6, 8), { pos: [AX + 0.62, 0.9 + (h - 0.6) / 2, pz + dz], tintFn: tintPaleProp });
      }
      // capital + abacus
      B.add('stonePale', latheGeo([[0.62, 0], [0.72, 0.14], [0.86, 0.36], [0.96, 0.52], [0.98, 0.62]], { segments: 8 }), { pos: [AX, 0.8 + h - 0.55, pz], tintFn: tintPaleProp });
      B.add('stonePale', boxGeo(1.5, 0.26, 1.68), { pos: [AX, 0.8 + h + 0.13, pz], tintFn: tintPaleProp });
      // outer buttress on some piers
      if (i !== 5) {
        B.add('stone', boxGeo(0.8, h * 0.82, 1.0), { pos: [AX - 1.05, 0.55 + h * 0.41, pz], tintFn: tintRuin });
        B.add('stonePale', boxGeo(0.94, 0.2, 1.14), { pos: [AX - 1.05, 0.62 + h * 0.82, pz], tintFn: tintPaleProp });
      }
      // ragged broken top on last piers
      if (i >= 4) {
        B.add('stoneRubble', boxGeo(0.8, 0.7, 1.2), { pos: [AX + 0.1, 0.8 + h + 0.3, pz + 0.1], rot: [0.2, 0.4, 0.3], tintFn: tintRubbleProp });
      }
      colliders.push({ type: 'box', minX: AX - 0.85, maxX: AX + 0.85, minZ: pz - 0.95, maxZ: pz + 0.95, tag: 'arcadePier' });
    });
    // arches between piers: intact on bays 0 & 2, partial/broken elsewhere
    for (let i = 0; i < piZ.length - 1; i++) {
      const z0 = piZ[i] + 0.7, z1 = piZ[i + 1] - 0.7;
      const zc = (z0 + z1) / 2, half = (z1 - z0) / 2;
      const intact = i === 0 || i === 2;
      const partial = i === 1 || i === 3;
      if (!intact && !partial) continue;
      const fr = archFrameShape(half - 0.02, half + 0.34, archSpring, apexY - archSpring, apexY - archSpring + 0.34, archSpring, 8);
      // arch band extruded along x (thickness 0.68), placed in YZ plane
      const g = extrudeGeo(fr, 0.68, { curveSegments: 8 });
      if (intact) {
        B.add('stone', g, { pos: [AX - 0.34, 0, zc], rot: [0, -Math.PI / 2, 0], tintFn: tintRuin });
        B.add('stonePale', tubeAlong(archCurve(half + 0.3, archSpring, apexY - archSpring + 0.3, 10).map(([x, y]) => [AX + 0.38, y, zc - x]), 0.085, { sides: 6 }), { tintFn: tintPaleProp });
      } else {
        // only one haunch survives
        const sgn = i === 1 ? 1 : -1;
        // build a broken fragment: half arch as extruded polygon
        const arc = archCurve(half + 0.34, archSpring, apexY - archSpring + 0.34, 6);
        const side = arc.filter((p) => (sgn > 0 ? p[0] <= 0.2 : p[0] >= -0.2));
        const pts = [[sgn * (half + 0.34), archSpring], ...side.map(([x, y]) => [x, y]), [sgn * (half - 0.02), archSpring], [sgn * (half - 0.02), archSpring - 0.5]];
        // simpler: ragged wedge blocks rising from one pier
        const zSide = sgn > 0 ? z0 : z1;
        const dir = sgn > 0 ? 1 : -1;
        for (let k = 0; k < 4; k++) {
          const t = k / 4;
          const yy = archSpring + t * 2.3 + 0.3;
          const zz = zc + dir * (half - t * 1.5);
          B.add('stone', boxGeo(0.68, 0.7, 1.1), { pos: [AX, yy, zz], rot: [0.35 * dir * (1 - t), 0, 0.1], tintFn: tintRuin });
        }
        B.add('stoneRubble', boxGeo(0.7, 0.6, 0.9), { pos: [AX + 0.2, apexY + 0.25, zc + dir * 0.4], rot: [0.4, 0.5, 0.3], tintFn: tintRubbleProp });
      }
    }
    // fallen arch stones & rubble between piers
    for (const [rx, ry, rz, s] of [[AX + 0.7, 0.35, 3.0, 0.55], [AX + 0.5, 0.3, 12.8, 0.48], [AX + 0.9, 0.28, 17.8, 0.6], [AX + 0.6, 0.32, 22.4, 0.5], [AX - 0.4, 0.3, 7.8, 0.42], [AX + 1.9, 0.1, 18.9, 0.5]]) {
      B.add('stoneRubble', boxGeo(s * 1.8, s * 0.9, s * 1.2), { pos: [rx, ry, rz], rot: [rnd() * 0.5, rnd() * 3, rnd() * 0.35], tintFn: tintRubbleProp });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  BROKEN WALL (right, x ≈ 27.2, z -4..19, height 7)
  // ═══════════════════════════════════════════════════════════════════════════
  function addBrokenWall() {
    const WX = 27.3;
    // continuous lower wall
    B.add('stone', boxGeo(1.3, 3.0, 23.2), { pos: [WX, 0.95, 7.5], rot: [0, 0.015, 0], tintFn: tintRuin });
    // upper piers & wall sections (some collapsed)
    const segs = [
      [-4.0, -0.6, 5.6], [-0.6, 3.4, 6.8], [3.4, 6.2, 4.6], [6.2, 10.2, 7.0], [10.2, 13.6, 5.4], [13.6, 16.6, 6.9], [16.6, 19.0, 4.2],
    ];
    for (const [z0, z1, h] of segs) {
      const zc = (z0 + z1) / 2, len = z1 - z0;
      B.add('stone', boxGeo(1.06, h, len), { pos: [WX, 2.44 + h / 2, zc], tintFn: tintRuin });
      // cornice band
      B.add('stonePale', boxGeo(1.32, 0.24, len + 0.12), { pos: [WX, 2.44 + h + 0.08, zc], tintFn: tintPaleProp });
      // ragged top blocks
      const rr = rng(Math.floor(zc * 17 + 55));
      for (let k = 0; k < 3; k++) {
        B.add('stoneRubble', boxGeo(0.9, 0.45 + rr() * 0.45, 0.7 + rr() * 0.5), { pos: [WX + (rr() - 0.5) * 0.3, 2.44 + h + 0.3 + rr() * 0.2, z0 + 0.4 + k * (len - 0.8) / 2], rot: [rr() * 0.4, rr() * 2, rr() * 0.35], tintFn: tintRubbleProp });
      }
      // buttress on outer face
      B.add('stone', boxGeo(0.95, 4.6, 0.95), { pos: [WX + 0.95, 1.5, zc], tintFn: tintRuin });
      B.add('stonePale', boxGeo(1.12, 0.22, 1.12), { pos: [WX + 0.95, 3.86, zc], tintFn: tintPaleProp });
      // pointed window openings with dark interiors on some segments
      if (len > 2.8 && zc > -1 && zc < 17) {
        const hw = 0.72;
        B.add('stoneDark', archSlabGeo(hw, 4.3, 1.5, 3.2, 0.12, 8), { pos: [WX - 0.58, 0, zc], rot: [0, -Math.PI / 2, 0], tintFn: darkVoid });
        const fr = archFrameShape(hw, hw + 0.24, 4.3, 1.5, 1.74, 3.2, 8);
        B.add('stonePale', extrudeGeo(fr, 0.22, { curveSegments: 8 }), { pos: [WX - 0.55, 0, zc], rot: [0, -Math.PI / 2, 0], tintFn: tintPaleProp });
        B.add('stonePale', cylinderGeo(0.07, 0.09, 1.8, 6), { pos: [WX - 0.74, 5.6, zc - 0.42], tintFn: tintPaleProp });
        B.add('stonePale', cylinderGeo(0.07, 0.09, 1.8, 6), { pos: [WX - 0.74, 5.6, zc + 0.42], tintFn: tintPaleProp });
        B.add('stonePale', boxGeo(0.28, 0.16, 1.9), { pos: [WX - 0.72, 3.15, zc], tintFn: tintPaleProp });
      }
    }
    // collapsed gap at z ≈ 3.4..6.2: fallen blocks
    for (const [rz, rx, s] of [[4.4, WX - 0.9, 0.7], [5.0, WX - 1.5, 0.55], [5.8, WX - 0.4, 0.62], [4.8, WX + 0.6, 0.5], [2.9, WX - 1.1, 0.45]]) {
      B.add('stoneRubble', boxGeo(s * 1.8, s * 1.0, s * 1.3), { pos: [rx, 0.28 + s * 0.3, rz], rot: [rnd() * 0.5, rnd() * 3, rnd() * 0.4], tintFn: tintRubbleProp });
    }
    colliders.push({ type: 'box', minX: WX - 1.0, maxX: WX + 1.7, minZ: -4.4, maxZ: 19.2, tag: 'brokenWall' });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  BROKEN GATE ARCH behind the start (z ≈ 43.5)
  // ═══════════════════════════════════════════════════════════════════════════
  function addGate() {
    const GZ = 43.3;
    for (const s of [-1, 1]) {
      const px = s * 4.95;
      const h = s < 0 ? 5.6 : 4.2;
      B.add('stoneDark', boxGeo(1.8, 0.9, 1.9), { pos: [px, 0.2, GZ], tintFn: tintDarkProp });
      B.add('stonePale', boxGeo(1.94, 0.2, 2.04), { pos: [px, 0.74, GZ], tintFn: tintPaleProp });
      B.add('stone', boxGeo(1.42, h, 1.5), { pos: [px, 0.82 + h / 2, GZ], tintFn: tintRuin });
      B.add('stonePale', boxGeo(1.62, 0.26, 1.7), { pos: [px, 0.82 + h + 0.12, GZ], tintFn: tintPaleProp });
      // buttress
      B.add('stone', boxGeo(0.8, h * 0.8, 1.1), { pos: [px + s * 1.0, 0.82 + h * 0.4, GZ + 0.2], tintFn: tintRuin });
      // carved panel facing the start (-Z)
      const fr = archFrameShape(0.38, 0.56, 2.35, 1.15, 1.3, 1.5, 6);
      B.add('stonePale', extrudeGeo(fr, 0.16, { curveSegments: 6 }), { pos: [px, 0, GZ - 0.76], rot: [0, Math.PI, 0], tintFn: tintPaleProp });
      B.add('stoneDark', archSlabGeo(0.37, 2.35, 1.15, 1.5, 0.08, 6), { pos: [px, 0, GZ - 0.74], rot: [0, Math.PI, 0], tintFn: darkVoid });
      if (s > 0) {
        // broken jagged pier top
        B.add('stoneRubble', boxGeo(1.2, 0.8, 1.2), { pos: [px - 0.1, 0.82 + h + 0.5, GZ], rot: [0.2, 0.3, 0.35], tintFn: tintRubbleProp });
        B.add('stoneRubble', boxGeo(0.8, 0.7, 0.9), { pos: [px + 0.5, 0.82 + h + 0.36, GZ + 0.3], rot: [0.5, 0.8, 0.2], tintFn: tintRubbleProp });
      } else {
        // surviving haunch of the gate arch springing toward the centre
        for (let k = 0; k < 5; k++) {
          const t = k / 4;
          const ax = -4.1 + t * 2.1;
          const ay = 5.5 + Math.sin(t * 1.5) * 1.5;
          B.add('stone', boxGeo(0.62, 0.72, 1.3), { pos: [ax, ay, GZ], rot: [0, 0, -0.5 - t * 0.3], tintFn: tintRuin });
        }
        B.add('stoneRubble', boxGeo(0.8, 0.7, 1.0), { pos: [-1.85, 6.9, GZ], rot: [0.3, 0.4, 0.7], tintFn: tintRubbleProp });
        addPinnacleAt(-4.9, 6.4, GZ, 0.72, 2.6);
      }
      // hanging broken chain from the arch haunch
      if (s < 0) {
        const ch = chainGeo(2.4, { linkR: 0.11, tubeR: 0.024, spacing: 0.2 });
        ch.translate(-2.2, 6.2, GZ - 0.2);
        chainsG.push(ch);
      }
      colliders.push({ type: 'box', minX: px - 1.05, maxX: px + 1.05, minZ: GZ - 1.15, maxZ: GZ + 1.15, tag: 'gatePier' });
    }
    // fallen arch stones
    for (const [rx, rz, s] of [[-3.2, 44.2, 0.5], [-2.4, 43.9, 0.4], [2.8, 44.0, 0.55], [3.6, 43.5, 0.45]]) {
      B.add('stoneRubble', boxGeo(s * 1.8, s, s * 1.25), { pos: [rx, 0.22 + s * 0.25, rz], rot: [rnd() * 0.5, rnd() * 3, rnd() * 0.4], tintFn: tintRubbleProp });
    }
  }
  function addPinnacleAt(x, y, z, w, h) {
    B.add('stonePale', boxGeo(w, 0.5, w), { pos: [x, y + 0.25, z], tintFn: tintPaleProp });
    B.add('stonePale', boxGeo(w * 1.15, 0.14, w * 1.15), { pos: [x, y + 0.56, z], tintFn: tintPaleProp });
    B.add('stonePale', cylinderGeo(w * 0.12, w * 0.5, h * 0.64, 4), { pos: [x, y + 0.62 + h * 0.32, z], rot: [0, Math.PI / 4, 0], tintFn: tintPaleProp });
    B.add('stonePale', coneGeo(w * 0.14, h * 0.34, 5), { pos: [x, y + 0.62 + h * 0.64 + h * 0.17, z], tintFn: tintPaleProp });
    B.add('stonePale', sphereGeo(0.09, 0.11, 0.09, 6, 5), { pos: [x, y + 0.64 + h * 0.96, z], tintFn: tintPaleProp });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  GRAVEYARD (right, x 17.6..26.4, z -4.2..11.8) — headstones, tombs, mausoleum
  // ═══════════════════════════════════════════════════════════════════════════
  function addHeadstone(x, z, kind, h, tilt = 0, yaw = 0, fallen = false) {
    const y0 = -0.5;
    B.push({ pos: [x, y0, z], rot: [fallen ? 1.35 : 0, yaw, tilt] });
    const g = 0.2;
    if (kind === 0) {
      // rounded-top headstone
      B.add('stonePale', boxGeo(0.72, h, 0.18), { pos: [0, h / 2, 0], tintFn: tintGrav });
      B.add('stonePale', cylinderGeo(0.36, 0.36, 0.18, 12), { pos: [0, h, 0], rot: [Math.PI / 2, 0, 0], tintFn: tintGrav });
      B.add('stoneDark', cylinderGeo(0.11, 0.13, 0.1, 8), { pos: [0, h * 0.6, 0.12], rot: [Math.PI / 2, 0, 0], tintFn: darkVoid });
    } else if (kind === 1) {
      // gothic pointed headstone
      B.add('stonePale', extrudeGeo(polyShape([[-0.4, 0], [0.4, 0], [0.4, h * 0.68], [0, h], [-0.4, h * 0.68]]), 0.19, { curveSegments: 2 }), { pos: [0, 0.0, -0.095], tintFn: tintGrav });
      B.add('stonePale', boxGeo(0.92, 0.18, 0.36), { pos: [0, 0.09, 0], tintFn: tintGrav });
      B.add('stonePale', torusGeo(0.16, 0.045, 10, 4), { pos: [0, h * 0.55, 0.12], tintFn: tintGrav });
    } else if (kind === 2) {
      // cross
      B.add('stonePale', boxGeo(0.24, h, 0.2), { pos: [0, h / 2, 0], tintFn: tintGrav });
      B.add('stonePale', boxGeo(0.86, 0.22, 0.2), { pos: [0, h * 0.72, 0], tintFn: tintGrav });
      B.add('stoneDark', boxGeo(0.42, 0.22, 0.42), { pos: [0, 0.11, 0], tintFn: tintDarkProp });
      B.add('stonePale', sphereGeo(0.13, 0.13, 0.13, 8, 6), { pos: [0, h * 0.72, 0.11], tintFn: tintPaleProp });
    } else {
      // obelisk
      B.add('stoneDark', boxGeo(0.66, 0.24, 0.66), { pos: [0, 0.12, 0], tintFn: tintDarkProp });
      B.add('stonePale', cylinderGeo(0.12, 0.28, h, 4), { pos: [0, 0.24 + h / 2, 0], rot: [0, Math.PI / 4, 0], tintFn: tintGrav });
      B.add('stonePale', coneGeo(0.15, 0.36, 4), { pos: [0, 0.24 + h + 0.18, 0], rot: [0, Math.PI / 4, 0], tintFn: tintGrav });
      B.add('stonePale', boxGeo(0.5, 0.5, 0.52), { pos: [0, 0.24 + h * 0.3, 0], tintFn: tintGrav });
    }
    B.pop();
  }

  function addGraveyard() {
    const okSpot = (x, z, r = 0.8) => {
      // keep clear of mourner beacon, colossus, tree, mausoleum, sarcophagi, path corridor
      if (Math.hypot(x - 16.2, z - 4.2) < 3.8 + r) return false;
      if (Math.hypot(x - 20.6, z - 16.8) < 4.3 + r) return false;
      if (Math.hypot(x - 23.4, z - 9.4) < 2.1 + r) return false;
      if (x < 18.0 + r || x > 26.1 - r || z < -4.0 + r || z > 11.9 - r) return false;
      if (x < 19.9 && z > 1.0 && z < 7.4) return false; // corridor to the Mourner's Pyre
      if (Math.hypot(x - 24.9, z - 0.6) < 1.9 + r) return false; // tomb altar
      if (x > 23.4 && z < -1.2) return false; // mausoleum
      return true;
    };
    const placed = [];
    const kinds = [1, 0, 2, 1, 3, 0, 1, 2, 0, 1];
    let tries = 0, count = 0;
    while (count < 27 && tries < 400) {
      tries++;
      const x = 18.2 + rnd() * 7.6, z = -3.6 + rnd() * 15.0;
      const r = 0.65;
      if (!okSpot(x, z, r)) continue;
      if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.35)) continue;
      placed.push([x, z]);
      const kind = kinds[count % kinds.length];
      const h = kind === 2 ? 1.5 + rnd() * 0.55 : (kind === 3 ? 1.2 + rnd() * 0.6 : 0.9 + rnd() * 0.45);
      const fallen = count % 9 === 5;
      addHeadstone(x, z, kind, h, (rnd() - 0.5) * 0.22, (rnd() - 0.5) * 0.55, fallen);
      count++;
    }
    // sarcophagi / tombs
    const tombs = [[21.2, -2.7, 0.25, 2.3, 1.05, 0.95], [25.1, 4.6, -0.35, 2.0, 0.9, 0.85], [21.8, 10.7, 0.55, 2.2, 1.0, 0.92]];
    for (const [tx, tz, yaw, L, W, H] of tombs) {
      B.push({ pos: [tx, -0.45, tz], rot: [0, yaw, 0] });
      B.add('stoneDark', boxGeo(L + 0.35, 0.35, W + 0.35), { pos: [0, 0.17, 0], tintFn: tintDarkProp });
      B.add('stonePale', boxGeo(L, 0.85, W), { pos: [0, 0.74, 0], tintFn: tintGrav });
      B.add('stonePale', boxGeo(L + 0.14, 0.16, W + 0.14), { pos: [0, 1.24, 0], tintFn: tintGrav });
      B.add('stonePale', loft([
        { y: 0, rx: L * 0.32, rz: W * 0.34, fold: 0.05, foldFreq: 6 },
        { y: 0.22, rx: L * 0.28, rz: W * 0.3, fold: 0.04, foldFreq: 6 },
        { y: 0.38, rx: L * 0.16, rz: W * 0.18, fold: 0.02 },
      ], { segments: 12, capTop: true, capBottom: true }), { pos: [0, 1.32, 0], tintFn: tintGrav });
      B.add('stonePale', boxGeo(0.5, 0.5, 0.12), { pos: [0, 0.78, W / 2 + 0.02], tintFn: tintPaleProp });
      B.add('gold', torusGeo(0.14, 0.035, 12, 5), { pos: [0, 0.78, W / 2 + 0.1] });
      B.pop();
      colliders.push({ type: 'box', minX: tx - L * 0.62, maxX: tx + L * 0.62, minZ: tz - W * 0.72, maxZ: tz + W * 0.72, tag: 'tomb' });
    }
    // mausoleum
    {
      const mx = 24.9, mz = -2.9;
      B.push({ pos: [mx, -0.5, mz], rot: [0, -0.12, 0] });
      B.add('stoneDark', boxGeo(3.0, 0.55, 2.9), { pos: [0, 0.27, 0], tintFn: tintDarkProp });
      B.add('stonePale', boxGeo(2.66, 0.26, 2.56), { pos: [0, 0.66, 0], tintFn: tintPaleProp });
      B.add('stone', boxGeo(2.42, 2.85, 2.32), { pos: [0, 2.18, 0], tintFn: tintRuin });
      // gable roof blocks
      B.add('stone', extrudeGeo(polyShape([[-1.42, 0], [1.42, 0], [0, 1.25]]), 2.7, { curveSegments: 2 }), { pos: [0, 3.55, -1.35], tintFn: tintRuin });
      B.add('stonePale', boxGeo(2.9, 0.2, 2.84), { pos: [0, 3.66, 0], tintFn: tintPaleProp });
      // pointed doorway facing the court (-Z → toward court is -X? facing +Z-ish toward graveyard)
      const fr = archFrameShape(0.62, 0.86, 2.35, 1.0, 1.2, 1.1, 8);
      B.add('stonePale', extrudeGeo(fr, 0.2, { curveSegments: 8 }), { pos: [0, 0, 1.2], tintFn: tintPaleProp });
      B.add('stoneDark', archSlabGeo(0.61, 2.35, 1.0, 1.1, 0.1, 8), { pos: [0, 0, 1.19], tintFn: darkVoid });
      // glowing votive inside
      B.add('glow', sphereGeo(0.1, 0.14, 0.1, 8, 6), { pos: [0.1, 1.25, 1.0], tint: [1, 0.78, 0.5] });
      B.add('wax', cylinderGeo(0.045, 0.055, 0.4, 6), { pos: [0.1, 1.2, 1.02] });
      // side niches
      for (const s of [-1, 1]) {
        B.add('stoneDark', archSlabGeo(0.32, 2.5, 0.9, 1.45, 0.08, 6), { pos: [s * 0.88, 0, 1.17], rot: [0, 0, 0], tintFn: darkVoid });
        B.add('stonePale', extrudeGeo(archFrameShape(0.32, 0.48, 2.5, 0.9, 1.04, 1.45, 6), 0.16, { curveSegments: 6 }), { pos: [s * 0.88, 0, 1.18], tintFn: tintPaleProp });
      }
      addPinnacleAt(-1.15, 4.0, 1.18, 0.4, 1.5);
      addPinnacleAt(1.15, 4.0, 1.18, 0.4, 1.5);
      B.pop();
      colliders.push({ type: 'box', minX: mx - 1.65, maxX: mx + 1.65, minZ: mz - 1.65, maxZ: mz + 1.6, tag: 'mausoleum' });
    }
    // tomb altar with candles & offering bowl (shrine) at (24.9, 0.6)
    {
      const sx = 24.9, sz = 0.6;
      B.add('stoneDark', boxGeo(1.9, 0.9, 1.1), { pos: [sx, 0.0, sz], tintFn: tintDarkProp });
      B.add('stonePale', boxGeo(1.72, 0.3, 0.92), { pos: [sx, 0.62, sz], tintFn: tintGrav });
      B.add('stonePale', boxGeo(2.02, 0.14, 1.22), { pos: [sx, 0.47, sz], tintFn: tintPaleProp });
      B.add('bronze', latheGeo([[0.12, 0], [0.26, 0.07], [0.33, 0.18], [0.3, 0.23], [0.25, 0.18], [0.14, 0.11]], { segments: 12 }), { pos: [sx - 0.42, 0.78, sz] });
      // candles
      const rr = rng(612);
      for (let k = 0; k < 7; k++) {
        const cx = sx + 0.18 + rr() * 0.48, cz = sz + (rr() - 0.5) * 0.5;
        const ch = 0.14 + rr() * 0.28;
        B.add('wax', cylinderGeo(0.032, 0.042, ch, 6), { pos: [cx, 0.78 + ch / 2, cz], tintFn: (x, y, z, o) => { o[0] = 0.96; o[1] = 0.9; o[2] = 0.78; return o; } });
        B.add('flame', coneGeo(0.028, 0.11, 5), { pos: [cx, 0.78 + ch + 0.07, cz], tint: [1, 0.82, 0.52] });
      }
      B.add('stoneRubble', boxGeo(0.5, 0.36, 0.42), { pos: [sx + 0.75, 0.78, sz + 0.55], rot: [0.2, 0.5, 0.2], tintFn: tintRubbleProp });
      colliders.push({ type: 'box', minX: sx - 1.05, maxX: sx + 1.05, minZ: sz - 0.65, maxZ: sz + 0.65, tag: 'tombAltar' });
      fireAnchors.push({ x: sx + 0.42, y: 1.12, z: sz, scale: 0.62, color: 0xffa050, intensity: 0.85 });
      lights.push({ type: 'point', x: sx + 0.4, y: 1.2, z: sz, color: 0xff9a4a, intensity: 16, distance: 9, decay: 2, flicker: true, name: 'graveCandles' });
    }
    // wrought-iron boundary fence along the north edge (z ≈ -4.15) and west return
    const fenceRun = (x0, z0, x1, z1, broken = 0) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 1.9));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const px = lerp(x0, x1, t), pz = lerp(z0, z1, t);
        const h = 1.35 + rnd() * 0.2;
        B.add('iron', boxGeo(0.075, h, 0.075), { pos: [px, 0.05 + h / 2, pz] });
        B.add('iron', coneGeo(0.065, 0.22, 5), { pos: [px, 0.05 + h + 0.1, pz] });
        B.add('stoneDark', boxGeo(0.28, 0.34, 0.28), { pos: [px, 0.06, pz], tintFn: tintDarkProp });
        if (k < n) {
          const mx = lerp(x0, x1, (k + 0.5) / n), mz = lerp(z0, z1, (k + 0.5) / n);
          const yaw = Math.atan2(x1 - x0, z1 - z0);
          for (let b = 0; b < 4; b++) {
            const t2 = (b + 0.5) / 4;
            const bx = lerp(x0, x1, (k + t2) / n), bz = lerp(z0, z1, (k + t2) / n);
            const lean = rnd() < broken ? (rnd() - 0.5) * 0.5 : 0;
            B.add('iron', boxGeo(0.035, 1.1 + rnd() * 0.25, 0.035), { pos: [bx, 0.55, bz], rot: [lean, 0, lean * 0.6] });
          }
          B.add('iron', boxGeo(0.05, 0.055, len / n), { pos: [mx, 0.5, mz], rot: [0, yaw, 0] });
          B.add('iron', boxGeo(0.05, 0.055, len / n), { pos: [mx, 1.15, mz], rot: [0, yaw, 0] });
        }
      }
    };
    fenceRun(18.6, -4.15, 26.3, -4.15, 0.2);
    fenceRun(18.3, -4.1, 18.3, 0.3, 0.3);
    colliders.push({ type: 'box', minX: 18.2, maxX: 26.4, minZ: -4.5, maxZ: -3.9, tag: 'graveFence' });
    colliders.push({ type: 'box', minX: 17.95, maxX: 18.65, minZ: -4.2, maxZ: 0.5, tag: 'graveFence' });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  BANNERS (swaying cloth), poles & chains
  // ═══════════════════════════════════════════════════════════════════════════
  function makeBannerMesh(w, h, seed) {
    const segW = 6, segH = Math.max(10, Math.round(14 * det));
    const geo = new THREE.PlaneGeometry(w, h, segW, segH);
    const p = geo.attributes.position;
    const base = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i) - h / 2; // top edge at y = 0, hangs to -h
      p.setXYZ(i, x, y, 0);
      base[i * 3] = x; base[i * 3 + 1] = y; base[i * 3 + 2] = 0;
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, M.banner);
    mesh.castShadow = false; mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    banners.push({ mesh, geo, base, w, h, phase: seed * 1.7, amp: 0.34 });
    return mesh;
  }
  function addBanners() {
    // 1–2: great crimson banners on the tower fronts
    for (const [s, w, h, topY, broken] of [[-1, 2.5, 8.2, 27.8, false], [1, 2.5, 6.6, 27.8, true]]) {
      const bx = s * 15.2, bz = -20.98;
      const m = makeBannerMesh(w, h, broken ? 2 : 1);
      m.position.set(bx, topY, bz);
      m.rotation.set(0, 0, s * 0.015);
      group.add(m);
      // iron rod + finials
      B.add('iron', cylinderGeo(0.055, 0.055, w + 0.7, 8), { pos: [bx, topY + 0.06, bz], rot: [0, 0, Math.PI / 2] });
      for (const sx of [-1, 1]) {
        B.add('iron', sphereGeo(0.11, 0.11, 0.11, 8, 6), { pos: [bx + sx * (w / 2 + 0.38), topY + 0.06, bz] });
        B.add('gold', coneGeo(0.07, 0.24, 4), { pos: [bx + sx * (w / 2 + 0.5), topY + 0.06, bz], rot: [0, 0, -sx * Math.PI / 2] });
      }
      // wall brackets
      for (const sx of [-1, 1]) B.add('iron', boxGeo(0.08, 0.08, 0.5), { pos: [bx + sx * (w / 2 - 0.1), topY + 0.06, bz - 0.24] });
    }
    // 3: arcade banner (facing the court)
    {
      const m = makeBannerMesh(1.9, 4.7, 4);
      m.position.set(-26.35, 7.25, 12.2);
      m.rotation.y = Math.PI / 2;
      group.add(m);
      B.add('wood', cylinderGeo(0.055, 0.055, 2.4, 7), { pos: [-26.35, 7.32, 12.2], rot: [Math.PI / 2, 0, 0], tintFn: tintDarkProp });
    }
    // 4: broken wall banner (facing the graveyard)
    {
      const m = makeBannerMesh(1.8, 4.2, 6);
      m.position.set(26.62, 6.55, 8.6);
      m.rotation.y = -Math.PI / 2;
      group.add(m);
      B.add('wood', cylinderGeo(0.055, 0.055, 2.2, 7), { pos: [26.62, 6.62, 8.6], rot: [Math.PI / 2, 0, 0], tintFn: tintDarkProp });
    }
    // 5: gate banner (behind the start)
    {
      const m = makeBannerMesh(1.7, 3.9, 8);
      m.position.set(-3.55, 5.6, 43.0);
      m.rotation.y = Math.PI;
      group.add(m);
      B.add('iron', cylinderGeo(0.05, 0.05, 2.1, 7), { pos: [-3.55, 5.66, 43.0], rot: [0, 0, Math.PI / 2] });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  SHRINE (arcade), rubble, chains
  // ═══════════════════════════════════════════════════════════════════════════
  function addShrine() {
    const sx = -25.35, sz = 7.2;
    B.add('stoneDark', boxGeo(1.15, 0.85, 1.05), { pos: [sx, 0.0, sz], tintFn: tintDarkProp });
    B.add('stonePale', boxGeo(1.3, 0.16, 1.2), { pos: [sx, 0.48, sz], tintFn: tintPaleProp });
    // little gabled niche with a hooded figure
    B.add('stonePale', boxGeo(0.86, 0.1, 0.72), { pos: [sx, 0.6, sz], tintFn: tintPaleProp });
    B.add('stonePale', boxGeo(0.24, 1.0, 0.82), { pos: [sx - 0.34, 1.12, sz], tintFn: tintPaleProp });
    B.add('stonePale', boxGeo(0.24, 1.0, 0.82), { pos: [sx + 0.34, 1.12, sz], tintFn: tintPaleProp });
    B.add('stonePale', extrudeGeo(polyShape([[-0.52, 0], [0.52, 0], [0, 0.62]]), 0.84, { curveSegments: 2 }), { pos: [sx, 1.62, sz - 0.42], tintFn: tintPaleProp });
    B.add('stoneDark', boxGeo(0.52, 0.95, 0.05), { pos: [sx, 1.15, sz - 0.42], tintFn: darkVoid });
    // hooded figure in the niche
    B.add('stonePale', loft([
      { y: 0, rx: 0.2, rz: 0.14, fold: 0.16, foldFreq: 7 },
      { y: 0.3, rx: 0.16, rz: 0.12, fold: 0.12, foldFreq: 7 },
      { y: 0.56, rx: 0.14, rz: 0.11, fold: 0.06, foldFreq: 6 },
      { y: 0.68, rx: 0.075, rz: 0.075, fold: 0.03 },
      { y: 0.82, rx: 0.09, rz: 0.085, fold: 0.02 },
      { y: 0.92, rx: 0.035, rz: 0.035 },
    ], { segments: 10, capTop: true, capBottom: true }), { pos: [sx, 0.68, sz - 0.28], tintFn: tintPaleProp });
    B.add('stonePale', sphereGeo(0.055, 0.07, 0.055, 8, 6), { pos: [sx, 1.51, sz - 0.18], tintFn: tintPaleProp });
    // offering bowl + candles
    B.add('bronze', latheGeo([[0.1, 0], [0.22, 0.06], [0.28, 0.15], [0.26, 0.2], [0.21, 0.16], [0.12, 0.1]], { segments: 12 }), { pos: [sx + 0.32, 0.58, sz + 0.35] });
    const rr = rng(311);
    for (let k = 0; k < 6; k++) {
      const cx = sx - 0.38 + rr() * 0.36, cz = sz + 0.28 + rr() * 0.24;
      const ch = 0.14 + rr() * 0.26;
      B.add('wax', cylinderGeo(0.03, 0.04, ch, 6), { pos: [cx, 0.58 + ch / 2, cz], tintFn: (x, y, z, o) => { o[0] = 0.95; o[1] = 0.88; o[2] = 0.76; return o; } });
      B.add('flame', coneGeo(0.026, 0.1, 5), { pos: [cx, 0.58 + ch + 0.065, cz], tint: [1, 0.82, 0.52] });
    }
    colliders.push({ type: 'box', minX: sx - 0.72, maxX: sx + 0.72, minZ: sz - 0.66, maxZ: sz + 0.66, tag: 'shrine' });
    fireAnchors.push({ x: sx + 0.06, y: 1.24, z: sz + 0.38, scale: 0.58, color: 0xffa050, intensity: 0.8 });
    lights.push({ type: 'point', x: sx + 0.1, y: 1.25, z: sz + 0.3, color: 0xff9a4a, intensity: 14, distance: 8, decay: 2, flicker: true, name: 'shrineCandles' });
  }

  function addRubbleField() {
    // scattered fallen masonry along the flooded court edges (clear of paths & beacons)
    const spots = [];
    const tryAdd = (x, z, s) => {
      if (Math.abs(x) < 3.6 && z > -6 && z < 41) return; // causeway
      if (Math.hypot(x - 16.2, z - 4.2) < 3.0 || Math.hypot(x + 16.0, z - 9.2) < 3.0) return;
      for (const st of Object.values(WORLD.statues)) if (Math.hypot(x - st.x, z - st.z) < st.collider + 0.8) return;
      if (Math.abs(x) > 29 || z < -5 || z > 42) return;
      spots.push([x, z, s]);
    };
    const edges = [];
    for (let k = 0; k < 12; k++) edges.push([-25.5 + rnd() * 2.2, 1 + rnd() * 22, 0.3 + rnd() * 0.55]); // arcade foot
    for (let k = 0; k < 10; k++) edges.push([26.0 + rnd() * 1.6, -3.5 + rnd() * 21, 0.3 + rnd() * 0.5]); // wall foot
    for (let k = 0; k < 8; k++) edges.push([(rnd() - 0.5) * 24, 41.5 + rnd() * 2.6, 0.3 + rnd() * 0.5]); // gate
    for (let k = 0; k < 10; k++) edges.push([(rnd() < 0.5 ? -1 : 1) * (4.0 + rnd() * 7), 30 + rnd() * 11, 0.25 + rnd() * 0.45]); // court edges near start
    for (let k = 0; k < 8; k++) edges.push([(rnd() - 0.5) * 20, -4.5 + rnd() * 2.5, 0.3 + rnd() * 0.5]); // near front
    for (const [x, z, s] of edges) tryAdd(x, z, s);
    for (const [x, z, s] of spots) {
      B.add('stoneRubble', boxGeo(s * 1.9, s * 1.0, s * 1.35), { pos: [x, -0.15 + s * 0.35, z], rot: [rnd() * 0.5, rnd() * 3.14, rnd() * 0.4], tintFn: tintRubbleProp });
      if (s > 0.62) {
        B.add('stoneRubble', boxGeo(s * 1.1, s * 0.8, s * 0.9), { pos: [x + s * 0.9, -0.1 + s * 0.28, z + s * 0.7], rot: [rnd() * 0.5, rnd() * 3.14, rnd() * 0.4], tintFn: tintRubbleProp });
      }
    }
    // fallen colonnette drums near the arcade & wall
    for (const [x, z, yaw, len] of [[-24.4, 17.6, 0.5, 2.3], [-23.8, 4.4, 1.1, 1.8], [25.4, 11.8, 0.3, 2.0], [24.2, 13.2, 1.4, 1.6]]) {
      B.add('stonePale', cylinderGeo(0.32, 0.34, len, 10), { pos: [x, 0.06 + 0.27, z], rot: [Math.PI / 2, yaw, 0.06], tintFn: tintPaleProp });
      B.add('stonePale', cylinderGeo(0.42, 0.42, 0.2, 10), { pos: [x + Math.cos(yaw) * len * 0.5, 0.14, z + Math.sin(yaw) * len * 0.5], rot: [Math.PI / 2, yaw, 0.06], tintFn: tintPaleProp });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  BUILD
  // ═══════════════════════════════════════════════════════════════════════════
  const t0 = performance.now();

  // braziers at config anchors: (±5.4, 3.05, -20.2) and (±8.9, 3.05, -16.9)
  for (const a of WORLD.fireAnchors) {
    addBrazier(a.x, a.y, a.z, a.scale || 1);
    fireAnchors.push({ ...a });
  }
  // causeway framing: posts + two iron lamp posts
  const postZ = [37.4, 33.2, 28.8, 20.4, 16.0, 11.4, 6.8, 2.2, -2.4];
  for (const pz of postZ) {
    for (const s of [-1, 1]) {
      if (s > 0 && pz === 28.8) continue; // lamp post slot
      if (s < 0 && pz === 16.0) continue;
      const broken = rnd() < 0.34;
      addPost(s * 3.42, pz + (rnd() - 0.5) * 0.4, broken ? 0.55 + rnd() * 0.35 : 1.05 + rnd() * 0.35, broken);
    }
  }
  addLampPost(-3.46, 28.8, 2.55, -1);
  addLampPost(3.46, 16.0, 2.55, 1);
  // low broken balustrade rails along a couple of causeway stretches
  for (const [s, z0, z1] of [[-1, 34.0, 36.8], [1, 18.2, 21.6], [-1, 4.6, 7.0]]) {
    const len = z1 - z0, zc = (z0 + z1) / 2;
    B.add('stoneDark', boxGeo(0.26, 0.16, len), { pos: [s * 3.28, 0.68, zc], rot: [0.02, 0, s * 0.04], tintFn: tintDarkProp });
    B.add('stonePale', boxGeo(0.34, 0.1, len + 0.12), { pos: [s * 3.28, 0.8, zc], rot: [0.02, 0, s * 0.04], tintFn: tintPaleProp });
  }

  addArcade();
  addBrokenWall();
  addGate();
  addGraveyard();
  addShrine();
  addBanners();
  addRubbleField();

  // static chains
  for (const ch of chainsG) {
    const g = mergeGeos([ch]);
    B.add('iron', g, {});
  }
  // chain dangling from the arcade broken arch
  {
    const ch = chainGeo(2.6, { linkR: 0.11, tubeR: 0.024, spacing: 0.2 });
    ch.translate(-26.15, 7.7, 17.7);
    B.add('iron', ch, {});
  }

  const meshes = B.build(group, { name: 'props', castMaterials: ['stone', 'stoneDark', 'stonePale', 'wood'] });
  // add animated banner meshes
  // (already added to group in addBanners)
  const buildMs = Math.round(performance.now() - t0);
  const stats = { buildMs, tris: Math.round(B.tris), meshes: meshes.length + banners.length };

  function update(dt, t) {
    for (const b of banners) {
      const p = b.geo.attributes.position, base = b.base;
      const ph = b.phase;
      for (let i = 0; i < p.count; i++) {
        const x = base[i * 3], y = base[i * 3 + 1];
        const k = clamp(-y / b.h, 0, 1);
        const sway = Math.pow(k, 1.45);
        const dx = Math.sin(t * 1.25 + y * 0.95 + ph) * b.amp * sway + Math.sin(t * 2.2 + ph * 2.1) * 0.08 * sway;
        const dz = Math.cos(t * 0.85 + y * 0.7 + ph * 1.3) * 0.52 * sway + Math.sin(t * 1.6 + x * 1.2 + ph) * 0.14 * sway;
        p.setXYZ(i, x + dx, y + Math.abs(dx) * 0.12, dz);
      }
      p.needsUpdate = true;
      b.geo.computeVertexNormals();
    }
  }

  return { group, colliders, fireAnchors, lights, update, stats, anchors: { braziers: WORLD.fireAnchors.map((a) => ({ x: a.x, y: a.y, z: a.z })) } };
}
