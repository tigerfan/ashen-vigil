// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — the knight's geometry
//  Layered plate armour, crowned armet with swept comb & oxblood plume, gorget,
//  sculpted cuirass with Eclipse sigil, pauldrons, tassets, chainmail, gauntlets,
//  greaves, sabatons, scabbard and an ornate rune-etched greatsword.
//  Parts are authored in rest-pose character space (facing +Z, left = +X,
//  right = -X, feet on y = 0) and registered to their rig bone. Geometry is
//  merged per (bone, material) to keep draw calls low (~40 for the body).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import {
  rectShape, tassetShape, shieldShape, makePlate, makeLoft, makeLoftZ, makeLathe,
  makeTube, makeTorus, makeRivet, makeExtrude, makeRibbon, xf, mirrorX, mergeGeos, boxUV,
} from './geo.js';

export const BONE_REST = {
  hips: [0, 0.99, 0],
  spine: [0, 1.1, 0],
  chest: [0, 1.25, 0],
  neck: [0, 1.52, 0.005],
  head: [0, 1.61, 0.015],
  upperArmL: [0.238, 1.475, 0],
  foreArmL: [0.238, 1.175, 0],
  handL: [0.238, 0.91, 0],
  upperArmR: [-0.238, 1.475, 0],
  foreArmR: [-0.238, 1.175, 0],
  handR: [-0.238, 0.91, 0],
  thighL: [0.105, 0.935, 0],
  shinL: [0.105, 0.515, 0],
  footL: [0.105, 0.11, 0],
  thighR: [-0.105, 0.935, 0],
  shinR: [-0.105, 0.515, 0],
  footR: [-0.105, 0.11, 0],
  plumeMount: [0, 1.86, -0.075],
  weapon: [0, 0, 0],
};

// sword geometry constants (weapon-local: +Y blade toward tip, origin = grip centre)
export const SWORD = {
  gripTop: 0.125,
  guardY: 0.155,
  bladeBase: 0.19,
  bladeTip: 1.68,
  pommelEnd: -0.235,
};

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();

function orient(geo, pos, rot = {}, scale = null, order = 'YXZ') {
  _e.set(rot.rx || 0, rot.ry || 0, rot.rz || 0, order);
  _q.setFromEuler(_e);
  _s.set(scale ? scale[0] : 1, scale ? scale[1] : 1, scale ? scale[2] : 1);
  _m.compose(_v.set(pos[0], pos[1], pos[2]), _q, _s);
  geo.applyMatrix4(_m);
  return geo;
}

