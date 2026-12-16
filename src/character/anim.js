// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — knight procedural animation library
//  • Locomotion: idle / heavy walk / run / sprint blended continuously by speed,
//    with distance-driven gait phase, planted-foot IK and heel→toe roll.
//  • Actions: 3-hit greatsword combo (diagonal slash → rising backhand →
//    overhead slam), dodge roll, hurt flinch, kneeling death, revive.
//  Poses are Float32Arrays of rig channels (see rig.js CH). Everything is
//  preallocated; per-frame allocations are near zero.
// ─────────────────────────────────────────────────────────────────────────────
import { CH, NCH, BASE_POSE, makePose } from './rig.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ── sword authoring helper: grip + blade dir + broad-face normal ────────────
function sw(p, g, dir, flat) {
  let dx = dir[0], dy = dir[1], dz = dir[2];
  const dl = Math.hypot(dx, dy, dz) || 1;
  dx /= dl; dy /= dl; dz /= dl;
  let fx = flat[0], fy = flat[1], fz = flat[2];
  const d = fx * dx + fy * dy + fz * dz;
  fx -= dx * d; fy -= dy * d; fz -= dz * d;
  let fl = Math.hypot(fx, fy, fz);
  if (fl < 1e-4) { fx = 1; fy = 0; fz = 0; fl = 1; }
  fx /= fl; fy /= fl; fz /= fl;
  // edge = blade × flat  (so local X = edge, Y = blade, Z = flat)
  const ex = dy * fz - dz * fy;
  const ey = dz * fx - dx * fz;
  const ez = dx * fy - dy * fx;
  p[CH.gx] = g[0]; p[CH.gy] = g[1]; p[CH.gz] = g[2];
  p[CH.dx] = dx; p[CH.dy] = dy; p[CH.dz] = dz;
  p[CH.ex] = ex; p[CH.ey] = ey; p[CH.ez] = ez;
  return p;
}

// ── keyframe tracks ─────────────────────────────────────────────────────────
const EASE = {
  linear: (t) => t,
  smooth: (t) => t * t * (3 - 2 * t),
  in: (t) => t * t,
  in3: (t) => t * t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  out3: (t) => 1 - Math.pow(1 - t, 3),
  io: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  snap: (t) => 1 - Math.pow(1 - t, 4),
};

function K(t, overrides, ease = 'smooth') {
  const { sword, ...rest } = overrides;
  const p = makePose(rest);
  if (sword) sw(p, sword.g, sword.dir, sword.flat);
  return { t, pose: p, ease };
}

function makeTrack(keys, meta = {}) {
  // ensure sorted & validate
  keys.sort((a, b) => a.t - b.t);
  return { keys, ...meta };
}

/** Evaluate a keyframe track at time t into out (Float32Array). */
export function evalTrack(track, t, out) {
  const keys = track.keys;
  const n = keys.length;
  if (t <= keys[0].t) { out.set(keys[0].pose); return out; }
  if (t >= keys[n - 1].t) { out.set(keys[n - 1].pose); return out; }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].t <= t) lo = mid; else hi = mid;
  }
  const a = keys[lo], b = keys[hi];
  const span = b.t - a.t;
  let f = span > 1e-6 ? (t - a.t) / span : 1;
  f = (EASE[b.ease] || EASE.smooth)(clamp01(f));
  const pa = a.pose, pb = b.pose;
  for (let i = 0; i < NCH; i++) out[i] = pa[i] + (pb[i] - pa[i]) * f;
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Shared pose fragments
// ─────────────────────────────────────────────────────────────────────────────
const IDLE_SWORD = {
  // grounded resting pose: right hand low at the hip, blade lowered behind-right,
  // tip hovering just above the ground.
  g: [-0.4, 1.03, -0.02],
  dir: [-0.26, -0.57, -0.78],
  flat: [0.55, 0.62, -0.56],
};
const READY_2H = {
  hy: -0.075, hx: 0.0, hz: 0.0, hRx: 0.03, hRy: -0.06, hRz: 0.0,
  sRx: 0.09, sRy: -0.07, sRz: 0.01,
  cRx: 0.08, cRy: -0.13, cRz: -0.02,
  nRx: 0.0, nRy: 0.1, nRz: 0.0,
  hdRx: 0.0, hdRy: 0.15, hdRz: 0.0,
  lfx: 0.17, lfy: 0.11, lfz: 0.12, lfRx: 0, lfRy: 0.18, lfRz: 0,
  rfx: -0.18, rfy: 0.11, rfz: -0.08, rfRx: 0, rfRy: -0.26, rfRz: 0,
  two: 1,
  sword: { g: [-0.24, 1.2, 0.24], dir: [-0.26, 0.64, 0.72], flat: [0.45, 0.35, -0.82] },
};
const LOW_LEFT = {
  hx: 0.05, hy: -0.115, hz: 0.05, hRx: 0.06, hRy: 0.12, hRz: -0.01,
  sRx: 0.16, sRy: 0.15, sRz: 0.03,
  cRx: 0.16, cRy: 0.24, cRz: 0.05,
  nRx: 0.0, nRy: -0.16, nRz: -0.02,
  hdRx: -0.04, hdRy: -0.26, hdRz: -0.03,
  lfx: 0.18, lfy: 0.11, lfz: 0.17, lfRx: 0, lfRy: 0.16, lfRz: 0,
  rfx: -0.19, rfy: 0.11, rfz: -0.07, rfRx: 0, rfRy: -0.28, rfRz: 0,
  two: 1,
  sword: { g: [0.1, 1.06, 0.34], dir: [0.6, -0.42, 0.68], flat: [-0.2, 0.85, -0.45] },
};
const HIGH_RIGHT = {
  hx: -0.03, hy: -0.055, hz: 0.02, hRx: 0.0, hRy: -0.12, hRz: 0.01,
  sRx: 0.0, sRy: -0.14, sRz: -0.02,
  cRx: -0.02, cRy: -0.22, cRz: -0.04,
  nRx: 0.0, nRy: 0.14, nRz: 0.01,
  hdRx: 0.02, hdRy: 0.22, hdRz: 0.02,
  lfx: 0.18, lfy: 0.11, lfz: 0.13, lfRx: 0, lfRy: 0.16, lfRz: 0,
  rfx: -0.19, rfy: 0.11, rfz: -0.03, rfRx: 0, rfRy: -0.28, rfRz: 0,
  two: 1,
  sword: { g: [-0.24, 1.5, 0.12], dir: [-0.42, 0.74, -0.52], flat: [0.55, 0.45, -0.7] },
};

