// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — The Drowned Warden (boss)
//  A ~3.2 m spectral knight in ornate corroded gold & verdigris plate, tattered
//  teal-and-oxblood cloak, crowned/antlered helm, an eclipse core burning in its
//  chest and a colossal eclipse halberd-greatsword. Its own blade is aimed
//  kinematically for big readable swings.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/utils.js';
import {
  makePose, applyPartial, addPartial, copyPose, blendPose, makeClip, sampleClip,
  WEAPON_OFF, POSE_SIZE,
  createSkeleton, SkinnedBuilder, RigAnimator, makeFalloffWeights,
  tube, lathe, clothPanel, extrude, bladeGeometry, chainGeometry, rivetsGeometry, mergeRaw,
} from './rigkit.js';
import {
  getSurfaces, patchCharacterMaterial, makeCharacterUniforms, getGlowTexture, getHaloTexture,
} from './materials.js';

const WARDEN_BONES = [
  { name: 'hips', parent: null, pos: [0, 1.62, 0] },
  { name: 'spine', parent: 'hips', pos: [0, 0.24, 0.01] },
  { name: 'chest', parent: 'spine', pos: [0, 0.36, 0.01] },
  { name: 'neck', parent: 'chest', pos: [0, 0.42, 0.02] },
  { name: 'head', parent: 'neck', pos: [0, 0.16, 0.03] },
  { name: 'clavL', parent: 'chest', pos: [0.13, 0.34, 0.0] },
  { name: 'armL', parent: 'clavL', pos: [0.3, 0.02, 0.0] },
  { name: 'foreL', parent: 'armL', pos: [0, -0.58, 0.0] },
  { name: 'handL', parent: 'foreL', pos: [0, -0.54, 0.02] },
  { name: 'clavR', parent: 'chest', pos: [-0.13, 0.34, 0.0] },
  { name: 'armR', parent: 'clavR', pos: [-0.3, 0.02, 0.0] },
  { name: 'foreR', parent: 'armR', pos: [0, -0.58, 0.0] },
  { name: 'handR', parent: 'foreR', pos: [0, -0.54, 0.02] },
  { name: 'weapon', parent: 'handR', pos: [0, -0.1, 0.08] },
  { name: 'thighL', parent: 'hips', pos: [0.22, -0.04, 0] },
  { name: 'shinL', parent: 'thighL', pos: [0, -0.74, 0.02] },
  { name: 'footL', parent: 'shinL', pos: [0, -0.74, -0.01] },
  { name: 'thighR', parent: 'hips', pos: [-0.22, -0.04, 0] },
  { name: 'shinR', parent: 'thighR', pos: [0, -0.74, 0.02] },
  { name: 'footR', parent: 'shinR', pos: [0, -0.74, -0.01] },
  { name: 'cloak1', parent: 'chest', pos: [0, 0.26, -0.24] },
  { name: 'cloak2', parent: 'cloak1', pos: [0, -0.5, -0.04] },
  { name: 'cloak3', parent: 'cloak2', pos: [0, -0.5, -0.03] },
  { name: 'cloak4', parent: 'cloak3', pos: [0, -0.5, -0.02] },
  { name: 'cloak5', parent: 'cloak4', pos: [0, -0.48, -0.01] },
  { name: 'skirtL', parent: 'hips', pos: [0.28, -0.04, 0.04] },
  { name: 'skirtR', parent: 'hips', pos: [-0.28, -0.04, 0.04] },
  { name: 'skirtF', parent: 'hips', pos: [0.06, -0.04, 0.24] },
  { name: 'skirtB', parent: 'hips', pos: [-0.06, -0.04, -0.22] },
];

const GRIP = [-0.43, 1.36, 0.12];
const HEM = (x, y, z) => {
  const f = smoothstep(1.0, 0.12, y);
  return [1 - 0.36 * f, 1 - 0.34 * f, 1 - 0.32 * f];
};
const GOLD = [1.04, 1.02, 1.0];
const GOLD_DARK = [0.68, 0.65, 0.6];
const GOLD_BRIGHT = [1.16, 1.1, 0.98];
const TEAL = [0.88, 0.98, 1.0];
const TEAL_DARK = [0.56, 0.64, 0.66];
const OX = [1.8, 0.56, 0.5];
const OX_DARK = [1.35, 0.46, 0.42];
const ANTLER = [0.86, 0.74, 0.48];

function createWardenMaterials(shared) {
  const S = getSurfaces();
  const mk = (surf, o = {}, p = {}) => patchCharacterMaterial(new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 1, metalness: 1,
    map: surf.map, normalMap: surf.normalMap, roughnessMap: surf.roughMap, metalnessMap: surf.roughMap,
    normalScale: new THREE.Vector2(1.3, 1.3), envMapIntensity: 1.45,
    side: THREE.DoubleSide, dithering: true, ...o,
  }), shared, p);
  return {
    armor: mk(S.gold, {}, { edgeColor: [2.3, 1.25, 0.45], rageColor: [0.3, 0.95, 0.85], rageMul: 0.55, rimColor: [1.6, 0.8, 0.28] }),
    cloth: mk(S.cloak, { envMapIntensity: 0.82, normalScale: new THREE.Vector2(1.1, 1.1) },
      { edgeColor: [2.2, 1.15, 0.38], rageColor: [0.24, 0.9, 0.82], rageMul: 0.62, rimColor: [1.1, 0.55, 0.2] }),
    bone: mk(S.bone, { envMapIntensity: 1.0 }, { edgeColor: [2.0, 0.95, 0.35], rageColor: [0.3, 0.95, 0.85], rageMul: 0.45, rimColor: [1.2, 0.6, 0.22] }),
    weapon: mk(S.goldSteel, { envMapIntensity: 1.65, normalScale: new THREE.Vector2(1.2, 1.2) },
      { edgeColor: [2.5, 1.45, 0.5], rageColor: [0.35, 1.0, 0.9], rageMul: 0.9, rimColor: [1.9, 0.95, 0.35] }),
    glow: patchCharacterMaterial(new THREE.MeshStandardMaterial({
      color: 0x0a0806, emissive: new THREE.Color(0xffd48a), emissiveIntensity: 3.6,
      roughness: 0.5, metalness: 0, vertexColors: true, side: THREE.DoubleSide,
    }), shared, { edgeColor: [2.4, 1.3, 0.5] }),
  };
}

