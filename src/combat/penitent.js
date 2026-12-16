// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — The Hollow Penitents
//  Gaunt undead crusaders: tattered oxblood/charcoal robes, corroded dark iron,
//  antlered hooded helms with pale-gold eye slits, jagged greatsword or halberd.
//  Fully procedural skinned model + pose-clip procedural animation.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/utils.js';
import {
  makePose, applyPartial, addPartial, copyPose, blendPose, makeClip, sampleClip,
  BONE_INDEX, HIPS_OFF, WEAPON_OFF, POSE_SIZE,
  createSkeleton, SkinnedBuilder, RigAnimator, makeFalloffWeights,
  tube, lathe, clothPanel, extrude, bladeGeometry, chainGeometry, rivetsGeometry, xf,
} from './rigkit.js';
import {
  getSurfaces, patchCharacterMaterial, makeCharacterUniforms, getGlowTexture,
} from './materials.js';

// Bind-pose skeleton (facing +Z, +X = character's left, feet at y=0)
const PENITENT_BONES = [
  { name: 'hips', parent: null, pos: [0, 1.0, 0] },
  { name: 'spine', parent: 'hips', pos: [0, 0.15, 0.01] },
  { name: 'chest', parent: 'spine', pos: [0, 0.23, 0.01] },
  { name: 'neck', parent: 'chest', pos: [0, 0.26, 0.02] },
  { name: 'head', parent: 'neck', pos: [0, 0.10, 0.03] },
  { name: 'clavL', parent: 'chest', pos: [0.08, 0.22, 0.0] },
  { name: 'armL', parent: 'clavL', pos: [0.16, 0.02, 0.0] },
  { name: 'foreL', parent: 'armL', pos: [0, -0.34, 0.0] },
  { name: 'handL', parent: 'foreL', pos: [0, -0.32, 0.02] },
  { name: 'clavR', parent: 'chest', pos: [-0.08, 0.22, 0.0] },
  { name: 'armR', parent: 'clavR', pos: [-0.16, 0.02, 0.0] },
  { name: 'foreR', parent: 'armR', pos: [0, -0.34, 0.0] },
  { name: 'handR', parent: 'foreR', pos: [0, -0.32, 0.02] },
  { name: 'weapon', parent: 'handR', pos: [0, -0.06, 0.05] },
  { name: 'thighL', parent: 'hips', pos: [0.13, -0.03, 0] },
  { name: 'shinL', parent: 'thighL', pos: [0, -0.46, 0.01] },
  { name: 'footL', parent: 'shinL', pos: [0, -0.45, -0.01] },
  { name: 'thighR', parent: 'hips', pos: [-0.13, -0.03, 0] },
  { name: 'shinR', parent: 'thighR', pos: [0, -0.46, 0.01] },
  { name: 'footR', parent: 'shinR', pos: [0, -0.45, -0.01] },
  { name: 'cloak1', parent: 'chest', pos: [0, 0.16, -0.15] },
  { name: 'cloak2', parent: 'cloak1', pos: [0, -0.30, -0.03] },
  { name: 'cloak3', parent: 'cloak2', pos: [0, -0.30, -0.02] },
  { name: 'cloak4', parent: 'cloak3', pos: [0, -0.30, -0.01] },
  { name: 'cloak5', parent: 'cloak4', pos: [0, -0.30, 0] },
  { name: 'skirtL', parent: 'hips', pos: [0.16, -0.03, 0.02] },
  { name: 'skirtR', parent: 'hips', pos: [-0.16, -0.03, 0.02] },
  { name: 'skirtF', parent: 'hips', pos: [0.04, -0.03, 0.14] },
  { name: 'skirtB', parent: 'hips', pos: [-0.04, -0.03, -0.13] },
];

const GRIP = [-0.24, 0.90, 0.08];
const CLOTH_HEM = (x, y, z) => {
  const f = smoothstep(0.8, 0.12, y);
  return [1 - 0.34 * f, 1 - 0.38 * f, 1 - 0.42 * f];
};
const OX = [1.95, 0.6, 0.53];
const OX_DARK = [1.45, 0.48, 0.44];
const DARK = [0.86, 0.82, 0.84];
const DARKER = [0.6, 0.58, 0.62];
const LEATHER = [0.56, 0.46, 0.4];

function createPenitentMaterials(shared) {
  const S = getSurfaces();
  const mk = (surf, o = {}, p = {}) => patchCharacterMaterial(new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 1, metalness: 1,
    map: surf.map, normalMap: surf.normalMap, roughnessMap: surf.roughMap, metalnessMap: surf.roughMap,
    normalScale: new THREE.Vector2(1.25, 1.25), envMapIntensity: 1.45,
    side: THREE.DoubleSide, dithering: true, ...o,
  }), shared, p);

  return {
    armor: mk(S.iron, {}, { edgeColor: [1.8, 0.7, 0.2], rageColor: [0.25, 0.85, 0.78], rageMul: 0.5, rimColor: [1.2, 0.55, 0.18] }),
    cloth: mk(S.cloth, { envMapIntensity: 0.78, normalScale: new THREE.Vector2(1.05, 1.05) },
      { edgeColor: [2.0, 0.62, 0.16], rageColor: [0.2, 0.8, 0.75], rageMul: 0.36, rimColor: [0.9, 0.4, 0.14] }),
    bone: mk(S.bone, { envMapIntensity: 0.98 }, { edgeColor: [1.8, 0.72, 0.24], rageColor: [0.25, 0.85, 0.78], rageMul: 0.4, rimColor: [1.0, 0.5, 0.18] }),
    weapon: mk(S.steel, { envMapIntensity: 1.6, normalScale: new THREE.Vector2(1.15, 1.15) },
      { edgeColor: [2.2, 0.85, 0.22], rageColor: [0.25, 0.9, 0.82], rageMul: 0.7, rimColor: [1.6, 0.62, 0.18] }),
    glow: patchCharacterMaterial(new THREE.MeshStandardMaterial({
      color: 0x0a0806, emissive: new THREE.Color(0xffd48a), emissiveIntensity: 3.4,
      roughness: 0.5, metalness: 0, vertexColors: true, side: THREE.DoubleSide,
    }), shared, { edgeColor: [2.2, 1.0, 0.35] }),
  };
}

