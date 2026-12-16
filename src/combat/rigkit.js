// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Combat rig toolkit
//  Procedural skinned-character construction: a shared 29-bone skeleton, a
//  builder that merges geometry per material into skinned meshes, organic
//  geometry helpers (tubes, lathes, cloth panels, extruded plates, chains),
//  and a damped pose animator. Tuned for the Penitents + Warden.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { clamp, lerp, smoothstep, rng } from '../core/utils.js';

export const BONE_NAMES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'clavL', 'armL', 'foreL', 'handL',
  'clavR', 'armR', 'foreR', 'handR', 'weapon',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
  'cloak1', 'cloak2', 'cloak3', 'cloak4', 'cloak5',
  'skirtL', 'skirtR', 'skirtF', 'skirtB',
];
export const BONE_INDEX = {};
BONE_NAMES.forEach((n, i) => { BONE_INDEX[n] = i; });
export const HIPS_OFF = BONE_NAMES.length * 3;
export const WEAPON_OFF = HIPS_OFF + 3;
// weaponDir = [dirX, dirY, dirZ, roll] — the world/root-space direction the
// blade points (weapon is aimed kinematically so swings read cleanly).
export const POSE_SIZE = WEAPON_OFF + 4;

const _e = new THREE.Euler(0, 0, 0, 'XYZ');
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();

// ── Pose helpers ─────────────────────────────────────────────────────────────
export function makePose(partial = {}) {
  const p = new Float32Array(POSE_SIZE);
  p[WEAPON_OFF + 1] = 1;
  applyPartial(p, partial);
  return p;
}

export function applyPartial(pose, partial) {
  for (const key in partial) {
    if (key === 'hipsOffset') {
      const off = partial[key];
      pose[HIPS_OFF] = off[0]; pose[HIPS_OFF + 1] = off[1]; pose[HIPS_OFF + 2] = off[2];
    } else if (key === 'weaponDir') {
      const d = partial[key];
      pose[WEAPON_OFF] = d[0]; pose[WEAPON_OFF + 1] = d[1]; pose[WEAPON_OFF + 2] = d[2];
      pose[WEAPON_OFF + 3] = d[3] || 0;
    } else {
      const idx = BONE_INDEX[key];
      if (idx === undefined) continue;
      const v = partial[key];
      pose[idx * 3] = v[0]; pose[idx * 3 + 1] = v[1]; pose[idx * 3 + 2] = v[2];
    }
  }
  return pose;
}

export function addPartial(pose, partial) {
  for (const key in partial) {
    if (key === 'hipsOffset') {
      const off = partial[key];
      pose[HIPS_OFF] += off[0]; pose[HIPS_OFF + 1] += off[1]; pose[HIPS_OFF + 2] += off[2];
    } else if (key === 'weaponDir') {
      // not additive — ignore
    } else {
      const idx = BONE_INDEX[key];
      if (idx === undefined) continue;
      const v = partial[key];
      pose[idx * 3] += v[0]; pose[idx * 3 + 1] += v[1]; pose[idx * 3 + 2] += v[2];
    }
  }
  return pose;
}

export function copyPose(out, src) {
  out.set(src);
  return out;
}

