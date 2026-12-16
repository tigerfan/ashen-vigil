// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Flooded terrain, broken causeway, boulders, roots & puddles.
//  Owned by: nature.
//
//  createTerrain({ quality }) → { group, update(dt, t), colliders, waterLevel }
//
//  The ground shape comes from terrainHeight() in natureTextures.js so that
//  water.js (shore foam) and vegetation.js (plant placement) agree with the mesh.
//  The causeway is built from irregular wet stone slabs whose tops sit at
//  y≈0.12–0.16 along |x|<=2.7, z∈[-6, 40.5], with broken, sunken edges and
//  missing chunks. Big boulders expose circle colliders.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD, clamp, lerp, smoothstep, LAYERS } from '../config.js';
import { rng } from '../core/utils.js';
import {
  terrainHeight,
  fbmWorld,
  getMudTextures,
  getStoneTextures,
  getBarkTextures,
  TERRAIN_BOUNDS,
} from './natureTextures.js';

// ── Small geometry accumulator (indexed; per-vertex pos/normal/uv/color) ──────
class Builder {
  constructor() {
    this.p = [];
    this.n = [];
    this.u = [];
    this.c = [];
    this.i = [];
  }
  vert(x, y, z, nx, ny, nz, u, v, r, g, b) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.u.push(u, v);
    this.c.push(r, g, b);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    const count = this.p.length / 3;
    g.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  Palette helpers for vertex-coloured wet stone / rock
// ═════════════════════════════════════════════════════════════════════════════
function stoneTint(wx, wy, wz, tint, moss, wet = 0) {
  const n = fbmWorld(wx * 1.25 + 11.3, wz * 1.25 + 5.1, 2, 941);
  const n2 = fbmWorld(wx * 2.9 + 3.7, wz * 2.9 + 8.9, 2, 953);
  const base = tint * (0.8 + 0.38 * n);
  let r = base * 0.93, g = base * 0.98, b = base * 1.05;
  r *= 0.92 + 0.15 * n2;
  b *= 1.04 - 0.11 * n2;
  // moss in patches (deep damp green, never neon)
  const m = clamp(moss * (0.3 + 0.95 * smoothstep(0.42, 0.72, n2)), 0, 1) * 0.74;
  r = lerp(r, 0.24 + 0.11 * n, m);
  g = lerp(g, 0.36 + 0.14 * n, m);
  b = lerp(b, 0.13 + 0.06 * n, m);
  // wet darkening (lower sides / near waterline)
  const w = clamp(wet, 0, 1);
  r = lerp(r, r * 0.52, w);
  g = lerp(g, g * 0.58, w);
  b = lerp(b, b * 0.66, w);
  return [clamp(r, 0, 1.3), clamp(g, 0, 1.3), clamp(b, 0, 1.3)];
}

// ═════════════════════════════════════════════════════════════════════════════
//  Slab builder — rounded, chipped stone slab with bevel, tilt, moss & wet base
// ═════════════════════════════════════════════════════════════════════════════
function addSlab(B, o) {
  const {
    cx, cz, w, d, rot = 0, topY, thick = 0.42, seed = 1,
    broken = false, tiltX = 0, tiltZ = 0, moss = 0.4, tint = 1.0,
    bevel = 0.05, pExp = 0.3, edgeMoss = 0.55,
  } = o;
  const r = rng(seed);
  const cosR = Math.cos(rot), sinR = Math.sin(rot);
  const M = 18;
  const pts = [];
  const jit = broken ? 0.062 : 0.03;
  // smooth-ish radial jitter so slabs don't look like rounded rectangles
  const ph1 = r() * 6.28, ph2 = r() * 6.28, ph3 = r() * 6.28;
  for (let k = 0; k < M; k++) {
    const th = (k / M) * Math.PI * 2;
    const c = Math.cos(th), s = Math.sin(th);
    let lx = Math.sign(c) * Math.pow(Math.abs(c), pExp) * (w * 0.5);
    let lz = Math.sign(s) * Math.pow(Math.abs(s), pExp) * (d * 0.5);
    let j = 1 + jit * (0.55 * Math.sin(th * 3 + ph1) + 0.3 * Math.sin(th * 5 + ph2) + 0.25 * (r() - 0.5));
    if (broken) {
      // occasional big bite taken out of the edge
      if (r() < 0.18) j *= 0.83 + r() * 0.1;
      if (r() < 0.12) j *= 1.05 + r() * 0.07;
    }
    lx *= j;
    lz *= j;
    const wx = cx + lx * cosR - lz * sinR;
    const wz = cz + lx * sinR + lz * cosR;
    pts.push({ x: wx, z: wz, th });
  }
  const topAt = (x, z) => topY + tiltX * (x - cx) + tiltZ * (z - cz);
  const nx0 = -tiltX, ny0 = 1, nz0 = -tiltZ;
  const nl = Math.hypot(nx0, ny0, nz0);
  const upN = [nx0 / nl, ny0 / nl, nz0 / nl];
  const uOff = r() * 5, vOff = r() * 5;

  // Rings: inner top (inset), outer top (bevel drop), bottom.
  const inner = [], outer = [], bottom = [];
  for (const p of pts) {
    const ix = cx + (p.x - cx) * 0.955, iz = cz + (p.z - cz) * 0.955;
    inner.push({ x: ix, z: iz, y: topAt(ix, iz) });
    outer.push({ x: p.x, z: p.z, y: topAt(p.x, p.z) - bevel });
    const bx = cx + (p.x - cx) * 1.02, bz = cz + (p.z - cz) * 1.02;
    bottom.push({ x: bx, z: bz, y: topAt(p.x, p.z) - thick });
  }

  // ── top face (fan from centre)
  const cCol = stoneTint(cx, topY, cz, tint * 1.04, moss * 0.55, 0);
  const cIdx = B.vert(
    cx, topAt(cx, cz) + 0.008, cz,
    upN[0], upN[1], upN[2],
    cx * 0.36 + uOff, cz * 0.36 + vOff,
    cCol[0], cCol[1], cCol[2],
  );
  const innerIdx = [];
  for (const p of inner) {
    const m = clamp(moss * (0.45 + 0.8 * smoothstep(0.35, 0.72, fbmWorld(p.x * 1.9 + 4, p.z * 1.9, 2, 971))), 0, 1);
    const col = stoneTint(p.x, p.y, p.z, tint * (0.95 + 0.12 * fbmWorld(p.x * 1.4, p.z * 1.4, 2, 977)), moss * 0.7 + m * 0.3, 0);
    innerIdx.push(B.vert(
      p.x, p.y, p.z,
      upN[0], upN[1], upN[2],
      p.x * 0.36 + uOff, p.z * 0.36 + vOff,
      col[0], col[1], col[2],
    ));
  }
  for (let k = 0; k < M; k++) {
    const a = innerIdx[k], b = innerIdx[(k + 1) % M];
    B.tri(cIdx, b, a);
  }

  // ── bevel band + side walls (auto-oriented outward)
  const outerIdx = [], bottomIdx = [];
  for (let k = 0; k < M; k++) {
    const p = outer[k];
    // radial outward direction
    const rx = p.x - cx, rz = p.z - cz;
    const rl = Math.hypot(rx, rz) || 1;
    const dx = rx / rl, dz = rz / rl;
    const sideMoss = edgeMoss * (0.35 + 0.9 * fbmWorld(p.x * 2.1, p.z * 2.1 + 3, 2, 983));
    // bevel: faces up & out
    const bcol = stoneTint(p.x, p.y, p.z, tint * 1.02, moss * 0.6 + sideMoss * 0.35, 0.12);
    outerIdx.push(B.vert(
      p.x, p.y, p.z,
      dx * 0.62 + upN[0] * 0.5, 0.78, dz * 0.62 + upN[2] * 0.5,
      p.x * 0.36 + uOff, p.z * 0.36 + vOff,
      bcol[0], bcol[1], bcol[2],
    ));
    // side bottom: darker, mossy near top, wet below
    const bp = bottom[k];
    const wcol = stoneTint(bp.x, bp.y, bp.z, tint * 0.8, sideMoss, 0.72);
    bottomIdx.push(B.vert(
      bp.x, bp.y, bp.z,
      dx, 0.1, dz,
      p.x * 0.36 + uOff + 0.3, p.z * 0.36 + vOff + bp.y * 0.7,
      wcol[0], wcol[1], wcol[2],
    ));
  }
  for (let k = 0; k < M; k++) {
    const k2 = (k + 1) % M;
    // bevel quad: inner top → outer top
    const a = innerIdx[k], b = innerIdx[k2], c = outerIdx[k2], d = outerIdx[k];
    // orient: normal should point up/out; our ring order is consistent, check first
    B.quad(a, b, c, d);
    // side quad: outer top → bottom
    B.quad(outerIdx[k], outerIdx[k2], bottomIdx[k2], bottomIdx[k]);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  Boulder generation
// ═════════════════════════════════════════════════════════════════════════════
const _m3 = new THREE.Matrix3();
const _v3 = new THREE.Vector3();
const _n3 = new THREE.Vector3();

function makeBoulderGeometry(seed, detail = 2) {
  const r = rng(seed * 7919 + 13);
  let g = new THREE.IcosahedronGeometry(1, detail);
  g = mergeVertices(g, 1e-4);
  const pos = g.attributes.position;
  const o1 = r() * 20, o2 = r() * 20, o3 = r() * 20;
  const lump = 0.72 + r() * 0.3;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len, ny = y / len, nz = z / len;
    const d1 = fbmWorld(nx * 1.35 + o1, nz * 1.35 + ny * 1.1 + o2, 3, 971);
    const d2 = fbmWorld(nx * 3.2 + o3, ny * 3.2 + nz * 2.4, 2, 983);
    const rad = lump * (0.62 + 0.7 * d1) + 0.14 * d2;
    let px = x * rad, py = y * rad, pz = z * rad;
    // flatten base, gently flatten top, slightly shear for a natural lean
    py = py < -0.32 ? -0.32 + (py + 0.32) * 0.22 : py;
    if (py > 0.58) py = 0.58 + (py - 0.58) * 0.62;
    px += py * 0.16;
    pos.setXYZ(i, px, py, pz);
  }
  g.computeVertexNormals();
  return g;
}

function addBoulder(B, geo, { x, z, r, ry, rotY, tiltX = 0, tiltZ = 0, y, tint, moss, seed }) {
  const mat = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, rotY, tiltZ, 'YXZ')),
    new THREE.Vector3(r, r * ry, r * (0.86 + 0.2 * ((seed * 37) % 10) / 10)),
  );
  _m3.getNormalMatrix(mat);
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, idx = geo.index;
  const base = B.p.length / 3;
  const uOff = (seed * 0.731) % 7, vOff = (seed * 0.397) % 7;
  for (let i = 0; i < pos.count; i++) {
    _v3.fromBufferAttribute(pos, i).applyMatrix4(mat);
    _n3.fromBufferAttribute(nor, i).applyMatrix3(_m3).normalize();
    const ny = _n3.y;
    // rock colour: cool wet stone, mossy crowns, darker wet base
    const n1 = fbmWorld(_v3.x * 1.1 + 3.1, _v3.z * 1.1 + 8.4, 2, 991);
    const n2 = fbmWorld(_v3.x * 2.6 + 6.3, _v3.y * 2.6 + _v3.z * 1.9, 2, 997);
    let cr = tint * (0.86 + 0.4 * n1), cg = tint * (0.9 + 0.4 * n1), cb = tint * (0.96 + 0.4 * n1);
    cr *= 0.9 + 0.2 * n2; cb *= 1.04 - 0.16 * n2;
    // moss on upward faces & in crevices
    const mAmt = clamp(smoothstep(0.25, 0.82, ny) * (0.35 + 0.95 * smoothstep(0.38, 0.72, n2)) * moss, 0, 1);
    cr = lerp(cr, 0.3 + 0.14 * n1, mAmt);
    cg = lerp(cg, 0.46 + 0.2 * n1, mAmt);
    cb = lerp(cb, 0.17 + 0.07 * n1, mAmt);
    // wet band around & below the waterline
    const wet = 1 - smoothstep(-0.1, 0.5, _v3.y);
    cr *= 1 - wet * 0.42; cg *= 1 - wet * 0.38; cb *= 1 - wet * 0.32;
    // small rocks slightly darker
    B.vert(
      _v3.x, _v3.y, _v3.z,
      _n3.x, _n3.y, _n3.z,
      _v3.x * 0.52 + uOff, _v3.y * 0.78 + _v3.z * 0.44 + vOff,
      clamp(cr, 0, 1.35), clamp(cg, 0, 1.35), clamp(cb, 0, 1.35),
    );
  }
  if (idx) {
    for (let i = 0; i < idx.count; i++) B.i.push(base + idx.getX(i));
  } else {
    for (let i = 0; i < pos.count; i++) B.i.push(base + i);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  Roots & fallen logs (bark material)
// ═════════════════════════════════════════════════════════════════════════════
function addTube(B, pts, radii, sides = 6, colorFn, uvScale = 1.4, seed = 1) {
  // pts: array of Vector3; radii: array of numbers; parallel-transport frames
  const r = rng(seed);
  const tangents = [], normals = [], binormals = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    tangents.push(new THREE.Vector3().subVectors(b, a).normalize());
  }
  let up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < pts.length; i++) {
    const t = tangents[i];
    let n = new THREE.Vector3().crossVectors(t, up);
    if (n.lengthSq() < 1e-4) n.set(1, 0, 0);
    n.normalize();
    const bn = new THREE.Vector3().crossVectors(t, n).normalize();
    normals.push(n);
    binormals.push(bn);
    up = bn.clone();
  }
  let uAlong = 0;
  const ringIdx = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const rad = radii[i];
    if (i > 0) uAlong += pts[i].distanceTo(pts[i - 1]) * uvScale;
    const ring = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = normals[i].x * ca + binormals[i].x * sa;
      const ny = normals[i].y * ca + binormals[i].y * sa;
      const nz = normals[i].z * ca + binormals[i].z * sa;
      const vx = p.x + nx * rad, vy = p.y + ny * rad, vz = p.z + nz * rad;
      const col = colorFn(vx, vy, vz, ny, i / (pts.length - 1), r);
      ring.push(B.vert(vx, vy, vz, nx, ny, nz, (s / sides) * 1.6 + r() * 0.05, uAlong, col[0], col[1], col[2]));
    }
    ringIdx.push(ring);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    for (let s = 0; s < sides; s++) {
      const s2 = (s + 1) % sides;
      const a = ringIdx[i][s], b = ringIdx[i][s2], c = ringIdx[i + 1][s2], d = ringIdx[i + 1][s];
      // wind outward: check against radial dir at ring i
      B.quad(a, b, c, d);
    }
  }
}