// ─────────────────────────────────────────────────────────────────────────────
//  Action tracks
// ─────────────────────────────────────────────────────────────────────────────
const A1_WINDUP = {
  hx: -0.06, hy: -0.11, hz: -0.06, hRx: -0.03, hRy: -0.26, hRz: 0.03,
  sRx: 0.0, sRy: -0.28, sRz: -0.07,
  cRx: 0.0, cRy: -0.42, cRz: -0.09,
  nRx: 0.02, nRy: 0.26, nRz: 0.02,
  hdRx: 0.05, hdRy: 0.42, hdRz: 0.07,
  lfx: 0.18, lfy: 0.11, lfz: 0.16, lfRx: 0, lfRy: 0.14, lfRz: 0,
  rfx: -0.2, rfy: 0.11, rfz: -0.13, rfRx: 0, rfRy: -0.34, rfRz: 0,
  two: 1,
  sword: { g: [-0.36, 1.56, -0.03], dir: [-0.46, 0.74, -0.49], flat: [-0.45, 0.28, -0.85] },
};
const A1_IMPACT = {
  hx: 0.06, hy: -0.17, hz: 0.11, hRx: 0.14, hRy: 0.2, hRz: -0.02,
  sRx: 0.25, sRy: 0.27, sRz: 0.06,
  cRx: 0.29, cRy: 0.44, cRz: 0.09,
  nRx: -0.02, nRy: -0.26, nRz: -0.02,
  hdRx: -0.1, hdRy: -0.44, hdRz: -0.04,
  lfx: 0.19, lfy: 0.11, lfz: 0.19, lfRx: 0, lfRy: 0.14, lfRz: 0,
  rfx: -0.19, rfy: 0.11, rfz: -0.04, rfRx: 0.12, rfRy: -0.28, rfRz: 0,
  two: 1,
  sword: { g: [0.06, 1.0, 0.46], dir: [0.64, -0.52, 0.57], flat: [-0.2, 0.85, -0.48] },
};
const A1_FOLLOW = {
  hx: 0.08, hy: -0.19, hz: 0.12, hRx: 0.17, hRy: 0.26, hRz: -0.03,
  sRx: 0.29, sRy: 0.31, sRz: 0.07,
  cRx: 0.34, cRy: 0.5, cRz: 0.1,
  nRx: -0.02, nRy: -0.29, nRz: -0.02,
  hdRx: -0.13, hdRy: -0.5, hdRz: -0.04,
  lfx: 0.19, lfy: 0.11, lfz: 0.19, lfRx: 0, lfRy: 0.14, lfRz: 0,
  rfx: -0.19, rfy: 0.11, rfz: -0.02, rfRx: 0.18, rfRy: -0.28, rfRz: 0,
  two: 1,
  sword: { g: [0.16, 1.03, 0.4], dir: [0.72, -0.58, 0.38], flat: [-0.15, 0.85, -0.5] },
};

const A1 = makeTrack([
  K(0.0, { ...READY_2H, sword: READY_2H.sword }, 'smooth'),
  K(0.22, A1_WINDUP, 'out'),
  K(0.355, A1_IMPACT, 'in'),
  K(0.46, A1_FOLLOW, 'out'),
  K(0.76, LOW_LEFT, 'smooth'),
], { dur: 0.76, cancelAt: 0.46, swingT: 0.21, hitT: 0.355, hitStop: 0.04 });