// ── Body geometry ────────────────────────────────────────────────────────────
function buildBody(b, weaponType) {
  const add = (mat, bone, geo, transform, extra) => b.add(geo, mat, bone, { transform, ...extra });

  // ══ TORSO ════════════════════════════════════════════════════════════════
  // Under-robe
  add('cloth', 'chest', lathe(
    [[0.125, 1.06], [0.14, 1.16], [0.165, 1.30], [0.18, 1.44], [0.175, 1.55], [0.13, 1.63], [0.072, 1.67]],
    { segments: 16, sx: 1.12, sz: 0.84, uvScale: [2, 2], displace: (x, y, z) => [x + Math.sin(y * 17 + x * 9) * 0.007, y, z + Math.sin(y * 12 + 1.3) * 0.006] },
  ), null, { tint: DARKER });

  // Cuirass shell
  add('armor', 'chest', lathe(
    [[0.148, 1.15], [0.176, 1.20], [0.192, 1.29], [0.202, 1.38], [0.204, 1.47], [0.188, 1.55], [0.145, 1.60], [0.10, 1.63]],
    { segments: 20, sx: 1.08, sz: 0.88, uvScale: [2.4, 1.6], displace: (x, y, z) => {
      const d = Math.sin(y * 21 + x * 14) * 0.006 + Math.sin(x * 26 - y * 9) * 0.004;
      return [x + x * d * 5, y, z + z * d * 5];
    } },
  ), null, { tint: [0.94, 0.95, 1.0] });
  // fluted lames (three overlapping bands)
  for (const [y0, y1, y2, y3, rx] of [[1.175, 1.195, 1.23, 1.25, 0.212], [1.285, 1.305, 1.34, 1.36, 0.218], [1.40, 1.42, 1.455, 1.475, 0.215]]) {
    add('armor', 'chest', lathe([[rx - 0.022, y0], [rx, y1], [rx, y2], [rx - 0.024, y3]], {
      segments: 20, sx: 1.08 + (rx - 0.2) * 0.4, sz: 0.9, uvScale: [2.2, 0.5],
    }), null, { tint: [1.06, 1.05, 1.08] });
  }
  // keel ridge down the breastplate
  add('armor', 'chest', tube(
    [[0, 1.19, 0.175], [0, 1.31, 0.196], [0, 1.44, 0.20], [0, 1.56, 0.17]],
    [0.018, 0.03, 0.034, 0.018], { radial: 6, segments: 10 },
  ), null, { tint: [1.1, 1.08, 1.1] });
  // shoulder yoke
  add('armor', 'chest', lathe([[0.155, 1.54], [0.195, 1.575], [0.185, 1.615], [0.135, 1.645]], { segments: 18, sx: 1.06, sz: 0.9, uvScale: [2, 0.5] }), null, { tint: [0.95, 0.94, 0.98] });
  // gorget
  add('armor', 'chest', lathe([[0.085, 1.62], [0.118, 1.65], [0.122, 1.69], [0.098, 1.72]], { segments: 14, sx: 1.0, sz: 1.0, uvScale: [1.5, 0.5] }), null, { tint: [1.02, 1.0, 1.02] });

  // ember cracks in the cuirass (glow)
  add('glow', 'chest', tube([[0.082, 1.47, 0.183], [0.1, 1.42, 0.192], [0.074, 1.37, 0.198], [0.092, 1.32, 0.193]], [0.006, 0.008, 0.007, 0.004], { radial: 4, segments: 8 }), null, { tint: [1, 0.85, 0.7] });
  add('glow', 'chest', tube([[-0.1, 1.44, 0.183], [-0.083, 1.39, 0.194], [-0.108, 1.34, 0.19]], [0.006, 0.008, 0.004], { radial: 4, segments: 6 }), null, { tint: [1, 0.8, 0.65] });
  // chest eclipse medallion
  add('armor', 'chest', new THREE.TorusGeometry(0.048, 0.011, 6, 16), { pos: [0, 1.505, 0.202] }, { tint: [1.15, 1.05, 0.95] });
  add('glow', 'chest', new THREE.SphereGeometry(0.017, 8, 6), { pos: [0, 1.505, 0.205] }, { tint: [1, 0.85, 0.65] });
  // side studs
  add('armor', 'chest', rivetsGeometry([[-0.17, 1.52, 0.1], [0.17, 1.52, 0.1], [-0.19, 1.31, 0.09], [0.19, 1.31, 0.09], [-0.11, 1.6, 0.12], [0.11, 1.6, 0.12]], 0.015), null, { tint: [1.1, 1.08, 1.12] });

  // chest chain (left shoulder → right hip)
  add('armor', 'chest', chainGeometry([[0.17, 1.58, 0.1], [0.09, 1.47, 0.19], [0.0, 1.41, 0.212], [-0.1, 1.33, 0.195], [-0.18, 1.25, 0.1]], { linkR: 0.024, tubeR: 0.0065, spacing: 0.042 }), null, { tint: [0.9, 0.9, 0.95] });
  // waist chain + belt
  add('armor', 'hips', chainGeometry([[-0.19, 1.12, 0.05], [-0.11, 1.065, 0.15], [0.0, 1.04, 0.18], [0.11, 1.065, 0.15], [0.19, 1.12, 0.05]], { linkR: 0.024, tubeR: 0.0065, spacing: 0.042 }), null, { tint: [0.9, 0.9, 0.95] });
  add('cloth', 'hips', lathe([[0.152, 1.015], [0.176, 1.045], [0.176, 1.09], [0.155, 1.12]], { segments: 16, sx: 1.12, sz: 0.9, uvScale: [2, 0.6] }), null, { tint: OX_DARK });
  add('armor', 'hips', new THREE.BoxGeometry(0.075, 0.07, 0.03), { pos: [0, 1.065, 0.172] }, { tint: [1.15, 1.06, 0.95] });
  add('glow', 'hips', new THREE.SphereGeometry(0.014, 6, 5), { pos: [0, 1.065, 0.19] }, { tint: [1, 0.85, 0.65] });

  // ══ SHOULDER MANTLE / COWL DRAPE ═════════════════════════════════════════
  const cloakW = makeFalloffWeights(['cloak1', 'cloak2', 'cloak3', 'cloak4', 'cloak5'], 1.6, 0.1);
  add('cloth', 'chest', clothPanel({ width: 0.62, length: 0.38, segW: 9, segL: 6, taper: 1.06, flare: 0.16, foldAmp: 0.026, foldFreq: 2.1, billow: 0.02, tatter: 0.44, seed: 4, uvScale: [1.5, 0.8] }), { pos: [0, 1.685, -0.045], rot: [0.35, Math.PI, 0] }, { tint: DARK, colorFn: CLOTH_HEM });
  add('cloth', 'chest', clothPanel({ width: 0.3, length: 0.36, segW: 6, segL: 6, taper: 0.94, foldAmp: 0.024, foldFreq: 1.8, billow: 0.02, tatter: 0.42, seed: 5, uvScale: [0.9, 0.8] }), { pos: [0.2, 1.67, 0.02], rot: [0.1, 0.16, 0.52] }, { tint: DARK, colorFn: CLOTH_HEM });
  add('cloth', 'chest', clothPanel({ width: 0.3, length: 0.36, segW: 6, segL: 6, taper: 0.94, foldAmp: 0.024, foldFreq: 1.9, billow: 0.02, tatter: 0.42, seed: 6, uvScale: [0.9, 0.8] }), { pos: [-0.2, 1.67, 0.02], rot: [0.1, -0.16, -0.52] }, { tint: DARK, colorFn: CLOTH_HEM });
  // oxblood strips hanging from the collar
  add('cloth', 'chest', clothPanel({ width: 0.085, length: 0.36, segW: 3, segL: 7, taper: 0.82, tatter: 0.5, foldAmp: 0.018, foldFreq: 1.4, seed: 7 }), { pos: [0.085, 1.63, 0.125], rot: [0.12, 0.05, 0.08] }, { tint: OX, colorFn: CLOTH_HEM });
  add('cloth', 'chest', clothPanel({ width: 0.075, length: 0.29, segW: 3, segL: 7, taper: 0.82, tatter: 0.5, foldAmp: 0.018, foldFreq: 1.5, seed: 8 }), { pos: [-0.085, 1.63, 0.125], rot: [0.12, -0.05, -0.08] }, { tint: OX_DARK, colorFn: CLOTH_HEM });

  // ══ HEAD ═════════════════════════════════════════════════════════════════
  add('cloth', 'neck', tube([[0, 1.6, 0.02], [0, 1.68, 0.025], [0, 1.77, 0.03]], 0.062, { radial: 8, segments: 5 }), null, { tint: DARKER });
  // hood shell with recessed face opening
  add('cloth', 'head', lathe(
    [[0.205, 1.63], [0.188, 1.72], [0.168, 1.80], [0.16, 1.9], [0.15, 1.98], [0.118, 2.05], [0.064, 2.105], [0.022, 2.135]],
    {
      segments: 20, sx: 1.0, sz: 1.06, uvScale: [2, 1.3],
      displace: (x, y, z, a, t, r) => {
        let zz = z, xx = x;
        const front = Math.max(0, z) / Math.max(0.01, r);
        const open = smoothstep(1.68, 1.78, y) * (1 - smoothstep(1.93, 2.01, y));
        zz -= front * 0.062 * open;
        // peak droops forward
        zz += smoothstep(0.6, 1.0, t) * 0.10;
        xx += Math.sin(y * 14 + 1.2) * 0.008;
        return [xx, y, zz];
      },
    },
  ), null, { tint: [0.62, 0.58, 0.62], colorFn: CLOTH_HEM });
  // drooping cowl tip
  add('cloth', 'head', tube([[0.01, 2.11, 0.1], [0.03, 2.18, 0.19], [0.055, 2.15, 0.28], [0.06, 2.08, 0.33]], [0.036, 0.028, 0.018, 0.006], { radial: 6, segments: 8 }), null, { tint: [0.62, 0.58, 0.62] });
  // inner void of the hood
  add('cloth', 'head', new THREE.SphereGeometry(0.11, 12, 10), { pos: [0, 1.86, 0.075], scale: [0.84, 1.08, 0.62] }, { tint: [0.13, 0.12, 0.15] });
  // face mask (iron visor)
  add('armor', 'head', extrude([
    [-0.072, 0.115], [-0.09, 0.05], [-0.082, -0.01], [-0.062, -0.07], [-0.028, -0.115], [0, -0.135],
    [0.028, -0.115], [0.062, -0.07], [0.082, -0.01], [0.09, 0.05], [0.072, 0.115], [0.045, 0.15],
    [0, 0.16], [-0.045, 0.15],
  ], 0.055, { bevel: 0.01, bevelSize: 0.008 }), { pos: [0, 1.815, 0.152] }, { tint: [0.95, 0.94, 1.0] });
  // brow overhang
  add('armor', 'head', new THREE.BoxGeometry(0.2, 0.038, 0.065), { pos: [0, 1.925, 0.17], rot: [-0.32, 0, 0] }, { tint: [0.9, 0.9, 0.96] });
  // nose / central keel
  add('armor', 'head', tube([[0, 1.93, 0.185], [0, 1.87, 0.215], [0, 1.79, 0.2], [0, 1.725, 0.175]], [0.014, 0.022, 0.019, 0.009], { radial: 6, segments: 8 }), null, { tint: [1.05, 1.03, 1.06] });
  // mouth grille slits
  for (const x of [-0.039, -0.013, 0.013, 0.039]) {
    add('cloth', 'head', new THREE.BoxGeometry(0.009, 0.075, 0.014), { pos: [x, 1.765, 0.185], rot: [-0.06, 0, 0] }, { tint: [0.12, 0.11, 0.13] });
  }
  // cheek studs
  add('armor', 'head', rivetsGeometry([[-0.074, 1.86, 0.178], [0.074, 1.86, 0.178], [-0.058, 1.72, 0.17], [0.058, 1.72, 0.17]], 0.013), null, { tint: [1.1, 1.08, 1.12] });
  // eye slits (glow)
  for (const s of [1, -1]) {
    add('glow', 'head', new THREE.BoxGeometry(0.05, 0.014, 0.022), { pos: [0.044 * s, 1.884, 0.187], rot: [0, 0.12 * s, 0.26 * s] }, { tint: [1, 0.92, 0.78] });
  }
  // iron circlet crown with jagged points
  add('armor', 'head', lathe([[0.152, 1.935], [0.172, 1.962], [0.17, 1.998], [0.15, 2.02]], { segments: 18, sx: 1.02, sz: 1.09, uvScale: [2.5, 0.5] }), null, { tint: [0.92, 0.9, 0.95] });
  const crownAngles = [-2.65, -2.0, -1.2, -0.42, 0.42, 1.2, 2.0, 2.65];
  crownAngles.forEach((a, i) => {
    const h = 0.1 + (i % 2) * 0.055 + (i === 3 || i === 4 ? 0.07 : 0);
    const w = 0.055;
    const g = extrude([[-w * 0.5, 0], [w * 0.5, 0], [w * 0.16, h * 0.62], [0.004, h], [-w * 0.3, h * 0.52]], 0.02, { bevel: 0.004, bevelSize: 0.004 });
    add('armor', 'head', g, { pos: [Math.sin(a) * 0.162, 2.0, Math.cos(a) * 0.172], rot: [0.3, a, 0] }, { tint: [0.9, 0.87, 0.92] });
  });

  // antlers (pale bone; left tall & branching, right broken)
  const antlerTint = [0.94, 0.88, 0.78];
  add('bone', 'head', tube([[0.1, 1.95, 0.02], [0.19, 2.09, 0.0], [0.3, 2.24, -0.035], [0.37, 2.42, 0.02], [0.35, 2.6, 0.1]], [0.044, 0.034, 0.027, 0.018, 0.005], { radial: 7, segments: 14 }), null, { tint: antlerTint });
  add('bone', 'head', tube([[0.19, 2.1, 0.0], [0.205, 2.24, 0.075], [0.22, 2.39, 0.14]], [0.026, 0.018, 0.004], { radial: 6, segments: 8 }), null, { tint: antlerTint });
  add('bone', 'head', tube([[0.31, 2.27, -0.03], [0.33, 2.31, -0.02], [0.42, 2.38, 0.0], [0.48, 2.5, 0.035]], [0.024, 0.021, 0.014, 0.003], { radial: 6, segments: 8 }), null, { tint: antlerTint });
  add('bone', 'head', tube([[0.36, 2.43, 0.02], [0.375, 2.46, 0.035], [0.44, 2.56, 0.1]], [0.016, 0.013, 0.003], { radial: 5, segments: 6 }), null, { tint: antlerTint });
  add('bone', 'head', tube([[-0.1, 1.95, 0.02], [-0.2, 2.08, 0.0], [-0.3, 2.19, -0.035], [-0.37, 2.285, -0.01]], [0.042, 0.032, 0.023, 0.011], { radial: 7, segments: 10 }), null, { tint: antlerTint });
  add('bone', 'head', tube([[-0.29, 2.2, -0.03], [-0.36, 2.23, 0.06], [-0.42, 2.32, 0.115]], [0.02, 0.014, 0.003], { radial: 5, segments: 6 }), null, { tint: antlerTint });
  // little bone charm hanging from the left antler
  add('bone', 'head', tube([[0.27, 2.2, 0.01], [0.28, 2.08, 0.04], [0.285, 1.98, 0.06]], [0.006, 0.008, 0.014], { radial: 5, segments: 5 }), null, { tint: [0.8, 0.72, 0.6] });
  // ragged strips from back of hood
  add('cloth', 'head', clothPanel({ width: 0.13, length: 0.42, segW: 3, segL: 8, taper: 0.7, tatter: 0.5, foldAmp: 0.022, foldFreq: 1.6, seed: 41 }), { pos: [0.06, 2.0, -0.13], rot: [0.42, Math.PI, 0.08] }, { tint: OX_DARK, colorFn: CLOTH_HEM });
  add('cloth', 'head', clothPanel({ width: 0.11, length: 0.34, segW: 3, segL: 7, taper: 0.7, tatter: 0.5, foldAmp: 0.02, foldFreq: 1.7, seed: 42 }), { pos: [-0.07, 1.98, -0.135], rot: [0.38, Math.PI, -0.1] }, { tint: DARK, colorFn: CLOTH_HEM });

  // ══ CLOAK (cloak1..5) ════════════════════════════════════════════════════
  add('cloth', 'chest', clothPanel({ width: 0.78, length: 1.36, segW: 10, segL: 18, taper: 0.9, flare: 0.38, foldAmp: 0.055, foldFreq: 2.3, billow: 0.12, billowPow: 2.2, tatter: 0.38, seed: 11, uvScale: [1.6, 2.2], xDrift: 0.02 }), { pos: [0, 1.6, -0.11], rot: [0.07, Math.PI, 0] }, { weights: cloakW, tint: DARK, colorFn: CLOTH_HEM });
  add('cloth', 'chest', clothPanel({ width: 0.66, length: 1.2, segW: 9, segL: 16, taper: 0.88, flare: 0.32, foldAmp: 0.045, foldFreq: 2.1, billow: 0.08, billowPow: 2.2, tatter: 0.36, seed: 12, uvScale: [1.5, 2.0] }), { pos: [0, 1.59, -0.085], rot: [0.06, Math.PI, 0] }, { weights: cloakW, tint: OX, colorFn: CLOTH_HEM });
  add('cloth', 'chest', clothPanel({ width: 0.17, length: 1.16, segW: 3, segL: 15, taper: 0.75, foldAmp: 0.03, foldFreq: 1.5, billow: 0.07, tatter: 0.55, seed: 13, uvScale: [0.6, 2.0] }), { pos: [0.37, 1.56, -0.06], rot: [0.08, Math.PI - 0.36, 0] }, { weights: cloakW, tint: DARK, colorFn: CLOTH_HEM });
  add('cloth', 'chest', clothPanel({ width: 0.17, length: 1.12, segW: 3, segL: 14, taper: 0.75, foldAmp: 0.03, foldFreq: 1.6, billow: 0.07, tatter: 0.55, seed: 14, uvScale: [0.6, 2.0] }), { pos: [-0.37, 1.56, -0.06], rot: [0.08, Math.PI + 0.36, 0] }, { weights: cloakW, tint: OX_DARK, colorFn: CLOTH_HEM });

  // ══ ROBE / SKIRT ═════════════════════════════════════════════════════════
  const sk = (bone, seed, w, len, pos, rot, tint, o = {}) => add('cloth', bone, clothPanel({
    width: w, length: len, segW: o.segW ?? 8, segL: o.segL ?? 10, taper: o.taper ?? 0.82, flare: o.flare ?? 0.2,
    foldAmp: o.foldAmp ?? 0.042, foldFreq: o.foldFreq ?? 2.3, billow: o.billow ?? 0.03, tatter: o.tatter ?? 0.34,
    seed, uvScale: o.uv ?? [1.5, 1.3],
  }), { pos, rot }, { tint, colorFn: CLOTH_HEM });
  sk('skirtL', 21, 0.46, 0.66, [0.15, 1.035, 0.02], [0, 1.05, 0.08], DARK, { flare: 0.12, tatter: 0.4 });
  sk('skirtR', 22, 0.46, 0.66, [-0.15, 1.035, 0.02], [0, -1.05, -0.08], DARK, { flare: 0.12, tatter: 0.4 });
  sk('skirtF', 23, 0.25, 0.84, [0.0, 1.045, 0.165], [0.03, 0.04, 0], OX, { tatter: 0.46, segW: 5, flare: 0.1 });
  sk('skirtF', 24, 0.34, 0.68, [0.0, 1.035, 0.13], [0.02, 0.02, 0], DARK, { flare: 0.1, tatter: 0.4 });
  sk('skirtB', 25, 0.52, 0.72, [-0.02, 1.045, -0.12], [0, Math.PI, 0], DARK, { flare: 0.14, tatter: 0.4 });
  sk('skirtB', 26, 0.4, 0.66, [0.0, 1.035, -0.1], [0, Math.PI, 0], OX_DARK, { flare: 0.12, tatter: 0.4 });
  sk('skirtL', 27, 0.13, 0.78, [0.27, 1.02, 0.06], [0, 1.45, 0.1], OX, { segW: 3, tatter: 0.55, uv: [0.6, 1.2], flare: 0.08 });
  sk('skirtR', 28, 0.13, 0.78, [-0.27, 1.02, 0.06], [0, -1.45, -0.1], OX, { segW: 3, tatter: 0.55, uv: [0.6, 1.2], flare: 0.08 });
  sk('skirtB', 29, 0.15, 0.9, [0.16, 1.02, -0.15], [0, 2.5, 0], OX_DARK, { segW: 3, tatter: 0.52, uv: [0.6, 1.2], flare: 0.06 });
  sk('skirtB', 30, 0.15, 0.92, [-0.16, 1.02, -0.15], [0, -2.5, 0], DARK, { segW: 3, tatter: 0.52, uv: [0.6, 1.2], flare: 0.06 });
  // waist sash
  sk('skirtL', 31, 0.15, 0.46, [0.14, 1.03, 0.14], [0.06, 0.35, 0.14], OX_DARK, { segW: 3, tatter: 0.55, uv: [0.6, 0.8], flare: 0.04 });

  // ══ LEGS ═════════════════════════════════════════════════════════════════
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R';
    const x = 0.13 * s;
    // thigh cloth
    add('cloth', `thigh${L}`, tube([[x, 0.97, 0.0], [x * 1.02, 0.78, 0.02], [x, 0.56, 0.015]], [0.082, 0.074, 0.062], { radial: 8, segments: 8, uvScale: [1, 1.6] }), null, { tint: DARKER });
    // cuisse
    add('armor', `thigh${L}`, lathe([[0.076, 0.62], [0.088, 0.72], [0.096, 0.84], [0.098, 0.94], [0.086, 0.99]], { segments: 12, sx: 1.02, sz: 0.95, uvScale: [1.6, 1.2] }), { pos: [x, 0, 0.012] }, { tint: [0.94, 0.94, 0.98] });
    add('armor', `thigh${L}`, tube([[x, 0.94, 0.092], [x, 0.8, 0.1], [x, 0.64, 0.078]], [0.014, 0.02, 0.012], { radial: 5, segments: 6 }), null, { tint: [1.08, 1.06, 1.1] });
    // outer tasset lame
    add('armor', `thigh${L}`, lathe([[0.1, 0.79], [0.112, 0.85], [0.116, 0.92], [0.102, 0.97]], { segments: 12, sx: 1.06, sz: 1.0, uvScale: [1.4, 0.6] }), { pos: [x * 1.04, 0, 0.022] }, { tint: [1.02, 1.0, 1.04] });
    add('armor', `thigh${L}`, rivetsGeometry([[x + 0.1 * s, 0.92, 0.06], [x + 0.105 * s, 0.86, 0.02]], 0.012), null, { tint: [1.1, 1.08, 1.12] });
    // knee cop + spike
    add('armor', `shin${L}`, new THREE.SphereGeometry(0.075, 12, 9), { pos: [x, 0.525, 0.045], scale: [1.0, 1.08, 0.95] }, { tint: [1.02, 1.0, 1.04] });
    add('armor', `shin${L}`, tube([[x, 0.54, 0.09], [x, 0.565, 0.17], [x, 0.6, 0.215]], [0.027, 0.017, 0.004], { radial: 6, segments: 5 }), null, { tint: [1.05, 1.03, 1.06] });
    // shin cloth
    add('cloth', `shin${L}`, tube([[x, 0.52, 0.01], [x, 0.34, 0.015], [x, 0.12, 0.005]], [0.06, 0.052, 0.04], { radial: 8, segments: 7 }), null, { tint: DARKER });
    // greave
    add('armor', `shin${L}`, lathe([[0.046, 0.1], [0.058, 0.16], [0.07, 0.28], [0.077, 0.4], [0.07, 0.47]], { segments: 12, sx: 1.04, sz: 1.08, uvScale: [1.5, 1.1] }), { pos: [x, 0, 0.014] }, { tint: [0.96, 0.95, 1.0] });
    add('armor', `shin${L}`, tube([[x, 0.46, 0.082], [x, 0.3, 0.09], [x, 0.12, 0.06]], [0.014, 0.021, 0.012], { radial: 5, segments: 6 }), null, { tint: [1.08, 1.06, 1.1] });
    add('armor', `shin${L}`, new THREE.TorusGeometry(0.052, 0.009, 5, 12), { pos: [x, 0.13, 0.01], rot: [Math.PI / 2, 0, 0] }, { tint: [0.9, 0.88, 0.94] });
    // tattered shin wraps
    add('cloth', `shin${L}`, clothPanel({ width: 0.09, length: 0.27, segW: 3, segL: 6, taper: 0.75, tatter: 0.5, foldAmp: 0.016, foldFreq: 1.5, seed: 50 + s }), { pos: [x + 0.045 * s, 0.52, 0.015], rot: [0.16, 0.2 * s, 0.3 * s] }, { tint: OX_DARK, colorFn: CLOTH_HEM });
    // foot: sabaton
    add('cloth', `foot${L}`, lathe([[0.062, 0.01], [0.078, 0.03], [0.074, 0.07], [0.058, 0.11], [0.036, 0.135]], { segments: 12, sx: 0.78, sz: 1.62, uvScale: [1.2, 1.2] }), { pos: [x, 0.0, 0.07] }, { tint: [0.85, 0.85, 0.9] });
    add('cloth', `foot${L}`, tube([[x, 0.075, 0.12], [x, 0.06, 0.2], [x, 0.038, 0.285]], [0.05, 0.035, 0.008], { radial: 7, segments: 6 }), null, { tint: [0.9, 0.88, 0.94] });
    add('armor', `foot${L}`, new THREE.BoxGeometry(0.085, 0.028, 0.14), { pos: [x, 0.12, 0.1], rot: [-0.35, 0, 0] }, { tint: [1.0, 0.98, 1.02] });
  }

  // ══ ARMS ═════════════════════════════════════════════════════════════════
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R';
    const x = 0.24 * s;
    // upper sleeve
    add('cloth', `arm${L}`, tube([[x, 1.62, 0.01], [0.245 * s, 1.46, 0.01], [0.24 * s, 1.29, 0.015]], [0.075, 0.062, 0.055], { radial: 8, segments: 8 }), null, { tint: DARKER });
    // rerebrace
    add('armor', `arm${L}`, lathe([[0.06, 1.33], [0.07, 1.4], [0.078, 1.5], [0.073, 1.57], [0.062, 1.6]], { segments: 12, sx: 1.0, sz: 1.0, uvScale: [1.4, 0.9] }), { pos: [x, 0, 0.012] }, { tint: [0.95, 0.94, 0.99] });
    add('armor', `arm${L}`, tube([[x + 0.05 * s, 1.57, 0.02], [x + 0.06 * s, 1.46, 0.025], [x + 0.05 * s, 1.35, 0.02]], [0.013, 0.018, 0.011], { radial: 5, segments: 5 }), null, { tint: [1.08, 1.06, 1.1] });
    // elbow cop + spike
    add('armor', `fore${L}`, new THREE.SphereGeometry(0.06, 10, 8), { pos: [x, 1.285, 0.0], scale: [1, 1.05, 1] }, { tint: [1.02, 1.0, 1.04] });
    add('armor', `fore${L}`, tube([[x, 1.29, -0.03], [x + 0.03 * s, 1.33, -0.1], [x + 0.04 * s, 1.36, -0.17]], [0.024, 0.015, 0.003], { radial: 6, segments: 5 }), null, { tint: [1.06, 1.04, 1.08] });
    // forearm sleeve
    add('cloth', `fore${L}`, tube([[x, 1.28, 0.01], [x, 1.12, 0.02], [x, 0.97, 0.03]], [0.055, 0.05, 0.042], { radial: 8, segments: 7 }), null, { tint: DARKER });
    // vambrace
    add('armor', `fore${L}`, lathe([[0.048, 1.0], [0.056, 1.07], [0.062, 1.17], [0.058, 1.25], [0.05, 1.28]], { segments: 12, sx: 1.02, sz: 1.05, uvScale: [1.4, 0.9] }), { pos: [x, 0, 0.018] }, { tint: [0.96, 0.95, 1.0] });
    add('armor', `fore${L}`, tube([[x + 0.05 * s, 1.24, 0.02], [x + 0.056 * s, 1.12, 0.025], [x + 0.042 * s, 1.02, 0.03]], [0.013, 0.017, 0.01], { radial: 5, segments: 5 }), null, { tint: [1.08, 1.06, 1.1] });
    add('armor', `fore${L}`, new THREE.TorusGeometry(0.05, 0.008, 5, 12), { pos: [x, 1.04, 0.022], rot: [Math.PI / 2, 0, 0] }, { tint: [0.9, 0.88, 0.94] });
    // tattered sleeve strips
    add('cloth', `fore${L}`, clothPanel({ width: 0.1, length: 0.36, segW: 3, segL: 7, taper: 0.75, tatter: 0.55, foldAmp: 0.02, foldFreq: 1.5, seed: 60 + s }), { pos: [x + 0.035 * s, 1.27, -0.025], rot: [0.24, 0.2 * s, 0.28 * s] }, { tint: s > 0 ? OX_DARK : DARK, colorFn: CLOTH_HEM });
    add('cloth', `fore${L}`, clothPanel({ width: 0.085, length: 0.28, segW: 3, segL: 6, taper: 0.75, tatter: 0.55, foldAmp: 0.018, foldFreq: 1.4, seed: 64 + s }), { pos: [x - 0.03 * s, 1.26, 0.02], rot: [0.2, -0.2 * s, -0.3 * s] }, { tint: DARK, colorFn: CLOTH_HEM });
    // hand: gauntleted palm + bone claws
    add('armor', `hand${L}`, new THREE.SphereGeometry(0.042, 9, 7), { pos: [x, 0.925, 0.038], scale: [0.92, 1.12, 0.7] }, { tint: [0.95, 0.93, 0.98] });
    add('armor', `hand${L}`, new THREE.BoxGeometry(0.075, 0.068, 0.022), { pos: [x, 0.93, 0.068], rot: [-0.12, 0, 0] }, { tint: [1.05, 1.03, 1.07] });
    const fxs = [-0.036, -0.012, 0.012, 0.036];
    if (s > 0) {
      // open claw, reaching
      fxs.forEach((fx, i) => {
        const bx = x + fx;
        const spread = fx * 0.6;
        add('bone', `hand${L}`, tube([[bx, 0.905, 0.052], [bx + spread * 0.6, 0.86, 0.086], [bx + spread, 0.82, 0.108 + i * 0.004]], [0.014, 0.011, 0.0035], { radial: 5, segments: 5 }), null, { tint: [0.9, 0.85, 0.76] });
      });
      add('bone', `hand${L}`, tube([[0.212, 0.92, 0.045], [0.192, 0.875, 0.085], [0.186, 0.845, 0.108]], [0.014, 0.011, 0.004], { radial: 5, segments: 5 }), null, { tint: [0.9, 0.85, 0.76] });
    } else {
      // gripping the weapon handle
      fxs.forEach((fx) => {
        const bx = x + fx;
        add('bone', `hand${L}`, tube([[bx, 0.94, 0.055], [bx, 0.908, 0.102], [bx - fx * 0.1, 0.872, 0.078]], [0.014, 0.012, 0.005], { radial: 5, segments: 5 }), null, { tint: [0.9, 0.85, 0.76] });
      });
      add('bone', `hand${L}`, tube([[-0.208, 0.93, 0.068], [-0.214, 0.895, 0.098], [-0.238, 0.882, 0.095]], [0.014, 0.011, 0.004], { radial: 5, segments: 5 }), null, { tint: [0.9, 0.85, 0.76] });
    }
  }

  // ══ PAULDRONS ════════════════════════════════════════════════════════════
  // Left: massive layered pauldron with forged horns
  add('armor', 'armL', lathe([[0.1, 1.585], [0.155, 1.63], [0.18, 1.69], [0.17, 1.76], [0.115, 1.81], [0.04, 1.84]], { segments: 16, sx: 0.96, sz: 1.06, uvScale: [1.6, 1.2], displace: (x, y, z) => { const a = Math.atan2(x, z); return [x, y + Math.sin(a * 5) * 0.012, z]; } }), { pos: [0.26, 0, 0.0] }, { tint: [0.96, 0.95, 1.0] });
  add('armor', 'armL', lathe([[0.145, 1.5], [0.185, 1.54], [0.195, 1.62], [0.17, 1.67]], { segments: 16, sx: 0.96, sz: 1.0, uvScale: [1.5, 0.6] }), { pos: [0.28, 0, 0.0] }, { tint: [1.04, 1.02, 1.06] });
  add('armor', 'armL', lathe([[0.13, 1.42], [0.17, 1.46], [0.185, 1.53], [0.165, 1.58]], { segments: 16, sx: 0.93, sz: 0.98, uvScale: [1.5, 0.6] }), { pos: [0.3, 0, 0.0] }, { tint: [0.9, 0.89, 0.94] });
  add('armor', 'armL', tube([[0.31, 1.68, 0.02], [0.36, 1.82, 0.0], [0.4, 1.98, -0.02], [0.435, 2.13, -0.045]], [0.046, 0.034, 0.022, 0.004], { radial: 6, segments: 9 }), null, { tint: [1.02, 1.0, 1.04] });
  add('armor', 'armL', tube([[0.38, 1.72, 0.0], [0.46, 1.78, -0.02], [0.52, 1.83, -0.045]], [0.03, 0.019, 0.004], { radial: 6, segments: 6 }), null, { tint: [0.96, 0.94, 0.98] });
  add('armor', 'armL', rivetsGeometry([[0.26, 1.76, 0.15], [0.38, 1.69, 0.09], [0.39, 1.6, 0.12], [0.31, 1.55, 0.19]], 0.014), null, { tint: [1.12, 1.08, 1.05] });
  // Right: smaller, broken
  add('armor', 'armR', lathe([[0.09, 1.59], [0.14, 1.63], [0.16, 1.69], [0.15, 1.75], [0.1, 1.79], [0.035, 1.81]], { segments: 14, sx: 0.92, sz: 1.02, uvScale: [1.4, 1.1] }), { pos: [-0.26, 0, 0.0] }, { tint: [0.94, 0.93, 0.98] });
  add('armor', 'armR', lathe([[0.125, 1.44], [0.16, 1.48], [0.175, 1.55], [0.155, 1.6]], { segments: 14, sx: 0.92, sz: 0.98, uvScale: [1.4, 0.6] }), { pos: [-0.28, 0, 0.0] }, { tint: [0.88, 0.87, 0.92] });
  add('armor', 'armR', tube([[-0.3, 1.69, 0.0], [-0.36, 1.8, -0.01], [-0.395, 1.895, -0.02]], [0.04, 0.028, 0.013], { radial: 6, segments: 6 }), null, { tint: [0.96, 0.94, 0.98] });
  add('cloth', 'armR', clothPanel({ width: 0.13, length: 0.42, segW: 3, segL: 8, taper: 0.7, tatter: 0.52, foldAmp: 0.022, foldFreq: 1.5, seed: 70 }), { pos: [-0.29, 1.61, -0.035], rot: [0.16, -0.2, -0.28] }, { tint: OX_DARK, colorFn: CLOTH_HEM });

  // ══ WEAPON ═══════════════════════════════════════════════════════════════
  const wadd = (mat, geo, transform, extra) => add(mat, 'weapon', geo, transform ? { ...transform, pos: [transform.pos[0] + GRIP[0], transform.pos[1] + GRIP[1], transform.pos[2] + GRIP[2]] } : { pos: GRIP }, extra);
  if (weaponType === 'sword') buildSword(wadd);
  else buildHalberd(wadd);
}