function barkColor(vx, vy, vz, ny, t, r) {
  const n = fbmWorld(vx * 1.4 + 2.1, vz * 1.4 + 7.3, 2, 1211);
  let cr = 0.74 + 0.34 * n, cg = 0.72 + 0.32 * n, cb = 0.68 + 0.28 * n;
  // moss on top surfaces
  const m = smoothstep(0.2, 0.8, ny) * (0.3 + 0.8 * fbmWorld(vx * 2.2, vz * 2.2 + 5, 2, 1223)) * 0.75;
  cr = lerp(cr, 0.36, m); cg = lerp(cg, 0.52, m); cb = lerp(cb, 0.22, m);
  // wet darkening near/below waterline
  const wet = 1 - smoothstep(-0.05, 0.35, vy);
  cr *= 1 - wet * 0.45; cg *= 1 - wet * 0.42; cb *= 1 - wet * 0.38;
  return [cr, cg, cb];
}

// ═════════════════════════════════════════════════════════════════════════════
//  Rock placement tables
// ═════════════════════════════════════════════════════════════════════════════
// Hero boulders standing in the flooded court (also water-contact foam rings).
export const BIG_ROCKS = [
  { x: -12.4, z: 39.2, r: 1.62, ry: 1.02, seed: 3, col: 1.28 },
  { x: 15.6, z: 36.4, r: 1.48, ry: 0.95, seed: 7, col: 1.16 },
  { x: -21.8, z: 28.8, r: 1.75, ry: 1.12, seed: 11, col: 1.38 },
  { x: 22.0, z: 33.6, r: 1.6, ry: 1.05, seed: 17, col: 1.26 },
  { x: -8.6, z: 19.6, r: 1.05, ry: 0.86, seed: 23, col: 0.86 },
  { x: 10.4, z: 14.2, r: 1.05, ry: 0.9, seed: 29, col: 0.86 },
  { x: -23.2, z: 18.2, r: 1.38, ry: 0.95, seed: 31, col: 1.08 },
  { x: 25.0, z: 24.2, r: 1.42, ry: 1.0, seed: 37, col: 1.1 },
  { x: -6.9, z: 43.6, r: 1.26, ry: 0.95, seed: 41, col: 0.96 },
  { x: 8.2, z: 44.0, r: 1.26, ry: 1.0, seed: 43, col: 0.96 },
];