export function blendPose(out, a, b, t) {
  for (let i = 0; i < POSE_SIZE; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

const EASE = {
  lin: (u) => u,
  in: (u) => u * u,
  out: (u) => 1 - (1 - u) * (1 - u),
  inout: (u) => u * u * (3 - 2 * u),
  out3: (u) => 1 - Math.pow(1 - u, 3),
  in3: (u) => u * u * u,
  out5: (u) => 1 - Math.pow(1 - u, 5),
  in5: (u) => Math.pow(u, 5),
};

/** Compile keyframes [{t, pose, ease}] into a clip (sorted, numeric arrays). */
export function makeClip(keys) {
  const sorted = keys.slice().sort((a, b) => a.t - b.t);
  return sorted.map((k) => ({
    t: k.t,
    pose: k.pose instanceof Float32Array ? k.pose : makePose(k.pose),
    ease: EASE[k.ease || 'inout'] || EASE.inout,
  }));
}

/** Sample a compiled clip at time t into `out`. Returns time clamped. */
export function sampleClip(clip, t, out) {
  const n = clip.length;
  if (t <= clip[0].t) { out.set(clip[0].pose); return t; }
  if (t >= clip[n - 1].t) { out.set(clip[n - 1].pose); return t; }
  let i = 0;
  while (i < n - 2 && t >= clip[i + 1].t) i++;
  const a = clip[i], b = clip[i + 1];
  let u = (t - a.t) / Math.max(1e-6, b.t - a.t);
  u = b.ease(clamp(u, 0, 1));
  const pa = a.pose, pb = b.pose;
  for (let k = 0; k < POSE_SIZE; k++) out[k] = pa[k] + (pb[k] - pa[k]) * u;
  return t;
}

// ── Geometry transform helper ────────────────────────────────────────────────
export function xf(geo, { pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, order = 'XYZ' } = {}) {
  _e.set(rot[0], rot[1], rot[2], order);
  _q.setFromEuler(_e);
  if (typeof scale === 'number') _s.set(scale, scale, scale); else _s.set(scale[0], scale[1], scale[2]);
  _m.compose(_v.set(pos[0], pos[1], pos[2]), _q, _s);
  geo.applyMatrix4(_m);
  return geo;
}

// ── Tapered tube along a curve ───────────────────────────────────────────────
export function tube(points, radius, opts = {}) {
  const {
    radial = 8, segments = 14, caps = true, uvScale = [1, 1],
    flat = 1, lumps = 0, lumpFreq = 5, seed = 0, closed = false,
  } = opts;
  const pts = points.map((p) => (p.isVector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2])));
  const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
  const frames = curve.computeFrenetFrames(segments, closed);
  const radFn = typeof radius === 'function' ? radius
    : (Array.isArray(radius) ? (t) => lerp(radius[0], radius[1], t) : () => radius);

  const pos = [], uv = [], idx = [];
  const cols = radial + 1;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    let r = radFn(t);
    if (lumps) r *= 1 + lumps * Math.sin(t * lumpFreq * Math.PI * 2 + seed);
    const N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const cx = Math.cos(a) * r, cy = Math.sin(a) * r * flat;
      pos.push(p.x + N.x * cx + B.x * cy, p.y + N.y * cx + B.y * cy, p.z + N.z * cx + B.z * cy);
      uv.push((j / radial) * uvScale[0], t * uvScale[1]);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  if (caps && !closed) {
    // start cap
    let base = pos.length / 3;
    const p0 = curve.getPointAt(0);
    pos.push(p0.x, p0.y, p0.z); uv.push(0.5, 0);
    for (let j = 0; j < radial; j++) idx.push(base, j + 1, j);
    // end cap
    base = pos.length / 3;
    const p1 = curve.getPointAt(1);
    pos.push(p1.x, p1.y, p1.z); uv.push(0.5, uvScale[1]);
    const ring = segments * cols;
    for (let j = 0; j < radial; j++) idx.push(base, ring + j, ring + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ── Lathe / revolved organic shape around Y ──────────────────────────────────
export function lathe(profile, opts = {}) {
  const {
    segments = 18, sx = 1, sz = 1, displace = null, uvScale = [1, 1],
    thetaStart = 0, thetaLength = Math.PI * 2, capTop = false, capBottom = false,
  } = opts;
  const rows = profile.length;
  const cols = segments + 1;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < rows; i++) {
    const [r, y] = profile[i];
    const t = i / (rows - 1);
    for (let j = 0; j <= segments; j++) {
      const a = thetaStart + (j / segments) * thetaLength;
      let x = Math.sin(a) * r * sx;
      let z = Math.cos(a) * r * sz;
      let yy = y;
      if (displace) {
        const d = displace(x, yy, z, a, t, r);
        x = d[0]; yy = d[1]; z = d[2];
      }
      pos.push(x, yy, z);
      uv.push((j / segments) * uvScale[0], t * uvScale[1]);
    }
  }
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  if (capTop) {
    const base = pos.length / 3;
    const [r, y] = profile[rows - 1];
    pos.push(0, y, 0); uv.push(0.5, 1);
    const ring = (rows - 1) * cols;
    for (let j = 0; j < segments; j++) idx.push(base, ring + j, ring + j + 1);
  }
  if (capBottom) {
    const base = pos.length / 3;
    const [r, y] = profile[0];
    pos.push(0, y, 0); uv.push(0.5, 0);
    for (let j = 0; j < segments; j++) idx.push(base, j + 1, j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ── Hanging cloth panel (top edge at y=0, hangs down -Y, +Z outward) ─────────
export function clothPanel(opts = {}) {
  const {
    width = 0.5, length = 1.0, segW = 8, segL = 14,
    taper = 0.8, flare = 0.0, foldAmp = 0.035, foldFreq = 2.5,
    billow = 0.06, billowPow = 2, tatter = 0.25, seed = 1,
    xDrift = 0, uvScale = [1, 1], zOffset = 0, curl = 0, sideCurl = 0,
  } = opts;
  const rand = rng(seed * 7919 + 13);
  const colTat = new Float32Array(segW + 1);
  for (let j = 0; j <= segW; j++) colTat[j] = tatter * (0.25 + 0.75 * rand());
  // deepen a couple of notches for a torn, ragged hem
  colTat[Math.floor(rand() * (segW + 1))] = Math.min(1, tatter * 1.5);
  if (segW > 4) colTat[Math.floor(rand() * (segW + 1))] = 0;

  const cols = segW + 1;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segL; i++) {
    const t = i / segL;
    for (let j = 0; j <= segW; j++) {
      const s = (j / segW) * 2 - 1;
      const w = width * (1 + (taper - 1) * t + flare * t * t);
      let x = s * w * 0.5 + xDrift * t * t;
      const yy = -length * t * (1 - colTat[j] * t * t);
      let z = zOffset
        + foldAmp * Math.sin(s * foldFreq * Math.PI + seed * 1.7 + t * 1.9) * (0.3 + 0.7 * t)
        + billow * Math.pow(t, billowPow)
        + curl * t * t
        + sideCurl * s * t * t;
      // little lateral flutter at the hem
      x += Math.sin(t * 5.1 + seed * 2.3 + s * 1.4) * 0.018 * t * t;
      pos.push(x, yy, z);
      uv.push((j / segW) * uvScale[0], t * uvScale[1]);
    }
  }
  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ── Extruded 2D shape (in XY, thickness along Z, centered) ───────────────────
export function extrude(points, thickness = 0.03, opts = {}) {
  const { bevel = Math.min(0.008, thickness * 0.3), bevelSize = 0.006, curveSegments = 4 } = opts;
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, steps: 1, curveSegments,
    bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize, bevelSegments: 1,
  });
  g.translate(0, 0, -thickness / 2);
  g.computeVertexNormals();
  return g;
}

// ── Jagged greatsword blade profile ──────────────────────────────────────────
export function bladeGeometry({ length = 1.55, halfWidth = 0.085, thickness = 0.028, seed = 3, chips = 5, tipX = 0.015 } = {}) {
  const rand = rng(seed * 331 + 7);
  const steps = 18;
  const right = [], left = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // broad near the base, tapering to the tip; slight leaf shape
    let w = halfWidth * (1 - Math.pow(t, 1.8) * 0.82) * (0.9 + 0.18 * Math.sin(t * Math.PI));
    // jagged chips
    if (i > 1 && i < steps - 1 && rand() < 0.28) w -= (0.018 + rand() * 0.03);
    if (i > 1 && i < steps - 1 && rand() < 0.22) w += 0.012;
    right.push([w, length * t]);
    let wl = halfWidth * (1 - Math.pow(t, 1.9) * 0.8) * (0.92 + 0.14 * Math.sin(t * Math.PI + 0.6));
    if (i > 1 && i < steps - 1 && rand() < 0.3) wl -= (0.018 + rand() * 0.035);
    if (i > 1 && i < steps - 1 && rand() < 0.18) wl += 0.014;
    left.push([-wl, length * t]);
  }
  // asymmetric tip
  right[steps] = [tipX, length * 0.97];
  left[steps] = [tipX - 0.008, length * 0.985];
  const outline = [[-halfWidth * 0.86, 0]];
  for (let i = 1; i <= steps; i++) outline.push(left[i]);
  outline.push([tipX + 0.012, length]);
  for (let i = steps - 1; i >= 0; i--) outline.push(right[i]);
  outline.push([halfWidth * 0.86, 0]);
  return extrude(outline, thickness, { bevel: 0.009, bevelSize: 0.007 });
}

// ── Axe / halberd crescent head ──────────────────────────────────────────────
export function crescentGeometry({ radius = 0.36, inner = 0.14, span = 1.9, thickness = 0.024, seed = 4, jag = 0.03 } = {}) {
  // Built around origin, blade sweeps from +Y down along +X (rotated into place by caller).
  const rand = rng(seed * 97 + 3);
  const N = 14;
  const outer = [], innerPts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = lerp(-span * 0.5, span * 0.5, t); // angle around Y-ish
    let r = radius * (0.7 + 0.3 * Math.sin(t * Math.PI)) + (i > 1 && i < N - 1 && rand() < 0.4 ? (rand() - 0.5) * 2 * jag : 0);
    outer.push([Math.sin(a) * r, Math.cos(a) * r * 0.55]);
    const ri = inner * (0.8 + 0.4 * Math.sin(t * Math.PI));
    innerPts.push([Math.sin(a) * ri, Math.cos(a) * ri * 0.55]);
  }
  const outline = [];
  for (let i = 0; i <= N; i++) outline.push(outer[i]);
  for (let i = N; i >= 0; i--) outline.push(innerPts[i]);
  return extrude(outline, thickness, { bevel: 0.007, bevelSize: 0.006 });
}

// ── Chain of interlocking links along points ─────────────────────────────────
export function chainGeometry(points, opts = {}) {
  const { linkR = 0.03, tubeR = 0.0075, spacing = 0.05, radial = 5, tubular = 8 } = opts;
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2]))));
  const len = curve.getLength();
  const n = Math.max(2, Math.floor(len / spacing));
  const link = new THREE.TorusGeometry(linkR, tubeR, radial, tubular);
  link.scale(1.35, 0.85, 1);
  const geos = [];
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const s = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    // link plane contains tangent; alternate roll by 90°
    q.setFromUnitVectors(up, tan);
    const roll = new THREE.Quaternion().setFromAxisAngle(tan, (i % 2) * Math.PI * 0.5 + 0.2);
    q2.copy(roll).multiply(q);
    m.compose(p, q2, s);
    const g = link.clone().applyMatrix4(m);
    geos.push(g);
  }
  link.dispose();
  return mergeRaw(geos);
}