// ── Jagged greatsword (local coords: grip at origin, blade +Y) ───────────────
function buildSword(wadd) {
  // wrapped grip
  wadd('cloth', tube([[0, -0.2, 0], [0, -0.07, 0], [0, 0.07, 0], [0, 0.17, 0]], [0.026, 0.029, 0.028, 0.031], { radial: 7, segments: 7, uvScale: [1, 2] }), null, null, { tint: LEATHER });
  // pommel ring + spike
  wadd('armor', new THREE.TorusGeometry(0.052, 0.015, 6, 14), { pos: [0, -0.235, 0] }, null, { tint: [1.05, 1.0, 0.98] });
  wadd('armor', tube([[0, -0.26, 0], [0, -0.31, 0], [0, -0.36, 0]], [0.022, 0.014, 0.003], { radial: 6, segments: 4 }), null, null, { tint: [1.0, 0.96, 0.94] });
  // guard block + curved quillons + lower hooks
  wadd('armor', new THREE.BoxGeometry(0.12, 0.08, 0.07), { pos: [0, 0.205, 0] }, null, { tint: [1.06, 1.02, 1.0] });
  for (const s of [1, -1]) {
    wadd('armor', tube([[0.02 * s, 0.205, 0], [0.1 * s, 0.212, 0], [0.175 * s, 0.245, 0], [0.24 * s, 0.31, 0]], [0.034, 0.028, 0.02, 0.004], { radial: 6, segments: 8 }), null, null, { tint: [1.05, 1.0, 1.0] });
    wadd('armor', tube([[0.05 * s, 0.18, 0.0], [0.09 * s, 0.14, 0.01], [0.115 * s, 0.085, 0.02]], [0.022, 0.015, 0.003], { radial: 6, segments: 5 }), null, null, { tint: [0.98, 0.94, 0.94] });
  }
  wadd('armor', new THREE.TorusGeometry(0.046, 0.011, 5, 14), { pos: [0, 0.21, 0.04] }, null, { tint: [1.12, 1.04, 0.95] });
  // blade
  wadd('weapon', bladeGeometry({ length: 1.62, halfWidth: 0.096, thickness: 0.032, seed: 3, chips: 6 }), { pos: [0, 0.255, 0] }, null, { tint: [1.0, 1.0, 1.04] });
  // blade collar
  wadd('armor', new THREE.BoxGeometry(0.105, 0.055, 0.058), { pos: [0, 0.27, 0] }, null, { tint: [0.9, 0.88, 0.92] });
  // glowing runes along the fuller (both faces)
  for (const side of [1, -1]) {
    const ys = [0.52, 0.7, 0.88, 1.06, 1.24, 1.4];
    ys.forEach((y, i) => {
      wadd('glow', new THREE.BoxGeometry(0.013, 0.075 + (i % 2) * 0.03, 0.008), { pos: [0, y, 0.0175 * side], rot: [0, 0, (i % 2 ? 0.36 : -0.36)] }, null, { tint: [1, 0.82, 0.62] });
    });
  }
  // rusty chain wrapped below the guard
  wadd('armor', chainGeometry([[0.025, 0.26, 0.035], [0.07, 0.42, 0.025], [0.045, 0.58, 0.015], [0.0, 0.68, 0.0]], { linkR: 0.024, tubeR: 0.0065, spacing: 0.042 }), null, null, { tint: [0.88, 0.86, 0.9] });
  // tattered cloth under guard
  wadd('cloth', clothPanel({ width: 0.12, length: 0.46, segW: 3, segL: 8, taper: 0.7, tatter: 0.55, foldAmp: 0.022, foldFreq: 1.5, seed: 31 }), { pos: [0.06, 0.17, 0.035], rot: [0.1, 0.25, 0.1] }, null, { tint: OX, colorFn: CLOTH_HEM });
  wadd('cloth', clothPanel({ width: 0.09, length: 0.34, segW: 3, segL: 7, taper: 0.7, tatter: 0.55, foldAmp: 0.018, foldFreq: 1.6, seed: 32 }), { pos: [-0.05, 0.17, 0.03], rot: [0.1, -0.25, -0.12] }, null, { tint: DARK, colorFn: CLOTH_HEM });
}