export function buildKnightModel({ materials, rig }) {
  const buckets = new Map();
  const extras = []; // standalone meshes (blade, etc.)
  let tris = 0;

  const add = (bone, mat, geo, { local = false, noTris = false } = {}) => {
    if (!geo.attributes.uv) boxUV(geo, 2.2);
    if (!local) {
      const r = BONE_REST[bone];
      geo.translate(-r[0], -r[1], -r[2]);
    }
    if (!noTris) tris += geo.attributes.position.count / 3;
    const key = `${bone}|${mat}`;
    let arr = buckets.get(key);
    if (!arr) { arr = []; buckets.set(key, arr); }
    arr.push(geo);
    return geo;
  };

  // small helper: rivet at [x,y,z]
  const rivet = (bone, mat, x, y, z, r = 0.0065) => {
    const g = makeRivet(r);
    g.translate(x, y, z);
    add(bone, mat, g);
  };

  // ═══════════════════════════════════════════════════════════════════════════
  //  LEGS
  // ═══════════════════════════════════════════════════════════════════════════
  const buildFoot = (side) => {
    const bone = side > 0 ? 'footL' : 'footR';
    const ax = 0.105 * side;
    // Sabaton boot body (chunky armoured boot)
    add(bone, 'steel', makeLoftZ([
      { z: -0.102, rx: 0.042, ry: 0.046, cy: 0.056, power: 2.5 },
      { z: -0.065, rx: 0.058, ry: 0.066, cy: 0.066, power: 2.7 },
      { z: -0.02, rx: 0.066, ry: 0.078, cy: 0.078, power: 2.8 },
      { z: 0.038, rx: 0.069, ry: 0.074, cy: 0.074, power: 2.8 },
      { z: 0.098, rx: 0.072, ry: 0.06, cy: 0.06, power: 2.8 },
      { z: 0.158, rx: 0.068, ry: 0.048, cy: 0.048, power: 2.7 },
      { z: 0.208, rx: 0.058, ry: 0.037, cy: 0.037, power: 2.6 },
      { z: 0.245, rx: 0.038, ry: 0.025, cy: 0.029, power: 2.3 },
      { z: 0.266, rx: 0.014, ry: 0.014, cy: 0.026, power: 2.0 },
    ], { segments: 16, uvScale: 2.5, uvOff: [0.3, 0.1] }).translate(ax, 0, 0));
    // Instep lames
    for (let i = 0; i < 2; i++) {
      const z0 = 0.038 + i * 0.064, z1 = z0 + 0.058;
      const r = 0.074 - i * 0.002, ry0 = 0.077 - i * 0.013;
      add(bone, 'steel', makeLoftZ([
        { z: z0, rx: r, ry: ry0, cy: ry0 + 0.002, power: 2.8 },
        { z: z1, rx: r - 0.003, ry: ry0 - 0.008, cy: ry0 - 0.006, power: 2.7 },
      ], { segments: 16, uvScale: 2.5, caps: false, uvOff: [0.7, 0.2] }).translate(ax, 0, 0));
    }
    // Armoured toe cap (pointed)
    add(bone, 'steel', makeLoftZ([
      { z: 0.205, rx: 0.06, ry: 0.04, cy: 0.039, power: 2.7 },
      { z: 0.25, rx: 0.042, ry: 0.03, cy: 0.032, power: 2.4 },
      { z: 0.28, rx: 0.015, ry: 0.015, cy: 0.027, power: 2.0 },
    ], { segments: 16, uvScale: 2.5, caps: false }).translate(ax, 0, 0));
    // Ankle cuff (overlaps greave)
    add(bone, 'steel', makeLoft([
      { y: 0.082, rx: 0.065, rz: 0.075, cx: ax, cz: -0.008, power: 2.6 },
      { y: 0.14, rx: 0.063, rz: 0.07, cx: ax, cz: -0.008, power: 2.6 },
      { y: 0.18, rx: 0.059, rz: 0.065, cx: ax, cz: -0.006, power: 2.5 },
    ], { segments: 18, uvScale: 2.5 }));
    // Heel guard
    const heel = makePlate(tassetShape(0.115, 0.1, 0.1, { r: 0.012, round: 0.022 }), {
      depth: 0.016, bevel: 0.004, bendY: 0.07, uvScale: 2.5,
    });
    orient(heel, [ax, 0.068, -0.072], { ry: Math.PI });
    add(bone, 'steel', heel);
  };

  const buildShin = (side) => {
    const bone = side > 0 ? 'shinL' : 'shinR';
    const x = 0.105 * side;
    // Greave
    add(bone, 'steel', makeLoft([
      { y: 0.105, rx: 0.06, rz: 0.068, cx: x, cz: 0.006, power: 2.5 },
      { y: 0.16, rx: 0.057, rz: 0.064, cx: x, cz: 0.005, power: 2.5 },
      { y: 0.27, rx: 0.064, rz: 0.076, cx: x, cz: 0.0, power: 2.6 },
      { y: 0.38, rx: 0.077, rz: 0.092, cx: x, cz: -0.009, power: 2.6 },
      { y: 0.46, rx: 0.086, rz: 0.102, cx: x, cz: -0.006, power: 2.6 },
      { y: 0.52, rx: 0.086, rz: 0.098, cx: x, cz: 0.0, power: 2.6 },
    ], { segments: 18, uvScale: 2.3 }));
    // Front shin ridge
    add(bone, 'steel', makeTube([
      [x, 0.47, 0.098], [x, 0.4, 0.092], [x, 0.3, 0.078], [x, 0.2, 0.066], [x, 0.14, 0.07],
    ], { radius: 0.0105, radialSegments: 6, tubularSegments: 10, uvScale: 2.3 }));
    // Gold trim bands
    add(bone, 'gold', makeLoft([
      { y: 0.468, rx: 0.088, rz: 0.103, cx: x, cz: -0.005, power: 2.6 },
      { y: 0.492, rx: 0.091, rz: 0.105, cx: x, cz: -0.003, power: 2.6 },
    ], { segments: 18, uvScale: 3.2, caps: false }));
    add(bone, 'gold', makeLoft([
      { y: 0.126, rx: 0.062, rz: 0.071, cx: x, cz: 0.005, power: 2.5 },
      { y: 0.15, rx: 0.061, rz: 0.07, cx: x, cz: 0.005, power: 2.5 },
    ], { segments: 18, uvScale: 3.2, caps: false }));
    // Small gold buckles on the outer greave
    for (const [by, bz, br] of [[0.36, 0.07, 0.016], [0.23, 0.058, 0.013]]) {
      const b = makePlate(rectShape(br * 2, br * 2.5, 0.004), { depth: 0.009, bevel: 0.002, curveSegments: 4, uvScale: 3.2 });
      orient(b, [x + side * (0.07 + (by < 0.3 ? -0.008 : 0)), by, bz * 0.4], { ry: side * 1.1 });
      add(bone, 'gold', b);
    }
    // ── Poleyn (knee cop): steel cop with a slim gold rim + outer fan ──────
    const copRim = makePlate(shieldShape(0.18, 0.124, 0.178, { shoulder: 0.026 }), {
      depth: 0.02, bevel: 0.005, bendY: 0.086, bendX: 0.12, uvScale: 3.0,
    });
    orient(copRim, [x, 0.53, 0.086]);
    add(bone, 'gold', copRim);
    const cop = makePlate(shieldShape(0.166, 0.112, 0.166, { shoulder: 0.025 }), {
      depth: 0.034, bevel: 0.008, bevelSegments: 2, bendY: 0.085, bendX: 0.115, uvScale: 2.3,
    });
    orient(cop, [x, 0.53, 0.094]);
    add(bone, 'steel', cop);
    // outer fan / fin
    const fan = makePlate(tassetShape(0.085, 0.035, 0.185, { r: 0.008, point: 0.068 }), {
      depth: 0.013, bevel: 0.004, uvScale: 2.3,
    });
    orient(fan, [x + side * 0.108, 0.53, 0.042], { ry: side * 1.05, rz: side * -0.24 });
    add(bone, 'steel', fan);
    const fanTrim = makePlate(tassetShape(0.038, 0.018, 0.11, { r: 0.005, point: 0.045 }), {
      depth: 0.009, bevel: 0.0025, uvScale: 3.0,
    });
    orient(fanTrim, [x + side * 0.116, 0.532, 0.05], { ry: side * 1.05, rz: side * -0.24 });
    add(bone, 'gold', fanTrim);
    // upper knee lame (under cuisse)
    const kneeLame = makePlate(tassetShape(0.168, 0.15, 0.085, { r: 0.012, round: 0.02 }), {
      depth: 0.014, bevel: 0.004, bendY: 0.09, uvScale: 2.3,
    });
    orient(kneeLame, [x, 0.585, 0.084]);
    add(bone, 'steel', kneeLame);
    // mail at the back of the knee
    add(bone, 'mail', makeLoft([
      { y: 0.44, rx: 0.087, rz: 0.096, cx: x, cz: -0.01, power: 2.4 },
      { y: 0.52, rx: 0.09, rz: 0.098, cx: x, cz: -0.008, power: 2.4 },
      { y: 0.61, rx: 0.092, rz: 0.1, cx: x, cz: -0.004, power: 2.4 },
    ], { segments: 16, uvScale: 4.4 }));
    // gold rivets on the cop
    for (const sx of [-0.062, 0.062]) rivet(bone, 'gold', x + sx, 0.588, 0.118, 0.0065);
  };

  const buildThigh = (side) => {
    const bone = side > 0 ? 'thighL' : 'thighR';
    const x = 0.105 * side;
    // Steel under-cuisse (fills back/inner thigh)
    add(bone, 'steel', makeLoft([
      { y: 0.55, rx: 0.08, rz: 0.086, cx: x, cz: -0.004, power: 2.4 },
      { y: 0.68, rx: 0.094, rz: 0.102, cx: x, cz: -0.002, power: 2.4 },
      { y: 0.84, rx: 0.104, rz: 0.112, cx: x, cz: 0.0, power: 2.4 },
      { y: 0.95, rx: 0.104, rz: 0.112, cx: x, cz: 0.0, power: 2.4 },
    ], { segments: 16, uvScale: 2.3, uvOff: [0.4, 0.6] }));
    // gold rim + steel cuisse plate
    const goldRim = makePlate(tassetShape(0.214, 0.174, 0.362, { r: 0.014, point: 0.05, round: 0.035 }), {
      depth: 0.014, bevel: 0.004, bendY: 0.122, uvScale: 3.0,
    });
    orient(goldRim, [x + side * 0.018, 0.778, 0.068], { ry: side * 0.26 });
    add(bone, 'gold', goldRim);
    const cuisse = makePlate(tassetShape(0.202, 0.162, 0.345, { r: 0.014, point: 0.045, round: 0.032 }), {
      depth: 0.02, bevel: 0.006, bevelSegments: 2, bendY: 0.122, uvScale: 2.3,
    });
    orient(cuisse, [x + side * 0.018, 0.783, 0.078], { ry: side * 0.26 });
    add(bone, 'steel', cuisse);
    // upper cuisse lame
    const upperTrim = makePlate(tassetShape(0.206, 0.19, 0.132, { r: 0.012, round: 0.025 }), {
      depth: 0.012, bevel: 0.0035, bendY: 0.122, uvScale: 3.0,
    });
    orient(upperTrim, [x + side * 0.012, 0.897, 0.062], { ry: side * 0.24 });
    add(bone, 'gold', upperTrim);
    const upper = makePlate(tassetShape(0.196, 0.18, 0.122, { r: 0.012, round: 0.025 }), {
      depth: 0.016, bevel: 0.005, bendY: 0.122, uvScale: 2.3,
    });
    orient(upper, [x + side * 0.012, 0.903, 0.07], { ry: side * 0.24 });
    add(bone, 'steel', upper);
    // front ridge
    add(bone, 'steel', makeTube([
      [x + side * 0.01, 0.89, 0.097], [x + side * 0.018, 0.8, 0.11], [x + side * 0.018, 0.7, 0.105], [x + side * 0.012, 0.63, 0.09],
    ], { radius: 0.009, radialSegments: 6, tubularSegments: 8, uvScale: 2.3 }));
    // rivets
    for (const [dy, dz] of [[0.125, 0.102], [0.075, 0.108], [-0.115, 0.1]]) {
      for (const sx of [-0.052, 0.052]) rivet(bone, 'gold', x + side * 0.018 + sx, 0.78 + dy, dz, 0.006);
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  //  HIPS: mail skirt, fauld, tassets, belt, scabbard
  //  (waist & belt live on the hips bone; the spine bone carries no meshes so
  //   torso bends are covered by the overlapping cuirass / fauld)
  // ═══════════════════════════════════════════════════════════════════════════
  const buildHips = () => {
    // mail skirt
    add('hips', 'mail', makeLoft([
      { y: 0.76, rx: 0.2, rz: 0.164, cz: 0.0, power: 2.5 },
      { y: 0.88, rx: 0.204, rz: 0.165, cz: 0.0, power: 2.5 },
      { y: 0.99, rx: 0.192, rz: 0.152, cz: 0.0, power: 2.5 },
      { y: 1.06, rx: 0.174, rz: 0.134, cz: 0.0, power: 2.5 },
    ], { segments: 20, uvScale: 4.4 }));
    // fauld lames
    add('hips', 'steel', makeLoft([
      { y: 0.95, rx: 0.206, rz: 0.164, power: 2.55 },
      { y: 1.0, rx: 0.202, rz: 0.162, power: 2.55 },
      { y: 1.05, rx: 0.194, rz: 0.155, power: 2.55 },
    ], { segments: 20, uvScale: 2.3 }));
    add('hips', 'steel', makeLoft([
      { y: 1.03, rx: 0.198, rz: 0.158, power: 2.55 },
      { y: 1.08, rx: 0.189, rz: 0.149, power: 2.55 },
    ], { segments: 20, uvScale: 2.3 }));
    // thin gold trim at the fauld hem
    add('hips', 'gold', makeLoft([
      { y: 0.943, rx: 0.208, rz: 0.166, power: 2.55 },
      { y: 0.958, rx: 0.207, rz: 0.165, power: 2.55 },
    ], { segments: 20, uvScale: 3.2, caps: false }));

    // ── Tassets ────────────────────────────────────────────────────────────
    for (const side of [1, -1]) {
      // front tasset
      const fGold = makePlate(tassetShape(0.172, 0.158, 0.322, { r: 0.012, point: 0.05, round: 0.028 }), {
        depth: 0.014, bevel: 0.004, bendY: 0.2, uvScale: 3.0,
      });
      orient(fGold, [side * 0.125, 0.828, 0.122], { ry: side * 0.2, rz: side * 0.045, rx: -0.06 });
      add('hips', 'gold', fGold);
      const front = makePlate(tassetShape(0.156, 0.142, 0.302, { r: 0.012, point: 0.045, round: 0.026 }), {
        depth: 0.016, bevel: 0.005, bendY: 0.2, uvScale: 2.3,
      });
      orient(front, [side * 0.125, 0.836, 0.134], { ry: side * 0.2, rz: side * 0.045, rx: -0.06 });
      add('hips', 'steel', front);
      const fLame = makePlate(tassetShape(0.158, 0.148, 0.1, { r: 0.01, round: 0.02 }), {
        depth: 0.014, bevel: 0.004, bendY: 0.2, uvScale: 2.3,
      });
      orient(fLame, [side * 0.125, 0.938, 0.132], { ry: side * 0.2, rz: side * 0.035, rx: -0.04 });
      add('hips', 'steel', fLame);
      const fRiv = makeRivet(0.0065); fRiv.translate(side * 0.125, 0.888, 0.165);
      add('hips', 'gold', fRiv);
      const fRiv2 = makeRivet(0.0065); fRiv2.translate(side * 0.125, 0.848, 0.168);
      add('hips', 'gold', fRiv2);

      // side tasset
      const sGold = makePlate(tassetShape(0.19, 0.188, 0.33, { r: 0.012, point: 0.055, round: 0.03 }), {
        depth: 0.014, bevel: 0.004, bendY: 0.21, uvScale: 3.0,
      });
      orient(sGold, [side * 0.206, 0.838, 0.012], { ry: side * 1.12, rz: side * 0.02, rx: 0.02 });
      add('hips', 'gold', sGold);
      const sidePl = makePlate(tassetShape(0.174, 0.172, 0.312, { r: 0.012, point: 0.05, round: 0.028 }), {
        depth: 0.016, bevel: 0.005, bendY: 0.21, uvScale: 2.3,
      });
      orient(sidePl, [side * 0.215, 0.846, 0.012], { ry: side * 1.12, rz: side * 0.02, rx: 0.02 });
      add('hips', 'steel', sidePl);
      const sLame = makePlate(tassetShape(0.188, 0.178, 0.1, { r: 0.01, round: 0.02 }), {
        depth: 0.014, bevel: 0.004, bendY: 0.21, uvScale: 2.3,
      });
      orient(sLame, [side * 0.2, 0.948, 0.012], { ry: side * 1.12, rz: side * 0.02 });
      add('hips', 'steel', sLame);
      const sRiv = makeRivet(0.0065); sRiv.translate(side * 0.276, 0.9, 0.03);
      add('hips', 'gold', sRiv);
      const sRiv2 = makeRivet(0.0065); sRiv2.translate(side * 0.268, 0.852, 0.03);
      add('hips', 'gold', sRiv2);
    }

    // ── Waist: abdomen lames + wide leather belt + buckle ─────────────────
    add('hips', 'steel', makeLoft([
      { y: 1.075, rx: 0.172, rz: 0.13, power: 2.6 },
      { y: 1.14, rx: 0.178, rz: 0.134, power: 2.6 },
      { y: 1.215, rx: 0.188, rz: 0.141, power: 2.6 },
    ], { segments: 22, uvScale: 2.3 }));
    add('hips', 'leather', makeLoft([
      { y: 1.082, rx: 0.184, rz: 0.142, power: 2.7 },
      { y: 1.108, rx: 0.186, rz: 0.144, power: 2.7 },
      { y: 1.138, rx: 0.182, rz: 0.14, power: 2.7 },
    ], { segments: 22, uvScale: 3.0 }));
    // buckle
    const buckle = makePlate(rectShape(0.078, 0.064, 0.012), { depth: 0.02, bevel: 0.005, bendY: 0.34, uvScale: 3.2 });
    orient(buckle, [0, 1.11, 0.148]);
    add('hips', 'gold', buckle);
    const boss = makeTorus(0.023, 0.006, { radialSegments: 7, tubularSegments: 18, uvScale: 3.2 });
    orient(boss, [0, 1.11, 0.176]);
    add('hips', 'gold', boss);
    const bossCore = makeRivet(0.011);
    orient(bossCore, [0, 1.11, 0.176], {}, [1, 1, 0.55]);
    add('hips', 'gold', bossCore);
    for (const a of [-1.25, -0.9, -0.55, 0.55, 0.9, 1.25, 2.2, -2.2]) {
      const rv = makeRivet(0.007);
      rv.translate(Math.sin(a) * 0.184, 1.112, Math.cos(a) * 0.142 + 0.004);
      add('hips', 'gold', rv);
    }
    // second thin strap at the top of the belt
    add('hips', 'leather', makeLoft([
      { y: 1.142, rx: 0.186, rz: 0.143, power: 2.7 },
      { y: 1.16, rx: 0.184, rz: 0.141, power: 2.7 },
    ], { segments: 22, uvScale: 3.2, caps: false }));

    // ── Scabbard on left hip ───────────────────────────────────────────────
    const scabGeo = makeLoft([
      { y: 0.0, rx: 0.036, rz: 0.017, power: 2.6 },
      { y: -0.08, rx: 0.035, rz: 0.016, power: 2.6 },
      { y: -0.5, rx: 0.03, rz: 0.014, power: 2.6 },
      { y: -0.86, rx: 0.024, rz: 0.012, power: 2.4 },
      { y: -0.94, rx: 0.006, rz: 0.004, power: 2.0 },
    ], { segments: 12, uvScale: 3.2 });
    orient(scabGeo, [0.212, 1.065, 0.02], { rx: 0.58, ry: -0.14 });
    add('hips', 'leather', scabGeo);
    const locket = makeLoft([
      { y: 0.02, rx: 0.039, rz: 0.02, power: 2.6 },
      { y: -0.015, rx: 0.039, rz: 0.02, power: 2.6 },
      { y: -0.09, rx: 0.037, rz: 0.018, power: 2.6 },
    ], { segments: 12, uvScale: 3.4, caps: false });
    orient(locket, [0.212, 1.065, 0.02], { rx: 0.58, ry: -0.14 });
    add('hips', 'gold', locket);
    const midBand = makeLoft([
      { y: -0.38, rx: 0.033, rz: 0.015, power: 2.6 },
      { y: -0.44, rx: 0.032, rz: 0.015, power: 2.6 },
    ], { segments: 12, uvScale: 3.4, caps: false });
    orient(midBand, [0.212, 1.065, 0.02], { rx: 0.58, ry: -0.14 });
    add('hips', 'gold', midBand);
    const chape = makeLoft([
      { y: -0.84, rx: 0.028, rz: 0.014, power: 2.5 },
      { y: -0.89, rx: 0.026, rz: 0.013, power: 2.4 },
      { y: -0.955, rx: 0.005, rz: 0.003, power: 2.0 },
    ], { segments: 12, uvScale: 3.4 });
    orient(chape, [0.212, 1.065, 0.02], { rx: 0.58, ry: -0.14 });
    add('hips', 'gold', chape);
    // hanger straps from the belt
    const h1 = makeLoft([
      { y: 0.0, rx: 0.014, rz: 0.007, power: 2.4 },
      { y: -0.115, rx: 0.014, rz: 0.007, power: 2.4 },
    ], { segments: 8, uvScale: 3.4 });
    orient(h1, [0.182, 1.078, 0.038], { rx: 0.2, ry: -0.3, rz: -0.12 });
    add('hips', 'leather', h1);
    const h2 = makeLoft([
      { y: 0.0, rx: 0.014, rz: 0.007, power: 2.4 },
      { y: -0.13, rx: 0.014, rz: 0.007, power: 2.4 },
    ], { segments: 8, uvScale: 3.4 });
    orient(h2, [0.172, 1.078, -0.07], { rx: -0.18, ry: -0.45, rz: -0.1 });
    add('hips', 'leather', h2);
  };

  // ═══════════════════════════════════════════════════════════════════════════
  //  CHEST: cuirass, breastplate + sigil, backplate, gorget, cape clasps
  // ═══════════════════════════════════════════════════════════════════════════
  const buildChest = () => {
    // cuirass core
    add('chest', 'steel', makeLoft([
      { y: 1.14, rx: 0.17, rz: 0.128, power: 2.6 },
      { y: 1.22, rx: 0.18, rz: 0.134, power: 2.6 },
      { y: 1.31, rx: 0.196, rz: 0.144, cz: 0.003, power: 2.55 },
      { y: 1.4, rx: 0.214, rz: 0.153, cz: 0.006, power: 2.5 },
      { y: 1.48, rx: 0.22, rz: 0.148, cz: 0.002, power: 2.5 },
      { y: 1.54, rx: 0.198, rz: 0.128, cz: -0.004, power: 2.5 },
      { y: 1.578, rx: 0.142, rz: 0.106, cz: -0.006, power: 2.4 },
    ], { segments: 24, uvScale: 2.3 }));

    // gold under-plate rim + steel breastplate
    const bpGold = makePlate(shieldShape(0.378, 0.288, 0.378, { shoulder: 0.05 }), {
      depth: 0.016, bevel: 0.005, bendY: 0.186, uvScale: 3.0,
    });
    orient(bpGold, [0, 1.34, 0.125]);
    add('chest', 'gold', bpGold);
    const bp = makePlate(shieldShape(0.358, 0.27, 0.36, { shoulder: 0.048 }), {
      depth: 0.024, bevel: 0.007, bevelSegments: 2, bendY: 0.186, uvScale: 2.3,
    });
    orient(bp, [0, 1.34, 0.135]);
    add('chest', 'steel', bp);
    // pectoral shoulder plates
    for (const side of [1, -1]) {
      const pec = makePlate(tassetShape(0.165, 0.135, 0.105, { r: 0.014, round: 0.025 }), {
        depth: 0.016, bevel: 0.005, bendY: 0.12, uvScale: 2.3,
      });
      orient(pec, [side * 0.122, 1.49, 0.128], { ry: side * 0.34, rx: 0.16 });
      add('chest', 'steel', pec);
    }
    // keel ridges (above and below the emblem)
    add('chest', 'steel', makeTube([
      [0, 1.522, 0.142], [0, 1.485, 0.154], [0, 1.45, 0.163],
    ], { radius: 0.0105, radialSegments: 6, tubularSegments: 6, uvScale: 2.3 }));
    add('chest', 'steel', makeTube([
      [0, 1.325, 0.168], [0, 1.26, 0.164], [0, 1.19, 0.153], [0, 1.16, 0.144],
    ], { radius: 0.0105, radialSegments: 6, tubularSegments: 8, uvScale: 2.3 }));

    // ── Eclipse sigil relief on the breastplate ───────────────────────────
    {
      const ey = 1.392, ez = 0.162;
      const ring = makeTorus(0.06, 0.0058, { radialSegments: 6, tubularSegments: 26, uvScale: 3.2 });
      orient(ring, [0, ey, ez]);
      add('chest', 'gold', ring);
      // crescent (horns up)
      const cres = new THREE.Shape();
      cres.absarc(0, 0, 0.04, Math.PI * 0.12, Math.PI * 0.88, false);
      cres.absarc(0, 0.019, 0.033, Math.PI * 0.86, Math.PI * 0.14, true);
      cres.closePath();
      const cg = makeExtrude(cres, { depth: 0.011, bevel: 0.0025, curveSegments: 10, uvScale: 3.2 });
      orient(cg, [0, ey + 0.002, ez + 0.004]);
      add('chest', 'gold', cg);
      // sun disc
      const disc = makeRivet(0.0125, { uvScale: 3.2 });
      orient(disc, [0, ey + 0.006, ez + 0.006], {}, [1, 1, 0.5]);
      add('chest', 'gold', disc);
      // sword: blade down, pommel up
      const swordG = makeExtrude(tassetShape(0.016, 0.022, 0.095, { r: 0.004, point: 0.038 }), {
        depth: 0.011, bevel: 0.0025, uvScale: 3.2,
      });
      orient(swordG, [0, ey - 0.006, ez + 0.008]);
      add('chest', 'gold', swordG);
      const guard = makePlate(rectShape(0.066, 0.013, 0.005), { depth: 0.011, bevel: 0.0025, curveSegments: 4, uvScale: 3.2 });
      orient(guard, [0, ey + 0.032, ez + 0.008]);
      add('chest', 'gold', guard);
      const pom = makeRivet(0.009, { uvScale: 3.2 });
      orient(pom, [0, ey + 0.066, ez + 0.007], {}, [1, 1, 0.6]);
      add('chest', 'gold', pom);
      // crown points above ring
      for (let i = -1; i <= 1; i++) {
        const sp = makePlate(tassetShape(0.016, 0.007, 0.026, { r: 0.002, point: 0.012 }), {
          depth: 0.009, bevel: 0.0022, curveSegments: 4, uvScale: 3.2,
        });
        orient(sp, [i * 0.03, ey + 0.078 + (i === 0 ? 0.006 : 0), ez + 0.005], { rz: -i * 0.35 });
        add('chest', 'gold', sp);
      }
    }

    // Backplate
    const backGold = makePlate(shieldShape(0.384, 0.294, 0.388, { shoulder: 0.05 }), {
      depth: 0.016, bevel: 0.005, bendY: 0.186, uvScale: 3.0,
    });
    orient(backGold, [0, 1.345, -0.118], { ry: Math.PI });
    add('chest', 'gold', backGold);
    const back = makePlate(shieldShape(0.362, 0.276, 0.368, { shoulder: 0.048 }), {
      depth: 0.024, bevel: 0.007, bevelSegments: 2, bendY: 0.186, uvScale: 2.3,
    });
    orient(back, [0, 1.345, -0.128], { ry: Math.PI });
    add('chest', 'steel', back);
    add('chest', 'steel', makeTube([
      [0, 1.51, -0.136], [0, 1.44, -0.154], [0, 1.33, -0.16], [0, 1.22, -0.152], [0, 1.17, -0.14],
    ], { radius: 0.011, radialSegments: 6, tubularSegments: 8, uvScale: 2.3 }));

    // side plates under the arms
    for (const side of [1, -1]) {
      const sp = makePlate(tassetShape(0.125, 0.145, 0.19, { r: 0.014, round: 0.03 }), {
        depth: 0.016, bevel: 0.005, bendY: 0.13, uvScale: 2.3,
      });
      orient(sp, [side * 0.198, 1.35, 0.0], { ry: side * 1.52 });
      add('chest', 'steel', sp);
    }

    // ── Gorget ─────────────────────────────────────────────────────────────
    add('chest', 'steel', makeLoft([
      { y: 1.5, rx: 0.17, rz: 0.14, cz: 0.0, power: 2.5 },
      { y: 1.545, rx: 0.144, rz: 0.126, cz: -0.002, power: 2.5 },
      { y: 1.585, rx: 0.114, rz: 0.108, cz: -0.004, power: 2.5 },
      { y: 1.61, rx: 0.105, rz: 0.102, cz: -0.004, power: 2.4 },
    ], { segments: 22, uvScale: 2.4 }));
    add('chest', 'gold', makeLoft([
      { y: 1.6, rx: 0.108, rz: 0.105, cz: -0.004, power: 2.4 },
      { y: 1.618, rx: 0.102, rz: 0.1, cz: -0.004, power: 2.4 },
    ], { segments: 22, uvScale: 3.2, caps: false }));
    const gorgetFront = makePlate(tassetShape(0.185, 0.1, 0.072, { r: 0.012, point: 0.034, round: 0.02 }), {
      depth: 0.016, bevel: 0.005, bendY: 0.115, uvScale: 2.4,
    });
    orient(gorgetFront, [0, 1.625, 0.086], { rx: 0.22 });
    add('chest', 'steel', gorgetFront);
    const gorgetTrim = makePlate(tassetShape(0.196, 0.112, 0.026, { r: 0.008, point: 0.012, round: 0.01 }), {
      depth: 0.011, bevel: 0.0035, curveSegments: 6, bendY: 0.115, uvScale: 3.2,
    });
    orient(gorgetTrim, [0, 1.652, 0.095], { rx: 0.22 });
    add('chest', 'gold', gorgetTrim);
    // mail collar (aventail) between gorget and helm
    add('chest', 'mail', makeLoft([
      { y: 1.57, rx: 0.1, rz: 0.096, cz: -0.004, power: 2.3 },
      { y: 1.63, rx: 0.094, rz: 0.091, cz: -0.006, power: 2.3 },
      { y: 1.68, rx: 0.086, rz: 0.083, cz: -0.008, power: 2.3 },
    ], { segments: 18, uvScale: 4.6 }));

    // ── Cape clasps: leather strap over each shoulder + gold brooch ───────
    for (const side of [1, -1]) {
      add('chest', 'leather', makeTube([
        [side * 0.185, 1.495, 0.122], [side * 0.2, 1.55, 0.05], [side * 0.212, 1.555, -0.03], [side * 0.2, 1.5, -0.11], [side * 0.185, 1.47, -0.15],
      ], { radius: 0.013, radialSegments: 6, tubularSegments: 10, uvScale: 3.2 }));
      const brooch = makeTorus(0.027, 0.007, { radialSegments: 7, tubularSegments: 18, uvScale: 3.2 });
      orient(brooch, [side * 0.178, 1.505, 0.132], { rx: -0.5, ry: side * 0.25 });
      add('chest', 'gold', brooch);
      const bCore = makeRivet(0.0115, { uvScale: 3.2 });
      orient(bCore, [side * 0.174, 1.501, 0.131], { rx: -0.5 }, [1, 1, 0.55]);
      add('chest', 'gold', bCore);
      for (const [px, py, pz] of [[side * 0.198, 1.545, 0.06], [side * 0.208, 1.545, -0.02], [side * 0.2, 1.49, -0.11]]) {
        const rv = makeRivet(0.0065);
        rv.translate(px, py, pz);
        add('chest', 'gold', rv);
      }
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  //  ARMS
  // ═══════════════════════════════════════════════════════════════════════════
  const buildUpperArm = (side) => {
    const bone = side > 0 ? 'upperArmL' : 'upperArmR';
    const x = 0.238 * side;
    // rerebrace
    add(bone, 'steel', makeLoft([
      { y: 1.2, rx: 0.062, rz: 0.067, cx: x, cz: 0, power: 2.3 },
      { y: 1.26, rx: 0.068, rz: 0.073, cx: x, cz: 0, power: 2.3 },
      { y: 1.36, rx: 0.077, rz: 0.082, cx: x, cz: -0.003, power: 2.3 },
      { y: 1.43, rx: 0.074, rz: 0.078, cx: x, cz: 0, power: 2.3 },
    ], { segments: 16, uvScale: 2.3 }));
    // gold trim at the elbow side
    add(bone, 'gold', makeLoft([
      { y: 1.198, rx: 0.065, rz: 0.07, cx: x, cz: 0, power: 2.3 },
      { y: 1.216, rx: 0.064, rz: 0.069, cx: x, cz: 0, power: 2.3 },
    ], { segments: 16, uvScale: 3.2, caps: false }));
    // raised outer ridge on the rerebrace
    add(bone, 'steel', makeTube([
      [x + side * 0.056, 1.4, 0.0], [x + side * 0.07, 1.34, 0.0], [x + side * 0.06, 1.26, 0.0],
    ], { radius: 0.0085, radialSegments: 6, tubularSegments: 8, uvScale: 2.3 }));
    for (const dy of [0.058, -0.058]) rivet(bone, 'gold', x + side * 0.066, 1.335 + dy, 0.04, 0.0055);

    // ── Pauldron: domed cap, gold rim, layered lames, slim swept fin ───────
    const big = side < 0 ? 1.0 : 0.95;
    const dome = makeLathe([
      [0.0, 0.004], [0.065, 0.004], [0.12, 0.002], [0.133, 0.018], [0.135, 0.042],
      [0.128, 0.07], [0.114, 0.096], [0.093, 0.118], [0.068, 0.133], [0.036, 0.142], [0.0, 0.146],
    ], { segments: 24, uvScale: 2.3 });
    const domeXf = (g) => orient(g, [side * 0.245, 1.485, 0.005], { rz: -side * 0.55 }, [big, 1, 1.14 * big]);
    add(bone, 'steel', domeXf(dome));
    const rimT = makeTorus(0.135, 0.0075, { radialSegments: 7, tubularSegments: 26, uvScale: 3.2 });
    rimT.rotateX(Math.PI / 2);
    rimT.translate(0, 0.008, 0);
    add(bone, 'gold', domeXf(rimT));
    // swept crest fin (bigger on the sword arm)
    const fin = makePlate(tassetShape(side < 0 ? 0.072 : 0.056, side < 0 ? 0.024 : 0.02, side < 0 ? 0.155 : 0.115, { r: 0.007, point: 0.065 }), {
      depth: 0.009, bevel: 0.0025, curveSegments: 6, uvScale: 3.2,
    });
    orient(fin, [side * (side < 0 ? 0.314 : 0.305), side < 0 ? 1.645 : 1.63, -0.012], { ry: side * Math.PI / 2, rz: -side * 0.62, rx: 0.26 });
    add(bone, 'gold', fin);
    // dome rivets
    for (let i = 0; i < 6; i++) {
      const a = -1.5 + i * 0.6;
      const rv = makeRivet(0.006);
      const lx = Math.cos(a) * 0.126, lz = Math.sin(a) * 0.126 * 1.14;
      _e.set(0, 0, -side * 0.55, 'YXZ'); _q.setFromEuler(_e);
      _v.set(lx * big, 0.018, lz * big).applyQuaternion(_q);
      rv.translate(side * 0.245 + _v.x, 1.485 + _v.y, 0.005 + _v.z);
      add(bone, 'gold', rv);
    }
    // Layered spaulder lames hugging the upper arm (loft bands flared at the lower edge)
    for (let i = 0; i < 2; i++) {
      const yTop = 1.432 - i * 0.086;
      const yBot = yTop - 0.105;
      const cx = x + side * (0.012 + i * 0.014);
      const rxT = 0.096 - i * 0.008, rzT = 0.1 - i * 0.008;
      const rxB = rxT + 0.013, rzB = rzT + 0.013;
      add(bone, 'steel', makeLoft([
        { y: yTop, rx: rxT, rz: rzT, cx, cz: -0.004, power: 2.45 },
        { y: yTop - 0.045, rx: rxT + 0.006, rz: rzT + 0.006, cx: cx + side * 0.004, cz: -0.004, power: 2.45 },
        { y: yBot, rx: rxB, rz: rzB, cx: cx + side * 0.008, cz: -0.004, power: 2.45 },
      ], { segments: 16, uvScale: 2.3, caps: false }));
      // thin gold rim on the lower edge
      add(bone, 'gold', makeLoft([
        { y: yBot - 0.012, rx: rxB + 0.0035, rz: rzB + 0.0035, cx: cx + side * 0.008, cz: -0.004, power: 2.45 },
        { y: yBot + 0.004, rx: rxB + 0.001, rz: rzB + 0.001, cx: cx + side * 0.008, cz: -0.004, power: 2.45 },
      ], { segments: 16, uvScale: 3.2, caps: false }));
      for (const dz of [-0.062, 0.062]) rivet(bone, 'gold', cx + side * 0.012, yTop - 0.036, dz, 0.0055);
    }
  };

  const buildForeArm = (side) => {
    const bone = side > 0 ? 'foreArmL' : 'foreArmR';
    const x = 0.238 * side;
    // vambrace
    add(bone, 'steel', makeLoft([
      { y: 0.885, rx: 0.054, rz: 0.058, cx: x, power: 2.3 },
      { y: 0.95, rx: 0.05, rz: 0.054, cx: x, power: 2.3 },
      { y: 1.05, rx: 0.06, rz: 0.065, cx: x, power: 2.3 },
      { y: 1.13, rx: 0.066, rz: 0.071, cx: x, power: 2.3 },
      { y: 1.18, rx: 0.063, rz: 0.067, cx: x, power: 2.3 },
    ], { segments: 16, uvScale: 2.3 }));
    // gold wrist cuff
    add(bone, 'gold', makeLoft([
      { y: 0.88, rx: 0.058, rz: 0.062, cx: x, power: 2.3 },
      { y: 0.905, rx: 0.057, rz: 0.061, cx: x, power: 2.3 },
    ], { segments: 16, uvScale: 3.2, caps: false }));
    // outer vambrace plate
    const plate = makePlate(tassetShape(0.098, 0.08, 0.215, { r: 0.01, round: 0.028 }), {
      depth: 0.013, bevel: 0.004, bendY: 0.068, uvScale: 2.3,
    });
    orient(plate, [x + side * 0.04, 1.04, 0.0], { ry: side * 1.4, rz: side * 0.06 });
    add(bone, 'steel', plate);
    // gold ridge on the outer forearm
    add(bone, 'gold', makeTube([
      [x + side * 0.07, 1.13, 0.0], [x + side * 0.075, 1.05, 0.0], [x + side * 0.068, 0.955, 0.0],
    ], { radius: 0.0065, radialSegments: 6, tubularSegments: 8, uvScale: 3.2 }));
    // ── Couter (elbow cop) ────────────────────────────────────────────────
    const copRim = makePlate(shieldShape(0.162, 0.112, 0.172, { shoulder: 0.025 }), {
      depth: 0.018, bevel: 0.005, bendY: 0.08, bendX: 0.1, uvScale: 3.0,
    });
    orient(copRim, [x, 1.175, 0.066], { rx: -0.15 });
    add(bone, 'gold', copRim);
    const cop = makePlate(shieldShape(0.148, 0.098, 0.158, { shoulder: 0.025 }), {
      depth: 0.032, bevel: 0.008, bevelSegments: 2, bendY: 0.078, bendX: 0.1, uvScale: 2.3,
    });
    orient(cop, [x, 1.175, 0.076], { rx: -0.15 });
    add(bone, 'steel', cop);
    // elbow fan fin
    const fan = makePlate(tassetShape(0.072, 0.028, 0.135, { r: 0.008, point: 0.05 }), {
      depth: 0.011, bevel: 0.0035, uvScale: 2.3,
    });
    orient(fan, [x + side * 0.09, 1.162, -0.025], { ry: side * 1.2, rz: side * -0.5 });
    add(bone, 'steel', fan);
    for (const dz of [-0.04, 0.04]) rivet(bone, 'gold', x + side * 0.088, 1.05, dz * 0.7, 0.006);
  };

  // ── Gauntlets (hand-local: fist around grip axis = local Z at origin) ─────
  const buildGauntlet = () => {
    const geos = [];
    const fingers = [
      { z: -0.046, r: 0.0335, a1: 5.5, tr: 0.0105 },
      { z: -0.016, r: 0.0345, a1: 5.9, tr: 0.0115 },
      { z: 0.014, r: 0.0345, a1: 5.93, tr: 0.0115 },
      { z: 0.044, r: 0.033, a1: 5.66, tr: 0.0105 },
    ];
    for (const f of fingers) {
      const pts = [];
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = 2.42 + (f.a1 - 2.42) * (i / (n - 1));
        pts.push([Math.cos(a) * f.r, Math.sin(a) * f.r, f.z]);
      }
      geos.push(makeTube(pts, { radius: f.tr, radialSegments: 6, tubularSegments: 9, uvScale: 3.0 }));
    }
    // thumb wrapping the +Z side of the grip
    geos.push(makeTube([
      [0.044, 0.05, 0.04], [0.056, 0.018, 0.044], [0.04, -0.02, 0.046], [0.012, -0.036, 0.042],
    ], { radius: 0.012, radialSegments: 6, tubularSegments: 9, uvScale: 3.0 }));
    // back-of-hand / palm block (compact, slightly boxy)
    geos.push(makeLoft([
      { y: 0.096, rx: 0.03, rz: 0.038, cx: -0.02, cz: 0.0, power: 2.6 },
      { y: 0.06, rx: 0.034, rz: 0.05, cx: -0.027, cz: 0.0, power: 2.9 },
      { y: 0.016, rx: 0.035, rz: 0.056, cx: -0.031, cz: 0.0, power: 2.9 },
      { y: -0.024, rx: 0.031, rz: 0.052, cx: -0.03, cz: 0.0, power: 2.7 },
    ], { segments: 12, uvScale: 3.0 }));
    // knuckle bar
    geos.push(makeTube([
      [-0.06, 0.032, -0.055], [-0.073, 0.03, -0.018], [-0.075, 0.03, 0.018], [-0.062, 0.032, 0.055],
    ], { radius: 0.0085, radialSegments: 6, tubularSegments: 10, uvScale: 3.2 }));
    // wrist cuff ring
    geos.push(makeLoft([
      { y: 0.094, rx: 0.032, rz: 0.042, cx: -0.018, cz: 0.0, power: 2.6 },
      { y: 0.114, rx: 0.035, rz: 0.045, cx: -0.014, cz: 0.0, power: 2.6 },
    ], { segments: 12, uvScale: 3.2, caps: false }));

    for (const g of geos) {
      g.scale(0.86, 0.9, 0.86);
      add('handR', 'steel', g.clone(), { local: true });
      add('handL', 'steel', mirrorX(g), { local: true });
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  //  HEAD: crowned armet, visor, swept comb, plume, mail collar
  // ═══════════════════════════════════════════════════════════════════════════
  const buildHead = () => {
    // Skull / armet dome
    const skull = makeLathe([
      [0.0, 1.603], [0.083, 1.607], [0.098, 1.64], [0.108, 1.69], [0.111, 1.74],
      [0.108, 1.79], [0.098, 1.835], [0.078, 1.87], [0.052, 1.895], [0.024, 1.908], [0.0, 1.914],
    ], { segments: 26, uvScale: 2.3 });
    skull.scale(0.96, 1, 1.13);
    skull.translate(0, 0, -0.006);
    add('head', 'steel', skull);

    // Bascinet tail at the back of the neck
    const tail = makePlate(tassetShape(0.172, 0.124, 0.14, { r: 0.014, point: 0.035, round: 0.03 }), {
      depth: 0.018, bevel: 0.005, bendY: 0.112, uvScale: 2.3,
    });
    orient(tail, [0, 1.64, -0.118], { ry: Math.PI, rx: 0.12 });
    add('head', 'steel', tail);

    // ── Visor ──────────────────────────────────────────────────────────────
    // brow plate (above the eye slit) — spans y 1.752 .. 1.835
    const brow = makePlate(tassetShape(0.198, 0.19, 0.083, { r: 0.014, point: 0.0, round: 0.03 }), {
      depth: 0.022, bevel: 0.006, bevelSegments: 2, bendY: 0.12, bendX: 0.16, uvScale: 2.3,
    });
    orient(brow, [0, 1.794, 0.105]);
    add('head', 'steel', brow);
    // thin gold brow trim right above the slit
    const browRim = makePlate(tassetShape(0.168, 0.168, 0.007, { r: 0.002, round: 0.003 }), {
      depth: 0.009, bevel: 0.0025, curveSegments: 6, bendY: 0.12, uvScale: 3.2,
    });
    orient(browRim, [0, 1.755, 0.118]);
    add('head', 'gold', browRim);

    // lower face / bevor — spans y 1.60 .. 1.74
    const face = makePlate(tassetShape(0.186, 0.112, 0.142, { r: 0.016, point: 0.055, round: 0.026 }), {
      depth: 0.022, bevel: 0.006, bevelSegments: 2, bendY: 0.118, bendX: 0.2, uvScale: 2.3,
    });
    orient(face, [0, 1.671, 0.102]);
    add('head', 'steel', face);

    // dark eye slit recess + ember eyes
    const slit = makePlate(rectShape(0.15, 0.044, 0.012), { depth: 0.01, bevel: 0, curveSegments: 3, bendY: 0.12, uvScale: 2.5 });
    orient(slit, [0, 1.747, 0.107]);
    add('head', 'dark', slit);
    for (const sx of [-1, 1]) {
      const eye = makePlate(rectShape(0.034, 0.0075, 0.002), { depth: 0.003, bevel: 0, curveSegments: 2, uvScale: 2.5 });
      orient(eye, [sx * 0.045, 1.747, 0.123], { ry: sx * -0.15 });
      add('head', 'eyeGlow', eye);
    }
    // slim gold nasal bar dividing the visor
    add('head', 'gold', makeTube([
      [0, 1.862, 0.115], [0, 1.835, 0.152], [0, 1.79, 0.176], [0, 1.747, 0.182], [0, 1.69, 0.17], [0, 1.635, 0.138], [0, 1.606, 0.112],
    ], { radius: 0.0068, radialSegments: 6, tubularSegments: 14, uvScale: 3.2 }));

    // breath slits on the right cheek
    for (let i = 0; i < 3; i++) {
      const a = 0.52 + i * 0.17;
      const bx = Math.sin(a) * 0.118, bz = Math.cos(a) * 0.118 + 0.002;
      const slot = makePlate(rectShape(0.006, 0.04, 0.003), { depth: 0.005, bevel: 0, curveSegments: 2, uvScale: 2.5 });
      orient(slot, [bx, 1.686, bz], { ry: a });
      add('head', 'dark', slot);
    }

    // Cheek / jaw plates
    for (const side of [1, -1]) {
      const cheek = makePlate(tassetShape(0.108, 0.066, 0.15, { r: 0.012, point: 0.034, round: 0.024 }), {
        depth: 0.017, bevel: 0.005, bendY: 0.096, uvScale: 2.3,
      });
      orient(cheek, [side * 0.106, 1.675, 0.024], { ry: side * 1.22, rz: side * 0.08 });
      add('head', 'steel', cheek);
      rivet('head', 'gold', side * 0.118, 1.718, 0.046, 0.006);
    }

    // ── Crown circlet + slender coronet points ────────────────────────────
    add('head', 'gold', makeLoft([
      { y: 1.828, rx: 0.096, rz: 0.111, cz: -0.008, power: 2.45 },
      { y: 1.842, rx: 0.1, rz: 0.116, cz: -0.008, power: 2.45 },
      { y: 1.858, rx: 0.096, rz: 0.111, cz: -0.008, power: 2.45 },
    ], { segments: 24, uvScale: 3.2 }));
    const crownAngles = [-1.38, -0.68, 0.0, 0.68, 1.38];
    for (const a of crownAngles) {
      const h = Math.abs(a) < 0.3 ? 0.098 : Math.abs(a) < 1.0 ? 0.084 : 0.064;
      const sp = makePlate(tassetShape(0.028, 0.012, h, { r: 0.004, point: 0.05 }), {
        depth: 0.008, bevel: 0.0022, curveSegments: 6, uvScale: 3.2,
      });
      const px = Math.sin(a) * 0.098, pz = Math.cos(a) * 0.113 - 0.008;
      orient(sp, [px, 1.852 + h * 0.46, pz], { ry: a, rx: 0.18 }, null, 'YXZ');
      add('head', 'gold', sp);
    }
    for (const a of [-1.05, -0.35, 0.35, 1.05, 2.2, -2.2]) {
      rivet('head', 'gold', Math.sin(a) * 0.101, 1.842, Math.cos(a) * 0.117 - 0.008, 0.0055);
    }

    // ── Swept comb / crest: dark steel fin with a gold ridge ───────────────
    {
      const prof = (pts) => {
        const s = new THREE.Shape();
        pts.forEach(([z, y], i) => { if (i === 0) s.moveTo(-z, y); else s.lineTo(-z, y); });
        s.closePath();
        return s;
      };
      const finShape = prof([
        [0.045, 1.875], [0.03, 1.915], [0.0, 1.945], [-0.045, 1.958], [-0.09, 1.945],
        [-0.126, 1.91], [-0.154, 1.856], [-0.17, 1.795], [-0.176, 1.73],
        [-0.146, 1.72], [-0.13, 1.78], [-0.104, 1.835], [-0.07, 1.874], [-0.028, 1.893],
        [0.014, 1.893], [0.036, 1.87],
      ]);
      let fin = makeExtrude(finShape, { depth: 0.012, bevel: 0.0026, bevelSegments: 1, curveSegments: 6, uvScale: 2.3 });
      fin.rotateY(Math.PI / 2);
      add('head', 'steel', fin);
      // gold ridge along the crest
      add('head', 'gold', makeTube([
        [0, 1.878, 0.042], [0, 1.918, 0.028], [0, 1.948, 0.0], [0, 1.96, -0.045], [0, 1.947, -0.09],
        [0, 1.912, -0.126], [0, 1.858, -0.154], [0, 1.797, -0.17], [0, 1.732, -0.176],
      ], { radius: 0.0062, radialSegments: 6, tubularSegments: 18, uvScale: 3.2 }));
      for (const [zz, yy] of [[0.035, 1.9], [-0.03, 1.94], [-0.09, 1.915], [-0.14, 1.845]]) {
        rivet('head', 'gold', 0.009, yy, zz, 0.005);
        rivet('head', 'gold', -0.009, yy, zz, 0.005);
      }
    }

    // Plume socket (gold) at the top-back of the crown
    add('head', 'gold', makeLoft([
      { y: 1.892, rx: 0.03, rz: 0.026, cz: -0.092, power: 2.4 },
      { y: 1.922, rx: 0.036, rz: 0.03, cz: -0.1, power: 2.4 },
      { y: 1.944, rx: 0.026, rz: 0.022, cz: -0.104, power: 2.4 },
    ], { segments: 12, uvScale: 3.2 }));

    // ── Plume: oxblood horsehair crest streaming back from the socket ─────
    {
      const plumeGeos = [];
      const base = [0, 1.938, -0.09];
      const ribbon = (pts, w0, wMid, wTip, twist = 0, sway = 0) => {
        const rows = [];
        const n = pts.length;
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1);
          const w = t < 0.4 ? lerpN(w0, wMid, t / 0.4) : lerpN(wMid, wTip, (t - 0.4) / 0.6);
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
          let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
          const tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl; ty /= tl; tz /= tl;
          let sx = 1, sy = 0, sz = 0;
          const d = sx * tx + sy * ty + sz * tz;
          sx -= tx * d; sy -= ty * d; sz -= tz * d;
          let sl = Math.hypot(sx, sy, sz);
          if (sl < 1e-4) { sx = 0; sy = 1; sz = 0; sl = 1; }
          sx /= sl; sy /= sl; sz /= sl;
          const ang = twist * t;
          const cx = ty * sz - tz * sy, cy = tz * sx - tx * sz, cz = tx * sy - ty * sx;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          sx = sx * ca + cx * sa; sy = sy * ca + cy * sa; sz = sz * ca + cz * sa;
          rows.push({ p: [pts[i][0] + sway * t, pts[i][1], pts[i][2]], side: [sx, sy, sz], width: w });
        }
        return makeRibbon(rows);
      };
      // [dz back, dy up]
      const paths = [
        { d: [[0, 0], [0.03, 0.045], [0.085, 0.06], [0.17, 0.05], [0.27, 0.005], [0.37, -0.07], [0.46, -0.16], [0.54, -0.27]], w: [0.045, 0.078, 0.012], tw: 0.25, ph: 0 },
        { d: [[0, -0.008], [0.02, 0.035], [0.07, 0.05], [0.15, 0.04], [0.24, -0.005], [0.34, -0.085], [0.43, -0.18], [0.5, -0.3]], w: [0.04, 0.07, 0.01], tw: -0.35, ph: 0.03 },
        { d: [[0, 0.005], [0.035, 0.04], [0.09, 0.052], [0.18, 0.04], [0.285, -0.015], [0.385, -0.095], [0.47, -0.19], [0.545, -0.3]], w: [0.04, 0.07, 0.01], tw: 0.4, ph: -0.03 },
        { d: [[0, -0.01], [0.015, 0.03], [0.06, 0.045], [0.13, 0.03], [0.22, -0.02], [0.32, -0.1], [0.41, -0.2], [0.48, -0.32]], w: [0.04, 0.068, 0.01], tw: -0.2, ph: 0.016 },
        { d: [[0, 0], [0.025, 0.038], [0.075, 0.05], [0.16, 0.035], [0.255, -0.02], [0.35, -0.1], [0.43, -0.19], [0.5, -0.29]], w: [0.038, 0.065, 0.01], tw: 0.55, ph: -0.018 },
        { d: [[0, 0.01], [0.045, 0.04], [0.1, 0.048], [0.19, 0.03], [0.29, -0.03], [0.38, -0.11], [0.46, -0.21], [0.52, -0.32]], w: [0.036, 0.062, 0.009], tw: -0.45, ph: 0.026 },
        { d: [[0, -0.015], [0.02, 0.028], [0.065, 0.042], [0.14, 0.028], [0.23, -0.03], [0.32, -0.115], [0.4, -0.215], [0.46, -0.33]], w: [0.036, 0.062, 0.009], tw: 0.35, ph: -0.026 },
      ];
      for (const pth of paths) {
        const pts = pth.d.map(([dz, dy]) => [pth.ph + base[0], base[1] + dy, base[2] - dz]);
        plumeGeos.push(ribbon(pts, pth.w[0], pth.w[1], pth.w[2], pth.tw, pth.ph * 2));
      }
      // short side tufts at the socket for volume
      plumeGeos.push(ribbon([
        [0.04, 1.93, -0.09], [0.078, 1.975, -0.13], [0.1, 1.972, -0.19], [0.098, 1.9, -0.25], [0.075, 1.79, -0.29],
      ], 0.032, 0.058, 0.01, 0.9, 0));
      plumeGeos.push(ribbon([
        [-0.04, 1.93, -0.09], [-0.078, 1.975, -0.13], [-0.1, 1.965, -0.19], [-0.098, 1.892, -0.25], [-0.075, 1.78, -0.29],
      ], 0.032, 0.058, 0.01, -0.9, 0));
      const merged = mergeGeos(plumeGeos);
      merged.translate(-BONE_REST.plumeMount[0], -BONE_REST.plumeMount[1], -BONE_REST.plumeMount[2]);
      tris += merged.attributes.position.count / 3;
      buckets.set('plumeMount|plume', [merged]);
    }
  };
  const lerpN = (a, b, t) => a + (b - a) * t;

  // ═══════════════════════════════════════════════════════════════════════════
  //  GREATSWORD (weapon-local: +Y = blade, origin = grip centre)
  // ═══════════════════════════════════════════════════════════════════════════
  const buildSword = () => {
    // Grip (ribbed leather)
    {
      const secs = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const y = -0.132 + t * 0.262;
        const rib = 0.0022 * Math.cos(t * Math.PI * 12);
        secs.push({ y, rx: 0.0172 + rib, rz: 0.0192 + rib, power: 2.2 });
      }
      add('weapon', 'leather', makeLoft(secs, { segments: 12, uvScale: 3.6 }), { local: true });
    }
    // Pommel: gold collar, urn, crown claws, ember boss
    {
      add('weapon', 'gold', makeLoft([
        { y: -0.125, rx: 0.025, rz: 0.027, power: 2.4 },
        { y: -0.148, rx: 0.028, rz: 0.03, power: 2.4 },
        { y: -0.162, rx: 0.024, rz: 0.026, power: 2.4 },
      ], { segments: 14, uvScale: 3.2 }), { local: true });
      add('weapon', 'gold', makeLathe([
        [0.0, -0.235], [0.011, -0.231], [0.022, -0.218], [0.033, -0.2], [0.038, -0.184],
        [0.031, -0.17], [0.024, -0.16], [0.022, -0.15], [0.0, -0.148],
      ], { segments: 16, uvScale: 3.2 }), { local: true });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const claw = makePlate(tassetShape(0.014, 0.007, 0.042, { r: 0.002, point: 0.014 }), {
          depth: 0.007, bevel: 0.002, curveSegments: 4, uvScale: 3.2,
        });
        orient(claw, [Math.cos(a) * 0.032, -0.195, Math.sin(a) * 0.032], { ry: -a + Math.PI / 2, rx: 0.25 });
        add('weapon', 'gold', claw, { local: true });
      }
      // pommel boss
      for (const sz of [1, -1]) {
        const gem = makeRivet(0.013, { uvScale: 3.2 });
        orient(gem, [0, -0.206, sz * 0.03], {}, [1, 1.15, 0.7]);
        add('weapon', 'gold', gem, { local: true });
      }
    }
    // Crossguard: central block, slim curved quillons, swept spikes, langet
    {
      const block = makePlate(tassetShape(0.07, 0.058, 0.056, { r: 0.012, round: 0.014 }), {
        depth: 0.05, bevel: 0.009, bevelSegments: 2, bendY: 0.16, uvScale: 3.2,
      });
      orient(block, [0, 0.15, 0]);
      add('weapon', 'gold', block, { local: true });
      for (const side of [1, -1]) {
        const pts = [
          [side * 0.02, 0.152, 0], [side * 0.085, 0.15, 0.005], [side * 0.15, 0.152, 0.004],
          [side * 0.205, 0.163, 0.0], [side * 0.238, 0.188, 0.0], [side * 0.252, 0.22, 0.0],
        ];
        add('weapon', 'gold', makeTube(pts, { radius: 0.0115, radialSegments: 8, tubularSegments: 16, uvScale: 3.2 }), { local: true });
        const knob = makeRivet(0.016, { uvScale: 3.2 });
        orient(knob, [side * 0.256, 0.226, 0], {}, [1, 1.25, 1]);
        add('weapon', 'gold', knob, { local: true });
        // secondary guard spike
        const sp = makePlate(tassetShape(0.026, 0.011, 0.075, { r: 0.004, point: 0.028 }), {
          depth: 0.01, bevel: 0.003, curveSegments: 5, uvScale: 3.2,
        });
        orient(sp, [side * 0.105, 0.118, 0], { rz: side * 0.42 + (side > 0 ? Math.PI : 0) });
        add('weapon', 'gold', sp, { local: true });
      }
      const langet = makePlate(tassetShape(0.08, 0.056, 0.12, { r: 0.01, point: 0.042, round: 0.02 }), {
        depth: 0.032, bevel: 0.007, bevelSegments: 2, uvScale: 3.2,
      });
      orient(langet, [0, 0.24, 0]);
      add('weapon', 'gold', langet, { local: true });
      // small gold bosses on both faces of the guard
      for (const sz of [1, -1]) {
        const gem = makeRivet(0.0125, { uvScale: 3.2 });
        orient(gem, [0, 0.152, sz * 0.029], {}, [1.1, 1.1, 0.6]);
        add('weapon', 'gold', gem, { local: true });
      }
      for (const y of [0.278, 0.302]) {
        const band = makePlate(rectShape(0.048, 0.012, 0.004), { depth: 0.036, bevel: 0.0025, curveSegments: 4, uvScale: 3.2 });
        orient(band, [0, y, 0]);
        add('weapon', 'gold', band, { local: true });
      }
    }

    // Blade: lofted diamond cross-section with fuller, custom UVs
    {
      const y0 = SWORD.bladeBase, y1 = SWORD.bladeTip;
      const stations = [
        { y: y0, w: 0.108, t: 0.026 },
        { y: 0.27, w: 0.104, t: 0.025 },
        { y: 0.42, w: 0.099, t: 0.023 },
        { y: 0.6, w: 0.093, t: 0.021 },
        { y: 0.82, w: 0.087, t: 0.019 },
        { y: 1.02, w: 0.081, t: 0.017 },
        { y: 1.2, w: 0.074, t: 0.0155 },
        { y: 1.34, w: 0.066, t: 0.014 },
        { y: 1.46, w: 0.056, t: 0.012 },
        { y: 1.55, w: 0.043, t: 0.010 },
        { y: 1.62, w: 0.028, t: 0.0075 },
        { y: 1.66, w: 0.014, t: 0.0045 },
        { y: y1, w: 0.0015, t: 0.0012 },
      ];
      const prof = [
        [1.0, 0.0, 1.0], [0.62, 0.78, 1.0], [0.34, 1.0, 1.0], [0.0, 0.52, 1.0],
        [-0.34, 1.0, 1.0], [-0.62, 0.78, 1.0], [-1.0, 0.0, 1.0],
        [-0.62, -0.78, 1.0], [-0.34, -1.0, 1.0], [0.0, -0.52, 1.0],
        [0.34, -1.0, 1.0], [0.62, -0.78, 1.0],
      ];
      const ring = (st) => {
        const hw = st.w * 0.5, ht = st.t * 0.5;
        const out = [];
        for (const [xf, zf] of prof) {
          const x = xf * hw, z = zf * ht;
          out.push([x, st.y, z]);
        }
        return out;
      };
      const rings = stations.map(ring);
      const nProf = prof.length;
      const positions = [], uvs = [], indices = [];
      for (let s = 0; s < stations.length; s++) {
        const st = stations[s];
        const v = (st.y - y0) / (y1 - y0);
        for (let k = 0; k < nProf; k++) {
          const [x, y, z] = rings[s][k];
          positions.push(x, y, z);
          uvs.push(0.5 + 0.5 * (x / (st.w * 0.5)), v);
        }
      }
      for (let s = 0; s < stations.length - 1; s++) {
        for (let k = 0; k < nProf; k++) {
          const k2 = (k + 1) % nProf;
          const a = s * nProf + k, b = s * nProf + k2, c = (s + 1) * nProf + k2, d = (s + 1) * nProf + k;
          indices.push(a, b, c, a, c, d);
        }
      }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      bg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      bg.setIndex(indices);
      bg.computeVertexNormals();
      const nb = bg.toNonIndexed();
      const bladeMesh = new THREE.Mesh(nb, materials.blade);
      bladeMesh.name = 'KnightBlade';
      bladeMesh.castShadow = true;
      bladeMesh.receiveShadow = true;
      bladeMesh.frustumCulled = false;
      rig.weapon.add(bladeMesh);
      tris += nb.attributes.position.count / 3;
      extras.push(bladeMesh);
    }
  };

  // ── Build all parts ───────────────────────────────────────────────────────
  buildFoot(1); buildFoot(-1);
  buildShin(1); buildShin(-1);
  buildThigh(1); buildThigh(-1);
  buildHips();
  buildChest();
  buildUpperArm(1); buildUpperArm(-1);
  buildForeArm(1); buildForeArm(-1);
  buildGauntlet();
  buildHead();
  buildSword();

  // ── Finalise: merge buckets into meshes ──────────────────────────────────
  const meshes = [];
  const bucketStats = {};
  let drawCalls = 0;
  for (const [key, geos] of buckets) {
    const [bone, mat] = key.split('|');
    const geo = mergeGeos(geos);
    geo.computeBoundingSphere();
    const matObj = materials[mat];
    if (!matObj) { console.warn('[knight] missing material', mat); continue; }
    const mesh = new THREE.Mesh(geo, matObj);
    mesh.name = `knight:${bone}:${mat}`;
    // large silhouettes cast shadows; small trims do not (saves shadow draw calls)
    mesh.castShadow = mat === 'steel' || mat === 'plume';
    mesh.receiveShadow = mat !== 'eyeGlow';
    mesh.frustumCulled = false;
    let parent;
    if (bone === 'weapon') parent = rig.weapon;
    else if (bone === 'plumeMount') parent = rig.plumeMount;
    else parent = rig[bone];
    if (!parent) { console.warn('[knight] missing bone', bone); continue; }
    parent.add(mesh);
    meshes.push(mesh);
    drawCalls++;
    bucketStats[key] = Math.round(geo.attributes.position.count / 3);
  }

  return { meshes, extras, tris: Math.round(tris), drawCalls, buckets, bucketStats };
}
