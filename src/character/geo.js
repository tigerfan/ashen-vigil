// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — procedural geometry helpers for the knight
//  Plates (extruded + bent), superellipse lofts, lathes, tubes, rivets,
//  welded smooth normals, world-scale box UVs and non-indexed merging.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/** Weld vertices and compute smooth vertex normals; returns indexed geometry (no uv). */
export function smooth(geo, tol = 1e-4) {
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  let g = mergeVertices(geo, tol);
  g.computeVertexNormals();
  return g;
}

/** Convert to non-indexed and drop uv (callers add box UV). */
export function flat(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  return g;
}

/** Per-face box-projected UVs in world metres. geo must have normals. Mutates & returns geo. */
export function boxUV(geo, scale = 2.0, ou = 0, ov = 0) {
  const pos = geo.attributes.position;
  const n = pos.count;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i += 3) {
    _vA.fromBufferAttribute(pos, i);
    _vB.fromBufferAttribute(pos, i + 1);
    _vC.fromBufferAttribute(pos, i + 2);
    _vB.sub(_vA); _vC.sub(_vA);
    _n.crossVectors(_vB, _vC);
    const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
    for (let k = 0; k < 3; k++) {
      const vi = i + k;
      const x = pos.getX(vi), y = pos.getY(vi), z = pos.getZ(vi);
      let u, v;
      if (ax >= ay && ax >= az) { u = z; v = y; }
      else if (ay >= ax && ay >= az) { u = x; v = z; }
      else { u = x; v = y; }
      uv[vi * 2] = u * scale + ou;
      uv[vi * 2 + 1] = v * scale + ov;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Add box UV + ensure non-indexed. */
export function prep(geo, uvScale = 2.0, ou = 0, ov = 0) {
  let g = geo;
  if (g.index) g = g.toNonIndexed();
  if (!g.attributes.normal) g.computeVertexNormals();
  boxUV(g, uvScale, ou, ov);
  return g;
}

/** Merge non-indexed geometries sharing position/normal/uv. */
export function mergeGeos(list) {
  const geos = list.filter(Boolean);
  if (geos.length === 1) return geos[0];
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of geos) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

/** Apply translation / euler rotation / scale. */
export function xf(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, order = 'XYZ' } = {}) {
  _e.set(rx, ry, rz, order);
  _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  geo.applyMatrix4(_m);
  return geo;
}

/** Wrap a plate (in XY, thickness Z) around a vertical cylinder. R>0 → edges recess toward -Z. */
export function bendY(geo, R, zc = 0) {
  if (!R) return geo;
  const p = geo.attributes.position;
  const inv = 1 / R;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const a = x * inv;
    const rad = R + z;
    p.setX(i, rad * Math.sin(a));
    p.setZ(i, rad * Math.cos(a) - R + zc);
  }
  p.needsUpdate = true;
  return geo;
}

/** Wrap a plate around a horizontal axis (pitch). R>0 → ends bulge toward +Z. */
export function bendX(geo, R, zc = 0) {
  if (!R) return geo;
  const p = geo.attributes.position;
  const inv = 1 / R;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i);
    const a = y * inv;
    const rad = R + z;
    p.setY(i, rad * Math.sin(a));
    p.setZ(i, rad * Math.cos(a) - R + zc);
  }
  p.needsUpdate = true;
  return geo;
}

/** Mirror across X and fix winding / normals. Input must be non-indexed. */
export function mirrorX(geo) {
  geo.scale(-1, 1, 1);
  const p = geo.attributes.position, nrm = geo.attributes.normal, uv = geo.attributes.uv;
  // flip winding
  for (let i = 0; i < p.count; i += 3) {
    for (const att of [p, nrm, uv]) {
      if (!att) continue;
      const sz = att.itemSize;
      for (let k = 0; k < sz; k++) {
        const a = att.array[(i + 1) * sz + k];
        att.array[(i + 1) * sz + k] = att.array[(i + 2) * sz + k];
        att.array[(i + 2) * sz + k] = a;
      }
    }
  }
  if (nrm) {
    for (let i = 0; i < nrm.count; i++) nrm.setX(i, -nrm.getX(i));
    nrm.needsUpdate = true;
  }
  return geo;
}