// ── Jagged halberd (local coords: grip at origin, head +Y) ───────────────────
function buildHalberd(wadd) {
  // dark wooden shaft with iron bands
  wadd('bone', tube([[0, -0.86, 0], [0, -0.3, 0], [0, 0.3, 0], [0, 0.86, 0], [0, 1.3, 0], [0, 1.54, 0]], [0.024, 0.026, 0.028, 0.03, 0.032, 0.034], { radial: 7, segments: 14, uvScale: [1, 3] }), null, null, { tint: [0.42, 0.34, 0.26] });
  for (const y of [-0.64, -0.2, 0.2, 0.62, 1.02, 1.32]) {
    wadd('armor', new THREE.TorusGeometry(0.034, 0.0085, 5, 12), { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] }, null, { tint: [0.96, 0.94, 0.98] });
  }
  // socket
  wadd('armor', lathe([[0.036, 1.34], [0.05, 1.4], [0.048, 1.5], [0.036, 1.57]], { segments: 10 }), null, null, { tint: [1.02, 1.0, 1.04] });
  // axe crescent (sweeps to +X)
  const axe = [
    [0.02, 1.87], [0.11, 1.89], [0.21, 1.91], [0.31, 1.89], [0.4, 1.83], [0.475, 1.75],
    [0.44, 1.71], [0.49, 1.665], [0.455, 1.625], [0.48, 1.575], [0.425, 1.54], [0.425, 1.49],
    [0.345, 1.42], [0.24, 1.36], [0.12, 1.32], [0.02, 1.3],
  ];
  wadd('weapon', extrude(axe, 0.03, { bevel: 0.008, bevelSize: 0.007 }), null, null, { tint: [1.0, 1.0, 1.04] });
  // glowing etched arc on both faces of the axe
  for (const side of [1, -1]) {
    wadd('glow', tube([[0.1, 1.54, 0.019 * side], [0.23, 1.58, 0.019 * side], [0.34, 1.65, 0.019 * side], [0.4, 1.74, 0.019 * side]], [0.006, 0.007, 0.006, 0.003], { radial: 4, segments: 8 }), null, null, { tint: [1, 0.82, 0.62] });
    wadd('glow', new THREE.BoxGeometry(0.012, 0.08, 0.008), { pos: [0.075, 1.66, 0.019 * side], rot: [0, 0, 0.2] }, null, { tint: [1, 0.82, 0.62] });
  }
  // top spike
  wadd('weapon', extrude([[-0.03, 1.86], [0.03, 1.86], [0.052, 2.0], [0.028, 2.12], [0.0, 2.25], [-0.028, 2.12], [-0.052, 2.0]], 0.032, { bevel: 0.007, bevelSize: 0.006 }), null, null, { tint: [1.02, 1.02, 1.06] });
  // back hook
  wadd('weapon', extrude([[-0.02, 1.62], [-0.12, 1.68], [-0.23, 1.76], [-0.285, 1.73], [-0.22, 1.64], [-0.12, 1.54], [-0.02, 1.49]], 0.026, { bevel: 0.006, bevelSize: 0.005 }), null, null, { tint: [0.96, 0.96, 1.0] });
  // runes on the shaft
  for (const side of [1, -1]) {
    for (const y of [0.74, 0.9, 1.06]) {
      wadd('glow', new THREE.BoxGeometry(0.011, 0.065, 0.007), { pos: [0, y, 0.03 * side], rot: [0, 0, 0.3] }, null, { tint: [1, 0.82, 0.62] });
    }
  }
  // cloth wraps under the head
  wadd('cloth', clothPanel({ width: 0.13, length: 0.5, segW: 3, segL: 9, taper: 0.7, tatter: 0.55, foldAmp: 0.024, foldFreq: 1.5, seed: 33 }), { pos: [0.045, 1.2, 0.025], rot: [0.08, 0.4, 0.1] }, null, { tint: OX, colorFn: CLOTH_HEM });
  wadd('cloth', clothPanel({ width: 0.1, length: 0.38, segW: 3, segL: 8, taper: 0.7, tatter: 0.55, foldAmp: 0.02, foldFreq: 1.6, seed: 34 }), { pos: [-0.045, 1.16, 0.02], rot: [0.08, -0.4, -0.12] }, null, { tint: DARK, colorFn: CLOTH_HEM });
}