// ── Geometry ─────────────────────────────────────────────────────────────────
function buildWarden(b) {
  const add = (mat, bone, geo, transform, extra) => b.add(geo, mat, bone, { transform, ...extra });

  // ══ TORSO ════════════════════════════════════════════════════════════════
  add('cloth', 'chest', lathe([[0.25, 1.68], [0.29, 1.82], [0.33, 2.02], [0.36, 2.22], [0.34, 2.44], [0.24, 2.58], [0.13, 2.66]], { segments: 18, sx: 1.2, sz: 0.82, uvScale: [2.4, 2.0], displace: (x, y, z) => [x + Math.sin(y * 11 + x * 8) * 0.01, y, z + Math.sin(y * 8 + 1.2) * 0.008] }), null, { tint: TEAL_DARK });
  // massive cuirass
  add('armor', 'chest', lathe([[0.275, 1.74], [0.32, 1.82], [0.35, 1.96], [0.375, 2.14], [0.385, 2.3], [0.365, 2.44], [0.295, 2.56], [0.2, 2.64]], { segments: 22, sx: 1.25, sz: 0.9, uvScale: [3, 2], displace: (x, y, z) => { const d = Math.sin(y * 13 + x * 10) * 0.008 + Math.sin(x * 17 - y * 6) * 0.006; return [x + x * d * 4, y, z + z * d * 4]; } }), null, { tint: GOLD });
  // abdominal lames
  for (const [y0, y1, y2, y3, r] of [[1.745, 1.77, 1.83, 1.86, 0.318], [1.865, 1.89, 1.95, 1.98, 0.338], [1.99, 2.015, 2.08, 2.11, 0.358]]) {
    add('armor', 'chest', lathe([[r - 0.035, y0], [r, y1], [r, y2], [r - 0.04, y3]], { segments: 22, sx: 1.23, sz: 0.94, uvScale: [2.6, 0.6] }), null, { tint: y0 > 1.9 ? GOLD_BRIGHT : GOLD_DARK });
  }
  // upper pectoral band
  add('armor', 'chest', lathe([[0.36, 2.18], [0.395, 2.24], [0.4, 2.4], [0.375, 2.5]], { segments: 22, sx: 1.25, sz: 0.93, uvScale: [2.6, 0.8] }), null, { tint: GOLD_BRIGHT });
  // keel ridge
  add('armor', 'chest', tube([[0, 1.74, 0.31], [0, 1.92, 0.385], [0, 2.1, 0.43], [0, 2.2, 0.44]], [0.03, 0.048, 0.052, 0.04], { radial: 6, segments: 10 }), null, { tint: GOLD_BRIGHT });
  // chest core bezel + sunburst rays
  add('armor', 'chest', new THREE.TorusGeometry(0.185, 0.045, 8, 26), { pos: [0, 2.325, 0.385], rot: [-0.1, 0, 0] }, { tint: GOLD_BRIGHT });
  add('armor', 'chest', new THREE.TorusGeometry(0.25, 0.02, 6, 28), { pos: [0, 2.325, 0.37], rot: [-0.1, 0, 0] }, { tint: GOLD_DARK });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.26;
    if (Math.cos(a) < -0.82) continue; // gap at the bottom for the keel
    const c = Math.cos(a), s = Math.sin(a);
    add('armor', 'chest', tube([
      [s * 0.25, 2.325 + c * 0.25, 0.365], [s * 0.34, 2.325 + c * 0.34, 0.345], [s * 0.43, 2.325 + c * 0.43, 0.3],
    ], [0.024, 0.018, 0.005], { radial: 5, segments: 5 }), null, { tint: i % 2 ? GOLD_BRIGHT : GOLD });
  }
  // high flared back collar
  add('armor', 'chest', lathe([[0.3, 2.52], [0.34, 2.66], [0.37, 2.82], [0.35, 2.95]], { segments: 14, sx: 1.12, sz: 0.94, thetaStart: 1.9, thetaLength: 2.5, uvScale: [2, 0.8] }), null, { tint: GOLD });
  add('armor', 'chest', tube([[Math.sin(1.9) * 0.35 * 1.12, 2.95, Math.cos(1.9) * 0.35 * 0.94], [Math.sin(2.6) * 0.36 * 1.12, 2.96, Math.cos(2.6) * 0.36 * 0.94], [Math.sin(3.2) * 0.36 * 1.12, 2.97, Math.cos(3.2) * 0.36 * 0.94], [Math.sin(3.8) * 0.36 * 1.12, 2.96, Math.cos(3.8) * 0.36 * 0.94], [Math.sin(4.4) * 0.35 * 1.12, 2.95, Math.cos(4.4) * 0.35 * 0.94]], [0.02, 0.026, 0.028, 0.026, 0.02], { radial: 6, segments: 12 }), null, { tint: GOLD_BRIGHT });
  // gorget
  add('armor', 'chest', lathe([[0.17, 2.58], [0.23, 2.62], [0.25, 2.7], [0.21, 2.77]], { segments: 16, sx: 1.05, sz: 0.95, uvScale: [1.6, 0.5] }), null, { tint: GOLD_BRIGHT });
  // shoulder straps / rivets
  add('armor', 'chest', rivetsGeometry([[-0.34, 2.5, 0.22], [0.34, 2.5, 0.22], [-0.4, 2.3, 0.16], [0.4, 2.3, 0.16], [-0.33, 2.02, 0.22], [0.33, 2.02, 0.22]], 0.026), null, { tint: GOLD_BRIGHT });

  // reliquary chain across the torso
  add('armor', 'chest', chainGeometry([[0.38, 2.54, 0.16], [0.32, 2.14, 0.36], [0.14, 1.88, 0.41], [-0.14, 1.86, 0.4], [-0.34, 2.02, 0.3], [-0.42, 2.32, 0.16]], { linkR: 0.042, tubeR: 0.011, spacing: 0.072 }), null, { tint: GOLD_BRIGHT });
  // hanging censer at the hip
  add('armor', 'chest', chainGeometry([[-0.36, 2.02, 0.26], [-0.41, 1.86, 0.3], [-0.44, 1.7, 0.28]], { linkR: 0.03, tubeR: 0.009, spacing: 0.056 }), null, { tint: GOLD_DARK });
  add('armor', 'chest', lathe([[0.03, 1.62], [0.07, 1.56], [0.075, 1.48], [0.05, 1.42], [0.015, 1.4]], { segments: 8, sx: 1, sz: 1 }), { pos: [-0.44, 0, 0.28] }, { tint: GOLD_BRIGHT });
  add('glow', 'chest', new THREE.SphereGeometry(0.032, 8, 6), { pos: [-0.44, 1.53, 0.28] }, { tint: [1, 0.85, 0.6] });

  // belt + eclipse buckle
  add('cloth', 'hips', lathe([[0.285, 1.635], [0.325, 1.67], [0.325, 1.75], [0.29, 1.79]], { segments: 20, sx: 1.23, sz: 0.94, uvScale: [2.4, 0.6] }), null, { tint: OX_DARK });
  add('armor', 'hips', lathe([[0.32, 1.65], [0.35, 1.68], [0.35, 1.73], [0.32, 1.76]], { segments: 20, sx: 1.23, sz: 0.96, uvScale: [2.4, 0.4] }), null, { tint: GOLD });
  add('armor', 'hips', new THREE.TorusGeometry(0.1, 0.028, 8, 20), { pos: [0, 1.705, 0.33], rot: [-0.06, 0, 0] }, { tint: GOLD_BRIGHT });
  add('glow', 'hips', new THREE.SphereGeometry(0.038, 10, 8), { pos: [0, 1.705, 0.335] }, { tint: [1, 0.85, 0.62] });
  add('armor', 'hips', rivetsGeometry([[-0.26, 1.7, 0.26], [0.26, 1.7, 0.26], [-0.36, 1.7, 0.12], [0.36, 1.7, 0.12]], 0.026), null, { tint: GOLD_BRIGHT });

  // ══ SHOULDER MANTLE & COWL ═══════════════════════════════════════════════
  add('cloth', 'chest', clothPanel({ width: 0.78, length: 0.62, segW: 10, segL: 8, taper: 1.1, flare: 0.2, foldAmp: 0.04, foldFreq: 2.2, billow: 0.03, tatter: 0.46, seed: 104, uvScale: [1.8, 1.2] }), { pos: [0, 2.67, -0.06], rot: [0.38, Math.PI, 0] }, { tint: TEAL_DARK, colorFn: HEM });
  add('cloth', 'chest', clothPanel({ width: 0.42, length: 0.58, segW: 8, segL: 7, taper: 0.95, foldAmp: 0.035, foldFreq: 2.0, billow: 0.03, tatter: 0.46, seed: 105, uvScale: [1.2, 1.1] }), { pos: [0.38, 2.66, 0.02], rot: [0.12, 0.18, 0.55] }, { tint: TEAL_DARK, colorFn: HEM });
  add('cloth', 'chest', clothPanel({ width: 0.42, length: 0.58, segW: 8, segL: 7, taper: 0.95, foldAmp: 0.035, foldFreq: 2.0, billow: 0.03, tatter: 0.46, seed: 106, uvScale: [1.2, 1.1] }), { pos: [-0.38, 2.66, 0.02], rot: [0.12, -0.18, -0.55] }, { tint: OX_DARK, colorFn: HEM });
  add('cloth', 'chest', clothPanel({ width: 0.15, length: 0.62, segW: 4, segL: 9, taper: 0.8, tatter: 0.5, foldAmp: 0.03, foldFreq: 1.5, seed: 107 }), { pos: [0.17, 2.62, 0.21], rot: [0.15, 0.05, 0.1] }, { tint: OX, colorFn: HEM });
  add('cloth', 'chest', clothPanel({ width: 0.13, length: 0.5, segW: 4, segL: 8, taper: 0.8, tatter: 0.5, foldAmp: 0.03, foldFreq: 1.5, seed: 108 }), { pos: [-0.17, 2.62, 0.21], rot: [0.15, -0.05, -0.1] }, { tint: TEAL, colorFn: HEM });

  // ══ HEAD / HELM ══════════════════════════════════════════════════════════
  add('cloth', 'neck', tube([[0, 2.56, 0.02], [0, 2.7, 0.03], [0, 2.84, 0.04]], 0.12, { radial: 10, segments: 5 }), null, { tint: TEAL_DARK });
  // helm shell
  add('armor', 'head', lathe([[0.19, 2.7], [0.24, 2.8], [0.255, 2.94], [0.24, 3.06], [0.185, 3.16], [0.09, 3.23], [0.025, 3.26]], { segments: 20, sx: 1.0, sz: 1.08, uvScale: [2.4, 1.5], displace: (x, y, z) => { const a = Math.atan2(x, z); return [x, y + Math.sin(a * 6) * 0.01, z]; } }), null, { tint: GOLD });
  // funerary mask
  add('armor', 'head', extrude([
    [-0.12, 0.16], [-0.15, 0.08], [-0.14, -0.02], [-0.11, -0.12], [-0.06, -0.2], [-0.02, -0.27], [0, -0.3],
    [0.02, -0.27], [0.06, -0.2], [0.11, -0.12], [0.14, -0.02], [0.15, 0.08], [0.12, 0.16], [0.07, 0.22], [0, 0.24], [-0.07, 0.22],
  ], 0.085, { bevel: 0.016, bevelSize: 0.012 }), { pos: [0, 2.95, 0.24] }, { tint: GOLD_BRIGHT });
  // brow bar
  add('armor', 'head', new THREE.BoxGeometry(0.31, 0.055, 0.095), { pos: [0, 3.055, 0.27], rot: [-0.32, 0, 0] }, { tint: GOLD_BRIGHT });
  // nasal keel
  add('armor', 'head', tube([[0, 3.09, 0.305], [0, 2.99, 0.35], [0, 2.87, 0.33], [0, 2.76, 0.29]], [0.024, 0.036, 0.03, 0.012], { radial: 6, segments: 9 }), null, { tint: GOLD_BRIGHT });
  // cheek guards
  for (const s of [1, -1]) {
    add('armor', 'head', new THREE.BoxGeometry(0.075, 0.26, 0.15), { pos: [0.135 * s, 2.865, 0.2], rot: [0.05, 0, 0.18 * s] }, { tint: GOLD });
  }
  // barred maw
  add('cloth', 'head', new THREE.BoxGeometry(0.14, 0.115, 0.03), { pos: [0, 2.775, 0.325] }, { tint: [0.08, 0.08, 0.1] });
  for (const x of [-0.045, 0, 0.045]) {
    add('armor', 'head', new THREE.BoxGeometry(0.013, 0.12, 0.022), { pos: [x, 2.775, 0.336], rot: [-0.08, 0, 0] }, { tint: GOLD_BRIGHT });
  }
  // cheek studs
  add('armor', 'head', rivetsGeometry([[-0.14, 2.98, 0.28], [0.14, 2.98, 0.28], [-0.11, 2.8, 0.26], [0.11, 2.8, 0.26]], 0.02), null, { tint: GOLD_BRIGHT });
  // eyes (glow)
  for (const s of [1, -1]) {
    add('glow', 'head', new THREE.BoxGeometry(0.078, 0.022, 0.035), { pos: [0.068 * s, 3.015, 0.308], rot: [0, 0.1 * s, 0.27 * s] }, { tint: [1, 0.92, 0.76] });
  }
  // crown band + jagged crown points
  add('armor', 'head', lathe([[0.225, 3.06], [0.265, 3.12], [0.27, 3.2], [0.24, 3.27]], { segments: 20, sx: 1.02, sz: 1.1, uvScale: [2.6, 0.5] }), null, { tint: GOLD_BRIGHT });
  const crown = [-2.75, -2.15, -1.5, -0.85, -0.42, 0, 0.42, 0.85, 1.5, 2.15, 2.75];
  crown.forEach((a) => {
    const isFront = Math.abs(a) < 0.5;
    const h = isFront ? 0.44 : Math.abs(a) < 1 ? 0.34 : 0.25;
    const w = isFront ? 0.11 : 0.085;
    const g = extrude([[-w * 0.5, 0], [w * 0.5, 0], [w * 0.22, h * 0.56], [0.008, h], [-w * 0.26, h * 0.5]], 0.038, { bevel: 0.006, bevelSize: 0.006 });
    add('armor', 'head', g, { pos: [Math.sin(a) * 0.25, isFront ? 3.19 : 3.2, Math.cos(a) * 0.27], rot: [0.3, a, 0] }, { tint: GOLD_BRIGHT });
  });
  // crown gems
  add('glow', 'head', new THREE.OctahedronGeometry(0.028, 0), { pos: [0, 3.47, 0.335] }, { tint: [1, 0.86, 0.62] });
  add('glow', 'head', new THREE.OctahedronGeometry(0.02, 0), { pos: [0.2, 3.42, 0.24] }, { tint: [1, 0.86, 0.62] });
  add('glow', 'head', new THREE.OctahedronGeometry(0.02, 0), { pos: [-0.2, 3.42, 0.24] }, { tint: [1, 0.86, 0.62] });
  // great golden antlers
  add('bone', 'head', tube([[0.14, 3.08, 0.0], [0.28, 3.3, -0.04], [0.44, 3.56, 0.0], [0.58, 3.84, 0.1], [0.62, 4.12, 0.22]], [0.078, 0.062, 0.048, 0.032, 0.006], { radial: 8, segments: 16 }), null, { tint: ANTLER });
  add('bone', 'head', tube([[0.27, 3.28, -0.03], [0.34, 3.52, 0.06], [0.33, 3.78, 0.16]], [0.046, 0.031, 0.005], { radial: 6, segments: 9 }), null, { tint: ANTLER });
  add('bone', 'head', tube([[0.46, 3.58, 0.0], [0.62, 3.68, 0.05], [0.78, 3.86, 0.12]], [0.038, 0.026, 0.004], { radial: 6, segments: 8 }), null, { tint: ANTLER });
  add('bone', 'head', tube([[0.57, 3.86, 0.1], [0.7, 4.0, 0.17], [0.82, 4.16, 0.22]], [0.026, 0.017, 0.004], { radial: 5, segments: 7 }), null, { tint: ANTLER });
  add('bone', 'head', tube([[-0.14, 3.08, 0.0], [-0.28, 3.28, -0.04], [-0.44, 3.5, 0.0], [-0.56, 3.74, 0.08]], [0.074, 0.058, 0.044, 0.018], { radial: 8, segments: 12 }), null, { tint: ANTLER });
  add('bone', 'head', tube([[-0.28, 3.28, -0.03], [-0.36, 3.5, 0.05], [-0.36, 3.74, 0.14]], [0.042, 0.028, 0.005], { radial: 6, segments: 8 }), null, { tint: ANTLER });
  add('bone', 'head', tube([[-0.46, 3.54, 0.0], [-0.62, 3.6, 0.04], [-0.74, 3.7, 0.08]], [0.03, 0.019, 0.004], { radial: 5, segments: 6 }), null, { tint: ANTLER });
  // ragged veil from the back of the crown
  add('cloth', 'head', clothPanel({ width: 0.34, length: 1.05, segW: 7, segL: 13, taper: 0.86, flare: 0.12, tatter: 0.42, foldAmp: 0.04, foldFreq: 1.8, billow: 0.05, seed: 111, uvScale: [1.4, 1.8] }), { pos: [0, 3.14, -0.22], rot: [0.36, Math.PI, 0] }, { tint: TEAL_DARK, colorFn: HEM });
  add('cloth', 'head', clothPanel({ width: 0.17, length: 0.9, segW: 4, segL: 11, taper: 0.75, tatter: 0.48, foldAmp: 0.035, foldFreq: 1.5, seed: 112, uvScale: [0.8, 1.6] }), { pos: [0.22, 3.08, -0.17], rot: [0.34, Math.PI - 0.3, 0] }, { tint: OX_DARK, colorFn: HEM });
  add('cloth', 'head', clothPanel({ width: 0.17, length: 0.86, segW: 4, segL: 11, taper: 0.75, tatter: 0.48, foldAmp: 0.035, foldFreq: 1.5, seed: 113, uvScale: [0.8, 1.6] }), { pos: [-0.22, 3.08, -0.17], rot: [0.34, Math.PI + 0.3, 0] }, { tint: TEAL_DARK, colorFn: HEM });

  // ══ CLOAK (cloak1..5) ════════════════════════════════════════════════════
  const cloakW = makeFalloffWeights(['cloak1', 'cloak2', 'cloak3', 'cloak4', 'cloak5'], 2.56, 0.12);
  add('cloth', 'chest', clothPanel({ width: 1.32, length: 2.08, segW: 12, segL: 22, taper: 0.86, flare: 0.46, foldAmp: 0.085, foldFreq: 2.6, billow: 0.19, billowPow: 2.2, tatter: 0.38, seed: 101, uvScale: [2.2, 2.6], xDrift: 0.02 }), { pos: [0, 2.56, -0.2], rot: [0.08, Math.PI, 0] }, { weights: cloakW, tint: TEAL, colorFn: HEM });
  add('cloth', 'chest', clothPanel({ width: 1.1, length: 1.84, segW: 11, segL: 20, taper: 0.86, flare: 0.38, foldAmp: 0.065, foldFreq: 2.3, billow: 0.12, billowPow: 2.2, tatter: 0.34, seed: 102, uvScale: [2.0, 2.4] }), { pos: [0, 2.55, -0.16], rot: [0.07, Math.PI, 0] }, { weights: cloakW, tint: OX, colorFn: HEM });
  add('cloth', 'chest', clothPanel({ width: 0.26, length: 1.82, segW: 4, segL: 18, taper: 0.72, foldAmp: 0.05, foldFreq: 1.6, billow: 0.11, tatter: 0.54, seed: 114, uvScale: [0.8, 2.2] }), { pos: [0.64, 2.52, -0.1], rot: [0.1, Math.PI - 0.38, 0] }, { weights: cloakW, tint: TEAL_DARK, colorFn: HEM });
  add('cloth', 'chest', clothPanel({ width: 0.26, length: 1.78, segW: 4, segL: 18, taper: 0.72, foldAmp: 0.05, foldFreq: 1.6, billow: 0.11, tatter: 0.54, seed: 115, uvScale: [0.8, 2.2] }), { pos: [-0.64, 2.52, -0.1], rot: [0.1, Math.PI + 0.38, 0] }, { weights: cloakW, tint: OX_DARK, colorFn: HEM });
  add('cloth', 'chest', clothPanel({ width: 0.34, length: 1.9, segW: 5, segL: 18, taper: 0.8, foldAmp: 0.06, foldFreq: 1.7, billow: 0.15, tatter: 0.5, seed: 116, uvScale: [0.9, 2.2] }), { pos: [0.2, 2.54, -0.22], rot: [0.12, Math.PI - 0.14, 0] }, { weights: cloakW, tint: OX_DARK, colorFn: HEM });

  // ══ TASSETS / SKIRT ══════════════════════════════════════════════════════
  // front tabard (teal, gold embroidered via cloak texture)
  add('cloth', 'skirtF', clothPanel({ width: 0.48, length: 1.04, segW: 8, segL: 14, taper: 0.86, flare: 0.16, foldAmp: 0.045, foldFreq: 2.2, billow: 0.035, tatter: 0.4, seed: 121, uvScale: [1.4, 1.8] }), { pos: [0.02, 1.7, 0.31], rot: [0.04, 0.03, 0] }, { tint: TEAL, colorFn: HEM });
  add('cloth', 'skirtF', clothPanel({ width: 0.34, length: 0.92, segW: 6, segL: 12, taper: 0.82, foldAmp: 0.04, foldFreq: 2.0, billow: 0.03, tatter: 0.42, seed: 122, uvScale: [1.0, 1.6] }), { pos: [0.0, 1.68, 0.27], rot: [0.03, 0.02, 0] }, { tint: OX_DARK, colorFn: HEM });
  // back skirt
  add('cloth', 'skirtB', clothPanel({ width: 0.86, length: 1.14, segW: 10, segL: 14, taper: 0.88, flare: 0.26, foldAmp: 0.06, foldFreq: 2.3, billow: 0.06, tatter: 0.38, seed: 123, uvScale: [1.8, 1.8] }), { pos: [-0.02, 1.7, -0.26], rot: [0.05, Math.PI, 0] }, { tint: TEAL_DARK, colorFn: HEM });
  add('cloth', 'skirtB', clothPanel({ width: 0.62, length: 1.0, segW: 8, segL: 12, taper: 0.84, foldAmp: 0.05, foldFreq: 2.1, billow: 0.04, tatter: 0.4, seed: 124, uvScale: [1.3, 1.7] }), { pos: [0.0, 1.68, -0.22], rot: [0.04, Math.PI, 0] }, { tint: OX_DARK, colorFn: HEM });
  // side tattered strips
  const sk = (bone, seed, w, len, pos, rot, tint) => add('cloth', bone, clothPanel({ width: w, length: len, segW: 4, segL: 12, taper: 0.75, foldAmp: 0.04, foldFreq: 1.8, billow: 0.04, tatter: 0.5, seed, uvScale: [0.8, 1.6] }), { pos, rot }, { tint, colorFn: HEM });
  sk('skirtL', 125, 0.24, 1.1, [0.46, 1.66, 0.1], [0, 1.35, 0.1], OX_DARK);
  sk('skirtR', 126, 0.24, 1.1, [-0.46, 1.66, 0.1], [0, -1.35, -0.1], OX_DARK);
  sk('skirtL', 127, 0.2, 1.0, [0.42, 1.64, -0.14], [0, 2.2, 0.06], TEAL_DARK);
  sk('skirtR', 128, 0.2, 1.0, [-0.42, 1.64, -0.14], [0, -2.2, -0.06], TEAL_DARK);
  // layered gold tassets over the thighs (weighted to thighs)
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R';
    const x = 0.22 * s;
    add('armor', `thigh${L}`, lathe([[0.17, 1.24], [0.2, 1.3], [0.205, 1.46], [0.19, 1.6], [0.16, 1.66]], { segments: 12, sx: 1.04, sz: 1.0, thetaStart: 0.25, thetaLength: 2.6, uvScale: [1.6, 0.9] }), { pos: [x * 1.05, 0, 0.03] }, { tint: GOLD });
    add('armor', `thigh${L}`, lathe([[0.155, 1.38], [0.185, 1.44], [0.19, 1.58], [0.17, 1.66]], { segments: 12, sx: 1.06, sz: 1.02, thetaStart: 0.2, thetaLength: 2.7, uvScale: [1.5, 0.7] }), { pos: [x * 1.07, 0, 0.03] }, { tint: GOLD_BRIGHT });
    add('armor', `thigh${L}`, rivetsGeometry([[x * 1.1 + 0.1 * s, 1.52, 0.12], [x * 1.1 + 0.12 * s, 1.36, 0.1]], 0.022), null, { tint: GOLD_BRIGHT });
  }

  // ══ LEGS ═════════════════════════════════════════════════════════════════
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R';
    const x = 0.22 * s;
    add('cloth', `thigh${L}`, tube([[x, 1.58, 0.0], [x * 1.03, 1.18, 0.02], [x, 0.86, 0.02]], [0.15, 0.13, 0.11], { radial: 10, segments: 9, uvScale: [1.4, 1.8] }), null, { tint: TEAL_DARK });
    // cuisse
    add('armor', `thigh${L}`, lathe([[0.12, 0.88], [0.145, 1.0], [0.16, 1.18], [0.165, 1.4], [0.155, 1.56], [0.13, 1.63]], { segments: 14, sx: 1.06, sz: 0.99, uvScale: [1.8, 1.3] }), { pos: [x, 0, 0.02] }, { tint: GOLD });
    add('armor', `thigh${L}`, tube([[x, 1.58, 0.16], [x, 1.24, 0.19], [x, 0.94, 0.15]], [0.026, 0.04, 0.024], { radial: 6, segments: 8 }), null, { tint: GOLD_BRIGHT });
    add('armor', `thigh${L}`, lathe([[0.145, 1.1], [0.17, 1.16], [0.175, 1.36], [0.16, 1.46]], { segments: 14, sx: 1.08, sz: 1.02, uvScale: [1.6, 0.6] }), { pos: [x, 0, 0.02] }, { tint: GOLD_DARK });
    // knee cop + spikes
    add('armor', `shin${L}`, new THREE.SphereGeometry(0.12, 14, 10), { pos: [x, 0.85, 0.075], scale: [1.0, 1.12, 1.0] }, { tint: GOLD_BRIGHT });
    add('armor', `shin${L}`, tube([[x, 0.87, 0.16], [x, 0.92, 0.28], [x, 0.99, 0.36]], [0.046, 0.032, 0.005], { radial: 6, segments: 6 }), null, { tint: GOLD_BRIGHT });
    add('armor', `shin${L}`, tube([[x + 0.09 * s, 0.86, 0.04], [x + 0.17 * s, 0.96, 0.0], [x + 0.22 * s, 1.08, -0.04]], [0.038, 0.026, 0.004], { radial: 6, segments: 6 }), null, { tint: GOLD });
    add('armor', `shin${L}`, new THREE.TorusGeometry(0.13, 0.022, 6, 16), { pos: [x, 0.82, 0.03], rot: [Math.PI / 2, 0, 0] }, { tint: GOLD_DARK });
    // shin cloth
    add('cloth', `shin${L}`, tube([[x, 0.82, 0.03], [x, 0.5, 0.02], [x, 0.14, 0.01]], [0.11, 0.095, 0.075], { radial: 10, segments: 8 }), null, { tint: TEAL_DARK });
    // greave
    add('armor', `shin${L}`, lathe([[0.09, 0.15], [0.105, 0.26], [0.125, 0.46], [0.14, 0.66], [0.13, 0.8]], { segments: 14, sx: 1.08, sz: 1.12, uvScale: [1.8, 1.3] }), { pos: [x, 0, 0.025] }, { tint: GOLD });
    add('armor', `shin${L}`, tube([[x, 0.79, 0.15], [x, 0.54, 0.165], [x, 0.24, 0.11]], [0.025, 0.038, 0.022], { radial: 6, segments: 8 }), null, { tint: GOLD_BRIGHT });
    add('armor', `shin${L}`, tube([[x, 0.58, -0.1], [x, 0.68, -0.22], [x, 0.82, -0.3]], [0.04, 0.026, 0.004], { radial: 6, segments: 6 }), null, { tint: GOLD });
    add('armor', `shin${L}`, new THREE.TorusGeometry(0.093, 0.02, 6, 14), { pos: [x, 0.19, 0.015], rot: [Math.PI / 2, 0, 0] }, { tint: GOLD_BRIGHT });
    // tattered wraps
    add('cloth', `shin${L}`, clothPanel({ width: 0.15, length: 0.46, segW: 4, segL: 8, taper: 0.75, tatter: 0.5, foldAmp: 0.028, foldFreq: 1.5, seed: 140 + s }), { pos: [x + 0.1 * s, 0.84, 0.03], rot: [0.18, 0.2 * s, 0.34 * s] }, { tint: OX_DARK, colorFn: HEM });
    // sabaton
    add('armor', `foot${L}`, lathe([[0.1, 0.01], [0.125, 0.06], [0.12, 0.13], [0.095, 0.19], [0.06, 0.22]], { segments: 14, sx: 0.86, sz: 1.9, uvScale: [1.4, 1.4] }), { pos: [x, 0, 0.12] }, { tint: GOLD });
    add('armor', `foot${L}`, tube([[x, 0.12, 0.22], [x, 0.09, 0.36], [x, 0.05, 0.52]], [0.08, 0.055, 0.012], { radial: 8, segments: 7 }), null, { tint: GOLD_BRIGHT });
    add('armor', `foot${L}`, new THREE.BoxGeometry(0.16, 0.05, 0.22), { pos: [x, 0.2, 0.13], rot: [-0.35, 0, 0] }, { tint: GOLD_BRIGHT });
    add('armor', `foot${L}`, new THREE.TorusGeometry(0.11, 0.022, 6, 14), { pos: [x, 0.2, 0.03], rot: [Math.PI / 2, 0, 0] }, { tint: GOLD_BRIGHT });
  }

  // ══ ARMS ═════════════════════════════════════════════════════════════════
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R';
    const x = 0.43 * s;
    add('cloth', `arm${L}`, tube([[x, 2.58, 0.02], [0.435 * s, 2.28, 0.02], [0.43 * s, 2.0, 0.02]], [0.14, 0.12, 0.105], { radial: 10, segments: 9, uvScale: [1.4, 1.6] }), null, { tint: TEAL_DARK });
    add('armor', `arm${L}`, lathe([[0.115, 2.02], [0.135, 2.12], [0.15, 2.3], [0.145, 2.46], [0.12, 2.56]], { segments: 14, sx: 1.02, sz: 1.02, uvScale: [1.5, 1.1] }), { pos: [x, 0, 0.02] }, { tint: GOLD });
    add('armor', `arm${L}`, tube([[x + 0.1 * s, 2.52, 0.03], [x + 0.11 * s, 2.32, 0.04], [x + 0.09 * s, 2.1, 0.03]], [0.026, 0.036, 0.02], { radial: 6, segments: 7 }), null, { tint: GOLD_BRIGHT });
    add('armor', `arm${L}`, lathe([[0.135, 2.24], [0.16, 2.3], [0.165, 2.42], [0.15, 2.5]], { segments: 14, sx: 1.04, sz: 1.04, uvScale: [1.4, 0.5] }), { pos: [x, 0, 0.02] }, { tint: GOLD_DARK });
    // elbow cop + spike
    add('armor', `fore${L}`, new THREE.SphereGeometry(0.105, 12, 9), { pos: [x, 2.0, 0.02], scale: [1, 1.08, 1] }, { tint: GOLD_BRIGHT });
    add('armor', `fore${L}`, tube([[x, 2.02, -0.05], [x + 0.05 * s, 2.09, -0.2], [x + 0.08 * s, 2.17, -0.31]], [0.042, 0.029, 0.004], { radial: 6, segments: 6 }), null, { tint: GOLD_BRIGHT });
    // forearm
    add('cloth', `fore${L}`, tube([[x, 1.98, 0.02], [x, 1.72, 0.03], [x, 1.48, 0.04]], [0.1, 0.09, 0.078], { radial: 10, segments: 8 }), null, { tint: TEAL_DARK });
    add('armor', `fore${L}`, lathe([[0.085, 1.5], [0.1, 1.6], [0.112, 1.78], [0.11, 1.92], [0.098, 1.98]], { segments: 14, sx: 1.05, sz: 1.08, uvScale: [1.5, 1.1] }), { pos: [x, 0, 0.025] }, { tint: GOLD });
    add('armor', `fore${L}`, lathe([[0.1, 1.58], [0.122, 1.64], [0.13, 1.8], [0.118, 1.9]], { segments: 14, sx: 1.06, sz: 1.08, uvScale: [1.4, 0.7] }), { pos: [x, 0, 0.025] }, { tint: GOLD_BRIGHT });
    add('armor', `fore${L}`, tube([[x + 0.09 * s, 1.94, 0.04], [x + 0.1 * s, 1.74, 0.05], [x + 0.085 * s, 1.54, 0.045]], [0.022, 0.03, 0.016], { radial: 5, segments: 6 }), null, { tint: GOLD_BRIGHT });
    // glowing rune strip on the vambrace
    add('glow', `fore${L}`, tube([[x + 0.1 * s, 1.9, 0.02], [x + 0.11 * s, 1.76, 0.025], [x + 0.095 * s, 1.62, 0.02]], [0.009, 0.012, 0.007], { radial: 4, segments: 6 }), null, { tint: [1, 0.88, 0.66] });
    add('armor', `fore${L}`, new THREE.TorusGeometry(0.092, 0.018, 6, 14), { pos: [x, 1.57, 0.03], rot: [Math.PI / 2, 0, 0] }, { tint: GOLD_DARK });
    // tattered sleeve strips
    add('cloth', `fore${L}`, clothPanel({ width: 0.19, length: 0.64, segW: 4, segL: 9, taper: 0.75, tatter: 0.55, foldAmp: 0.035, foldFreq: 1.5, seed: 150 + s }), { pos: [x + 0.06 * s, 1.99, -0.05], rot: [0.26, 0.2 * s, 0.3 * s] }, { tint: s > 0 ? OX_DARK : TEAL_DARK, colorFn: HEM });
    add('cloth', `fore${L}`, clothPanel({ width: 0.15, length: 0.5, segW: 4, segL: 8, taper: 0.75, tatter: 0.55, foldAmp: 0.03, foldFreq: 1.4, seed: 154 + s }), { pos: [x - 0.055 * s, 1.98, 0.02], rot: [0.22, -0.2 * s, -0.32 * s] }, { tint: TEAL_DARK, colorFn: HEM });
    // gauntlet
    add('armor', `hand${L}`, new THREE.SphereGeometry(0.078, 10, 8), { pos: [x, 1.405, 0.05], scale: [0.95, 1.15, 0.75] }, { tint: GOLD });
    add('armor', `hand${L}`, new THREE.BoxGeometry(0.15, 0.13, 0.045), { pos: [x, 1.42, 0.09], rot: [-0.12, 0, 0] }, { tint: GOLD_BRIGHT });
    add('armor', `hand${L}`, rivetsGeometry([[x - 0.04, 1.45, 0.12], [x + 0.04, 1.45, 0.12]], 0.018), null, { tint: GOLD_BRIGHT });
    const fxs = [-0.065, -0.022, 0.022, 0.065];
    if (s > 0) {
      fxs.forEach((fx, i) => {
        const bx = x + fx;
        add('armor', `hand${L}`, tube([[bx, 1.375, 0.075], [bx + fx * 0.5, 1.29, 0.13], [bx + fx * 1.0, 1.225, 0.17 + i * 0.008]], [0.027, 0.022, 0.007], { radial: 6, segments: 6 }), null, { tint: GOLD_BRIGHT });
      });
      add('armor', `hand${L}`, tube([[0.37, 1.39, 0.06], [0.34, 1.31, 0.12], [0.33, 1.25, 0.17]], [0.027, 0.022, 0.007], { radial: 6, segments: 6 }), null, { tint: GOLD_BRIGHT });
    } else {
      fxs.forEach((fx) => {
        const bx = x + fx;
        add('armor', `hand${L}`, tube([[bx, 1.42, 0.085], [bx, 1.375, 0.16], [bx - fx * 0.1, 1.325, 0.125]], [0.027, 0.023, 0.009], { radial: 6, segments: 6 }), null, { tint: GOLD_BRIGHT });
      });
      add('armor', `hand${L}`, tube([[-0.365, 1.4, 0.11], [-0.375, 1.35, 0.16], [-0.405, 1.325, 0.15]], [0.027, 0.022, 0.008], { radial: 6, segments: 6 }), null, { tint: GOLD_BRIGHT });
    }
  }

  // ══ PAULDRONS ════════════════════════════════════════════════════════════
  // Left: colossal 3-lame pauldron with towering golden horns
  add('armor', 'armL', lathe([[0.16, 2.66], [0.26, 2.74], [0.32, 2.86], [0.3, 2.98], [0.2, 3.06], [0.07, 3.1]], { segments: 18, sx: 0.98, sz: 1.08, uvScale: [2, 1.4], displace: (x, y, z) => { const a = Math.atan2(x, z); return [x, y + Math.sin(a * 5) * 0.018, z]; } }), { pos: [0.46, 0, 0.0] }, { tint: GOLD });
  add('armor', 'armL', lathe([[0.24, 2.5], [0.3, 2.56], [0.32, 2.68], [0.28, 2.76]], { segments: 18, sx: 0.98, sz: 1.02, uvScale: [1.8, 0.7] }), { pos: [0.5, 0, 0.0] }, { tint: GOLD_BRIGHT });
  add('armor', 'armL', lathe([[0.21, 2.34], [0.27, 2.4], [0.3, 2.52], [0.27, 2.6]], { segments: 18, sx: 0.94, sz: 0.98, uvScale: [1.8, 0.7] }), { pos: [0.54, 0, 0.0] }, { tint: GOLD_DARK });
  add('armor', 'armL', tube([[0.56, 2.82, 0.04], [0.68, 3.0, 0.0], [0.78, 3.22, -0.04], [0.86, 3.48, -0.08]], [0.078, 0.058, 0.036, 0.006], { radial: 8, segments: 11 }), null, { tint: GOLD_BRIGHT });
  add('armor', 'armL', tube([[0.66, 2.76, 0.0], [0.82, 2.86, -0.02], [0.98, 2.98, -0.04]], [0.052, 0.036, 0.005], { radial: 7, segments: 7 }), null, { tint: GOLD });
  add('armor', 'armL', tube([[0.5, 2.9, -0.1], [0.56, 3.12, -0.16], [0.59, 3.34, -0.2]], [0.046, 0.032, 0.005], { radial: 6, segments: 7 }), null, { tint: GOLD });
  add('armor', 'armL', rivetsGeometry([[0.46, 2.98, 0.22], [0.66, 2.88, 0.14], [0.68, 2.74, 0.18], [0.55, 2.66, 0.28], [0.78, 2.66, 0.06]], 0.026), null, { tint: GOLD_BRIGHT });
  add('cloth', 'armL', clothPanel({ width: 0.3, length: 0.86, segW: 5, segL: 10, taper: 0.74, tatter: 0.5, foldAmp: 0.04, foldFreq: 1.6, seed: 160 }), { pos: [0.5, 2.44, -0.08], rot: [0.2, 0.1, 0.36] }, { tint: OX_DARK, colorFn: HEM });
  // Right: slightly smaller, one broken horn, heavy drape
  add('armor', 'armR', lathe([[0.15, 2.68], [0.24, 2.75], [0.29, 2.86], [0.27, 2.97], [0.18, 3.04], [0.06, 3.07]], { segments: 16, sx: 0.95, sz: 1.05, uvScale: [1.8, 1.3] }), { pos: [-0.46, 0, 0.0] }, { tint: GOLD });
  add('armor', 'armR', lathe([[0.22, 2.52], [0.275, 2.58], [0.29, 2.69], [0.255, 2.77]], { segments: 16, sx: 0.95, sz: 1.0, uvScale: [1.6, 0.6] }), { pos: [-0.5, 0, 0.0] }, { tint: GOLD_DARK });
  add('armor', 'armR', tube([[-0.54, 2.84, 0.02], [-0.64, 3.02, -0.02], [-0.69, 3.2, -0.05]], [0.068, 0.048, 0.02], { radial: 8, segments: 8 }), null, { tint: GOLD_BRIGHT });
  add('armor', 'armR', tube([[-0.62, 2.8, 0.0], [-0.76, 2.88, -0.02], [-0.86, 2.95, -0.04]], [0.042, 0.024, 0.005], { radial: 6, segments: 6 }), null, { tint: GOLD });
  add('armor', 'armR', rivetsGeometry([[-0.46, 2.96, 0.2], [-0.64, 2.86, 0.12], [-0.54, 2.66, 0.24]], 0.024), null, { tint: GOLD_BRIGHT });
  add('cloth', 'armR', clothPanel({ width: 0.34, length: 1.0, segW: 5, segL: 11, taper: 0.72, tatter: 0.52, foldAmp: 0.045, foldFreq: 1.6, seed: 161 }), { pos: [-0.5, 2.46, -0.08], rot: [0.22, -0.12, -0.38] }, { tint: TEAL_DARK, colorFn: HEM });

  // ══ WEAPON — the Eclipse Halberd-Greatsword ══════════════════════════════
  const wadd = (mat, geo, transform, extra) => add(mat, 'weapon', geo, transform ? { ...transform, pos: [transform.pos[0] + GRIP[0], transform.pos[1] + GRIP[1], transform.pos[2] + GRIP[2]] } : { pos: GRIP }, extra);
  // shaft
  wadd('armor', tube([[0, -1.32, 0], [0, -0.6, 0], [0, 0.2, 0], [0, 0.9, 0], [0, 1.5, 0], [0, 1.62, 0]], [0.038, 0.042, 0.046, 0.05, 0.056, 0.062], { radial: 8, segments: 16, uvScale: [1, 4] }), null, null, { tint: [0.58, 0.54, 0.48] });
  // grip wrap
  wadd('cloth', tube([[0, -0.28, 0], [0, 0, 0], [0, 0.26, 0]], [0.056, 0.058, 0.056], { radial: 8, segments: 5, uvScale: [1, 2] }), null, null, { tint: [0.5, 0.42, 0.36] });
  // ornate gold bands
  for (const [y, r] of [[-1.16, 0.048], [-0.68, 0.052], [0.56, 0.06], [0.78, 0.06], [1.0, 0.064], [1.22, 0.068], [1.48, 0.076]]) {
    wadd('armor', new THREE.TorusGeometry(r, 0.016, 6, 16), { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] }, null, { tint: GOLD_BRIGHT });
  }
  // pommel
  wadd('armor', new THREE.SphereGeometry(0.075, 10, 8), { pos: [0, -1.36, 0] }, null, { tint: GOLD_BRIGHT });
  wadd('armor', tube([[0, -1.42, 0], [0, -1.5, 0], [0, -1.58, 0]], [0.04, 0.026, 0.004], { radial: 6, segments: 4 }), null, null, { tint: GOLD_BRIGHT });
  // socket
  wadd('armor', lathe([[0.062, 1.5], [0.086, 1.58], [0.094, 1.76], [0.08, 1.88]], { segments: 12, uvScale: [1.5, 1] }), null, null, { tint: GOLD });
  wadd('armor', new THREE.TorusGeometry(0.092, 0.017, 6, 16), { pos: [0, 1.56, 0], rot: [Math.PI / 2, 0, 0] }, null, { tint: GOLD_BRIGHT });
  wadd('armor', new THREE.TorusGeometry(0.088, 0.015, 6, 16), { pos: [0, 1.85, 0], rot: [Math.PI / 2, 0, 0] }, null, { tint: GOLD_BRIGHT });
  // crescent axe blade (+X)
  const axe = [
    [0.03, 2.32], [0.16, 2.34], [0.32, 2.3], [0.46, 2.22], [0.58, 2.1], [0.66, 1.96],
    [0.62, 1.92], [0.68, 1.86], [0.64, 1.82], [0.68, 1.75], [0.61, 1.7], [0.6, 1.62],
    [0.52, 1.56], [0.42, 1.48], [0.28, 1.42], [0.14, 1.4], [0.03, 1.42],
  ];
  wadd('weapon', extrude(axe, 0.05, { bevel: 0.013, bevelSize: 0.011 }), null, null, { tint: [1.04, 1.02, 1.05] });
  // glowing etched arc on the axe (both faces)
  for (const side of [1, -1]) {
    wadd('glow', tube([[0.12, 1.62, 0.031 * side], [0.33, 1.68, 0.031 * side], [0.5, 1.82, 0.031 * side], [0.58, 1.98, 0.031 * side]], [0.011, 0.014, 0.012, 0.005], { radial: 4, segments: 9 }), null, null, { tint: [1, 0.86, 0.64] });
    wadd('glow', new THREE.OctahedronGeometry(0.036, 0), { pos: [0.22, 1.78, 0.036 * side], scale: [1, 2.2, 0.5] }, null, { tint: [1, 0.86, 0.64] });
  }
  // central greatsword blade
  wadd('weapon', bladeGeometry({ length: 1.24, halfWidth: 0.135, thickness: 0.046, seed: 9, chips: 7 }), { pos: [0, 1.62, 0] }, null, { tint: [1.04, 1.02, 1.06] });
  wadd('armor', new THREE.BoxGeometry(0.16, 0.08, 0.09), { pos: [0, 1.64, 0] }, null, { tint: GOLD_DARK });
  // runes up the blade
  for (const side of [1, -1]) {
    const ys = [1.8, 2.02, 2.24, 2.46, 2.66];
    ys.forEach((y, i) => {
      wadd('glow', new THREE.BoxGeometry(0.02, 0.11 + (i % 2) * 0.04, 0.012), { pos: [0, y, 0.028 * side], rot: [0, 0, i % 2 ? 0.36 : -0.36] }, null, { tint: [1, 0.86, 0.64] });
    });
  }
  // back hook
  wadd('weapon', extrude([[-0.03, 1.72], [-0.2, 1.82], [-0.38, 1.94], [-0.47, 1.9], [-0.38, 1.78], [-0.22, 1.62], [-0.06, 1.52], [-0.03, 1.54]], 0.046, { bevel: 0.01, bevelSize: 0.009 }), null, null, { tint: [1.0, 0.98, 1.02] });
  // eclipse ornaments on both faces of the collar
  for (const side of [1, -1]) {
    wadd('armor', new THREE.TorusGeometry(0.105, 0.024, 6, 20), { pos: [0, 1.72, 0.068 * side] }, null, { tint: GOLD_BRIGHT });
    wadd('glow', new THREE.SphereGeometry(0.034, 8, 6), { pos: [0, 1.72, 0.075 * side] }, null, { tint: [1, 0.88, 0.66] });
  }
  // chain wrapped on the shaft
  wadd('armor', chainGeometry([[0.06, 0.2, 0.04], [0.09, 0.48, 0.03], [0.06, 0.82, 0.02], [0.0, 1.0, 0.0]], { linkR: 0.04, tubeR: 0.011, spacing: 0.07 }), null, null, { tint: GOLD_DARK });
  // long tattered cloth strips under the head
  wadd('cloth', clothPanel({ width: 0.24, length: 1.06, segW: 5, segL: 13, taper: 0.72, tatter: 0.55, foldAmp: 0.045, foldFreq: 1.5, billow: 0.05, seed: 171, uvScale: [1.0, 2.0] }), { pos: [0.08, 1.48, 0.05], rot: [0.08, 0.35, 0.1] }, null, { tint: OX, colorFn: HEM });
  wadd('cloth', clothPanel({ width: 0.19, length: 0.86, segW: 4, segL: 11, taper: 0.72, tatter: 0.55, foldAmp: 0.04, foldFreq: 1.6, billow: 0.04, seed: 172, uvScale: [0.8, 1.8] }), { pos: [-0.07, 1.46, 0.04], rot: [0.08, -0.35, -0.12] }, null, { tint: TEAL_DARK, colorFn: HEM });
  wadd('cloth', clothPanel({ width: 0.16, length: 0.72, segW: 4, segL: 10, taper: 0.72, tatter: 0.55, foldAmp: 0.035, foldFreq: 1.5, billow: 0.04, seed: 173, uvScale: [0.7, 1.6] }), { pos: [0.0, 1.44, -0.06], rot: [0.1, 0.0, 0.0] }, null, { tint: TEAL, colorFn: HEM });
  // glowing runes on the shaft
  for (const side of [1, -1]) {
    for (const y of [0.66, 0.86, 1.08]) {
      wadd('glow', new THREE.BoxGeometry(0.014, 0.085, 0.009), { pos: [0, y, 0.052 * side], rot: [0, 0, 0.32] }, null, { tint: [1, 0.86, 0.64] });
    }
  }
}