const A2_WINDUP = {
  hx: 0.07, hy: -0.16, hz: 0.04, hRx: 0.1, hRy: 0.2, hRz: 0.04,
  sRx: 0.22, sRy: 0.24, sRz: 0.06,
  cRx: 0.24, cRy: 0.32, cRz: 0.08,
  nRx: -0.02, nRy: -0.22, nRz: -0.02,
  hdRx: 0.0, hdRy: -0.42, hdRz: -0.05,
  lfx: 0.18, lfy: 0.11, lfz: 0.18, lfRx: 0, lfRy: 0.14, lfRz: 0,
  rfx: -0.19, rfy: 0.11, rfz: -0.08, rfRx: 0.1, rfRy: -0.28, rfRz: 0,
  two: 1,
  sword: { g: [0.14, 0.96, 0.32], dir: [0.62, -0.6, 0.5], flat: [-0.1, 0.85, -0.5] },
};
const A2_IMPACT = {
  hx: -0.02, hy: -0.07, hz: 0.1, hRx: 0.02, hRy: -0.1, hRz: -0.02,
  sRx: 0.04, sRy: -0.16, sRz: -0.04,
  cRx: 0.0, cRy: -0.28, cRz: -0.06,
  nRx: 0.0, nRy: 0.16, nRz: 0.02,
  hdRx: 0.02, hdRy: 0.28, hdRz: 0.05,
  lfx: 0.18, lfy: 0.11, lfz: 0.15, lfRx: 0, lfRy: 0.14, lfRz: 0,
  rfx: -0.18, rfy: 0.11, rfz: 0.02, rfRx: 0, rfRy: -0.28, rfRz: 0,
  two: 1,
  sword: { g: [-0.02, 1.22, 0.46], dir: [-0.56, 0.58, 0.59], flat: [0.3, 0.78, -0.52] },
};
const A2_FOLLOW = {
  hx: -0.05, hy: -0.06, hz: 0.06, hRx: 0.0, hRy: -0.18, hRz: 0.02,
  sRx: -0.02, sRy: -0.22, sRz: -0.04,
  cRx: -0.06, cRy: -0.36, cRz: -0.08,
  nRx: 0.0, nRy: 0.2, nRz: 0.02,
  hdRx: 0.04, hdRy: 0.36, hdRz: 0.04,
  lfx: 0.18, lfy: 0.11, lfz: 0.15, lfRx: 0, lfRy: 0.14, lfRz: 0,
  rfx: -0.18, rfy: 0.11, rfz: 0.01, rfRx: 0, rfRy: -0.28, rfRz: 0,
  two: 1,
  sword: { g: [-0.22, 1.44, 0.26], dir: [-0.5, 0.74, 0.44], flat: [0.55, 0.55, -0.6] },
};

const A2 = makeTrack([
  K(0.0, LOW_LEFT, 'smooth'),
  K(0.14, A2_WINDUP, 'out'),
  K(0.275, A2_IMPACT, 'in'),
  K(0.38, A2_FOLLOW, 'out'),
  K(0.68, HIGH_RIGHT, 'smooth'),
], { dur: 0.68, cancelAt: 0.4, swingT: 0.14, hitT: 0.275, hitStop: 0.035 });

const A3_RISE = {
  hx: 0.0, hy: -0.03, hz: 0.0, hRx: 0.0, hRy: 0.0, hRz: 0.0,
  sRx: -0.06, sRy: -0.04, sRz: 0.0,
  cRx: -0.1, cRy: -0.06, cRz: 0.0,
  nRx: 0.05, nRy: 0.04, nRz: 0.0,
  hdRx: -0.06, hdRy: 0.06, hdRz: 0.0,
  lfx: 0.18, lfy: 0.11, lfz: 0.12, lfRx: 0, lfRy: 0.14, lfRz: 0,
  rfx: -0.19, rfy: 0.11, rfz: -0.08, rfRx: 0, rfRy: -0.28, rfRz: 0,
  two: 1,
  sword: { g: [-0.08, 1.76, 0.06], dir: [-0.12, 0.82, -0.55], flat: [0.6, 0.3, -0.74] },
};
const A3_WINDUP = {
  hx: 0.0, hy: -0.06, hz: -0.05, hRx: -0.06, hRy: 0.0, hRz: 0.0,
  sRx: -0.16, sRy: 0.0, sRz: 0.0,
  cRx: -0.2, cRy: 0.02, cRz: 0.0,
  nRx: 0.1, nRy: 0.0, nRz: 0.0,
  hdRx: 0.04, hdRy: 0.0, hdRz: 0.0,
  lfx: 0.18, lfy: 0.11, lfz: 0.14, lfRx: 0, lfRy: 0.14, lfRz: 0,
  rfx: -0.19, rfy: 0.12, rfz: -0.12, rfRx: 0.1, rfRy: -0.28, rfRz: 0,
  two: 1,
  sword: { g: [0.0, 1.86, 0.02], dir: [0.02, 0.7, -0.71], flat: [0.62, 0.42, -0.66] },
};
const A3_IMPACT = {
  hx: 0.0, hy: -0.24, hz: 0.1, hRx: 0.16, hRy: 0.0, hRz: 0.0,
  sRx: 0.32, sRy: 0.0, sRz: 0.0,
  cRx: 0.38, cRy: 0.0, cRz: 0.0,
  nRx: -0.16, nRy: 0.0, nRz: 0.0,
  hdRx: -0.3, hdRy: 0.0, hdRz: 0.0,
  lfx: 0.2, lfy: 0.11, lfz: 0.24, lfRx: 0, lfRy: 0.12, lfRz: 0,
  rfx: -0.21, rfy: 0.12, rfz: -0.17, rfRx: 0.22, rfRy: -0.3, rfRz: 0,
  two: 1,
  sword: { g: [0.0, 1.12, 0.5], dir: [0.02, -0.68, 0.73], flat: [0.15, 0.72, 0.68] },
};
const A3_HOLD = {
  ...A3_IMPACT,
  hy: -0.26, hz: 0.11,
  sRx: 0.34, cRx: 0.405,
  hdRx: -0.34,
  sword: { g: [0.0, 1.09, 0.5], dir: [0.02, -0.7, 0.71], flat: [0.15, 0.72, 0.68] },
};
const A3_PULL = {
  hx: 0.0, hy: -0.18, hz: 0.06, hRx: 0.1, hRy: 0.0, hRz: 0.0,
  sRx: 0.22, sRy: 0.0, sRz: 0.0,
  cRx: 0.24, cRy: -0.02, cRz: 0.0,
  nRx: -0.08, nRy: 0.0, nRz: 0.0,
  hdRx: -0.14, hdRy: 0.02, hdRz: 0.0,
  lfx: 0.2, lfy: 0.11, lfz: 0.22, lfRx: 0, lfRy: 0.12, lfRz: 0,
  rfx: -0.2, rfy: 0.11, rfz: -0.15, rfRx: 0.12, rfRy: -0.3, rfRz: 0,
  two: 1,
  sword: { g: [-0.02, 1.24, 0.44], dir: [0.04, -0.22, 0.97], flat: [0.3, 0.82, 0.42] },
};
const A3_END = {
  ...READY_2H,
  two: 0.4,
  hy: -0.07,
  sword: { g: [-0.24, 1.18, 0.24], dir: [-0.26, 0.62, 0.72], flat: [0.45, 0.35, -0.82] },
};