// ── Rig factory ──────────────────────────────────────────────────────────────
export function createPenitentRig({ weapon = 'sword' } = {}) {
  const root = new THREE.Group();
  root.name = `Penitent-${weapon}`;
  const bones = createSkeleton(root, PENITENT_BONES);
  const shared = makeCharacterUniforms({ windLow: 0.35, windHigh: 1.65 });
  shared.time.value = Math.random() * 10;
  const materials = createPenitentMaterials(shared);
  const builder = new SkinnedBuilder({ root, bones, materials });
  buildBody(builder, weapon);
  const built = builder.build();
  const animator = new RigAnimator(bones);

  // additive eye / hood ember glow sprite (layer 1)
  const haloMat = new THREE.MeshBasicMaterial({
    map: getGlowTexture(), color: 0xffc270, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, opacity: 0.25, toneMapped: false, side: THREE.DoubleSide,
  });
  const eyeHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), haloMat);
  eyeHalo.position.set(0, 0.14, 0.19);
  eyeHalo.layers.set(1);
  eyeHalo.renderOrder = 8;
  bones.head.add(eyeHalo);

  // embers rising off the chest / shoulders (glow)
  const chestHaloMat = new THREE.MeshBasicMaterial({
    map: getGlowTexture(), color: 0xff7a3a, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, opacity: 0.12, toneMapped: false, side: THREE.DoubleSide,
  });
  const chestHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), chestHaloMat);
  chestHalo.position.set(0, 0.04, 0.16);
  chestHalo.layers.set(1);
  chestHalo.renderOrder = 7;
  bones.chest.add(chestHalo);

  const rig = {
    root, bones, animator, shared, materials, meshes: built.meshes,
    eyeHalo, chestHalo, weaponType: weapon, tris: builder.tris,
    height: 2.05, radius: 0.58,
    haloBase: 0.25,
  };
  // default to the ready pose
  const poses = getPenitentPoses(weapon);
  animator.snap(poses.READY);
  return rig;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Poses & clips
// ─────────────────────────────────────────────────────────────────────────────
const _poseCache = {};

function mod(base, partial) {
  const p = base.slice();
  applyPartial(p, partial);
  return p;
}
function mixPose(a, b, t, partial) {
  const p = new Float32Array(POSE_SIZE);
  blendPose(p, a, b, t);
  if (partial) applyPartial(p, partial);
  return p;
}