const STATUE_KEEPOUT = [
  { x: -12.6, z: -11.8, r: 3.5 },
  { x: 12.6, z: -11.8, r: 3.5 },
  { x: -20.2, z: 11.6, r: 4.7 },
  { x: 20.6, z: 16.8, r: 4.1 },
];
const BEACON_KEEPOUT = [
  { x: -16.0, z: 9.2, r: 2.95 },
  { x: 16.2, z: 4.2, r: 2.95 },
];
const TREE_KEEPOUT = [
  { x: -25.4, z: 26.0, r: 1.6 },
  { x: 23.4, z: 9.4, r: 1.5 },
  { x: -33.5, z: 39.0, r: 2.2 },
  { x: 34.0, z: 31.0, r: 2.0 },
  { x: -35.0, z: -2.0, r: 1.8 },
  { x: 36.0, z: 1.0, r: 1.8 },
];

function rockBlocked(x, z, rad, avoid = []) {
  if (Math.abs(x) < 3.05 + rad && z > -6.4 && z < 41.0) return true;
  if (Math.abs(x) < 8.7 + rad && z > -22.4 && z < -5.8) return true;
  if (Math.abs(x) < 13.0 + rad && z < -22.0) return true;
  for (const c of BEACON_KEEPOUT) if (Math.hypot(x - c.x, z - c.z) < c.r + rad) return true;
  for (const c of STATUE_KEEPOUT) if (Math.hypot(x - c.x, z - c.z) < c.r + rad) return true;
  for (const c of TREE_KEEPOUT) if (Math.hypot(x - c.x, z - c.z) < c.r + rad) return true;
  // keep the graveyard, arcade base and right wall clear of natural rocks
  if (x > 17.0 && x < 27.0 && z > -5.0 && z < 12.5) return true;
  if (x > -28.6 && x < -24.6 && z > -0.8 && z < 27.8) return true;
  if (x > 25.8 && x < 28.8 && z > -4.8 && z < 19.8) return true;
  for (const o of avoid) if (Math.hypot(x - o.x, z - o.z) < (o.r + rad) * 0.82) return true;
  return false;
}