const A3 = makeTrack([
  K(0.0, HIGH_RIGHT, 'smooth'),
  K(0.2, A3_RISE, 'smooth'),
  K(0.4, A3_WINDUP, 'out'),
  K(0.545, A3_IMPACT, 'in'),
  K(0.64, A3_HOLD, 'out'),
  K(0.8, A3_PULL, 'smooth'),
  K(1.02, A3_END, 'smooth'),
], { dur: 1.02, cancelAt: 0.76, swingT: 0.39, hitT: 0.545, hitStop: 0.07 });

export const ATTACKS = [A1, A2, A3];

// ── Dodge roll ──────────────────────────────────────────────────────────────
const DODGE_TUCK = {
  mx: 0, my: 0, mz: 0, mRx: 0, mRy: 0, mRz: 0,
  hx: 0, hy: -0.32, hz: 0.06, hRx: 0.35, hRy: 0.0, hRz: 0.0,
  sRx: 0.5, sRy: 0.0, sRz: 0.0,
  cRx: 0.62, cRy: 0.0, cRz: 0.0,
  nRx: 0.36, nRy: 0.0, nRz: 0.0,
  hdRx: 0.34, hdRy: 0.0, hdRz: 0.0,
  lfx: 0.15, lfy: 0.44, lfz: 0.26, lfRx: 0.75, lfRy: 0.12, lfRz: 0,
  rfx: -0.15, rfy: 0.38, rfz: 0.2, rfRx: 0.75, rfRy: -0.12, rfRz: 0,
  laUx: -1.15, laUy: 0.0, laUz: 0.34, laFx: -1.35, laFy: 0.0, laFz: 0.0, laHx: -0.3, laHy: 0.0, laHz: 0.0,
  two: 0,
  sword: { g: [-0.32, 0.96, 0.12], dir: [-0.97, 0.04, 0.22], flat: [0.12, 0.88, -0.46] },
};
const DODGE_START = {
  hx: 0.0, hy: -0.14, hz: 0.02, hRx: 0.1, hRy: 0.0, hRz: 0.0,
  sRx: 0.2, sRy: 0.02, sRz: 0.0,
  cRx: 0.24, cRy: 0.02, cRz: 0.0,
  nRx: 0.08, nRy: 0.0, nRz: 0.0,
  hdRx: 0.05, hdRy: 0.0, hdRz: 0.0,
  lfx: 0.16, lfy: 0.11, lfz: 0.1, lfRx: 0, lfRy: 0.16, lfRz: 0,
  rfx: -0.16, rfy: 0.11, rfz: -0.06, rfRx: 0, rfRy: -0.24, rfRz: 0,
  laUx: -0.55, laUy: 0.0, laUz: 0.3, laFx: -0.9, laFy: 0.0, laFz: 0.0, laHx: -0.1, laHy: 0.0, laHz: 0.0,
  two: 0,
  sword: { g: [-0.33, 1.02, 0.16], dir: [-0.88, 0.26, 0.4], flat: [0.25, 0.82, -0.5] },
};
const DODGE_OUT = {
  hx: 0.0, hy: -0.25, hz: 0.05, hRx: 0.16, hRy: 0.0, hRz: 0.0,
  sRx: 0.3, sRy: 0.0, sRz: 0.0,
  cRx: 0.32, cRy: 0.0, cRz: 0.0,
  nRx: 0.12, nRy: 0.0, nRz: 0.0,
  hdRx: 0.04, hdRy: 0.0, hdRz: 0.0,
  lfx: 0.17, lfy: 0.11, lfz: 0.14, lfRx: 0, lfRy: 0.16, lfRz: 0,
  rfx: -0.18, rfy: 0.11, rfz: -0.08, rfRx: 0, rfRy: -0.26, rfRz: 0,
  laUx: -0.4, laUy: 0.0, laUz: 0.34, laFx: -0.85, laFy: 0.0, laFz: 0.0, laHx: 0.0, laHy: 0.0, laHz: 0.0,
  two: 0,
  sword: { g: [-0.34, 1.04, 0.18], dir: [-0.62, 0.42, 0.66], flat: [0.4, 0.6, -0.65] },
};
const DODGE_END = {
  ...BASE_POSE,
  sword: IDLE_SWORD,
};