export function getPenitentPoses(weapon) {
  if (_poseCache[weapon]) return _poseCache[weapon];
  const sword = weapon === 'sword';

  const READY = makePose({
    hipsOffset: [0.0, -0.045, 0.0],
    spine: [0.1, 0.1, 0.0],
    chest: [0.12, -0.12, 0.02],
    neck: [0.06, -0.02, 0.0],
    head: [0.06, 0.06, 0.04],
    clavR: [0.0, 0.0, -0.1],
    armR: [-0.35, 0.0, -0.32],
    foreR: [-0.85, 0.0, 0.18],
    handR: [0.0, 0.0, 0.0],
    weaponDir: sword ? [0.28, 0.72, 0.62, 0.25] : [0.12, 0.86, 0.48, 0.3],
    clavL: [0.0, 0.0, 0.12],
    armL: [-0.55, 0.1, 0.36],
    foreL: [-1.05, 0.0, -0.15],
    handL: [-0.25, 0.0, 0.0],
    thighL: [-0.25, 0.08, 0.14],
    shinL: [0.38, 0.0, 0.0],
    footL: [-0.14, 0.0, -0.06],
    thighR: [0.13, -0.08, -0.14],
    shinR: [0.24, 0.0, 0.0],
    footR: [-0.37, 0.0, 0.06],
    cloak1: [0.16, 0.0, 0.02],
    cloak2: [0.14, 0.0, 0.03],
    cloak3: [0.1, 0.0, 0.04],
    cloak4: [0.08, 0.0, 0.03],
    cloak5: [0.06, 0.0, 0.02],
    skirtL: [0.06, 0.0, 0.12],
    skirtR: [0.06, 0.0, -0.12],
    skirtF: [-0.12, 0.0, 0.0],
    skirtB: [0.14, 0.0, 0.0],
  });

  const DORMANT = makePose({
    hipsOffset: [0.0, -0.45, 0.02],
    spine: [0.14, 0.08, 0.0],
    chest: [0.14, -0.06, 0.02],
    neck: [0.16, 0.0, 0.0],
    head: [0.34, 0.06, 0.06],
    thighL: [-1.42, 0.12, 0.26],
    shinL: [1.36, 0.0, 0.0],
    footL: [0.03, 0.0, -0.08],
    thighR: [-0.3, -0.1, -0.16],
    shinR: [1.88, 0.0, 0.0],
    footR: [1.4, 0.0, 0.05],
    clavR: [0.0, 0.0, 0.05],
    armR: [-0.5, 0.1, -0.12],
    foreR: [-0.52, 0.0, 0.05],
    handR: [0.1, 0.0, 0.0],
    weaponDir: sword ? [0.06, -0.99, 0.12, 0.15] : [-0.06, 0.99, 0.08, 0.3],
    clavL: [0.0, 0.0, 0.05],
    armL: [-0.72, 0.15, 0.26],
    foreL: [-0.98, 0.0, -0.18],
    handL: [-0.45, 0.0, 0.0],
    cloak1: [0.1, 0.0, 0.02],
    cloak2: [0.16, 0.0, 0.04],
    cloak3: [0.22, 0.0, 0.05],
    cloak4: [0.26, 0.0, 0.04],
    cloak5: [0.3, 0.0, 0.02],
    skirtL: [-0.12, 0.0, 0.22],
    skirtR: [0.32, 0.0, -0.22],
    skirtF: [-0.85, 0.0, 0.05],
    skirtB: [0.45, 0.0, 0.0],
  });

  // ── Waking (1.35s): rise from the kneel ────────────────────────────────
  const wake1 = mod(DORMANT, {
    spine: [0.1, 0.06, 0.0], chest: [0.08, -0.06, 0.02], neck: [0.04, 0.0, 0.0], head: [0.02, 0.05, 0.04],
    armR: [-0.52, 0.1, -0.16], weaponDir: sword ? [0.1, -0.98, 0.14, 0.15] : [-0.08, 0.99, 0.1, 0.3],
  });
  const wake2 = mixPose(DORMANT, READY, 0.6, {
    hipsOffset: [0.0, -0.24, 0.05],
    spine: [0.34, 0.02, 0.02], chest: [0.32, -0.08, 0.04], head: [0.2, 0.06, 0.02],
    thighL: [-0.95, 0.1, 0.22], shinL: [1.05, 0, 0], footL: [0.0, 0, -0.08],
    thighR: [-0.35, -0.08, -0.16], shinR: [1.2, 0, 0], footR: [0.35, 0, 0.04],
    armR: [-0.7, 0.0, -0.25], foreR: [-0.85, 0, 0.1],
    weaponDir: sword ? [0.22, 0.42, 0.72, 0.2] : [0.02, 0.95, 0.3, 0.3],
    armL: [-0.75, 0.1, 0.35], foreL: [-0.95, 0, -0.15],
  });
  const wake3 = mod(READY, {
    hipsOffset: [0.0, -0.02, 0.02],
    spine: [0.06, 0.08, 0.0], chest: [0.04, -0.1, 0.0], neck: [0.0, 0.0, 0.0], head: [-0.08, 0.06, 0.03],
    armR: [-0.45, 0.0, -0.5], foreR: [-0.7, 0, 0.12],
    weaponDir: sword ? [0.2, 0.86, 0.44, 0.25] : [0.1, 0.94, 0.3, 0.3],
    armL: [-0.75, 0.1, 0.5], foreL: [-0.95, 0, -0.2],
    cloak1: [0.26, 0, 0.04], cloak2: [0.26, 0, 0.05], cloak3: [0.22, 0, 0.05], cloak4: [0.18, 0, 0.04], cloak5: [0.14, 0, 0.03],
  });
  const WAKE = makeClip([
    { t: 0, pose: DORMANT },
    { t: 0.38, pose: wake1, ease: 'inout' },
    { t: 0.8, pose: wake2, ease: 'inout' },
    { t: 1.1, pose: wake3, ease: 'out' },
    { t: 1.36, pose: READY, ease: 'inout' },
  ]);

  // ── CLEAVE: right-to-left horizontal/diagonal slash ─────────────────────
  const windCleave = mod(READY, {
    hipsOffset: [-0.03, -0.1, -0.04],
    spine: [0.08, -0.42, -0.07], chest: [0.1, -0.44, -0.06],
    neck: [0.06, 0.35, 0.0], head: [0.03, 0.48, 0.02],
    clavR: [0.0, 0.15, -0.16],
    armR: [0.42, 0.25, -1.5], foreR: [-0.55, 0.0, -0.38], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.58, 0.62, -0.52, 0.35],
    armL: [-0.78, 0.0, 0.55], foreL: [-0.85, 0.0, -0.25], handL: [-0.3, 0.0, 0.0],
    thighL: [-0.3, 0.08, 0.18], shinL: [0.42, 0.0, 0.0], footL: [-0.12, 0.0, -0.08],
    thighR: [0.22, -0.08, -0.2], shinR: [0.42, 0.0, 0.0], footR: [-0.62, 0.0, 0.08],
    skirtL: [0.08, 0.0, 0.2], skirtR: [0.14, 0.0, -0.22], skirtF: [-0.08, 0.0, 0.1], skirtB: [0.22, 0.0, 0.0],
    cloak1: [0.2, 0.1, 0.05], cloak2: [0.22, 0.08, 0.08], cloak3: [0.2, 0.06, 0.1], cloak4: [0.16, 0.04, 0.08], cloak5: [0.12, 0.0, 0.06],
  });
  const hitCleave = mod(READY, {
    hipsOffset: [0.03, -0.14, 0.1],
    spine: [0.28, 0.34, 0.1], chest: [0.3, 0.42, 0.08],
    neck: [0.08, -0.35, 0.0], head: [0.08, -0.44, -0.04],
    clavR: [0.0, -0.2, 0.26],
    armR: [-0.62, -0.2, 0.58], foreR: [-0.35, 0.0, 0.25], handR: [0.0, 0.0, 0.0],
    weaponDir: [0.88, 0.12, 0.45, -0.35],
    armL: [0.15, 0.0, 0.72], foreL: [-0.62, 0.0, -0.2], handL: [-0.2, 0.0, 0.0],
    thighL: [-0.52, 0.08, 0.18], shinL: [0.68, 0.0, 0.0], footL: [-0.16, 0.0, -0.08],
    thighR: [0.3, -0.08, -0.2], shinR: [0.34, 0.0, 0.0], footR: [-0.62, 0.0, 0.08],
    skirtL: [0.1, 0.0, 0.24], skirtR: [0.16, 0.0, -0.16], skirtF: [-0.2, 0.0, 0.05], skirtB: [0.26, 0.0, 0.0],
    cloak1: [0.24, -0.1, 0.02], cloak2: [0.28, -0.1, 0.02], cloak3: [0.26, -0.08, 0.02], cloak4: [0.22, -0.06, 0.02], cloak5: [0.18, -0.04, 0.02],
  });
  const followCleave = mod(hitCleave, {
    hipsOffset: [0.04, -0.14, 0.08],
    spine: [0.3, 0.44, 0.12], chest: [0.32, 0.48, 0.1],
    neck: [0.08, -0.4, 0.0], head: [0.1, -0.46, -0.04],
    armR: [-0.52, -0.32, 0.98], foreR: [-0.48, 0.0, 0.36],
    weaponDir: [0.72, -0.26, 0.62, -0.45],
    armL: [0.28, 0.0, 0.62], foreL: [-0.7, 0.0, -0.15],
    cloak1: [0.22, -0.16, 0.02], cloak2: [0.28, -0.16, 0.02], cloak3: [0.26, -0.12, 0.02],
  });
  const settleCleave = mod(READY, {
    spine: [0.2, 0.18, 0.04], chest: [0.22, 0.14, 0.02],
    armR: [-0.5, 0.0, 0.2], foreR: [-0.75, 0.0, 0.2],
    weaponDir: [0.38, 0.5, 0.78, 0.2],
    armL: [-0.35, 0.0, 0.5], foreL: [-0.95, 0.0, -0.15],
  });
  const CLEAVE = makeClip([
    { t: 0, pose: READY },
    { t: 0.62, pose: windCleave, ease: 'inout' },
    { t: 0.74, pose: hitCleave, ease: 'in' },
    { t: 0.9, pose: followCleave, ease: 'out' },
    { t: 1.15, pose: settleCleave, ease: 'inout' },
    { t: 1.55, pose: READY, ease: 'inout' },
  ]);

  // ── BACKHAND: left-to-right reverse slash ────────────────────────────────
  const windBack = mod(READY, {
    hipsOffset: [0.03, -0.1, -0.02],
    spine: [0.12, 0.38, 0.08], chest: [0.14, 0.44, 0.08],
    neck: [0.05, -0.36, 0.0], head: [0.03, -0.46, -0.02],
    clavR: [0.0, -0.15, 0.18],
    armR: [-0.5, -0.2, 0.98], foreR: [-0.75, 0.0, 0.36],
    weaponDir: [0.82, 0.42, -0.36, 0.35],
    armL: [0.2, 0.0, 0.62], foreL: [-0.7, 0.0, -0.2],
    thighL: [-0.24, 0.08, 0.16], shinL: [0.44, 0.0, 0.0], footL: [-0.2, 0.0, -0.07],
    thighR: [0.12, -0.08, -0.16], shinR: [0.4, 0.0, 0.0], footR: [-0.5, 0.0, 0.07],
    cloak1: [0.14, -0.1, 0.02], cloak2: [0.18, -0.1, 0.04], cloak3: [0.16, -0.08, 0.06],
  });
  const hitBack = mod(READY, {
    hipsOffset: [-0.02, -0.13, 0.09],
    spine: [0.26, -0.36, -0.1], chest: [0.28, -0.42, -0.08],
    neck: [0.08, 0.38, 0.0], head: [0.08, 0.46, 0.04],
    clavR: [0.0, 0.2, -0.26],
    armR: [-0.58, 0.2, -0.95], foreR: [-0.35, 0.0, -0.36],
    weaponDir: [-0.86, 0.1, 0.5, -0.4],
    armL: [-0.6, 0.0, 0.5], foreL: [-0.8, 0.0, -0.2],
    thighL: [-0.42, 0.08, 0.18], shinL: [0.62, 0.0, 0.0], footL: [-0.2, 0.0, -0.08],
    thighR: [0.26, -0.08, -0.2], shinR: [0.38, 0.0, 0.0], footR: [-0.64, 0.0, 0.08],
    cloak1: [0.22, 0.12, 0.02], cloak2: [0.26, 0.12, 0.04], cloak3: [0.24, 0.1, 0.06], cloak4: [0.2, 0.08, 0.05], cloak5: [0.16, 0.04, 0.04],
  });
  const followBack = mod(hitBack, {
    armR: [-0.48, 0.3, -1.25], foreR: [-0.45, 0.0, -0.42],
    weaponDir: [-0.7, -0.24, 0.66, -0.45],
    spine: [0.28, -0.44, -0.12], chest: [0.3, -0.48, -0.1],
  });
  const settleBack = mod(READY, {
    spine: [0.18, -0.16, -0.02], chest: [0.2, -0.16, 0.0],
    armR: [-0.45, 0.0, -0.55], foreR: [-0.7, 0.0, 0.05],
    weaponDir: [0.0, 0.7, 0.68, 0.2],
  });
  const BACKHAND = makeClip([
    { t: 0, pose: READY },
    { t: 0.36, pose: windBack, ease: 'inout' },
    { t: 0.48, pose: hitBack, ease: 'in' },
    { t: 0.64, pose: followBack, ease: 'out' },
    { t: 0.82, pose: settleBack, ease: 'inout' },
    { t: 1.15, pose: READY, ease: 'inout' },
  ]);

  // ── CHOP: overhead smash (heavy) ─────────────────────────────────────────
  const windChop = mod(READY, {
    hipsOffset: [0.0, -0.04, -0.07],
    spine: [-0.16, -0.08, 0.0], chest: [-0.2, -0.08, 0.0],
    neck: [0.08, 0.0, 0.0], head: [0.14, 0.1, 0.0],
    clavR: [0.0, 0.1, -0.2],
    armR: [0.55, 0.1, -2.35], foreR: [-0.65, 0.0, -0.45],
    weaponDir: [0.12, 0.74, -0.66, 0.25],
    armL: [-1.35, 0.1, 0.55], foreL: [-1.0, 0.0, -0.35], handL: [-0.35, 0.0, 0.0],
    thighL: [-0.32, 0.08, 0.14], shinL: [0.34, 0.0, 0.0], footL: [-0.02, 0.0, -0.04],
    thighR: [0.1, -0.08, -0.14], shinR: [0.42, 0.0, 0.0], footR: [-0.52, 0.0, 0.04],
    skirtL: [0.04, 0.0, 0.14], skirtR: [0.08, 0.0, -0.16], skirtF: [-0.06, 0.0, 0.06], skirtB: [0.1, 0.0, 0.0],
    cloak1: [0.1, 0.0, 0.02], cloak2: [0.14, 0.0, 0.03], cloak3: [0.16, 0.0, 0.04], cloak4: [0.14, 0.0, 0.04], cloak5: [0.1, 0.0, 0.03],
  });
  const hitChop = mod(READY, {
    hipsOffset: [0.0, -0.22, 0.17],
    spine: [0.5, 0.05, 0.02], chest: [0.5, 0.05, 0.02],
    neck: [0.1, 0.0, 0.0], head: [0.28, 0.05, 0.0],
    clavR: [0.0, 0.0, 0.12],
    armR: [-1.15, 0.1, 0.15], foreR: [-0.45, 0.0, 0.1],
    weaponDir: [0.0, -0.42, 0.9, 0.2],
    armL: [0.35, 0.0, 0.55], foreL: [-0.55, 0.0, -0.2], handL: [-0.2, 0.0, 0.0],
    thighL: [-0.75, 0.08, 0.16], shinL: [0.95, 0.0, 0.0], footL: [-0.22, 0.0, -0.08],
    thighR: [0.42, -0.08, -0.18], shinR: [0.5, 0.0, 0.0], footR: [-0.85, 0.0, 0.08],
    skirtL: [0.12, 0.0, 0.24], skirtR: [0.18, 0.0, -0.18], skirtF: [-0.3, 0.0, 0.08], skirtB: [0.3, 0.0, 0.0],
    cloak1: [0.32, 0.0, 0.02], cloak2: [0.36, 0.0, 0.02], cloak3: [0.32, 0.0, 0.03], cloak4: [0.26, 0.0, 0.03], cloak5: [0.2, 0.0, 0.02],
  });
  const followChop = mod(hitChop, {
    hipsOffset: [0.0, -0.25, 0.18],
    spine: [0.56, 0.05, 0.02], chest: [0.54, 0.05, 0.02], head: [0.34, 0.05, 0.0],
    armR: [-1.05, 0.1, 0.2], foreR: [-0.5, 0.0, 0.12],
    weaponDir: [0.02, -0.58, 0.82, 0.2],
  });
  const settleChop = mod(READY, {
    hipsOffset: [0.0, -0.14, 0.06],
    spine: [0.32, 0.06, 0.02], chest: [0.32, 0.0, 0.02], head: [0.2, 0.06, 0.0],
    armR: [-0.8, 0.1, -0.1], foreR: [-0.7, 0.0, 0.1],
    weaponDir: [0.18, 0.18, 0.94, 0.2],
    armL: [-0.3, 0.0, 0.45], foreL: [-0.9, 0.0, -0.15],
  });
  const CHOP = makeClip([
    { t: 0, pose: READY },
    { t: 0.88, pose: windChop, ease: 'inout' },
    { t: 1.0, pose: hitChop, ease: 'in' },
    { t: 1.16, pose: followChop, ease: 'out' },
    { t: 1.55, pose: settleChop, ease: 'inout' },
    { t: 2.05, pose: READY, ease: 'inout' },
  ]);

  // ── STAGGER (0.55s) ──────────────────────────────────────────────────────
  const recoil = mod(READY, {
    hipsOffset: [0.0, -0.1, -0.12],
    spine: [-0.24, 0.12, 0.06], chest: [-0.3, 0.14, 0.08],
    neck: [-0.14, 0.0, 0.0], head: [-0.3, 0.1, 0.08],
    armR: [-0.1, 0.0, -0.72], foreR: [-0.55, 0.0, 0.0], weaponDir: [0.5, 0.42, 0.4, 0.3],
    armL: [-0.15, 0.0, 0.85], foreL: [-0.65, 0.0, -0.35],
    thighL: [-0.42, 0.08, 0.18], shinL: [0.6, 0.0, 0.0], footL: [-0.18, 0.0, -0.08],
    thighR: [0.3, -0.08, -0.2], shinR: [0.46, 0.0, 0.0], footR: [-0.72, 0.0, 0.08],
    cloak1: [-0.12, 0.0, 0.02], cloak2: [-0.16, 0.0, 0.04], cloak3: [-0.18, 0.0, 0.05], cloak4: [-0.16, 0.0, 0.05], cloak5: [-0.1, 0.0, 0.04],
  });
  const recoilDeep = mod(recoil, {
    hipsOffset: [0.0, -0.13, -0.16],
    spine: [-0.32, 0.15, 0.08], chest: [-0.38, 0.16, 0.1], head: [-0.42, 0.12, 0.1],
    armR: [0.05, 0.0, -0.9], armL: [-0.05, 0.0, 1.0],
  });
  const STAGGER = makeClip([
    { t: 0, pose: recoilDeep },
    { t: 0.16, pose: recoil, ease: 'out' },
    { t: 0.55, pose: READY, ease: 'inout' },
  ]);

  // ── DEATH (1.9s dissolve) ────────────────────────────────────────────────
  const death1 = mod(recoilDeep, {
    hipsOffset: [0.02, -0.16, -0.14],
    head: [-0.46, 0.16, 0.14],
    armR: [0.0, 0.0, -1.05], foreR: [-0.35, 0.0, 0.0], weaponDir: [0.62, 0.3, 0.15, 0.3],
    armL: [0.0, 0.0, 1.1], foreL: [-0.5, 0.0, -0.4],
  });
  const death2 = makePose({
    hipsOffset: [0.02, -0.38, -0.02],
    spine: [0.36, 0.12, 0.08], chest: [0.36, 0.1, 0.08], neck: [0.2, 0.0, 0.0], head: [0.44, 0.12, 0.08],
    thighL: [-0.95, 0.1, 0.22], shinL: [1.2, 0.0, 0.0], footL: [-0.18, 0.0, -0.08],
    thighR: [-0.22, -0.1, -0.2], shinR: [1.5, 0.0, 0.0], footR: [0.75, 0.0, 0.06],
    armR: [-0.35, 0.0, -0.45], foreR: [-0.55, 0.0, 0.1], weaponDir: [0.52, -0.2, 0.55, 0.3],
    armL: [-0.35, 0.0, 0.5], foreL: [-0.6, 0.0, -0.2],
    cloak1: [0.18, 0.0, 0.03], cloak2: [0.24, 0.0, 0.06], cloak3: [0.3, 0.0, 0.08], cloak4: [0.34, 0.0, 0.08], cloak5: [0.36, 0.0, 0.06],
    skirtL: [-0.1, 0.0, 0.22], skirtR: [0.28, 0.0, -0.22], skirtF: [-0.7, 0.0, 0.06], skirtB: [0.5, 0.0, 0.0],
  });
  const death3 = makePose({
    hipsOffset: [0.04, -0.66, 0.16],
    spine: [0.62, 0.1, 0.1], chest: [0.6, 0.08, 0.08], neck: [0.3, 0.0, 0.0], head: [0.6, 0.14, 0.1],
    thighL: [-1.45, 0.12, 0.26], shinL: [1.75, 0.0, 0.0], footL: [0.25, 0.0, -0.08],
    thighR: [-1.25, -0.12, -0.26], shinR: [1.85, 0.0, 0.0], footR: [0.9, 0.0, 0.06],
    armR: [-0.95, 0.0, -0.55], foreR: [-0.5, 0.0, 0.15], weaponDir: [0.62, -0.62, 0.48, 0.2],
    armL: [-0.85, 0.0, 0.55], foreL: [-0.7, 0.0, -0.25],
    cloak1: [0.28, 0.0, 0.05], cloak2: [0.36, 0.0, 0.08], cloak3: [0.44, 0.0, 0.1], cloak4: [0.5, 0.0, 0.1], cloak5: [0.52, 0.0, 0.08],
    skirtL: [-0.5, 0.0, 0.25], skirtR: [-0.4, 0.0, -0.25], skirtF: [-1.1, 0.0, 0.05], skirtB: [0.8, 0.0, 0.0],
  });
  const death4 = mod(death3, {
    hipsOffset: [0.06, -0.74, 0.22],
    spine: [0.72, 0.08, 0.12], chest: [0.68, 0.06, 0.1], head: [0.68, 0.18, 0.12],
    armR: [-1.25, 0.0, -0.65], armL: [-1.15, 0.0, 0.65],
    weaponDir: [0.82, -0.5, 0.28, 0.2],
    cloak1: [0.36, 0.0, 0.08], cloak2: [0.46, 0.0, 0.12], cloak3: [0.54, 0.0, 0.14], cloak4: [0.58, 0.0, 0.12], cloak5: [0.6, 0.0, 0.1],
  });
  const DEATH = makeClip([
    { t: 0, pose: READY },
    { t: 0.22, pose: death1, ease: 'out' },
    { t: 0.72, pose: death2, ease: 'inout' },
    { t: 1.3, pose: death3, ease: 'in' },
    { t: 1.9, pose: death4, ease: 'out' },
  ]);

  const out = {
    READY, DORMANT, WAKE, CLEAVE, BACKHAND, CHOP, STAGGER, DEATH,
    CLIPS: { cleave: CLEAVE, backhand: BACKHAND, chop: CHOP },
    TIMES: {
      cleave: { hit: 0.74, dur: 1.55 },
      backhand: { hit: 0.48, dur: 1.15 },
      chop: { hit: 1.0, dur: 2.05 },
    },
  };
  _poseCache[weapon] = out;
  return out;
}