// ── Rig factory ──────────────────────────────────────────────────────────────
export function createWardenRig() {
  const root = new THREE.Group();
  root.name = 'DrownedWarden';
  const bones = createSkeleton(root, WARDEN_BONES);
  const shared = makeCharacterUniforms({ windLow: 0.6, windHigh: 2.5 });
  shared.time.value = 0;
  const materials = createWardenMaterials(shared);
  const builder = new SkinnedBuilder({ root, bones, materials });
  buildWarden(builder);
  const built = builder.build();
  const animator = new RigAnimator(bones);

  // ── Eclipse core in the chest (child of chest bone) ─────────────────────
  const core = new THREE.Group();
  core.position.set(0, 0.1, 0.37);
  bones.chest.add(core);

  const coreMats = {
    dark: new THREE.MeshBasicMaterial({ color: 0x020304, toneMapped: false, fog: false }),
    ring: new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.6, 1.7, 0.8), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    halo: new THREE.MeshBasicMaterial({ map: getGlowTexture(), color: new THREE.Color().setRGB(2.0, 1.25, 0.55), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6, toneMapped: false, side: THREE.DoubleSide }),
  };
  const coreDark = new THREE.Mesh(new THREE.SphereGeometry(0.118, 20, 14), coreMats.dark);
  coreDark.position.set(0, 0, 0.03);
  core.add(coreDark);
  // merged rings (1 draw call)
  const ringGeoA = new THREE.TorusGeometry(0.16, 0.022, 8, 32);
  ringGeoA.translate(0, 0, 0.065);
  const ringGeoB = new THREE.TorusGeometry(0.205, 0.01, 6, 32);
  ringGeoB.translate(0, 0, 0.055);
  const coreRing = new THREE.Mesh(mergeRaw([ringGeoA, ringGeoB]), coreMats.ring);
  core.add(coreRing);
  // merged corona spikes (1 draw call)
  const spikeParts = [];
  const spikeBase = new THREE.ConeGeometry(0.017, 0.11, 5);
  spikeBase.rotateZ(Math.PI / 2);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const g = spikeBase.clone();
    g.rotateZ(a);
    g.translate(Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0.05);
    spikeParts.push(g);
  }
  const coreSpikes = new THREE.Mesh(mergeRaw(spikeParts), coreMats.ring);
  core.add(coreSpikes);
  const coreHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), coreMats.halo);
  coreHalo.position.set(0, 0, 0.08);
  core.add(coreHalo);
  const coreLight = new THREE.PointLight(0xffb45a, 14, 16, 2);
  coreLight.position.set(0, 0.02, 0.52);
  core.add(coreLight);

  // ── Eclipse halo behind the helm (child of head bone) ───────────────────
  const halo = new THREE.Group();
  halo.position.set(0, 0.24, -0.28);
  bones.head.add(halo);
  const haloMats = {
    dark: new THREE.MeshBasicMaterial({ color: 0x010203, toneMapped: false, side: THREE.DoubleSide, fog: false }),
    ring: new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.4, 1.55, 0.72), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    sprite: new THREE.MeshBasicMaterial({ map: getHaloTexture(), color: new THREE.Color().setRGB(1.7, 1.05, 0.48), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55, toneMapped: false, side: THREE.DoubleSide }),
  };
  const haloDisc = new THREE.Mesh(new THREE.CircleGeometry(0.44, 40), haloMats.dark);
  haloDisc.position.z = -0.012;
  halo.add(haloDisc);
  const hrA = new THREE.TorusGeometry(0.47, 0.024, 8, 48);
  const hrB = new THREE.TorusGeometry(0.56, 0.009, 6, 48);
  const haloRing = new THREE.Mesh(mergeRaw([hrA, hrB]), haloMats.ring);
  halo.add(haloRing);
  const haloSprites = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), haloMats.sprite);
  haloSprites.position.z = -0.03;
  halo.add(haloSprites);

  // additive glow sprites on the helm (eyes) — layer 1
  const eyeHaloMat = new THREE.MeshBasicMaterial({ map: getGlowTexture(), color: 0xffc878, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.28, toneMapped: false, side: THREE.DoubleSide });
  const eyeHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.34), eyeHaloMat);
  eyeHalo.position.set(0, 0.23, 0.3);
  bones.head.add(eyeHalo);

  // mark all glow/FX children on layer 1
  for (const obj of [core, halo, eyeHalo]) {
    obj.traverse((o) => { if (o.isMesh) { o.layers.set(1); o.renderOrder = 9; o.frustumCulled = false; } });
  }
  // the point light stays on all layers? lights are layer-agnostic in three (only camera layers matter for culling? lights are collected if on camera layers; default layer 0 works)
  coreLight.layers.set(0);

  const rig = {
    root, bones, animator, shared, materials, meshes: built.meshes,
    core: {
      group: core, dark: coreDark, ring: coreRing, spikes: coreSpikes, halo: coreHalo, light: coreLight,
      matRing: coreMats.ring, matHalo: coreMats.halo, matDark: coreMats.dark,
    },
    halo: { group: halo, disc: haloDisc, ring: haloRing, sprites: haloSprites, matRing: haloMats.ring, matSprite: haloMats.sprite, matDark: haloMats.dark },
    eyeHalo,
    tris: builder.tris,
    height: 3.2, radius: 1.15,
  };
  const poses = getWardenPoses();
  animator.snap(poses.DORMANT);
  return rig;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Poses & clips
