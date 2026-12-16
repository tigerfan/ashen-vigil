// Small shared math / procedural helpers used across modules.
import * as THREE from 'three';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (current, target, lambda, dt) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

/** Deterministic seeded PRNG (mulberry32). */
export function rng(seed = 1337) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Simple 2D value noise with smooth interpolation (matches GLSL hash style). */
export function hash2(x, y) {
  let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}
export function valueNoise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
export function fbm2(x, y, octaves = 4) {
  let v = 0, amp = 0.5, fx = x, fy = y;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise2(fx, fy);
    fx *= 2.01; fy *= 2.01; amp *= 0.5;
  }
  return v;
}

/** Merge an array of BufferGeometries (non-indexed or indexed, same attributes). */
export function mergeBufferGeometries(geometries) {
  if (!geometries.length) return new THREE.BufferGeometry();
  const isIndexed = geometries.every((g) => g.index !== null);
  const attributes = Object.keys(geometries[0].attributes);
  const merged = new THREE.BufferGeometry();
  for (const name of attributes) {
    const itemSize = geometries[0].attributes[name].itemSize;
    let total = 0;
    for (const g of geometries) total += g.attributes[name].count * itemSize;
    const arr = new Float32Array(total);
    let offset = 0;
    for (const g of geometries) {
      arr.set(g.attributes[name].array, offset);
      offset += g.attributes[name].count * itemSize;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
  }
  if (isIndexed) {
    let total = 0;
    for (const g of geometries) total += g.index.count;
    const indices = total > 65535 ? new Uint32Array(total) : new Uint16Array(total);
    let offset = 0;
    for (const g of geometries) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i++) indices[offset + i] = idx[i];
      offset += idx.length;
    }
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  return merged;
}

/** Mirrors an object hierarchy across the X axis (for symmetric architecture). */
export function mirrorObjectX(object) {
  const clone = object.clone(true);
  clone.scale.x *= -1;
  clone.position.x *= -1;
  // Fix winding / normals by negative scale is handled by three's material side
  // for most cases, but we flip normals explicitly for safety.
  clone.traverse((o) => {
    if (o.isMesh && o.geometry) {
      const g = o.geometry.clone();
      g.scale(-1, 1, 1);
      const n = g.attributes.normal;
      if (n) {
        for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), n.getY(i), n.getZ(i));
      }
      const idx = g.index;
      if (idx) {
        for (let i = 0; i < idx.count; i += 3) {
          const a = idx.getX(i), b = idx.getX(i + 2);
          idx.setX(i, b); idx.setX(i + 2, a);
        }
      }
      o.geometry = g;
    }
  });
  return clone;
}

/** Convenience: create an InstancedMesh from matrices. */
export function makeInstanced(geometry, material, matrices) {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  const m = new THREE.Matrix4();
  for (let i = 0; i < matrices.length; i++) {
    m.fromArray(matrices[i]);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

export const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));