// ── shapes ──────────────────────────────────────────────────────────────────
/** Rounded rectangle centered at origin. */
export function rectShape(w, h, r = 0.01) {
  const s = new THREE.Shape();
  const hw = w / 2, hh = h / 2;
  r = Math.min(r, hw, hh);
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/**
 * Tapered plate silhouette: top width wTop at +h/2, bottom width wBot at -h/2,
 * optional pointed/rounded lower centre. Centered at origin.
 */
export function tassetShape(wTop, wBot, h, { r = 0.012, point = 0, round = 0.02 } = {}) {
  const s = new THREE.Shape();
  const hh = h / 2;
  const tw = wTop / 2, bw = wBot / 2;
  s.moveTo(-tw + r, hh);
  s.lineTo(tw - r, hh);
  s.quadraticCurveTo(tw, hh, tw, hh - r);
  s.lineTo(bw, -hh + round + point);
  if (point > 0) {
    s.quadraticCurveTo(bw, -hh + point * 0.2, 0, -hh);
    s.quadraticCurveTo(-bw, -hh + point * 0.2, -bw, -hh + round + point);
  } else {
    s.quadraticCurveTo(bw, -hh, bw - round, -hh);
    s.lineTo(-bw + round, -hh);
    s.quadraticCurveTo(-bw, -hh, -bw, -hh + round);
  }
  s.lineTo(-tw, hh - r);
  s.quadraticCurveTo(-tw, hh, -tw + r, hh);
  return s;
}

/** Rounded shield / breastplate silhouette (wider top, tapered bottom). */
export function shieldShape(wTop, wBot, h, { r = 0.02, shoulder = 0.03 } = {}) {
  const s = new THREE.Shape();
  const hh = h / 2, hw = wTop / 2, bw = wBot / 2;
  s.moveTo(0, hh);
  s.bezierCurveTo(hw * 0.55, hh, hw, hh - shoulder, hw, hh - shoulder * 2.4);
  s.bezierCurveTo(hw, -hh * 0.15, hw * 0.82, -hh * 0.62, bw, -hh * 0.9);
  s.quadraticCurveTo(bw * 0.55, -hh, 0, -hh);
  s.quadraticCurveTo(-bw * 0.55, -hh, -bw, -hh * 0.9);
  s.bezierCurveTo(-hw * 0.82, -hh * 0.62, -hw, -hh * 0.15, -hw, hh - shoulder * 2.4);
  s.bezierCurveTo(-hw, hh - shoulder, -hw * 0.55, hh, 0, hh);
  return s;
}

/**
 * Extruded, beveled, bent plate. Returns non-indexed smooth-normal geometry with
 * box UVs applied (no uv beforehand).
 */
export function makePlate(shape, {
  depth = 0.012, bevel = 0.004, bevelSegments = 1, curveSegments = 8,
  bendY: by = 0, bendX: bx = 0, uvScale = 2.0, uvOff = [0, 0], weld = 0.0006,
} = {}) {
  let g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    curveSegments,
    steps: 1,
  });
  g.translate(0, 0, -depth / 2);
  if (by) bendY(g, by);
  if (bx) bendX(g, bx);
  g = smooth(g, weld);
  g = flat(g);
  boxUV(g, uvScale, uvOff[0], uvOff[1]);
  return g;
}

/**
 * Superellipse loft along Y. sections: [{y, rx, rz, cx?, cz?, power?}]
 * Ordered any way; caps optional.
 */
export function makeLoft(sections, { segments = 18, caps = true, uvScale = 2.0, uvOff = [0, 0], smoothTol = 0.0004 } = {}) {
  const rings = [];
  const n = sections.length;
  // subdivisions between sections for smoother silhouettes
  const positions = [];
  const indices = [];
  const seg = segments;
  const ringStarts = [];
  for (let s = 0; s < n; s++) {
    ringStarts.push(positions.length / 3);
    const { y, rx, rz, cx = 0, cz = 0, power = 2.2 } = sections[s];
    const e = 2 / power;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const c = Math.cos(a), si = Math.sin(a);
      const x = cx + rx * Math.sign(c) * Math.pow(Math.abs(c), e);
      const z = cz + rz * Math.sign(si) * Math.pow(Math.abs(si), e);
      positions.push(x, y, z);
    }
  }
  for (let s = 0; s < n - 1; s++) {
    const a0 = ringStarts[s], b0 = ringStarts[s + 1];
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg;
      const p0 = a0 + j, p1 = a0 + j2, p2 = b0 + j2, p3 = b0 + j;
      indices.push(p0, p1, p2, p0, p2, p3);
    }
  }
  if (caps) {
    // start cap
    const s0 = sections[0], s1 = sections[n - 1];
    const c0 = positions.length / 3;
    positions.push(s0.cx || 0, s0.y, s0.cz || 0);
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg;
      indices.push(c0, ringStarts[0] + j2, ringStarts[0] + j);
    }
    const c1 = positions.length / 3;
    positions.push(s1.cx || 0, s1.y, s1.cz || 0);
    const b = ringStarts[n - 1];
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg;
      indices.push(c1, b + j, b + j2);
    }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g = smooth(g, smoothTol);
  g = flat(g);
  boxUV(g, uvScale, uvOff[0], uvOff[1]);
  return g;
}

/** Lathe from profile [[r,y], ...] around Y. */
export function makeLathe(profile, { segments = 24, phiStart = 0, phiLength = Math.PI * 2, uvScale = 2.0, uvOff = [0, 0], smoothTol = 0.0004 } = {}) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-5), y));
  let g = new THREE.LatheGeometry(pts, segments, phiStart, phiLength);
  g = smooth(g, smoothTol);
  g = flat(g);
  boxUV(g, uvScale, uvOff[0], uvOff[1]);
  return g;
}