export function getPenitentTimes(weapon) {
  return getPenitentPoses(weapon).TIMES;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Animation driver. `view` = {
//    state:'dormant'|'waking'|'combat'|'attack'|'stagger'|'dying'|'dead',
//    t, move, moveT, moveDur, walkPhase, moveSpeed, flinch, charge
//  }
// ─────────────────────────────────────────────────────────────────────────────
const _scratch = new Float32Array(POSE_SIZE);

export function animatePenitent(rig, view, dt, elapsed) {
  const poses = getPenitentPoses(rig.weaponType);
  const out = _scratch;
  let lambda = 11;

  switch (view.state) {
    case 'dormant': {
      copyPose(out, poses.DORMANT);
      const b = Math.sin(elapsed * 1.25 + rig.shared.time.value);
      addPartial(out, {
        spine: [b * 0.018, 0, 0], chest: [Math.sin(elapsed * 1.1 + 0.6) * 0.026, 0, 0],
        head: [Math.sin(elapsed * 0.8 + 1.2) * 0.022, 0, 0],
        cloak2: [Math.sin(elapsed * 1.1) * 0.045, 0, 0], cloak3: [Math.sin(elapsed * 1.25 + 0.5) * 0.06, 0, 0],
        cloak4: [Math.sin(elapsed * 1.35 + 1.0) * 0.075, 0, 0], cloak5: [Math.sin(elapsed * 1.45 + 1.5) * 0.09, 0, 0],
        skirtL: [0, 0, Math.sin(elapsed * 1.1) * 0.03], skirtR: [0, 0, -Math.sin(elapsed * 1.1 + 0.4) * 0.03],
      });
      lambda = 6;
      break;
    }
    case 'waking': {
      sampleClip(poses.WAKE, view.t, out);
      lambda = 14;
      break;
    }
    case 'attack': {
      const clip = poses.CLIPS[view.move];
      sampleClip(clip, view.moveT, out);
      const tm = poses.TIMES[view.move];
      // slight flinch overlay during recovery only
      if (view.flinch > 0.001 && view.moveT > tm.hit) {
        addFlinch(out, view.flinch * (1 - smoothstep(tm.hit + 0.15, tm.dur, view.moveT)), 0.6);
      }
      lambda = view.moveT < tm.hit - 0.02 ? 17 : view.moveT < tm.hit + 0.22 ? 36 : 13;
      break;
    }
    case 'stagger': {
      sampleClip(poses.STAGGER, view.t, out);
      lambda = 34;
      break;
    }
    case 'dying': {
      sampleClip(poses.DEATH, view.t, out);
      addPartial(out, {
        chest: [Math.sin(view.t * 23) * 0.026 * (1 - smoothstep(0, 1.6, view.t)), 0, 0],
        head: [Math.sin(view.t * 19 + 1) * 0.03 * (1 - smoothstep(0, 1.5, view.t)), 0, 0],
      });
      lambda = 10;
      break;
    }
    case 'dead':
    default: {
      sampleClip(poses.DEATH, 1.9, out);
      lambda = 6;
      break;
    }
  }

  if (view.state === 'combat') {
    // ready with breathing + walk
    copyPose(out, poses.READY);
    applyLocomotion(out, elapsed, view.walkPhase, view.moveSpeed);
    if (view.flinch > 0.001) addFlinch(out, view.flinch, 1);
    lambda = 12 + Math.min(8, view.moveSpeed * 2.0);
  }

  rig.animator.update(dt, out, lambda);

  // ── Glow drive ──────────────────────────────────────────────────────────
  let glow = 0.16;
  let haloOp = 0.1;
  let rim = 0;
  switch (view.state) {
    case 'dormant':
      glow = 0.15 + 0.03 * Math.sin(elapsed * 1.4 + rig.shared.time.value);
      haloOp = 0.07 + 0.02 * Math.sin(elapsed * 1.4);
      break;
    case 'waking':
      glow = 0.15 + 2.6 * smoothstep(0.05, 0.55, view.t) * (1 - 0.55 * smoothstep(0.85, 1.36, view.t));
      haloOp = 0.08 + 0.42 * smoothstep(0.05, 0.5, view.t);
      rim = 0.8 * smoothstep(0.05, 0.4, view.t) * (1 - 0.6 * smoothstep(0.8, 1.36, view.t));
      break;
    case 'attack': {
      const c = view.charge || 0;
      glow = 1.0 + 3.0 * c;
      haloOp = 0.34 + 0.5 * c;
      rim = 0.4 + 2.6 * c;
      break;
    }
    case 'stagger':
      glow = 0.55; haloOp = 0.15; rim = 0.1;
      break;
    case 'dying':
      glow = 0.8 + 1.8 * Math.sin(clamp(view.t / 1.9, 0, 1) * Math.PI);
      haloOp = 0.3 * (1 - smoothstep(0, 1.2, view.t));
      rim = 0.6;
      break;
    default:
      glow = 1.0; haloOp = 0.34; rim = 0.4;
  }
  rig.shared.glow.value = glow;
  rig.shared.rim.value = rim;
  if (rig.materials.weapon?.userData.rimUniform) rig.materials.weapon.userData.rimUniform.value = rim;
  rig.eyeHalo.material.opacity = haloOp;
  rig.chestHalo.material.opacity = 0.06 + 0.16 * clamp(glow * 0.4, 0, 1);
  const hs = 1 + 0.12 * Math.sin(elapsed * 3.1);
  rig.eyeHalo.scale.set(hs, hs, 1);
}

function addFlinch(out, amount, scale = 1) {
  const a = amount * scale;
  addPartial(out, {
    spine: [-0.16 * a, 0.08 * a, 0.04 * a],
    chest: [-0.2 * a, 0.1 * a, 0.05 * a],
    neck: [-0.08 * a, 0, 0],
    head: [-0.24 * a, 0.08 * a, 0.06 * a],
    armR: [0.12 * a, 0, -0.22 * a],
    armL: [0.08 * a, 0, 0.25 * a],
    hipsOffset: [0, 0, -0.05 * a],
    cloak1: [-0.12 * a, 0, 0.03 * a], cloak2: [-0.14 * a, 0, 0.04 * a], cloak3: [-0.14 * a, 0, 0.04 * a],
  });
}

function applyLocomotion(out, elapsed, walkPhase, speed) {
  const amp = clamp(speed / 3.3, 0, 1);
  const sw = Math.sin(walkPhase);
  const cw = Math.cos(walkPhase);
  // idle breathing / sway
  const br = Math.sin(elapsed * 1.55);
  addPartial(out, {
    spine: [br * 0.028 + 0.08 * amp, 0, 0],
    chest: [Math.sin(elapsed * 1.55 + 0.6) * 0.032 + 0.03 * amp, 0.1 * sw * amp, 0],
    neck: [Math.sin(elapsed * 1.1 + 0.3) * 0.02, -0.05 * sw * amp, 0],
    head: [Math.sin(elapsed * 1.0 + 1.1) * 0.03, -0.08 * sw * amp, 0],
    hipsOffset: [0.025 * sw * amp, -0.03 * amp + 0.03 * Math.cos(walkPhase * 2) * amp + br * 0.006, 0],
    thighL: [-0.52 * sw * amp, 0, 0],
    thighR: [0.52 * sw * amp, 0, 0],
    shinL: [(0.12 + 0.72 * Math.max(0, -sw)) * amp, 0, 0],
    shinR: [(0.12 + 0.72 * Math.max(0, sw)) * amp, 0, 0],
    footL: [(0.4 * sw - 0.12 * Math.max(0, -sw)) * amp, 0, 0],
    footR: [(-0.4 * sw - 0.12 * Math.max(0, sw)) * amp, 0, 0],
    armL: [0.42 * sw * amp + Math.sin(elapsed * 1.4 + 0.5) * 0.04, 0, 0.05 * amp],
    foreL: [0.16 * sw * amp, 0, 0],
    armR: [-0.14 * sw * amp + Math.sin(elapsed * 1.2) * 0.035, 0, -0.06 * amp],
    foreR: [0.05 * sw * amp, 0, 0],
    skirtL: [-0.34 * sw * amp, 0, 0.03 * amp + 0.02 * Math.sin(elapsed * 1.3)],
    skirtR: [0.34 * sw * amp, 0, -0.03 * amp - 0.02 * Math.sin(elapsed * 1.3 + 0.4)],
    skirtF: [-0.2 * Math.max(0, sw) * amp, 0, 0],
    skirtB: [0.22 * amp + 0.16 * sw * amp, 0, 0],
    cloak1: [0.16 * amp + 0.05 * Math.sin(elapsed * 1.6), 0.04 * sw * amp, 0.03 * Math.sin(elapsed * 1.1)],
    cloak2: [0.14 * amp + 0.07 * Math.sin(elapsed * 1.7 + 0.6), 0.05 * sw * amp, 0.04 * Math.sin(elapsed * 1.2 + 0.4)],
    cloak3: [0.12 * amp + 0.09 * Math.sin(elapsed * 1.8 + 1.1), 0.05 * sw * amp, 0.05 * Math.sin(elapsed * 1.3 + 0.8)],
    cloak4: [0.1 * amp + 0.1 * Math.sin(elapsed * 1.9 + 1.6), 0.04 * sw * amp, 0.05 * Math.sin(elapsed * 1.4 + 1.2)],
    cloak5: [0.08 * amp + 0.12 * Math.sin(elapsed * 2.0 + 2.1), 0.03 * sw * amp, 0.05 * Math.sin(elapsed * 1.5 + 1.6)],
  });
  // weapon micro-bob
  out[WEAPON_OFF] += Math.sin(elapsed * 1.2 + 0.5) * 0.02;
  out[WEAPON_OFF + 1] += Math.sin(elapsed * 1.3) * 0.015;
}