// ── Small studs / rivets ─────────────────────────────────────────────────────
export function rivetsGeometry(points, r = 0.014, seg = 5) {
  const base = new THREE.IcosahedronGeometry(r, 0);
  const geos = [];
  for (const p of points) {
    const g = base.clone();
    g.translate(p[0], p[1], p[2]);
    geos.push(g);
  }
  base.dispose();
  return mergeRaw(geos);
}

// ── Raw (non-skinned) merge helper: positions + normals + uvs ────────────────
export function mergeRaw(geos) {
  let total = 0;
  const parts = [];
  for (const g0 of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    parts.push(g);
    total += g.attributes.position.count;
  }
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of parts) {
    const p = g.attributes.position;
    pos.set(p.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

// ── Skeleton creation ────────────────────────────────────────────────────────
export function createSkeleton(root, specs) {
  const byName = {};
  for (const s of specs) {
    const b = new THREE.Bone();
    b.name = s.name;
    b.position.set(s.pos[0], s.pos[1], s.pos[2]);
    const parent = s.parent ? byName[s.parent] : root;
    parent.add(b);
    byName[s.name] = b;
  }
  for (const name of BONE_NAMES) {
    if (!byName[name]) {
      const b = new THREE.Bone();
      b.name = name;
      root.add(b);
      byName[name] = b;
    }
  }
  root.updateMatrixWorld(true);
  return byName;
}

// ── Skinned mesh builder ─────────────────────────────────────────────────────
export class SkinnedBuilder {
  constructor({ root, bones, materials }) {
    this.root = root;
    this.bones = bones;
    this.materials = materials;
    this.buckets = new Map();
    this.tris = 0;
  }

  /**
   * Add geometry weighted rigidly to a bone (or via `weights` function).
   * opts: { transform: {pos,rot,scale}, tint:[r,g,b], colorFn(x,y,z,out), uvScale:[u,v], weights(x,y,z,out)->count }
   */
  add(geo, matKey, bone, opts = {}) {
    if (opts.transform) xf(geo, opts.transform);
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) { /* temp indexed geo can be GC'd */ }
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const uv = g.attributes.uv;
    const count = p.count;
    const col = new Float32Array(count * 3);
    const tint = opts.tint || [1, 1, 1];
    const colorFn = opts.colorFn;
    const cx = new Float32Array(1), cy = new Float32Array(1), cz = new Float32Array(1);
    for (let i = 0; i < count; i++) {
      let r = tint[0], gg = tint[1], b = tint[2];
      if (colorFn) {
        const res = colorFn(p.getX(i), p.getY(i), p.getZ(i));
        r *= res[0]; gg *= res[1]; b *= res[2];
      }
      col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = b;
    }
    // normalise uv scale
    let uvs = uv ? uv.array : null;
    if (!uvs) {
      uvs = new Float32Array(count * 2);
    }
    const part = {
      pos: p.array, nor: n ? n.array : null, uv: uvs, col, count,
      boneIndex: bone ? BONE_INDEX[bone] : 0,
      weights: opts.weights || null,
    };
    this.tris += Math.floor(count / 3);
    if (!this.buckets.has(matKey)) this.buckets.set(matKey, []);
    this.buckets.get(matKey).push(part);
    return this;
  }

  build() {
    // Create skeleton & bind at identity root.
    this.root.updateMatrixWorld(true);
    const order = BONE_NAMES.map((n) => this.bones[n]);
    const skeleton = new THREE.Skeleton(order);
    const meshes = {};
    const scratchW = new Float32Array(8);
    for (const [matKey, parts] of this.buckets) {
      let total = 0;
      for (const p of parts) total += p.count;
      const pos = new Float32Array(total * 3);
      const nor = new Float32Array(total * 3);
      const uv = new Float32Array(total * 2);
      const col = new Float32Array(total * 3);
      const skinIndex = new Uint16Array(total * 4);
      const skinWeight = new Float32Array(total * 4);
      let o = 0;
      for (const part of parts) {
        pos.set(part.pos, o * 3);
        if (part.nor) nor.set(part.nor, o * 3);
        uv.set(part.uv, o * 2);
        col.set(part.col, o * 3);
        if (part.weights) {
          for (let i = 0; i < part.count; i++) {
            const cnt = part.weights(part.pos[i * 3], part.pos[i * 3 + 1], part.pos[i * 3 + 2], scratchW);
            const vo = (o + i) * 4;
            let sum = 0;
            for (let k = 0; k < cnt; k++) sum += scratchW[k * 2 + 1];
            const inv = sum > 0 ? 1 / sum : 1;
            for (let k = 0; k < 4; k++) {
              if (k < cnt) {
                skinIndex[vo + k] = scratchW[k * 2];
                skinWeight[vo + k] = scratchW[k * 2 + 1] * inv;
              }
            }
          }
        } else {
          for (let i = 0; i < part.count; i++) {
            const vo = (o + i) * 4;
            skinIndex[vo] = part.boneIndex;
            skinWeight[vo] = 1;
          }
        }
        o += part.count;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
      geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
      geo.computeBoundingSphere();
      const mat = this.materials[matKey];
      if (!mat) { console.warn('SkinnedBuilder: missing material', matKey); continue; }
      const mesh = new THREE.SkinnedMesh(geo, mat);
      mesh.name = `skinned-${matKey}`;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.bind(skeleton);
      this.root.add(mesh);
      meshes[matKey] = mesh;
      this.buckets.set(matKey, []);
    }
    this.skeleton = skeleton;
    this.meshes = meshes;
    return { skeleton, meshes };
  }
}

// ── Damped pose animator ─────────────────────────────────────────────────────
export class RigAnimator {
  constructor(bones) {
    this.bones = BONE_NAMES.map((n) => bones[n]);
    this.cur = new Float32Array(POSE_SIZE);
    this.rest = this.bones.map((b) => b.position.clone());
    this.hips = bones.hips;
    this.hipsRest = this.rest[BONE_INDEX.hips];
    this.hipsRotRest = bones.hips.rotation.clone();
    this.lambda = 14;
    // chain root → handR for kinematic weapon aiming
    this._weaponChain = ['hips', 'spine', 'chest', 'clavR', 'armR', 'foreR', 'handR'].map((n) => bones[n]);
    this._weapon = bones.weapon;
    this._qHand = new THREE.Quaternion();
    this._qTarget = new THREE.Quaternion();
    this._qRoll = new THREE.Quaternion();
    this._qInv = new THREE.Quaternion();
    this._vDir = new THREE.Vector3();
    this._vUp = new THREE.Vector3(0, 1, 0);
  }

  snap(pose) {
    this.cur.set(pose);
    this.apply();
  }

  update(dt, pose, lambda = this.lambda) {
    this.lambda = lambda;
    const k = 1 - Math.exp(-Math.max(0.0001, lambda) * dt);
    const cur = this.cur;
    for (let i = 0; i < POSE_SIZE; i++) cur[i] += (pose[i] - cur[i]) * k;
    this.apply();
  }

  apply() {
    const cur = this.cur;
    const bones = this.bones;
    for (let i = 0; i < bones.length; i++) {
      const o = i * 3;
      bones[i].rotation.set(cur[o], cur[o + 1], cur[o + 2]);
    }
    const h = this.hips;
    const r = this.hipsRest;
    h.position.set(r.x + cur[HIPS_OFF], r.y + cur[HIPS_OFF + 1], r.z + cur[HIPS_OFF + 2]);

    // Cloak root inherits the torso's forward pitch; counter-rotate it so the
    // cloak hangs/trails behind the body instead of folding over the front.
    {
      const torsoPitch = cur[BONE_INDEX.hips * 3] + cur[BONE_INDEX.spine * 3] + cur[BONE_INDEX.chest * 3];
      this.bones[BONE_INDEX.cloak1].rotation.x -= torsoPitch * 0.86;
    }

    // Kinematic blade aiming: solve weapon local quaternion so the blade points
    // along the pose's weaponDir in character space.
    const q = this._qHand.identity();
    for (let i = 0; i < this._weaponChain.length; i++) q.multiply(this._weaponChain[i].quaternion);
    const dx = cur[WEAPON_OFF], dy = cur[WEAPON_OFF + 1], dz = cur[WEAPON_OFF + 2];
    this._vDir.set(dx, dy, dz);
    if (this._vDir.lengthSq() < 1e-6) this._vDir.set(0, 1, 0);
    this._vDir.normalize();
    this._qTarget.setFromUnitVectors(this._vUp, this._vDir);
    const roll = cur[WEAPON_OFF + 3];
    if (roll) {
      this._qRoll.setFromAxisAngle(this._vUp, roll);
      this._qTarget.multiply(this._qRoll);
    }
    this._qInv.copy(q).invert();
    this._weapon.quaternion.copy(this._qInv).multiply(this._qTarget);
  }
}

// ── Cloak weights helper: blend down a chain of bones by bind-space Y ────────
export function makeFalloffWeights(boneNames, yTop, yBottom) {
  const idxs = boneNames.map((n) => BONE_INDEX[n]);
  const n = boneNames.length;
  return function weights(x, y, z, out) {
    // parameter 0 (top) → 1 (bottom)
    let t = clamp((yTop - y) / Math.max(0.001, yTop - yBottom), 0, 0.9999);
    const f = t * (n - 1);
    const i0 = Math.floor(f);
    const frac = f - i0;
    // smooth weights between adjacent chain bones
    const w = frac * frac * (3 - 2 * frac);
    out[0] = idxs[i0]; out[1] = 1 - w;
    out[2] = idxs[Math.min(n - 1, i0 + 1)]; out[3] = w;
    return 2;
  };
}