// ─────────────────────────────────────────────────────────────────────────────
let _poses = null;

function wmod(base, partial) {
  const p = base.slice();
  applyPartial(p, partial);
  return p;
}
function wmix(a, b, t, partial) {
  const p = new Float32Array(POSE_SIZE);
  blendPose(p, a, b, t);
  if (partial) applyPartial(p, partial);
  return p;
}

export function getWardenPoses() {
  if (_poses) return _poses;
  const DORMANT = makePose({
    hipsOffset: [0.0, -0.78, 0.02],
    spine: [0.14, 0.06, 0.0], chest: [0.12, -0.05, 0.02], neck: [0.12, 0.0, 0.0], head: [0.3, 0.08, 0.06],
    thighL: [-1.42, 0.12, 0.28], shinL: [1.38, 0.0, 0.0], footL: [0.04, 0.0, -0.08],
    thighR: [-0.2, -0.1, -0.2], shinR: [1.78, 0.0, 0.0], footR: [1.35, 0.0, 0.05],
    clavR: [0.0, 0.0, 0.06], armR: [-0.42, 0.1, -0.14], foreR: [-0.46, 0.0, 0.06], handR: [0.1, 0.0, 0.0],
    weaponDir: [-0.06, 0.99, 0.1, 0.3],
    clavL: [0.0, 0.0, 0.05], armL: [-0.76, 0.14, 0.26], foreL: [-0.95, 0.0, -0.18], handL: [-0.45, 0.0, 0.0],
    cloak1: [0.1, 0.0, 0.02], cloak2: [0.16, 0.0, 0.04], cloak3: [0.22, 0.0, 0.05], cloak4: [0.28, 0.0, 0.05], cloak5: [0.34, 0.0, 0.03],
    skirtL: [-0.12, 0.0, 0.22], skirtR: [0.32, 0.0, -0.22], skirtF: [-0.9, 0.0, 0.05], skirtB: [0.55, 0.0, 0.0],
  });

  const READY = makePose({
    hipsOffset: [0.0, -0.075, 0.0],
    spine: [0.08, 0.08, 0.0], chest: [0.1, -0.1, 0.02], neck: [0.05, 0.0, 0.0], head: [0.08, 0.08, 0.03],
    clavR: [0.0, 0.0, -0.08], armR: [-0.32, 0.05, -0.3], foreR: [-0.75, 0.0, 0.18], handR: [0.0, 0.0, 0.0],
    weaponDir: [-0.26, 0.9, 0.34, 0.2],
    clavL: [0.0, 0.0, 0.1], armL: [-0.42, 0.1, 0.38], foreL: [-0.85, 0.0, -0.16], handL: [-0.2, 0.0, 0.0],
    thighL: [-0.26, 0.08, 0.16], shinL: [0.4, 0.0, 0.0], footL: [-0.14, 0.0, -0.07],
    thighR: [0.14, -0.08, -0.17], shinR: [0.28, 0.0, 0.0], footR: [-0.42, 0.0, 0.07],
    cloak1: [0.16, 0.0, 0.02], cloak2: [0.14, 0.0, 0.03], cloak3: [0.1, 0.0, 0.04], cloak4: [0.08, 0.0, 0.03], cloak5: [0.06, 0.0, 0.02],
    skirtL: [0.06, 0.0, 0.14], skirtR: [0.06, 0.0, -0.14], skirtF: [-0.12, 0.0, 0.0], skirtB: [0.16, 0.0, 0.0],
  });

  // Phase 2 stance: lowered, feral, weapon out to the side
  const READY2 = makePose({
    hipsOffset: [0.0, -0.13, 0.03],
    spine: [0.2, 0.1, 0.0], chest: [0.24, -0.12, 0.02], neck: [0.02, 0.0, 0.0], head: [0.06, 0.06, 0.04],
    clavR: [0.0, 0.0, -0.12], armR: [-0.45, 0.12, -0.42], foreR: [-0.8, 0.0, 0.2], handR: [0.0, 0.0, 0.0],
    weaponDir: [-0.36, 0.78, 0.51, 0.2],
    clavL: [0.0, 0.0, 0.14], armL: [-0.65, 0.15, 0.48], foreL: [-1.05, 0.0, -0.2], handL: [-0.35, 0.0, 0.0],
    thighL: [-0.42, 0.1, 0.2], shinL: [0.58, 0.0, 0.0], footL: [-0.16, 0.0, -0.08],
    thighR: [0.24, -0.1, -0.22], shinR: [0.46, 0.0, 0.0], footR: [-0.72, 0.0, 0.09],
    cloak1: [0.22, 0.0, 0.03], cloak2: [0.2, 0.0, 0.05], cloak3: [0.16, 0.0, 0.06], cloak4: [0.14, 0.0, 0.05], cloak5: [0.1, 0.0, 0.04],
    skirtL: [0.08, 0.0, 0.16], skirtR: [0.08, 0.0, -0.16], skirtF: [-0.16, 0.0, 0.02], skirtB: [0.2, 0.0, 0.0],
  });

  // ── INTRO (3.4s): wake → rise → plant → roar ────────────────────────────
  const intro1 = wmod(DORMANT, {
    spine: [0.08, 0.06, 0.0], chest: [0.04, -0.05, 0.02], neck: [0.02, 0.0, 0.0], head: [-0.08, 0.08, 0.04],
    armR: [-0.44, 0.1, -0.2], weaponDir: [-0.06, 0.99, 0.1, 0.3],
  });
  const intro2 = wmix(DORMANT, READY, 0.66, {
    hipsOffset: [0.0, -0.24, 0.04],
    spine: [0.3, 0.05, 0.0], chest: [0.26, -0.07, 0.02], neck: [0.06, 0.0, 0.0], head: [0.08, 0.08, 0.03],
    thighL: [-0.85, 0.1, 0.24], shinL: [0.98, 0.0, 0.0], footL: [-0.02, 0.0, -0.08],
    thighR: [-0.35, -0.09, -0.2], shinR: [1.15, 0.0, 0.0], footR: [0.3, 0.0, 0.05],
    armR: [-0.7, 0.05, -0.28], foreR: [-0.85, 0.0, 0.08], weaponDir: [-0.02, 0.94, 0.34, 0.25],
    armL: [-0.65, 0.1, 0.4], foreL: [-0.9, 0.0, -0.15],
  });
  const intro3 = wmod(READY, {
    hipsOffset: [0.0, -0.02, 0.0],
    spine: [0.0, 0.05, 0.0], chest: [-0.05, -0.08, 0.0], neck: [-0.02, 0.0, 0.0], head: [-0.08, 0.06, 0.03],
    armR: [-0.28, 0.05, -0.62], foreR: [-0.65, 0.0, 0.14], weaponDir: [0.18, 0.96, 0.22, 0.2],
    armL: [-0.3, 0.1, 0.62], foreL: [-0.8, 0.0, -0.2],
    cloak1: [0.22, 0, 0.04], cloak2: [0.22, 0, 0.05], cloak3: [0.18, 0, 0.05], cloak4: [0.16, 0, 0.04], cloak5: [0.12, 0, 0.03],
  });
  const roar = makePose({
    hipsOffset: [0.0, -0.04, -0.03],
    spine: [-0.24, 0.05, 0.0], chest: [-0.32, -0.06, 0.02], neck: [-0.16, 0.0, 0.0], head: [-0.36, 0.06, 0.04],
    clavR: [0.0, 0.08, -0.2], armR: [-0.12, 0.15, -1.25], foreR: [-0.55, 0.0, -0.3], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.74, 0.42, 0.36, 0.2],
    clavL: [0.0, -0.08, 0.2], armL: [-0.12, 0.1, 1.28], foreL: [-0.62, 0.0, 0.32], handL: [-0.45, 0.0, 0.0],
    thighL: [-0.34, 0.1, 0.22], shinL: [0.46, 0.0, 0.0], footL: [-0.12, 0.0, -0.08],
    thighR: [0.18, -0.1, -0.22], shinR: [0.36, 0.0, 0.0], footR: [-0.54, 0.0, 0.08],
    cloak1: [-0.18, 0.0, 0.04], cloak2: [-0.16, 0.0, 0.06], cloak3: [-0.1, 0.0, 0.07], cloak4: [-0.05, 0.0, 0.06], cloak5: [0.0, 0.0, 0.05],
    skirtL: [0.08, 0.0, 0.2], skirtR: [0.08, 0.0, -0.2], skirtF: [-0.1, 0.0, 0.08], skirtB: [0.16, 0.0, 0.0],
  });
  const INTRO = makeClip([
    { t: 0, pose: DORMANT },
    { t: 0.62, pose: intro1, ease: 'inout' },
    { t: 1.32, pose: intro2, ease: 'inout' },
    { t: 1.72, pose: intro3, ease: 'out' },
    { t: 2.3, pose: roar, ease: 'out' },
    { t: 2.82, pose: roar, ease: 'lin' },
    { t: 3.4, pose: READY, ease: 'inout' },
  ]);

  // ── SLAM (overhead smash): windup 0.98, hit 1.09, total 2.45 ────────────
  const windSlam = wmod(READY, {
    hipsOffset: [0.0, -0.06, -0.1],
    spine: [-0.28, -0.08, 0.0], chest: [-0.34, -0.1, 0.0], neck: [0.1, 0.0, 0.0], head: [0.16, 0.1, 0.0],
    clavR: [0.0, 0.1, -0.2], armR: [0.5, 0.1, -2.45], foreR: [-0.6, 0.0, -0.4], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.08, 0.62, -0.78, 0.2],
    armL: [-1.5, 0.15, 0.6], foreL: [-0.95, 0.0, -0.35], handL: [-0.3, 0.0, 0.0],
    thighL: [-0.38, 0.1, 0.2], shinL: [0.4, 0.0, 0.0], footL: [-0.02, 0.0, -0.05],
    thighR: [0.16, -0.1, -0.2], shinR: [0.46, 0.0, 0.0], footR: [-0.62, 0.0, 0.06],
    cloak1: [-0.08, 0.0, 0.03], cloak2: [-0.12, 0.0, 0.05], cloak3: [-0.12, 0.0, 0.06], cloak4: [-0.1, 0.0, 0.05], cloak5: [-0.06, 0.0, 0.04],
  });
  const hitSlam = wmod(READY, {
    hipsOffset: [0.0, -0.34, 0.28],
    spine: [0.62, 0.06, 0.02], chest: [0.58, 0.05, 0.02], neck: [0.08, 0.0, 0.0], head: [0.3, 0.05, 0.0],
    clavR: [0.0, 0.0, 0.12], armR: [-1.25, 0.12, 0.15], foreR: [-0.45, 0.0, 0.1], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.0, -0.52, 0.85, 0.2],
    armL: [0.55, 0.0, 0.75], foreL: [-0.6, 0.0, -0.2], handL: [-0.2, 0.0, 0.0],
    thighL: [-0.95, 0.1, 0.2], shinL: [1.15, 0.0, 0.0], footL: [-0.2, 0.0, -0.1],
    thighR: [0.55, -0.1, -0.22], shinR: [0.6, 0.0, 0.0], footR: [-1.05, 0.0, 0.08],
    skirtL: [0.12, 0.0, 0.26], skirtR: [0.16, 0.0, -0.2], skirtF: [-0.32, 0.0, 0.1], skirtB: [0.32, 0.0, 0.0],
    cloak1: [0.5, 0.0, 0.03], cloak2: [0.56, 0.0, 0.03], cloak3: [0.5, 0.0, 0.04], cloak4: [0.42, 0.0, 0.04], cloak5: [0.34, 0.0, 0.03],
  });
  const followSlam = wmod(hitSlam, {
    hipsOffset: [0.0, -0.37, 0.3], spine: [0.66, 0.06, 0.02], chest: [0.62, 0.05, 0.02], head: [0.36, 0.05, 0.0],
    armR: [-1.18, 0.12, 0.2], weaponDir: [0.02, -0.66, 0.75, 0.2],
    cloak1: [0.58, 0.0, 0.03], cloak2: [0.64, 0.0, 0.03], cloak3: [0.6, 0.0, 0.04], cloak4: [0.5, 0.0, 0.04], cloak5: [0.4, 0.0, 0.03],
  });
  const settleSlam = wmod(READY, {
    hipsOffset: [0.0, -0.2, 0.08],
    spine: [0.34, 0.06, 0.02], chest: [0.32, 0.0, 0.02], head: [0.22, 0.06, 0.0],
    armR: [-0.85, 0.1, -0.1], foreR: [-0.7, 0.0, 0.1], weaponDir: [0.12, 0.05, 0.99, 0.2],
    armL: [-0.25, 0.0, 0.5], foreL: [-0.85, 0.0, -0.15],
    thighL: [-0.56, 0.1, 0.18], shinL: [0.72, 0.0, 0.0], thighR: [0.36, -0.1, -0.2], shinR: [0.52, 0.0, 0.0], footR: [-0.88, 0.0, 0.08],
  });
  const raiseSlam = wmix(READY, windSlam, 0.55);
  const SLAM = makeClip([
    { t: 0, pose: READY },
    { t: 0.5, pose: raiseSlam, ease: 'inout' },
    { t: 0.98, pose: windSlam, ease: 'inout' },
    { t: 1.09, pose: hitSlam, ease: 'in' },
    { t: 1.28, pose: followSlam, ease: 'out' },
    { t: 1.75, pose: settleSlam, ease: 'inout' },
    { t: 2.45, pose: READY, ease: 'inout' },
  ]);

  // ── SLAM FAST (phase 2 / double slam): windup 0.66, hit 0.77, total 1.9 ──
  const SLAM_FAST = makeClip([
    { t: 0, pose: READY2 },
    { t: 0.34, pose: raiseSlam, ease: 'inout' },
    { t: 0.66, pose: windSlam, ease: 'inout' },
    { t: 0.77, pose: hitSlam, ease: 'in' },
    { t: 0.94, pose: followSlam, ease: 'out' },
    { t: 1.36, pose: settleSlam, ease: 'inout' },
    { t: 1.9, pose: READY2, ease: 'inout' },
  ]);

  // ── SWEEP: windup 0.78, hit 0.94, total 2.05 ─────────────────────────────
  const windSweep = wmod(READY, {
    hipsOffset: [-0.05, -0.2, -0.06],
    spine: [0.12, -0.5, -0.1], chest: [0.16, -0.52, -0.08], neck: [0.06, 0.42, 0.0], head: [0.04, 0.52, 0.02],
    clavR: [0.0, 0.15, -0.16], armR: [0.45, 0.3, -1.65], foreR: [-0.6, 0.0, -0.4], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.72, 0.36, -0.6, 0.3],
    armL: [-0.8, 0.1, 0.6], foreL: [-0.9, 0.0, -0.25], handL: [-0.3, 0.0, 0.0],
    thighL: [-0.42, 0.1, 0.22], shinL: [0.6, 0.0, 0.0], footL: [-0.14, 0.0, -0.1],
    thighR: [0.3, -0.1, -0.24], shinR: [0.55, 0.0, 0.0], footR: [-0.85, 0.0, 0.1],
    skirtL: [0.08, 0.0, 0.22], skirtR: [0.14, 0.0, -0.26], skirtF: [-0.08, 0.0, 0.1], skirtB: [0.22, 0.0, 0.0],
    cloak1: [0.2, 0.12, 0.05], cloak2: [0.24, 0.1, 0.08], cloak3: [0.22, 0.08, 0.1], cloak4: [0.18, 0.05, 0.08], cloak5: [0.14, 0.0, 0.06],
  });
  const hitSweep = wmod(READY, {
    hipsOffset: [0.04, -0.24, 0.12],
    spine: [0.3, 0.42, 0.12], chest: [0.32, 0.5, 0.1], neck: [0.08, -0.42, 0.0], head: [0.08, -0.52, -0.04],
    clavR: [0.0, -0.2, 0.26], armR: [-0.55, -0.25, 0.6], foreR: [-0.35, 0.0, 0.25], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.9, 0.08, 0.42, -0.3],
    armL: [0.25, 0.0, 0.9], foreL: [-0.55, 0.0, -0.2], handL: [-0.2, 0.0, 0.0],
    thighL: [-0.65, 0.1, 0.2], shinL: [0.85, 0.0, 0.0], footL: [-0.2, 0.0, -0.08],
    thighR: [0.42, -0.1, -0.24], shinR: [0.45, 0.0, 0.0], footR: [-0.87, 0.0, 0.1],
    skirtL: [0.1, 0.0, 0.26], skirtR: [0.16, 0.0, -0.18], skirtF: [-0.2, 0.0, 0.06], skirtB: [0.28, 0.0, 0.0],
    cloak1: [0.26, -0.12, 0.02], cloak2: [0.32, -0.12, 0.02], cloak3: [0.3, -0.1, 0.03], cloak4: [0.26, -0.07, 0.03], cloak5: [0.2, -0.04, 0.02],
  });
  const followSweep = wmod(hitSweep, {
    spine: [0.32, 0.56, 0.14], chest: [0.34, 0.6, 0.12], head: [0.1, -0.58, -0.04],
    armR: [-0.45, -0.4, 1.05], foreR: [-0.45, 0.0, 0.34], weaponDir: [0.68, -0.2, 0.7, -0.4],
    armL: [0.35, 0.0, 0.75],
  });
  const settleSweep = wmod(READY, {
    spine: [0.2, 0.2, 0.05], chest: [0.22, 0.16, 0.03],
    armR: [-0.5, 0.0, 0.15], foreR: [-0.75, 0.0, 0.2], weaponDir: [0.42, 0.52, 0.74, 0.2],
    armL: [-0.35, 0.0, 0.5], foreL: [-0.9, 0.0, -0.15],
  });
  const windSweepMid = wmix(READY, windSweep, 0.55);
  const SWEEP = makeClip([
    { t: 0, pose: READY },
    { t: 0.4, pose: windSweepMid, ease: 'inout' },
    { t: 0.78, pose: windSweep, ease: 'inout' },
    { t: 0.94, pose: hitSweep, ease: 'in' },
    { t: 1.14, pose: followSweep, ease: 'out' },
    { t: 1.55, pose: settleSweep, ease: 'inout' },
    { t: 2.05, pose: READY, ease: 'inout' },
  ]);

  // ── SWEEP BACK (reverse chain): windup 0.42, hit 0.55, total 1.65 ────────
  const windBack = wmod(READY, {
    hipsOffset: [0.04, -0.2, -0.02],
    spine: [0.16, 0.42, 0.1], chest: [0.2, 0.48, 0.08], neck: [0.06, -0.4, 0.0], head: [0.04, -0.5, -0.02],
    clavR: [0.0, -0.15, 0.18], armR: [-0.55, -0.2, 0.95], foreR: [-0.7, 0.0, 0.35], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.82, 0.36, -0.44, 0.3],
    armL: [0.2, 0.0, 0.7], foreL: [-0.7, 0.0, -0.2], handL: [-0.25, 0.0, 0.0],
    thighL: [-0.34, 0.1, 0.2], shinL: [0.54, 0.0, 0.0], footL: [-0.2, 0.0, -0.08],
    thighR: [0.22, -0.1, -0.22], shinR: [0.5, 0.0, 0.0], footR: [-0.72, 0.0, 0.08],
    cloak1: [0.16, 0.12, 0.03], cloak2: [0.2, 0.12, 0.05], cloak3: [0.18, 0.1, 0.06], cloak4: [0.14, 0.06, 0.05], cloak5: [0.1, 0.02, 0.04],
  });
  const hitBack = wmod(READY, {
    hipsOffset: [-0.04, -0.24, 0.1],
    spine: [0.3, -0.42, -0.1], chest: [0.32, -0.48, -0.08], neck: [0.08, 0.4, 0.0], head: [0.08, 0.5, 0.04],
    clavR: [0.0, 0.2, -0.26], armR: [-0.55, 0.22, -0.95], foreR: [-0.35, 0.0, -0.35], handR: [0.0, 0.0, 0.0],
    weaponDir: [-0.88, 0.08, 0.46, -0.35],
    armL: [-0.6, 0.0, 0.5], foreL: [-0.8, 0.0, -0.2], handL: [-0.2, 0.0, 0.0],
    thighL: [-0.56, 0.1, 0.2], shinL: [0.76, 0.0, 0.0], footL: [-0.2, 0.0, -0.08],
    thighR: [0.36, -0.1, -0.24], shinR: [0.46, 0.0, 0.0], footR: [-0.82, 0.0, 0.09],
    skirtL: [0.1, 0.0, 0.26], skirtR: [0.16, 0.0, -0.18], skirtF: [-0.2, 0.0, 0.06], skirtB: [0.28, 0.0, 0.0],
    cloak1: [0.26, 0.12, 0.02], cloak2: [0.32, 0.12, 0.02], cloak3: [0.3, 0.1, 0.03], cloak4: [0.26, 0.07, 0.03], cloak5: [0.2, 0.04, 0.02],
  });
  const followBack = wmod(hitBack, {
    armR: [-0.45, 0.34, -1.25], foreR: [-0.45, 0.0, -0.42], weaponDir: [-0.68, -0.22, 0.7, -0.42],
    spine: [0.32, -0.54, -0.12], chest: [0.34, -0.58, -0.1],
  });
  const settleBack = wmod(READY, {
    spine: [0.2, -0.18, -0.02], chest: [0.22, -0.16, 0.0],
    armR: [-0.45, 0.0, -0.55], foreR: [-0.7, 0.0, 0.05], weaponDir: [0.02, 0.7, 0.7, 0.2],
  });
  const SWEEP_BACK = makeClip([
    { t: 0, pose: READY },
    { t: 0.42, pose: windBack, ease: 'inout' },
    { t: 0.55, pose: hitBack, ease: 'in' },
    { t: 0.74, pose: followBack, ease: 'out' },
    { t: 1.14, pose: settleBack, ease: 'inout' },
    { t: 1.65, pose: READY, ease: 'inout' },
  ]);

  // ── LUNGE: windup 0.68, dash 0.68–1.02, total 2.0 ────────────────────────
  const windLunge = wmod(READY, {
    hipsOffset: [0.0, -0.34, -0.12],
    spine: [0.34, -0.32, -0.05], chest: [0.34, -0.38, -0.04], neck: [0.05, 0.3, 0.0], head: [0.02, 0.42, 0.0],
    clavR: [0.0, 0.12, -0.12], armR: [0.45, 0.2, -0.9], foreR: [-0.85, 0.0, -0.1], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.12, 0.26, 0.96, 0.2],
    armL: [-1.15, 0.05, 0.35], foreL: [-0.45, 0.0, -0.1], handL: [-0.3, 0.0, 0.0],
    thighL: [-0.85, 0.12, 0.22], shinL: [1.1, 0.0, 0.0], footL: [-0.25, 0.0, -0.08],
    thighR: [0.4, -0.1, -0.22], shinR: [0.7, 0.0, 0.0], footR: [-1.0, 0.0, 0.08],
    cloak1: [0.0, -0.06, 0.03], cloak2: [0.06, -0.06, 0.05], cloak3: [0.1, -0.04, 0.06], cloak4: [0.1, -0.02, 0.05], cloak5: [0.08, 0.0, 0.04],
  });
  const dashLunge = wmod(READY, {
    hipsOffset: [0.0, -0.24, 0.1],
    spine: [0.5, -0.1, 0.0], chest: [0.46, -0.12, 0.0], neck: [0.02, 0.1, 0.0], head: [0.04, 0.15, 0.0],
    clavR: [0.0, 0.0, 0.1], armR: [-1.15, 0.1, -0.25], foreR: [-0.35, 0.0, 0.05], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.06, 0.08, 0.995, 0.2],
    armL: [0.55, 0.0, 0.5], foreL: [-0.4, 0.0, -0.1], handL: [-0.2, 0.0, 0.0],
    thighL: [-0.9, 0.1, 0.18], shinL: [0.9, 0.0, 0.0], footL: [-0.1, 0.0, -0.08],
    thighR: [0.65, -0.1, -0.2], shinR: [0.7, 0.0, 0.0], footR: [-1.2, 0.0, 0.08],
    skirtL: [0.0, 0.0, 0.22], skirtR: [0.0, 0.0, -0.22], skirtF: [-0.5, 0.0, 0.04], skirtB: [0.5, 0.0, 0.0],
    cloak1: [0.56, 0.0, 0.03], cloak2: [0.62, 0.0, 0.03], cloak3: [0.56, 0.0, 0.04], cloak4: [0.46, 0.0, 0.04], cloak5: [0.38, 0.0, 0.03],
  });
  const skidLunge = wmod(READY, {
    hipsOffset: [0.0, -0.28, 0.1],
    spine: [0.3, 0.06, 0.02], chest: [0.28, 0.04, 0.02], head: [0.16, 0.06, 0.0],
    armR: [-0.7, 0.1, -0.35], foreR: [-0.75, 0.0, 0.14], weaponDir: [0.1, 0.2, 0.97, 0.2],
    armL: [-0.15, 0.0, 0.55], foreL: [-0.8, 0.0, -0.15],
    thighL: [-0.72, 0.1, 0.2], shinL: [0.9, 0.0, 0.0], footL: [-0.18, 0.0, -0.08],
    thighR: [0.42, -0.1, -0.22], shinR: [0.56, 0.0, 0.0], footR: [-0.9, 0.0, 0.08],
    cloak1: [0.3, 0.0, 0.03], cloak2: [0.34, 0.0, 0.03], cloak3: [0.3, 0.0, 0.04], cloak4: [0.24, 0.0, 0.04], cloak5: [0.18, 0.0, 0.03],
  });
  const LUNGE = makeClip([
    { t: 0, pose: READY },
    { t: 0.36, pose: wmix(READY, windLunge, 0.6), ease: 'inout' },
    { t: 0.68, pose: windLunge, ease: 'inout' },
    { t: 0.84, pose: dashLunge, ease: 'out' },
    { t: 1.04, pose: dashLunge, ease: 'lin' },
    { t: 1.24, pose: skidLunge, ease: 'out' },
    { t: 1.55, pose: settleSlam, ease: 'inout' },
    { t: 2.0, pose: READY, ease: 'inout' },
  ]);

  // ── SPECTRAL WAVE (phase 2): windup 0.9, cast 1.0, total 2.35 ────────────
  const windWave = wmod(READY2, {
    hipsOffset: [0.0, -0.14, -0.04],
    spine: [0.06, 0.12, 0.0], chest: [0.04, 0.14, 0.02], neck: [0.04, 0.0, 0.0], head: [0.1, 0.05, 0.0],
    clavR: [0.0, 0.12, -0.18], armR: [0.3, 0.2, -1.9], foreR: [-0.9, 0.0, -0.3], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.82, 0.52, 0.2, 0.2],
    armL: [-1.25, 0.0, 0.35], foreL: [-0.3, 0.0, -0.1], handL: [-0.2, 0.0, 0.0],
    thighL: [-0.36, 0.1, 0.2], shinL: [0.5, 0.0, 0.0], footL: [-0.14, 0.0, -0.08],
    thighR: [0.22, -0.1, -0.2], shinR: [0.46, 0.0, 0.0], footR: [-0.68, 0.0, 0.08],
    cloak1: [0.1, 0.0, 0.04], cloak2: [0.12, 0.0, 0.06], cloak3: [0.1, 0.0, 0.07], cloak4: [0.06, 0.0, 0.06], cloak5: [0.02, 0.0, 0.05],
  });
  const castWave = wmod(READY2, {
    hipsOffset: [0.0, -0.22, 0.14],
    spine: [0.34, 0.1, 0.0], chest: [0.34, 0.12, 0.02], neck: [0.06, 0.0, 0.0], head: [0.12, 0.05, 0.0],
    clavR: [0.0, -0.05, 0.12], armR: [-0.85, 0.25, -0.05], foreR: [-0.35, 0.0, 0.12], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.05, -0.1, 0.99, 0.2],
    armL: [0.25, 0.0, 0.7], foreL: [-0.5, 0.0, -0.2], handL: [-0.2, 0.0, 0.0],
    thighL: [-0.56, 0.1, 0.2], shinL: [0.75, 0.0, 0.0], footL: [-0.18, 0.0, -0.08],
    thighR: [0.36, -0.1, -0.2], shinR: [0.5, 0.0, 0.0], footR: [-0.8, 0.0, 0.08],
    cloak1: [0.36, 0.0, 0.03], cloak2: [0.44, 0.0, 0.03], cloak3: [0.42, 0.0, 0.04], cloak4: [0.36, 0.0, 0.04], cloak5: [0.28, 0.0, 0.03],
  });
  const SPECTRAL_WAVE = makeClip([
    { t: 0, pose: READY2 },
    { t: 0.45, pose: wmix(READY2, windWave, 0.6), ease: 'inout' },
    { t: 0.9, pose: windWave, ease: 'inout' },
    { t: 1.02, pose: castWave, ease: 'in' },
    { t: 1.24, pose: wmod(castWave, { spine: [0.38, 0.1, 0], chest: [0.38, 0.12, 0.02], armR: [-0.8, 0.25, -0.02] }), ease: 'out' },
    { t: 1.78, pose: settleSlam, ease: 'inout' },
    { t: 2.35, pose: READY2, ease: 'inout' },
  ]);

  // ── PHASE SHIFT (2.1s) ───────────────────────────────────────────────────
  const shiftRecoil = wmod(READY, {
    hipsOffset: [0.0, -0.16, -0.14],
    spine: [-0.3, 0.1, 0.06], chest: [-0.36, 0.12, 0.08], neck: [-0.14, 0.0, 0.0], head: [-0.34, 0.1, 0.08],
    armR: [0.05, 0.0, -1.05], foreR: [-0.45, 0.0, -0.1], weaponDir: [0.55, 0.52, -0.2, 0.3],
    armL: [-0.05, 0.0, 1.05], foreL: [-0.45, 0.0, 0.2],
    thighL: [-0.44, 0.1, 0.2], shinL: [0.64, 0.0, 0.0], thighR: [0.32, -0.1, -0.22], shinR: [0.5, 0.0, 0.0],
  });
  const shiftHunch = wmod(READY2, {
    hipsOffset: [0.0, -0.32, -0.02],
    spine: [0.42, 0.08, 0.0], chest: [0.42, -0.06, 0.02], neck: [0.2, 0.0, 0.0], head: [0.34, 0.06, 0.04],
    armR: [-0.55, 0.18, -0.55], foreR: [-1.05, 0.0, 0.3], weaponDir: [0.38, 0.3, 0.82, 0.2],
    armL: [-0.85, 0.18, 0.42], foreL: [-1.2, 0.0, -0.28],
    thighL: [-0.62, 0.1, 0.22], shinL: [0.85, 0.0, 0.0], footL: [-0.2, 0.0, -0.08],
    thighR: [0.34, -0.1, -0.24], shinR: [0.66, 0.0, 0.0], footR: [-0.95, 0.0, 0.09],
  });
  const shiftRoar = makePose({
    hipsOffset: [0.0, -0.12, -0.04],
    spine: [-0.2, 0.06, 0.0], chest: [-0.3, -0.06, 0.02], neck: [-0.16, 0.0, 0.0], head: [-0.38, 0.06, 0.04],
    clavR: [0.0, 0.08, -0.2], armR: [-0.1, 0.16, -1.3], foreR: [-0.5, 0.0, -0.3], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.78, 0.46, 0.25, 0.2],
    clavL: [0.0, -0.08, 0.2], armL: [-0.12, 0.1, 1.35], foreL: [-0.58, 0.0, 0.3], handL: [-0.45, 0.0, 0.0],
    thighL: [-0.44, 0.1, 0.24], shinL: [0.6, 0.0, 0.0], footL: [-0.14, 0.0, -0.08],
    thighR: [0.26, -0.1, -0.24], shinR: [0.48, 0.0, 0.0], footR: [-0.7, 0.0, 0.09],
    cloak1: [-0.22, 0.0, 0.05], cloak2: [-0.2, 0.0, 0.08], cloak3: [-0.12, 0.0, 0.09], cloak4: [-0.06, 0.0, 0.08], cloak5: [0.0, 0.0, 0.06],
    skirtL: [0.08, 0.0, 0.22], skirtR: [0.08, 0.0, -0.22], skirtF: [-0.1, 0.0, 0.1], skirtB: [0.18, 0.0, 0.0],
  });
  const PHASE_SHIFT = makeClip([
    { t: 0, pose: READY },
    { t: 0.28, pose: shiftRecoil, ease: 'out' },
    { t: 0.7, pose: shiftHunch, ease: 'inout' },
    { t: 1.15, pose: shiftRoar, ease: 'out' },
    { t: 1.58, pose: shiftRoar, ease: 'lin' },
    { t: 2.1, pose: READY2, ease: 'inout' },
  ]);

  // ── STAGGER (0.85s) ──────────────────────────────────────────────────────
  const stagDeep = wmod(READY, {
    hipsOffset: [0.0, -0.14, -0.18],
    spine: [-0.34, 0.14, 0.08], chest: [-0.4, 0.16, 0.1], neck: [-0.16, 0.0, 0.0], head: [-0.44, 0.12, 0.1],
    armR: [0.12, 0.0, -1.1], foreR: [-0.55, 0.0, 0.0], weaponDir: [0.62, 0.42, -0.2, 0.3],
    armL: [0.0, 0.0, 1.15], foreL: [-0.6, 0.0, 0.15],
    thighL: [-0.46, 0.1, 0.22], shinL: [0.68, 0.0, 0.0], footL: [-0.18, 0.0, -0.08],
    thighR: [0.36, -0.1, -0.24], shinR: [0.54, 0.0, 0.0], footR: [-0.88, 0.0, 0.09],
    cloak1: [-0.16, 0.0, 0.04], cloak2: [-0.2, 0.0, 0.06], cloak3: [-0.22, 0.0, 0.07], cloak4: [-0.18, 0.0, 0.06], cloak5: [-0.12, 0.0, 0.05],
  });
  const stagRecoil = wmod(stagDeep, { hipsOffset: [0.0, -0.12, -0.12], spine: [-0.24, 0.12, 0.06], chest: [-0.3, 0.14, 0.08], head: [-0.3, 0.1, 0.08] });
  const STAGGER = makeClip([
    { t: 0, pose: stagDeep },
    { t: 0.2, pose: stagRecoil, ease: 'out' },
    { t: 0.85, pose: READY, ease: 'inout' },
  ]);

  // ── DEATH (3.1s) ─────────────────────────────────────────────────────────
  const death1 = wmod(READY, {
    hipsOffset: [0.0, -0.16, -0.14],
    spine: [-0.34, 0.12, 0.06], chest: [-0.4, 0.14, 0.08], neck: [-0.14, 0.0, 0.0], head: [-0.46, 0.12, 0.1],
    armR: [0.1, 0.0, -1.1], foreR: [-0.55, 0.0, 0.0], weaponDir: [0.7, 0.42, -0.25, 0.3],
    armL: [0.0, 0.0, 1.2], foreL: [-0.55, 0.0, 0.2],
    thighL: [-0.46, 0.1, 0.22], shinL: [0.68, 0.0, 0.0], thighR: [0.36, -0.1, -0.24], shinR: [0.54, 0.0, 0.0],
    cloak1: [-0.18, 0.0, 0.04], cloak2: [-0.22, 0.0, 0.06], cloak3: [-0.24, 0.0, 0.07], cloak4: [-0.2, 0.0, 0.06], cloak5: [-0.14, 0.0, 0.05],
  });
  const death2 = makePose({
    hipsOffset: [0.02, -0.62, 0.06],
    spine: [0.36, 0.1, 0.06], chest: [0.38, 0.08, 0.06], neck: [0.2, 0.0, 0.0], head: [0.42, 0.12, 0.08],
    thighL: [-1.0, 0.1, 0.24], shinL: [1.32, 0.0, 0.0], footL: [-0.14, 0.0, -0.08],
    thighR: [-0.3, -0.1, -0.22], shinR: [1.55, 0.0, 0.0], footR: [0.75, 0.0, 0.06],
    armR: [-0.35, 0.0, -0.55], foreR: [-0.6, 0.0, 0.1], weaponDir: [0.58, 0.0, 0.6, 0.3],
    armL: [-0.35, 0.0, 0.55], foreL: [-0.65, 0.0, -0.2],
    cloak1: [0.18, 0.0, 0.04], cloak2: [0.26, 0.0, 0.07], cloak3: [0.34, 0.0, 0.09], cloak4: [0.4, 0.0, 0.09], cloak5: [0.44, 0.0, 0.07],
    skirtL: [-0.1, 0.0, 0.24], skirtR: [0.28, 0.0, -0.24], skirtF: [-0.72, 0.0, 0.06], skirtB: [0.52, 0.0, 0.0],
  });
  const death3 = makePose({
    hipsOffset: [0.03, -1.0, 0.14],
    spine: [0.56, 0.08, 0.08], chest: [0.56, 0.06, 0.06], neck: [0.28, 0.0, 0.0], head: [0.6, 0.12, 0.1],
    thighL: [-1.48, 0.12, 0.28], shinL: [1.9, 0.0, 0.0], footL: [0.35, 0.0, -0.08],
    thighR: [-1.32, -0.12, -0.28], shinR: [2.0, 0.0, 0.0], footR: [0.9, 0.0, 0.06],
    armR: [-0.95, 0.0, -0.55], foreR: [-0.5, 0.0, 0.14], weaponDir: [0.62, -0.7, 0.35, 0.2],
    armL: [-0.85, 0.0, 0.55], foreL: [-0.7, 0.0, -0.25],
    cloak1: [0.3, 0.0, 0.06], cloak2: [0.4, 0.0, 0.1], cloak3: [0.5, 0.0, 0.12], cloak4: [0.56, 0.0, 0.12], cloak5: [0.58, 0.0, 0.1],
    skirtL: [-0.5, 0.0, 0.26], skirtR: [-0.42, 0.0, -0.26], skirtF: [-1.1, 0.0, 0.05], skirtB: [0.8, 0.0, 0.0],
  });
  const death4 = wmod(death3, {
    hipsOffset: [0.05, -1.34, 0.32],
    spine: [0.78, 0.06, 0.1], chest: [0.72, 0.05, 0.08], head: [0.7, 0.16, 0.12],
    armR: [-1.28, 0.0, -0.7], foreR: [-0.45, 0.0, 0.15], weaponDir: [0.84, -0.5, 0.2, 0.2],
    armL: [-1.15, 0.0, 0.68], foreL: [-0.6, 0.0, -0.25],
    cloak1: [0.46, 0.0, 0.1], cloak2: [0.58, 0.0, 0.14], cloak3: [0.68, 0.0, 0.16], cloak4: [0.72, 0.0, 0.14], cloak5: [0.74, 0.0, 0.12],
    skirtL: [-0.9, 0.0, 0.28], skirtR: [-0.82, 0.0, -0.28], skirtF: [-1.3, 0.0, 0.05], skirtB: [1.0, 0.0, 0.0],
  });
  const death5 = wmod(death4, {
    hipsOffset: [0.06, -1.46, 0.4],
    spine: [0.86, 0.05, 0.12], chest: [0.78, 0.04, 0.1], head: [0.78, 0.18, 0.14],
    armR: [-1.4, 0.0, -0.82], armL: [-1.28, 0.0, 0.8],
    weaponDir: [0.92, -0.36, 0.12, 0.2],
    cloak1: [0.54, 0.0, 0.12], cloak2: [0.68, 0.0, 0.16], cloak3: [0.8, 0.0, 0.18], cloak4: [0.86, 0.0, 0.16], cloak5: [0.88, 0.0, 0.14],
  });
  const DEATH = makeClip([
    { t: 0, pose: READY },
    { t: 0.28, pose: death1, ease: 'out' },
    { t: 0.85, pose: death2, ease: 'inout' },
    { t: 1.55, pose: death3, ease: 'in' },
    { t: 2.3, pose: death4, ease: 'in' },
    { t: 3.1, pose: death5, ease: 'out' },
  ]);

  _poses = {
    READY, READY2, DORMANT,
    INTRO, SLAM, SLAM_FAST, SWEEP, SWEEP_BACK, LUNGE, SPECTRAL_WAVE, PHASE_SHIFT, STAGGER, DEATH,
    CLIPS: {
      slam: SLAM, slamFast: SLAM_FAST, sweep: SWEEP, sweepBack: SWEEP_BACK, lunge: LUNGE,
      wave: SPECTRAL_WAVE, stagger: STAGGER, intro: INTRO, phaseShift: PHASE_SHIFT, death: DEATH,
    },
    TIMES: {
      slam: { hit: 1.09, dur: 2.45 },
      slamFast: { hit: 0.77, dur: 1.9 },
      sweep: { hit: 0.94, dur: 2.05 },
      sweepBack: { hit: 0.55, dur: 1.65 },
      lunge: { hit: 0.68, dur: 2.0, dashEnd: 1.04 },
      wave: { hit: 1.02, dur: 2.35 },
    },
  };
  return _poses;
}