const DODGE = makeTrack([
  K(0.0, DODGE_START, 'smooth'),
  K(0.09, { ...DODGE_TUCK, pY: 0.6, tRx: 0.35 }, 'out'),
  K(0.2, { ...DODGE_TUCK, pY: 0.57, tRx: 1.7, hy: -0.33 }, 'linear'),
  K(0.34, { ...DODGE_TUCK, pY: 0.58, tRx: 3.7 }, 'linear'),
  K(0.46, { ...DODGE_TUCK, pY: 0.6, tRx: 5.65, hy: -0.31 }, 'linear'),
  K(0.57, { ...DODGE_OUT, tRx: 6.2832, pY: 0.62 }, 'out'),
  K(0.72, { ...DODGE_END, tRx: 6.2832 }, 'smooth'),
], { dur: 0.72, cancelAt: 0.68, rollStart: 0.08, rollEnd: 0.55 });

// ── Hurt flinch ─────────────────────────────────────────────────────────────
const HURT_HIT = {
  hx: 0.03, hy: -0.08, hz: -0.07, hRx: -0.08, hRy: 0.08, hRz: 0.03,
  sRx: -0.2, sRy: 0.16, sRz: 0.08,
  cRx: -0.26, cRy: 0.26, cRz: 0.12,
  nRx: 0.1, nRy: -0.12, nRz: -0.04,
  hdRx: 0.22, hdRy: -0.26, hdRz: -0.1,
  lfx: 0.16, lfy: 0.11, lfz: 0.08, lfRx: 0, lfRy: 0.18, lfRz: 0,
  rfx: -0.19, rfy: 0.11, rfz: -0.1, rfRx: 0, rfRy: -0.3, rfRz: 0,
  laUx: 0.35, laUy: 0.0, laUz: 0.5, laFx: -0.7, laFy: 0.0, laFz: 0.0, laHx: 0.1, laHy: 0.0, laHz: 0.0,
  two: 0,
  sword: { g: [-0.38, 1.12, 0.1], dir: [-0.42, 0.42, -0.8], flat: [0.55, 0.45, -0.7] },
};
const HURT_END = { ...BASE_POSE, sword: IDLE_SWORD };
const HURT = makeTrack([
  K(0.0, HURT_END, 'smooth'),
  K(0.09, HURT_HIT, 'out'),
  K(0.2, { ...HURT_HIT, hz: -0.05, sRx: -0.16, cRx: -0.2, hdRx: 0.16 }, 'linear'),
  K(0.46, HURT_END, 'smooth'),
], { dur: 0.46, cancelAt: 0.26 });

// ── Death: stagger → fall to knees → bow over planted greatsword ─────────────
const KNEEL_FEET = {
  lfx: 0.16, lfy: 0.135, lfz: -0.07, lfRx: 2.35, lfRy: 0.18, lfRz: 0.05,
  rfx: -0.17, rfy: 0.135, rfz: -0.09, rfRx: 2.35, rfRy: -0.26, rfRz: -0.05,
};
const DEATH_FINAL = {
  hx: 0.0, hy: -0.535, hz: 0.02, hRx: 0.08, hRy: 0.0, hRz: 0.0,
  sRx: 0.36, sRy: 0.02, sRz: 0.0,
  cRx: 0.46, cRy: 0.03, cRz: 0.0,
  nRx: 0.3, nRy: 0.0, nRz: 0.0,
  hdRx: 0.52, hdRy: 0.02, hdRz: 0.02,
  ...KNEEL_FEET,
  two: 1,
  sword: { g: [0.0, 1.27, 0.44], dir: [0.0, -0.79, 0.615], flat: [0.82, 0.22, -0.52] },
};
const DEATH = makeTrack([
  K(0.0, { ...BASE_POSE, sword: IDLE_SWORD }, 'smooth'),
  K(0.14, {
    hx: 0.03, hy: -0.07, hz: -0.08, hRx: -0.12, hRy: 0.08, hRz: 0.03,
    sRx: -0.25, sRy: 0.2, sRz: 0.08, cRx: -0.32, cRy: 0.28, cRz: 0.12,
    nRx: 0.12, nRy: -0.14, nRz: -0.04, hdRx: 0.28, hdRy: -0.22, hdRz: -0.1,
    lfx: 0.16, lfy: 0.11, lfz: 0.06, lfRx: 0, lfRy: 0.18, lfRz: 0,
    rfx: -0.19, rfy: 0.11, rfz: -0.16, rfRx: 0, rfRy: -0.3, rfRz: 0,
    laUx: 0.4, laUy: 0.0, laUz: 0.6, laFx: -0.8, laFy: 0.0, laFz: 0.0, laHx: 0.1, laHy: 0.0, laHz: 0.0,
    two: 0,
    sword: { g: [-0.4, 1.05, 0.08], dir: [-0.35, 0.35, -0.87], flat: [0.6, 0.45, -0.66] },
  }, 'out'),
  K(0.52, {
    hx: 0.01, hy: -0.33, hz: 0.02, hRx: 0.08, hRy: 0.03, hRz: 0.0,
    sRx: 0.1, sRy: 0.05, sRz: 0.0, cRx: 0.12, cRy: 0.06, cRz: 0.0,
    nRx: 0.14, nRy: 0.02, nRz: 0.0, hdRx: 0.2, hdRy: 0.02, hdRz: 0.0,
    lfx: 0.17, lfy: 0.12, lfz: 0.05, lfRx: 0.55, lfRy: 0.18, lfRz: 0,
    rfx: -0.18, rfy: 0.13, rfz: -0.12, rfRx: 1.0, rfRy: -0.26, rfRz: 0,
    laUx: 0.15, laUy: 0.0, laUz: 0.35, laFx: -0.6, laFy: 0.0, laFz: 0.0, laHx: 0.0, laHy: 0.0, laHz: 0.0,
    two: 0.35,
    sword: { g: [-0.14, 1.04, 0.3], dir: [0.18, -0.62, 0.76], flat: [0.75, 0.3, -0.58] },
  }, 'in'),
  K(0.85, {
    hx: 0.0, hy: -0.5, hz: 0.02, hRx: 0.06, hRy: 0.0, hRz: 0.0,
    sRx: 0.26, sRy: 0.02, sRz: 0.0, cRx: 0.32, cRy: 0.02, cRz: 0.0,
    nRx: 0.22, nRy: 0.0, nRz: 0.0, hdRx: 0.36, hdRy: 0.02, hdRz: 0.02,
    ...KNEEL_FEET,
    two: 1,
    sword: { g: [0.0, 1.27, 0.43], dir: [0.0, -0.79, 0.615], flat: [0.82, 0.22, -0.52] },
  }, 'out'),
  K(1.3, {
    ...DEATH_FINAL,
    hy: -0.52, sRx: 0.32, cRx: 0.42, hdRx: 0.46,
  }, 'smooth'),
  K(1.75, DEATH_FINAL, 'smooth'),
  K(2.2, DEATH_FINAL, 'linear'),
], { dur: 2.2, cancelAt: 999 });