function generateScatterRocks() {
  const r = rng(7301);
  const list = [];
  const placed = [];
  // seed avoid list with hero boulders
  for (const b of BIG_ROCKS) placed.push({ x: b.x, z: b.z, r: b.r * 0.9 });
  const tryAdd = (x, z, rad, ry, detail, tint, moss) => {
    if (rockBlocked(x, z, rad * 0.8, placed)) return false;
    list.push({ x, z, r: rad, ry, detail, tint: tint ?? 0.86 + r() * 0.34, moss: moss ?? 0.5 + r() * 0.42, seed: 100 + list.length * 13 });
    placed.push({ x, z, r: rad * 0.82 });
    return true;
  };

  // 1) Rocks along the causeway edges, half-drowned, breaking the silhouette.
  for (let z = -4.4; z < 41.2; z += 1.55 + r() * 2.1) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (3.18 + r() * 1.75);
    if (r() < 0.78) tryAdd(x, z, 0.2 + r() * 0.36, 0.62 + r() * 0.36, 1);
    if (r() < 0.22) tryAdd(x + side * (0.5 + r() * 0.5), z + (r() - 0.5) * 1.3, 0.42 + r() * 0.4, 0.68 + r() * 0.3, 1);
  }
  // 2) Waterline rocks along the side banks.
  for (let z = -5.0; z < 47.5; z += 1.35 + r() * 1.5) {
    for (const side of [-1, 1]) {
      if (r() < 0.86) {
        const x = side * (29.2 + r() * 3.1);
        tryAdd(x, z + (r() - 0.5) * 1.5, 0.4 + r() * 0.9, 0.72 + r() * 0.44, r() < 0.34 ? 2 : 1);
      }
    }
  }
  // 3) Back bank waterline behind the start.
  for (let x = -28; x < 28; x += 1.5 + r() * 1.9) {
    if (Math.abs(x) < 3.6) continue;
    if (r() < 0.82) tryAdd(x + (r() - 0.5) * 1.1, 46.1 + r() * 3.3, 0.34 + r() * 0.82, 0.7 + r() * 0.42, r() < 0.28 ? 2 : 1);
  }
  // 4) Front apron / shore flanking the stairs & guardian statues.
  for (let i = 0; i < 84; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (9.4 + r() * 17.5);
    const z = -20.0 + r() * 12.4;
    tryAdd(x, z, 0.32 + r() * 0.95, 0.66 + r() * 0.46, r() < 0.36 ? 2 : 1);
  }
  // shoreline boulders at the front waterline & terrace ends
  for (let i = 0; i < 26; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (9.0 + r() * 18.5);
    const z = -8.6 + r() * 2.6;
    tryAdd(x, z, 0.4 + r() * 0.75, 0.66 + r() * 0.38, r() < 0.4 ? 2 : 1);
  }
  // 5) Rubble around each hero boulder.
  for (const b of BIG_ROCKS) {
    const n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = b.r * (1.05 + r() * 0.9);
      tryAdd(b.x + Math.cos(a) * d, b.z + Math.sin(a) * d, 0.22 + r() * 0.42, 0.62 + r() * 0.4, 1);
    }
  }
  // 6) Scattered rocks on the banks and outer flats.
  for (let i = 0; i < 46; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (31.5 + r() * 20);
    const z = -30 + r() * 92;
    tryAdd(x, z, 0.35 + r() * 1.15, 0.62 + r() * 0.56, r() < 0.4 ? 2 : 1);
  }
  // 7) Causeway end fragments, half-sunk behind the start.
  for (let i = 0; i < 7; i++) {
    const x = (r() < 0.5 ? -1 : 1) * (0.9 + r() * 2.4);
    const z = 40.65 + r() * 1.4;
    list.push({ x, z, r: 0.24 + r() * 0.36, ry: 0.5 + r() * 0.22, detail: 1, tint: 0.78 + r() * 0.2, moss: 0.6, seed: 500 + i * 7 });
  }
  return list;
}