export function getWardenTimes() {
  return getWardenPoses().TIMES;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Animation + core/halo FX driver
// ─────────────────────────────────────────────────────────────────────────────
const _scratch = new Float32Array(POSE_SIZE);
const _cGold = new THREE.Color(1.0, 0.7, 0.34);
const _cTeal = new THREE.Color(0.42, 0.95, 0.86);
const _cTmp = new THREE.Color();

export function animateWarden(rig, view, dt, elapsed) {
  const poses = getWardenPoses();
  const out = _scratch;
  const rage = view.rage || 0;
  const p2 = view.phase === 2 ? 1 : 0;
  let lambda = 10;

  switch (view.state) {
    case 'dormant': {
      copyPose(out, poses.DORMANT);
      const b = Math.sin(elapsed * 0.85 + 0.3);
      addPartial(out, {
        spine: [b * 0.02, 0, 0], chest: [Math.sin(elapsed * 0.7 + 0.9) * 0.028, 0, 0],
        head: [Math.sin(elapsed * 0.55 + 1.4) * 0.02, 0, 0],
        cloak3: [Math.sin(elapsed * 0.9 + 0.4) * 0.05, 0, 0], cloak4: [Math.sin(elapsed * 1.0 + 0.9) * 0.07, 0, 0], cloak5: [Math.sin(elapsed * 1.1 + 1.4) * 0.09, 0, 0],
      });
      lambda = 5;
      break;
    }
    case 'intro': {
      sampleClip(poses.INTRO, view.t, out);
      lambda = view.t > 2.9 ? 14 : 11;
      break;
    }
    case 'phaseShift': {
      sampleClip(poses.PHASE_SHIFT, view.t, out);
      lambda = view.t > 0.5 && view.t < 1.6 ? 16 : 12;
      break;
    }
    case 'attack': {
      const clip = poses.CLIPS[view.move] || poses.SLAM;
      sampleClip(clip, view.moveT, out);
      const tm = poses.TIMES[view.move] || { hit: 1, dur: 2 };
      if (view.flinch > 0.001 && view.moveT > tm.hit) addFlinch(out, view.flinch * 0.7 * (1 - smoothstep(tm.hit + 0.2, tm.dur, view.moveT)));
      lambda = view.moveT < tm.hit - 0.03 ? 16 : view.moveT < tm.hit + 0.26 ? 34 : 12;
      break;
    }
    case 'stagger': {
      sampleClip(poses.STAGGER, view.t, out);
      lambda = 30;
      break;
    }
    case 'dying': {
      sampleClip(poses.DEATH, view.t, out);
      addPartial(out, {
        chest: [Math.sin(view.t * 21) * 0.024 * (1 - smoothstep(0, 2.4, view.t)), 0, 0],
        head: [Math.sin(view.t * 17 + 1) * 0.028 * (1 - smoothstep(0, 2.2, view.t)), 0, 0],
      });
      lambda = 9;
      break;
    }
    case 'dead':
    default: {
      sampleClip(poses.DEATH, 3.1, out);
      lambda = 5;
      break;
    }
  }

  if (view.state === 'combat') {
    copyPose(out, p2 ? poses.READY2 : poses.READY);
    applyWardenLocomotion(out, elapsed, view.walkPhase, view.moveSpeed, p2, rage);
    if (view.flinch > 0.001) addFlinch(out, view.flinch, 1);
    lambda = 11 + Math.min(6, view.moveSpeed * 1.8);
  }

  rig.animator.update(dt, out, lambda);

  // ── EMISSIVE & FX DRIVE ─────────────────────────────────────────────────
  let glow = 0.12;
  let rim = 0;
  let corePower = 0.12;
  let lightPower = 1.5;
  let haloPower = 0.1;
  let eyeOp = 0.08;
  const core = rig.core;
  const halo = rig.halo;

  switch (view.state) {
    case 'dormant':
      glow = 0.12 + 0.03 * Math.sin(elapsed * 1.0);
      corePower = 0.1 + 0.05 * Math.sin(elapsed * 1.2);
      lightPower = 1.5;
      haloPower = 0.08;
      eyeOp = 0.05;
      break;
    case 'intro': {
      const t = view.t;
      const rise = smoothstep(0.1, 1.2, t);
      const roarT = smoothstep(1.9, 2.3, t) * (1 - smoothstep(2.8, 3.4, t));
      glow = 0.14 + 2.4 * rise + 1.6 * roarT;
      corePower = 0.12 + 1.6 * rise + 1.8 * roarT;
      lightPower = 1.5 + 16 * rise + 14 * roarT;
      haloPower = 0.08 + 0.75 * rise + 1.2 * roarT;
      eyeOp = 0.06 + 0.55 * rise;
      rim = 0.5 * rise + 1.8 * roarT;
      break;
    }
    case 'phaseShift': {
      const t = view.t;
      const peak = smoothstep(0.55, 1.2, t) * (1 - smoothstep(1.5, 2.05, t));
      glow = 0.9 + 2.6 * peak + 1.2 * rage;
      corePower = 1.6 + 2.8 * peak + 1.0 * rage;
      lightPower = 8 + 22 * peak + 5 * rage;
      haloPower = 0.8 + 1.6 * peak + 1.0 * rage;
      eyeOp = 0.5 + 0.4 * peak;
      rim = 0.9 + 2.6 * peak + 1.4 * rage;
      break;
    }
    case 'attack': {
      const c = view.charge || 0;
      glow = 1.0 + 2.8 * c + 1.2 * rage;
      corePower = 1.3 + 2.6 * c + 1.1 * rage;
      lightPower = 7 + 16 * c + 6 * rage;
      haloPower = 0.75 + 0.7 * c + 1.0 * rage;
      eyeOp = 0.55 + 0.35 * c;
      rim = 0.7 + 2.8 * c + 1.4 * rage;
      break;
    }
    case 'stagger':
      glow = 0.55 + 0.6 * rage;
      corePower = 0.7 + 0.5 * rage;
      lightPower = 4 + 3 * rage;
      haloPower = 0.4 + 0.4 * rage;
      eyeOp = 0.25;
      rim = 0.2;
      break;
    case 'dying': {
      const t = view.t;
      const flare = smoothstep(0.15, 0.8, t) * (1 - smoothstep(0.9, 2.1, t));
      const fade = 1 - smoothstep(1.3, 3.0, t);
      glow = 0.8 + 2.6 * flare * fade;
      corePower = (0.8 + 3.6 * flare) * fade;
      lightPower = (5 + 26 * flare) * fade;
      haloPower = (0.5 + 1.8 * flare) * fade;
      eyeOp = 0.35 * fade;
      rim = 1.2 * fade;
      break;
    }
    default:
      glow = 0.5; corePower = 0.6; lightPower = 4; haloPower = 0.4; eyeOp = 0.2;
  }

  rig.shared.glow.value = glow;
  rig.shared.rage.value = rage;
  rig.shared.rim.value = rim;
  if (rig.materials.weapon?.userData.rimUniform) rig.materials.weapon.userData.rimUniform.value = rim;

  // Colour: gold → teal as the Warden gives itself to the Eclipse
  _cTmp.copy(_cGold).lerp(_cTeal, clamp(rage * 0.85 + (view.state === 'dying' ? 0.35 : 0), 0, 1));
  rig.materials.glow.emissive.copy(_cTmp);
  core.matRing.color.setRGB(2.6 * _cTmp.r + 0.6, 2.0 * _cTmp.g + 0.2, 1.6 * _cTmp.b + 0.2);
  core.matHalo.color.setRGB(2.0 * _cTmp.r, 1.5 * _cTmp.g, 1.0 * _cTmp.b);
  halo.matRing.color.setRGB(2.4 * _cTmp.r + 0.4, 1.8 * _cTmp.g + 0.1, 1.4 * _cTmp.b + 0.1);
  halo.matSprite.color.setRGB(1.7 * _cTmp.r, 1.3 * _cTmp.g, 0.9 * _cTmp.b);

  // Core animation
  const pulse = 1 + 0.1 * Math.sin(elapsed * 2.6) + 0.06 * Math.sin(elapsed * 5.7);
  core.group.visible = view.state !== 'dead' && !(view.state === 'dying' && view.t > 2.7);
  core.ring.rotation.z = elapsed * 0.5 + rage * 1.5;
  core.ring.scale.setScalar((0.72 + 0.55 * corePower) * pulse);
  core.spikes.rotation.z = -elapsed * 0.35;
  core.spikes.scale.setScalar(0.55 + 0.62 * corePower * pulse);
  core.spikes.visible = corePower > 0.35;
  core.halo.scale.setScalar(0.5 + 0.9 * corePower * pulse);
  core.matHalo.opacity = clamp(0.15 + 0.5 * corePower, 0, 0.95);
  core.matRing.opacity = clamp(0.25 + 0.5 * corePower, 0, 1);
  core.light.intensity = lightPower * (0.9 + 0.1 * Math.sin(elapsed * 7.3));
  core.light.color.copy(_cTmp).lerp(new THREE.Color(1, 0.78, 0.46), 0.35);
  core.light.distance = 16 + 6 * rage;

  // Halo animation (behind the helm)
  halo.group.rotation.z = elapsed * 0.22 + rage * elapsed * 0.55;
  const hs = (0.72 + 0.5 * haloPower) * (1 + 0.04 * Math.sin(elapsed * 1.9));
  halo.group.scale.setScalar(hs);
  halo.ring.rotation.z = -elapsed * 0.8;
  const haloAlpha = clamp(0.1 + 0.62 * haloPower, 0, 1);
  halo.matRing.opacity = haloAlpha;
  halo.matSprite.opacity = clamp(0.08 + 0.42 * haloPower, 0, 0.85);
  halo.matDark.opacity = 1;
  halo.group.visible = view.state !== 'dead' && !(view.state === 'dying' && view.t > 2.5);
  if (view.state === 'dying') {
    const t = view.t;
    halo.group.scale.setScalar(hs * (1 + 0.9 * smoothstep(0.2, 2.2, t)));
  }
  rig.eyeHalo.material.opacity = eyeOp;
  rig.eyeHalo.material.color.copy(_cTmp).lerp(new THREE.Color(1, 0.86, 0.62), 0.5);
  rig.eyeHalo.scale.set(1 + 0.08 * Math.sin(elapsed * 3.3), 1 + 0.08 * Math.sin(elapsed * 3.3), 1);
}

function addFlinch(out, amount, scale = 1) {
  const a = amount * scale;
  addPartial(out, {
    spine: [-0.16 * a, 0.06 * a, 0.04 * a],
    chest: [-0.2 * a, 0.08 * a, 0.05 * a],
    neck: [-0.07 * a, 0, 0],
    head: [-0.24 * a, 0.06 * a, 0.06 * a],
    armR: [0.12 * a, 0, -0.22 * a],
    armL: [0.08 * a, 0, 0.25 * a],
    hipsOffset: [0, 0, -0.06 * a],
    cloak1: [-0.12 * a, 0, 0.04 * a], cloak2: [-0.16 * a, 0, 0.05 * a], cloak3: [-0.16 * a, 0, 0.05 * a],
  });
}

function applyWardenLocomotion(out, elapsed, walkPhase, speed, p2, rage) {
  const amp = clamp(speed / 2.6, 0, 1);
  const sw = Math.sin(walkPhase);
  const br = Math.sin(elapsed * 1.05);
  const br2 = Math.sin(elapsed * 1.05 + 0.7);
  addPartial(out, {
    spine: [br * 0.03 + 0.09 * amp, 0, 0],
    chest: [br2 * 0.034 + 0.03 * amp, 0.09 * sw * amp, 0],
    neck: [Math.sin(elapsed * 0.8 + 0.3) * 0.02, -0.05 * sw * amp, 0],
    head: [Math.sin(elapsed * 0.7 + 1.0) * 0.03, -0.07 * sw * amp, 0],
    hipsOffset: [0.035 * sw * amp, -0.045 * amp + 0.04 * Math.cos(walkPhase * 2) * amp + br * 0.008, 0],
    thighL: [-0.46 * sw * amp, 0, 0],
    thighR: [0.46 * sw * amp, 0, 0],
    shinL: [(0.1 + 0.62 * Math.max(0, -sw)) * amp, 0, 0],
    shinR: [(0.1 + 0.62 * Math.max(0, sw)) * amp, 0, 0],
    footL: [(0.36 * sw - 0.1 * Math.max(0, -sw)) * amp, 0, 0],
    footR: [(-0.36 * sw - 0.1 * Math.max(0, sw)) * amp, 0, 0],
    armL: [0.32 * sw * amp + Math.sin(elapsed * 1.0 + 0.5) * 0.045, 0, 0.05 * amp + 0.03 * Math.sin(elapsed * 0.9)],
    foreL: [0.12 * sw * amp, 0, 0],
    armR: [-0.1 * sw * amp + Math.sin(elapsed * 0.9) * 0.04, 0, -0.05 * amp],
    foreR: [0.04 * sw * amp, 0, 0],
    skirtL: [-0.26 * sw * amp, 0, 0.03 * amp + 0.03 * Math.sin(elapsed * 1.0)],
    skirtR: [0.26 * sw * amp, 0, -0.03 * amp - 0.03 * Math.sin(elapsed * 1.0 + 0.4)],
    skirtF: [-0.16 * Math.max(0, sw) * amp, 0, 0],
    skirtB: [0.2 * amp + 0.12 * sw * amp, 0, 0],
    cloak1: [0.16 * amp + 0.07 * Math.sin(elapsed * 1.15) + rage * 0.1, 0.04 * sw * amp, 0.04 * Math.sin(elapsed * 0.9)],
    cloak2: [0.14 * amp + 0.1 * Math.sin(elapsed * 1.25 + 0.6) + rage * 0.08, 0.05 * sw * amp, 0.05 * Math.sin(elapsed * 1.0 + 0.4)],
    cloak3: [0.12 * amp + 0.13 * Math.sin(elapsed * 1.35 + 1.1) + rage * 0.06, 0.05 * sw * amp, 0.06 * Math.sin(elapsed * 1.1 + 0.8)],
    cloak4: [0.1 * amp + 0.15 * Math.sin(elapsed * 1.45 + 1.6) + rage * 0.04, 0.04 * sw * amp, 0.06 * Math.sin(elapsed * 1.2 + 1.2)],
    cloak5: [0.08 * amp + 0.18 * Math.sin(elapsed * 1.55 + 2.1) + rage * 0.02, 0.03 * sw * amp, 0.06 * Math.sin(elapsed * 1.3 + 1.6)],
  });
  out[WEAPON_OFF] += Math.sin(elapsed * 0.85 + 0.4) * 0.022;
  out[WEAPON_OFF + 1] += Math.sin(elapsed * 0.95) * 0.014;
}