// ── Revive: push up off the planted sword, rise to stance ───────────────────
const REVIVE = makeTrack([
  K(0.0, DEATH_FINAL, 'smooth'),
  K(0.35, {
    hx: 0.01, hy: -0.42, hz: 0.04, hRx: 0.14, hRy: 0.02, hRz: 0.0,
    sRx: 0.2, sRy: 0.02, sRz: 0.0, cRx: 0.22, cRy: 0.02, cRz: 0.0,
    nRx: 0.1, nRy: 0.0, nRz: 0.0, hdRx: 0.14, hdRy: 0.02, hdRz: 0.0,
    lfx: 0.16, lfy: 0.135, lfz: -0.07, lfRx: 2.3, lfRy: 0.18, lfRz: 0.05,
    rfx: -0.18, rfy: 0.11, rfz: -0.02, rfRx: 0.1, rfRy: -0.26, rfRz: 0,
    two: 1,
    sword: { g: [0.0, 1.26, 0.42], dir: [0.0, -0.78, 0.62], flat: [0.82, 0.22, -0.52] },
  }, 'smooth'),
  K(0.72, {
    hx: 0.0, hy: -0.22, hz: 0.05, hRx: 0.1, hRy: 0.0, hRz: 0.0,
    sRx: 0.16, sRy: -0.02, sRz: 0.0, cRx: 0.12, cRy: -0.04, cRz: 0.0,
    nRx: 0.02, nRy: 0.02, nRz: 0.0, hdRx: 0.0, hdRy: 0.05, hdRz: 0.0,
    lfx: 0.17, lfy: 0.11, lfz: 0.13, lfRx: 0, lfRy: 0.18, lfRz: 0,
    rfx: -0.18, rfy: 0.11, rfz: -0.02, rfRx: 0, rfRy: -0.26, rfRz: 0,
    two: 0.75,
    sword: { g: [-0.12, 1.2, 0.36], dir: [-0.12, 0.22, 0.97], flat: [0.35, 0.8, -0.45] },
  }, 'smooth'),
  K(1.15, { ...BASE_POSE, sword: IDLE_SWORD }, 'smooth'),
], { dur: 1.15, cancelAt: 1.0 });

export const ACTIONS = {
  dodge: DODGE,
  hurt: HURT,
  death: DEATH,
  revive: REVIVE,
};

// ─────────────────────────────────────────────────────────────────────────────
//  Locomotion
// ─────────────────────────────────────────────────────────────────────────────

/** Gait timing parameters for a given planar speed (m/s). */
export function gaitParams(speed, inWater = false) {
  const v = Math.max(0.2, speed);
  const runBlend = smoothstep(2.0, 3.7, v);
  const sprintBlend = smoothstep(4.8, 6.6, v);
  const R = lerp(0.335, 0.42, runBlend) * (inWater ? 0.86 : 1);
  const stance = lerp(0.62, 0.41, runBlend) - 0.035 * sprintBlend;
  let T = (2 * R) / (stance * v);           // cycle period: planted foot moves at ground speed
  T = clamp(T, 0.34, 1.05);
  return { T, R, stance, runBlend, sprintBlend, v };
}

const _sp = new Float32Array(NCH);
const _footL = [0, 0, 0, 0, 0];
const _footR = [0, 0, 0, 0, 0];