/**
 * Superellipse loft along Z. sections: [{z, rx, ry, cx?, cy?, power?}].
 * Used for sabatons (foot profile along the foot's length).
 */
export function makeLoftZ(sections, { segments = 16, caps = true, uvScale = 2.0, uvOff = [0, 0], smoothTol = 0.0004 } = {}) {
  const n = sections.length;
  const positions = [];
  const indices = [];
  const seg = segments;
  const ringStarts = [];
  for (let s = 0; s < n; s++) {
    ringStarts.push(positions.length / 3);
    const { z, rx, ry, cx = 0, cy = 0, power = 2.4 } = sections[s];
    const e = 2 / power;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const c = Math.cos(a), si = Math.sin(a);
      const x = cx + rx * Math.sign(c) * Math.pow(Math.abs(c), e);
      const y = cy + ry * Math.sign(si) * Math.pow(Math.abs(si), e);
      positions.push(x, y, z);
    }
  }
  for (let s = 0; s < n - 1; s++) {
    const a0 = ringStarts[s], b0 = ringStarts[s + 1];
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg;
      indices.push(a0 + j, b0 + j, b0 + j2, a0 + j, b0 + j2, a0 + j2);
    }
  }
  if (caps) {
    const s0 = sections[0], s1 = sections[n - 1];
    const c0 = positions.length / 3;
    positions.push(s0.cx || 0, s0.cy || 0, s0.z);
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg;
      indices.push(c0, ringStarts[0] + j, ringStarts[0] + j2);
    }
    const c1 = positions.length / 3;
    positions.push(s1.cx || 0, s1.cy || 0, s1.z);
    const b = ringStarts[n - 1];
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg;
      indices.push(c1, b + j2, b + j);
    }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g = smooth(g, smoothTol);
  g = flat(g);
  boxUV(g, uvScale, uvOff[0], uvOff[1]);
  return g;
}

/**
 * Cloth/feather ribbon along a list of points with custom side vectors.
 * Returns geometry with custom UVs (u across, v along) and normals; non-indexed.
 */
export function makeRibbon(rows, { uvScaleV = 1 } = {}) {
  // rows: [{p:[x,y,z], side:[x,y,z], width}]
  const n = rows.length;
  const pos = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    const hw = r.width * 0.5;
    for (let k = 0; k < 2; k++) {
      const s = k === 0 ? -1 : 1;
      const o = (i * 2 + k) * 3;
      pos[o] = r.p[0] + r.side[0] * hw * s;
      pos[o + 1] = r.p[1] + r.side[1] * hw * s;
      pos[o + 2] = r.p[2] + r.side[2] * hw * s;
      const uo = (i * 2 + k) * 2;
      uv[uo] = k;
      uv[uo + 1] = (i / (n - 1)) * uvScaleV;
    }
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
    idx.push(a, c, b, b, c, d);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g = g.toNonIndexed();
  return g;
}

/** Tube along a list of [x,y,z] points (Catmull-Rom). */
export function makeTube(points, { radius = 0.008, radialSegments = 8, tubularSegments = 24, closed = false, uvScale = 2.0, uvOff = [0, 0], tension = 0.5 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), closed, 'catmullrom', tension);
  let g = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
  g = smooth(g, 0.0005);
  g = flat(g);
  boxUV(g, uvScale, uvOff[0], uvOff[1]);
  return g;
}

/** Torus (gold band / ring), lying in XY plane by default (axis Z). */
export function makeTorus(radius, tube, { radialSegments = 8, tubularSegments = 28, arc = Math.PI * 2, uvScale = 2.0, uvOff = [0, 0] } = {}) {
  let g = new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments, arc);
  g = smooth(g, 0.0005);
  g = flat(g);
  boxUV(g, uvScale, uvOff[0], uvOff[1]);
  return g;
}

/** Small domed rivet / stud. */
export function makeRivet(r = 0.007, { uvScale = 2.0 } = {}) {
  let g = new THREE.IcosahedronGeometry(r, 0);
  // flatten a bit into a dome
  g.scale(1, 0.72, 1);
  g = smooth(g, 0.0002);
  g = flat(g);
  boxUV(g, uvScale, 0, 0);
  return g;
}

/** Extruded arbitrary 2D shape (no bending), smooth + boxUV. */
export function makeExtrude(shape, {
  depth = 0.02, bevel = 0.003, bevelSegments = 2, curveSegments = 10,
  uvScale = 2.0, uvOff = [0, 0],
} = {}) {
  let g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments, curveSegments, steps: 1,
  });
  g.translate(0, 0, -depth / 2);
  g = smooth(g, 0.0005);
  g = flat(g);
  boxUV(g, uvScale, uvOff[0], uvOff[1]);
  return g;
}

/** Helper: add a list of rivet geometries along a line/arc into an array. */
export function rivetsAlong(pts, r = 0.0065) {
  const out = [];
  for (const p of pts) {
    const g = makeRivet(r);
    g.translate(p[0], p[1], p[2]);
    out.push(g);
  }
  return out;
}

export { THREE };