// ═════════════════════════════════════════════════════════════════════════════
//  Main factory
// ═════════════════════════════════════════════════════════════════════════════
export function createTerrain({ quality = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'Terrain';

  // ── Materials ─────────────────────────────────────────────────────────────
  const mud = getMudTextures();
  const stone = getStoneTextures();
  const bark = getBarkTextures();

  const terrainMat = new THREE.MeshStandardMaterial({
    name: 'WetMudBank',
    map: mud.map,
    normalMap: mud.normalMap,
    roughnessMap: mud.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    vertexColors: true,
    normalScale: new THREE.Vector2(1.5, 1.5),
    envMapIntensity: 0.42,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    name: 'WetCausewayStone',
    map: stone.map,
    normalMap: stone.normalMap,
    roughnessMap: stone.roughnessMap,
    roughness: 0.86,
    metalness: 0.03,
    vertexColors: true,
    normalScale: new THREE.Vector2(1.1, 1.1),
    envMapIntensity: 1.05,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    name: 'WetRootBark',
    map: bark.map,
    normalMap: bark.normalMap,
    roughnessMap: bark.roughnessMap,
    roughness: 0.95,
    metalness: 0.0,
    vertexColors: true,
    normalScale: new THREE.Vector2(1.0, 1.0),
    envMapIntensity: 0.5,
  });
  const puddleMat = new THREE.MeshStandardMaterial({
    name: 'CausewayPuddle',
    color: 0x070c0e,
    roughness: 0.035,
    metalness: 0.0,
    envMapIntensity: 1.5,
  });

  // ── 1. Terrain heightfield mesh ───────────────────────────────────────────
  {
    const { minX, maxX, minZ, maxZ, step } = TERRAIN_BOUNDS;
    const nx = Math.round((maxX - minX) / step) + 1;
    const nz = Math.round((maxZ - minZ) / step) + 1;
    const positions = new Float32Array(nx * nz * 3);
    const normals = new Float32Array(nx * nz * 3);
    const uvs = new Float32Array(nx * nz * 2);
    const colors = new Float32Array(nx * nz * 3);
    const heights = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      const z = minZ + j * step;
      for (let i = 0; i < nx; i++) {
        const x = minX + i * step;
        heights[j * nx + i] = terrainHeight(x, z);
      }
    }
    const eps = 0.55;
    for (let j = 0; j < nz; j++) {
      const z = minZ + j * step;
      for (let i = 0; i < nx; i++) {
        const x = minX + i * step;
        const k = j * nx + i;
        const h = heights[k];
        // normal from finite differences of the analytic field (seam-free)
        const hx = terrainHeight(x + eps, z) - terrainHeight(x - eps, z);
        const hz = terrainHeight(x, z + eps) - terrainHeight(x, z - eps);
        let nX = -hx / (2 * eps), nY = 1, nZ = -hz / (2 * eps);
        const il = 1 / Math.hypot(nX, nY, nZ);
        nX *= il; nY *= il; nZ *= il;

        positions[k * 3] = x;
        positions[k * 3 + 1] = h;
        positions[k * 3 + 2] = z;
        normals[k * 3] = nX; normals[k * 3 + 1] = nY; normals[k * 3 + 2] = nZ;
        uvs[k * 2] = x / 4.4;
        uvs[k * 2 + 1] = z / 4.4;

        // Vertex colour: silt / wet band / moss / gravel / submerged dark
        const n1 = fbmWorld(x * 0.21 + 3.1, z * 0.21 - 1.4, 3, 811);
        const n2 = fbmWorld(x * 0.72 + 1.7, z * 0.72 + 6.2, 2, 823);
        const n3 = fbmWorld(x * 2.3, z * 2.3, 2, 839);
        const wet = 1 - smoothstep(-0.1, 0.42, h);
        const land = smoothstep(-0.12, 0.28, h);
        const moss = land * smoothstep(0.33, 0.62, n1) * (0.55 + 0.45 * n2);
        const gravel = land * smoothstep(0.58, 0.82, n2) * 0.62;
        const sub = 1 - smoothstep(-0.36, -0.08, h);
        let cr = 0.68, cg = 0.68, cb = 0.58;
        // wet silt near waterline
        cr = lerp(cr, 0.42, wet * 0.86); cg = lerp(cg, 0.46, wet * 0.86); cb = lerp(cb, 0.44, wet * 0.86);
        // moss
        cr = lerp(cr, 0.25 + 0.08 * n3, moss * 0.94); cg = lerp(cg, 0.42 + 0.1 * n3, moss * 0.94); cb = lerp(cb, 0.17, moss * 0.94);
        // gravel / pale stones on higher ground
        cr = lerp(cr, 0.7, gravel); cg = lerp(cg, 0.72, gravel); cb = lerp(cb, 0.66, gravel);
        // submerged riverbed
        cr = lerp(cr, 0.24, sub * 0.85); cg = lerp(cg, 0.27, sub * 0.85); cb = lerp(cb, 0.25, sub * 0.85);
        // subtle macro tone break-up
        const tone = 0.84 + 0.3 * n2;
        colors[k * 3] = clamp(cr * tone, 0, 1.3);
        colors[k * 3 + 1] = clamp(cg * tone, 0, 1.3);
        colors[k * 3 + 2] = clamp(cb * tone, 0, 1.3);
      }
    }
    const indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let o = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        // +Y facing: winding so cross(b-a, c-a) points up
        indices[o++] = a; indices[o++] = c; indices[o++] = b;
        indices[o++] = b; indices[o++] = c; indices[o++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, terrainMat);
    mesh.name = 'RiverbedAndBanks';
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.layers.set(0);
    group.add(mesh);
  }

  // ── 2. Causeway slabs + rubble + fallen blocks + boulders (one stone mesh) ─
  const stoneB = new Builder();
  const puddleB = new Builder();

  // 2a. Broken causeway rows
  {
    const r = rng(2025);
    const rows = [];
    let zTop = 40.5;
    while (zTop > -6.02) {
      const d = 1.42 + r() * 0.58;
      const zBot = Math.max(-6.06, zTop - d);
      rows.push({ z0: zBot, z1: zTop, d: zTop - zBot, c: (zBot + zTop) / 2 });
      zTop = zBot - (0.028 + r() * 0.034);
    }
    // puddle rows: nearest rows to these targets
    const targets = [35.2, 30.3, 24.9, 18.7, 12.5, 7.4, 1.7, -3.4];
    const pRows = new Set();
    for (const tz of targets) {
      let best = 0, bd = 1e9;
      rows.forEach((row, i) => { const dd = Math.abs(row.c - tz); if (dd < bd) { bd = dd; best = i; } });
      if (!pRows.has(best)) pRows.add(best);
    }
    let slabSeed = 100;

    rows.forEach((row, ri) => {
      const isP = pRows.has(ri);
      const zc = row.c;
      const j1 = -2.05 + r() * 0.7;
      const j2 = 1.15 + r() * 0.85;
      const edgeL = -(2.4 + r() * 0.52 + (r() < 0.24 ? 0.32 : 0));
      const edgeR = 2.4 + r() * 0.52 + (r() < 0.24 ? 0.32 : 0);
      const centerTop = isP ? 0.142 : 0.13 + r() * 0.025;
      const gap = 0.038 + r() * 0.038;
      const rowTint = 0.86 + r() * 0.32;
      const endRow = ri === 0 || ri === rows.length - 1;
      const rowMoss = 0.3 + r() * 0.35 + (isP ? 0.12 : 0);

      // centre slab (always covers the walking spine)
      addSlab(stoneB, {
        cx: (j1 + j2) / 2,
        cz: zc,
        w: (j2 - j1) - gap,
        d: row.d - gap,
        rot: isP ? 0 : (r() - 0.5) * 0.014,
        topY: centerTop,
        thick: 0.46,
        seed: slabSeed++,
        broken: false,
        tiltX: isP ? 0 : (r() - 0.5) * 0.006,
        tiltZ: isP ? 0 : (r() - 0.5) * 0.004,
        moss: rowMoss * 0.75,
        tint: rowTint,
        edgeMoss: 0.36,
        pExp: 0.3,
      });

      // left side slab (may be broken off at the outside edge)
      if (r() > 0.1) {
        const wL = j1 - edgeL - gap;
        addSlab(stoneB, {
          cx: (edgeL + j1) / 2,
          cz: zc + (r() - 0.5) * 0.05,
          w: wL,
          d: row.d - gap - 0.02,
          rot: (r() - 0.5) * 0.03,
          topY: clamp(centerTop - 0.012 + (r() - 0.5) * 0.03, 0.08, 0.16),
          thick: 0.42,
          seed: slabSeed++,
          broken: true,
          tiltX: (r() - 0.5) * 0.014,
          tiltZ: (r() - 0.5) * 0.01,
          moss: rowMoss + 0.16,
          tint: rowTint * (0.88 + r() * 0.18),
          edgeMoss: 0.72,
          pExp: 0.34,
        });
      } else {
        // bitten-off edge: remnant chunk near the spine
        const wR = 0.5 + r() * 0.3;
        addSlab(stoneB, {
          cx: j1 - wR / 2 + 0.04, cz: zc + (r() - 0.5) * 0.2,
          w: wR, d: row.d * (0.5 + r() * 0.3), rot: (r() - 0.5) * 0.22,
          topY: 0.095 + r() * 0.035, thick: 0.38, seed: slabSeed++, broken: true, pExp: 0.42,
          tiltX: (r() - 0.5) * 0.07, tiltZ: (r() - 0.5) * 0.05, moss: 0.78, tint: rowTint * 0.9, edgeMoss: 0.8,
        });
      }

      // right side slab
      if (r() > 0.1) {
        const wR = edgeR - j2 - gap;
        addSlab(stoneB, {
          cx: (j2 + edgeR) / 2,
          cz: zc + (r() - 0.5) * 0.05,
          w: wR,
          d: row.d - gap - 0.02,
          rot: (r() - 0.5) * 0.03,
          topY: clamp(centerTop - 0.012 + (r() - 0.5) * 0.03, 0.08, 0.16),
          thick: 0.42,
          seed: slabSeed++,
          broken: true,
          tiltX: (r() - 0.5) * 0.014,
          tiltZ: (r() - 0.5) * 0.01,
          moss: rowMoss + 0.16,
          tint: rowTint * (0.88 + r() * 0.18),
          edgeMoss: 0.72,
          pExp: 0.34,
        });
      } else {
        const wR = 0.5 + r() * 0.3;
        addSlab(stoneB, {
          cx: j2 + wR / 2 - 0.04, cz: zc + (r() - 0.5) * 0.2,
          w: wR, d: row.d * (0.5 + r() * 0.3), rot: (r() - 0.5) * 0.22,
          topY: 0.095 + r() * 0.035, thick: 0.38, seed: slabSeed++, broken: true, pExp: 0.42,
          tiltX: (r() - 0.5) * 0.07, tiltZ: (r() - 0.5) * 0.05, moss: 0.78, tint: rowTint * 0.9, edgeMoss: 0.8,
        });
      }

      // occasional loose chunk jutting out beyond the edge
      if (r() < 0.36) {
        const side = r() < 0.5 ? -1 : 1;
        const bw = 0.42 + r() * 0.55;
        addSlab(stoneB, {
          cx: side * (3.05 + r() * 0.45),
          cz: zc + (r() - 0.5) * 0.9,
          w: bw, d: 0.5 + r() * 0.7, rot: (r() - 0.5) * 0.6,
          topY: 0.015 + r() * 0.085, thick: 0.34, seed: slabSeed++, broken: true,
          tiltX: (r() - 0.5) * 0.16, tiltZ: (r() - 0.5) * 0.12,
          moss: 0.85, tint: rowTint * (0.78 + r() * 0.15), edgeMoss: 0.9,
        });
      }

      // puddle patch on flat rows
      if (isP) {
        const px = (j1 + j2) / 2 + (r() - 0.5) * 0.35;
        const rx = 0.3 + r() * 0.28, rz = 0.34 + r() * 0.34;
        const py = centerTop + 0.006;
        const M = 14;
        const pts = [];
        const ph = r() * 6.28;
        for (let k = 0; k < M; k++) {
          const th = (k / M) * Math.PI * 2;
          const jj = 1 + 0.16 * Math.sin(th * 3 + ph) + 0.1 * Math.sin(th * 5 + ph * 2.1);
          pts.push([px + Math.cos(th) * rx * jj, zc + Math.sin(th) * rz * jj]);
        }
        // puddle is flat: build fan
        const ci = puddleB.vert(px, py, zc, 0, 1, 0, 0, 0, 1, 1, 1);
        const ring = pts.map(([x, zz]) => puddleB.vert(x, py, zz, 0, 1, 0, 0, 0, 1, 1, 1));
        for (let k = 0; k < M; k++) puddleB.tri(ci, ring[(k + 1) % M], ring[k]);
      }
    });

    // 2b. Fallen / broken ashlar blocks scattered at the causeway edges and shore
    const br = rng(4711);
    const blocks = [
      { x: -4.3, z: 39.1, w: 0.85, d: 0.62, h: 0.42, rot: 0.5 },
      { x: 4.4, z: 34.8, w: 0.72, d: 0.9, h: 0.34, rot: -0.35 },
      { x: -4.0, z: 28.3, w: 0.95, d: 0.6, h: 0.38, rot: 0.9 },
      { x: 4.8, z: 22.4, w: 0.8, d: 0.7, h: 0.44, rot: 0.2 },
      { x: -4.4, z: 13.4, w: 0.7, d: 0.55, h: 0.36, rot: -0.7 },
      { x: 4.2, z: 6.3, w: 0.85, d: 0.62, h: 0.4, rot: 0.45 },
      { x: -4.6, z: -0.8, w: 0.8, d: 0.6, h: 0.36, rot: 1.1 },
      { x: -10.2, z: 35.6, w: 1.2, d: 0.8, h: 0.55, rot: 0.4 },
      { x: 12.8, z: 40.6, w: 1.1, d: 0.9, h: 0.5, rot: -0.5 },
      { x: -13.4, z: 44.8, w: 1.3, d: 0.85, h: 0.6, rot: 0.7 },
      { x: 16.2, z: 43.2, w: 1.0, d: 0.75, h: 0.52, rot: -0.9 },
      { x: -18.8, z: -7.6, w: 1.35, d: 0.9, h: 0.6, rot: 0.3 },
      { x: 9.8, z: -7.9, w: 1.15, d: 0.8, h: 0.5, rot: -0.4 },
      { x: 24.6, z: 20.8, w: 1.2, d: 0.9, h: 0.58, rot: 0.8 },
      { x: -24.4, z: 34.4, w: 1.4, d: 0.95, h: 0.62, rot: -0.6 },
      { x: 22.8, z: 40.0, w: 1.2, d: 0.8, h: 0.55, rot: 0.15 },
      { x: -8.0, z: 46.4, w: 1.1, d: 0.85, h: 0.55, rot: -0.3 },
      { x: 11.6, z: 46.8, w: 1.25, d: 0.9, h: 0.6, rot: 0.6 },
    ];
    for (const b of blocks) {
      const gy = terrainHeight(b.x, b.z);
      const baseY = Math.max(gy, -0.34);
      addSlab(stoneB, {
        cx: b.x, cz: b.z, w: b.w, d: b.d,
        rot: b.rot + (br() - 0.5) * 0.3,
        topY: baseY + b.h,
        thick: b.h + 0.42,
        seed: 9000 + Math.floor(br() * 999),
        broken: true,
        tiltX: (br() - 0.5) * 0.14,
        tiltZ: (br() - 0.5) * 0.14,
        moss: 0.55 + br() * 0.35,
        tint: 0.82 + br() * 0.22,
        edgeMoss: 0.8,
        bevel: 0.06,
      });
    }
  }

  // 2c. Boulders (hero + scatter)
  {
    const rockGeos = new Map();
    const getGeo = (detail, seed) => {
      const key = `${detail}:${seed % 8}`;
      if (!rockGeos.has(key)) rockGeos.set(key, makeBoulderGeometry(seed, detail));
      return rockGeos.get(key);
    };
    for (const b of BIG_ROCKS) {
      const gy = terrainHeight(b.x, b.z);
      const geo = getGeo(2, b.seed);
      addBoulder(stoneB, geo, {
        x: b.x, z: b.z, r: b.r, ry: b.ry,
        rotY: (b.seed * 1.7) % 6.28, tiltX: 0.04, tiltZ: -0.03,
        y: gy + b.r * b.ry * 0.42,
        tint: 0.98 + (b.seed % 5) * 0.05, moss: 0.82, seed: b.seed,
      });
    }
    const scatter = generateScatterRocks();
    for (const b of scatter) {
      const gy = terrainHeight(b.x, b.z);
      const geo = getGeo(b.detail, b.seed);
      addBoulder(stoneB, geo, {
        x: b.x, z: b.z, r: b.r, ry: b.ry,
        rotY: (b.seed * 2.39) % 6.28,
        tiltX: (b.seed % 7 - 3) * 0.03,
        tiltZ: (b.seed % 5 - 2) * 0.035,
        y: gy + b.r * b.ry * 0.36,
        tint: b.tint, moss: b.moss, seed: b.seed,
      });
    }
  }

  {
    const geo = stoneB.build();
    const mesh = new THREE.Mesh(geo, stoneMat);
    mesh.name = 'CausewayAndBoulders';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.layers.set(0);
    group.add(mesh);
  }

  // ── 3. Puddles on the causeway ────────────────────────────────────────────
  if (puddleB.p.length) {
    const geo = puddleB.build();
    const mesh = new THREE.Mesh(geo, puddleMat);
    mesh.name = 'CausewayPuddles';
    mesh.receiveShadow = true;
    mesh.layers.set(0);
    group.add(mesh);
  }

  // ── 4. Roots, fallen logs & tangled deadwood (bark material) ──────────────
  {
    const B = new Builder();
    const addRoot = (x0, z0, dirX, dirZ, len, rad, seed, lift = 0.55) => {
      const r = rng(seed);
      const pts = [], radii = [];
      const n = 9;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const swayX = Math.sin(t * 4.2 + seed) * 0.45 * t;
        const swayZ = Math.cos(t * 3.4 + seed * 1.3) * 0.4 * t;
        const x = x0 + dirX * len * t + swayX;
        const z = z0 + dirZ * len * t + swayZ;
        const gy = terrainHeight(x, z);
        // root arcs up out of the ground/water then plunges back down
        const arc = Math.sin(Math.min(1, t * 1.35) * Math.PI) * lift;
        const y = Math.max(gy, -0.4) + 0.12 + arc + t * 0.1;
        pts.push(new THREE.Vector3(x, y, z));
        radii.push(rad * (1 - t * 0.86) * (0.82 + 0.3 * Math.sin(t * 8 + seed)));
      }
      addTube(B, pts, radii, 6, barkColor, 1.5, seed);
    };
    const addLog = (x0, z0, x1, z1, rad, seed) => {
      const r = rng(seed);
      const pts = [], radii = [];
      const n = 8;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = lerp(x0, x1, t) + Math.sin(t * 2.5 + seed) * 0.25;
        const z = lerp(z0, z1, t) + Math.cos(t * 2.0 + seed) * 0.2;
        const gy = terrainHeight(x, z);
        pts.push(new THREE.Vector3(x, Math.max(gy, -0.36) + rad * 0.72 + Math.sin(t * 3 + seed) * 0.06, z));
        radii.push(rad * (0.78 + 0.32 * Math.sin(t * Math.PI)) * (0.92 + 0.12 * r()));
      }
      addTube(B, pts, radii, 8, barkColor, 1.2, seed);
      // a couple of snapped branch stubs
      for (let k = 0; k < 2; k++) {
        const i = 2 + Math.floor(r() * 4);
        const p = pts[i];
        const bp = [p.clone()];
        for (let j = 1; j <= 3; j++) bp.push(new THREE.Vector3(p.x + (r() - 0.5) * 0.5 * j + 0.25 * j, p.y + 0.14 * j, p.z + 0.2 * j + (r() - 0.5) * 0.3 * j));
        addTube(B, bp, [rad * 0.42, rad * 0.34, rad * 0.22, 0.02], 5, barkColor, 1.5, seed + k * 7);
      }
    };

    // Root tangles at the waterline / shore
    const tangles = [
      { x: -29.4, z: 35.0, dir: 1.0, seed: 31 },
      { x: 29.6, z: 28.8, dir: -1.0, seed: 37 },
      { x: -18.6, z: -7.9, dir: 1.0, seed: 41 },
      { x: 19.4, z: -8.4, dir: -1.0, seed: 43 },
      { x: -27.8, z: 42.6, dir: 1.0, seed: 47 },
      { x: 26.8, z: 44.2, dir: -1.0, seed: 53 },
    ];
    for (const t of tangles) {
      const r = rng(t.seed);
      const n = 4 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 1.2 + (r() - 0.5) * 0.5 - 0.6;
        addRoot(t.x, t.z, t.dir * Math.cos(ang) * 0.9 + (r() - 0.5) * 0.4, Math.sin(ang) * 0.85, 2.2 + r() * 1.9, 0.16 + r() * 0.14, t.seed + i * 11, 0.5 + r() * 0.45);
      }
    }
    // Fallen logs on the back bank and shore
    addLog(-10.6, 49.0, -4.8, 50.4, 0.32, 61);
    addLog(12.8, 48.6, 18.8, 50.6, 0.28, 67);
    addLog(-30.2, 44.6, -26.2, 46.2, 0.3, 71);

    if (B.p.length) {
      const geo = B.build();
      const mesh = new THREE.Mesh(geo, barkMat);
      mesh.name = 'TerrainRootsAndLogs';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.layers.set(0);
      group.add(mesh);
    }
  }

  // ── Colliders (big rocks only) ────────────────────────────────────────────
  const colliders = BIG_ROCKS.map((b) => ({ type: 'circle', x: b.x, z: b.z, r: b.col }));

  function update() {
    // Terrain is static; puddles get a tiny shimmer via env only.
  }

  return {
    group,
    update,
    colliders,
    waterLevel: WORLD.waterY,
    bounds: TERRAIN_BOUNDS,
    bigRocks: BIG_ROCKS,
  };
}