/** Idle pose (breathing, weight shift, slow head scan, carried sword). */
export function evalIdle(out, t) {
  out.set(makePoseBaseCache());
  const breath = Math.sin(t * 1.28);
  const breath2 = Math.sin(t * 1.28 - 0.55);
  const shift = Math.sin(t * 0.47);
  const shift2 = Math.sin(t * 0.47 + 0.7);
  const scan = Math.sin(t * 0.31) * 0.7 + Math.sin(t * 0.57 + 1.1) * 0.3;

  const w = shift;
  out[CH.hx] = 0.018 * w;
  out[CH.hy] = -0.045 + 0.007 * breath + 0.004 * shift;
  out[CH.hz] = 0.004 * shift2;
  out[CH.hRy] = 0.05 * w;
  out[CH.hRz] = 0.022 * w;
  out[CH.hRx] = 0.01 + 0.008 * breath;

  out[CH.sRx] = 0.045 + 0.012 * breath;
  out[CH.sRy] = -0.06 + 0.035 * shift2;
  out[CH.sRz] = 0.015 + 0.022 * w;
  out[CH.cRx] = 0.03 + 0.018 * breath2;
  out[CH.cRy] = -0.1 + 0.055 * shift2;
  out[CH.cRz] = -0.02 - 0.018 * w;

  out[CH.nRx] = -0.02 + 0.012 * breath2;
  out[CH.nRy] = 0.08 + 0.18 * scan;
  out[CH.nRz] = 0.015;
  out[CH.hdRx] = -0.02 + 0.028 * Math.sin(t * 0.47 + 0.4) - 0.02 * Math.abs(scan);
  out[CH.hdRy] = 0.12 + 0.34 * scan;
  out[CH.hdRz] = 0.02 + 0.03 * w;

  const arm = Math.sin(t * 0.47 + 0.9);
  out[CH.laUx] = -0.1 + 0.035 * arm + 0.01 * breath;
  out[CH.laUz] = 0.14 + 0.018 * arm;
  out[CH.laFx] = -0.32 + 0.06 * Math.sin(t * 0.47 + 1.5);
  out[CH.laHx] = 0.05 + 0.04 * Math.sin(t * 0.47 + 2.0);
  out[CH.laHz] = -0.08;

  // sword grounded at the right side (tip hovering just above the ground behind),
  // breathing with the body
  const sg = 0.012 * breath + 0.006 * shift;
  sw(out,
    [IDLE_SWORD.g[0] + 0.01 * shift2, IDLE_SWORD.g[1] + sg, IDLE_SWORD.g[2] + 0.008 * breath2],
    [IDLE_SWORD.dir[0] + 0.022 * shift2, IDLE_SWORD.dir[1] + 0.018 * breath2, IDLE_SWORD.dir[2]],
    IDLE_SWORD.flat);
  out[CH.rune] = 0;
  return out;
}

let _baseCache = null;
function makePoseBaseCache() {
  if (!_baseCache) {
    _baseCache = makePose(null);
    sw(_baseCache, IDLE_SWORD.g, IDLE_SWORD.dir, IDLE_SWORD.flat);
  }
  return _baseCache;
}

/**
 * Gait pose for a given phase (0..1, 0 = left heel strike) and speed.
 * Left leg phase = phase; right leg phase = phase + 0.5.
 */
export function evalGait(out, t, phase, speed, sprinting, inWater) {
  const gp = gaitParams(speed, inWater);
  const { R, stance, runBlend, sprintBlend, v } = gp;
  out.set(makePoseBaseCache());
  const run = runBlend, spr = sprintBlend;
  const c = stance;
  const lift = lerp(0.09, 0.2, run) + 0.07 * spr;
  const sway = lerp(0.028, 0.012, run);
  const bobAmp = lerp(0.022, 0.045, run) + 0.014 * spr;
  const yawAmp = lerp(0.14, 0.13, run) + 0.02 * spr;
  const armAmp = lerp(0.36, 0.72, run) + 0.22 * spr;

  // per-leg foot solve
  const legTarget = (p, side, outArr) => {
    p = ((p % 1) + 1) % 1;
    let z, y, pitch, yaw = side * lerp(0.16, 0.07, run);
    if (p < c) {
      // stance: planted foot travels backward at ground speed (no skate)
      const u = p / c;
      z = R - 2 * R * u;
      // heel strike → flat → heel lift (toe-off)
      const heel = 1 - smoothstep(0.0, 0.18, u);
      const toe = smoothstep(0.62, 1.0, u);
      pitch = -0.3 * heel + 0.52 * toe;
      y = 0.11 + 0.008 * heel + 0.038 * toe;
      z += 0.03 * toe;
    } else {
      // swing: foot arcs forward with lift
      const u = (p - c) / (1 - c);
      const e = u * u * (3 - 2 * u);
      z = -R + 2 * R * e + 0.06 * Math.sin(Math.PI * u) * run;
      const air = Math.sin(Math.PI * Math.pow(u, 0.85));
      y = 0.11 + lift * air + 0.03 * smoothstep(0.7, 1.0, u);
      const p0 = 0.52, p1 = -0.3;
      pitch = lerp(p0, p1, smoothstep(0.0, 0.85, u));
      // slight knee-forward toe lift early in swing
      pitch -= 0.25 * Math.sin(Math.PI * Math.min(1, u * 1.6)) * (1 - e);
    }
    outArr[0] = side * lerp(0.155, 0.14, run);
    outArr[1] = y;
    outArr[2] = z;
    outArr[3] = pitch;
    outArr[4] = yaw;
  };
  const L = _footL, Rr = _footR;
  legTarget(phase, 1, L);
  legTarget(phase + 0.5, -1, Rr);
  out[CH.lfx] = L[0]; out[CH.lfy] = L[1]; out[CH.lfz] = L[2]; out[CH.lfRx] = L[3]; out[CH.lfRy] = L[4];
  out[CH.rfx] = Rr[0]; out[CH.rfy] = Rr[1]; out[CH.rfz] = Rr[2]; out[CH.rfRx] = Rr[3]; out[CH.rfRy] = Rr[4];

  // hips bob & sway (2 bobs per cycle)
  const bobPhase = run > 0.5 ? (phase - 0.22) : (phase - 0.3);
  const bob = -Math.cos(2 * Math.PI * 2 * bobPhase) * bobAmp;
  const swayL = Math.sin(2 * Math.PI * (phase - 0.05));
  const hipBase = lerp(-0.055, -0.095, run) - 0.03 * spr;
  out[CH.hy] = hipBase + bob;
  out[CH.hx] = sway * swayL + 0.0;
  out[CH.hz] = 0.015 * Math.sin(2 * Math.PI * 2 * phase) * run;
  const hipYaw = -yawAmp * Math.cos(2 * Math.PI * phase);
  out[CH.hRy] = hipYaw;
  out[CH.hRz] = lerp(0.05, 0.065, run) * Math.sin(2 * Math.PI * (phase - 0.05));
  out[CH.hRx] = lerp(0.07, 0.12, run) + 0.09 * spr;

  // torso: progressive lean + counter rotation
  const lean = lerp(0.1, 0.26, run) + 0.16 * spr + (inWater ? 0.04 : 0);
  out[CH.sRx] = lean * 0.52 + 0.015 * Math.sin(2 * Math.PI * 2 * phase + 0.6);
  out[CH.sRy] = -0.05 + 0.4 * yawAmp * Math.cos(2 * Math.PI * phase);
  out[CH.sRz] = -0.45 * out[CH.hRz] + 0.02 * swayL;
  out[CH.cRx] = lean * 0.5 + 0.02 * Math.sin(2 * Math.PI * 2 * phase + 1.1);
  out[CH.cRy] = -0.08 + 0.62 * yawAmp * Math.cos(2 * Math.PI * phase);
  out[CH.cRz] = -0.35 * out[CH.hRz];
  const torsoYaw = out[CH.hRy] + out[CH.sRy] + out[CH.cRy];
  out[CH.nRy] = -torsoYaw * 0.42;
  out[CH.hdRy] = -torsoYaw * 0.62;
  out[CH.nRx] = -lean * 0.25 + 0.02;
  out[CH.hdRx] = -lean * 0.55 + 0.03 * Math.sin(2 * Math.PI * 2 * phase);
  out[CH.hdRz] = 0.02 * swayL + (run > 0.5 ? 0.05 : 0);

  // left arm swing (opposite left leg); arm back = positive X
  const swing = Math.cos(2 * Math.PI * phase);
  out[CH.laUx] = -0.1 + armAmp * swing + lean * 0.35;
  out[CH.laUz] = 0.14 + 0.08 * run + 0.06 * spr;
  out[CH.laFx] = -0.36 - (0.18 + 0.6 * run + 0.15 * spr) * (0.5 - 0.5 * swing) - 0.2 * spr;
  out[CH.laHx] = 0.05 - 0.12 * swing;
  out[CH.laHz] = -0.08;

  // sword arm: carried on shoulder when walking, trailing low-right when running
  const r2 = smoothstep(2.1, 4.1, v);
  const sp2 = smoothstep(4.9, 6.6, v);
  // walk: grounded resting carry (tip low behind-right, sways with the gait)
  const gW = [-0.4 + 0.012 * Math.sin(2 * Math.PI * phase + 0.5), 1.03 + 0.014 * Math.sin(2 * Math.PI * 2 * phase + 0.4) + 0.01 * bob * 4, -0.02 + 0.02 * Math.sin(2 * Math.PI * phase)];
  const dW = [-0.26 + 0.035 * Math.sin(2 * Math.PI * phase), -0.57 + 0.035 * Math.sin(2 * Math.PI * 2 * phase + 0.3), -0.78];
  const fW = [0.55, 0.62, -0.56];
  // run/trail carry (blade trailing behind-right, broad face toward the camera)
  const gR = [-0.4 + 0.02 * Math.sin(2 * Math.PI * phase), 1.04 + 0.035 * Math.sin(2 * Math.PI * 2 * phase + 0.8) - 0.05 * sp2, -0.08 + 0.055 * Math.sin(2 * Math.PI * phase + 0.9) * (0.5 + 0.6 * r2)];
  const dR = [-0.3 - 0.06 * sp2, -0.34 + 0.05 * Math.sin(2 * Math.PI * 2 * phase) - 0.06 * sp2, -0.89 + 0.05 * sp2];
  const fR = [0.62 + 0.3 * sp2, 0.45 - 0.15 * sp2, -0.64 + 0.3 * sp2];
  const g = [lerp(gW[0], gR[0], r2), lerp(gW[1], gR[1], r2), lerp(gW[2], gR[2], r2)];
  const dir = [lerp(dW[0], dR[0], r2), lerp(dW[1], dR[1], r2), lerp(dW[2], dR[2], r2)];
  const flat = [lerp(fW[0], fR[0], r2), lerp(fW[1], fR[1], r2), lerp(fW[2], fR[2], r2)];
  sw(out, g, dir, flat);
  out[CH.two] = 0;
  out[CH.rune] = 0.15 * r2 + 0.35 * sp2 + (inWater ? 0 : 0);
  return out;
}

/**
 * Blend idle + gait according to speed. Writes final locomotion pose to `out`.
 * Returns { speed, phase } bookkeeping is handled by caller.
 */
export function evalLocomotion(out, t, phase, speed, sprinting, inWater) {
  evalIdle(out, t);
  const w = smoothstep(0.2, 1.35, speed);
  if (w > 0.001) {
    evalGait(_sp, t, phase, speed, sprinting, inWater);
    for (let i = 0; i < NCH; i++) out[i] = out[i] + (_sp[i] - out[i]) * w;
  }
  return w;
}

/** Footstep timing helper: given phase, returns which foot just planted, or null. */
export function stepIndex(phase) {
  return Math.floor(phase * 2);
}

export { CH, NCH };
