// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Nature: shared field math + procedural textures
//  Owned by: nature. No external assets: every texture below is generated at
//  runtime from seeded noise / canvas drawing.
//
//  Exports:
//    Field math:  terrainHeight(x, z), shoreInfo(x, z), waterDepth(x, z),
//                 fbmWorld, ridgedWorld, noiseWorld, isInCauseway, isInStairs
//    Textures:    getMudTextures(), getStoneTextures(), getBarkTextures(),
//                 getLeafAtlas(), getIvyTexture(), getFernTexture(),
//                 getLilyPadTexture(), getLilyFlowerTexture(),
//                 getWaterNormalTexture(), getFoamTexture()
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { WORLD, clamp, lerp, smoothstep } from '../config.js';
import { rng } from '../core/utils.js';

// ═════════════════════════════════════════════════════════════════════════════
//  1. Noise / field helpers (deterministic, shared by terrain, water, plants)
// ═════════════════════════════════════════════════════════════════════════════

function hashInt(ix, iy, seed = 0) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul((seed | 0) + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth 2D value noise in [0,1]; lattice period (px,py) for tileability. */
export function tileNoise(x, y, px, py, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % px) + px) % px, x1 = (x0 + 1) % px;
  const y0 = ((iy % py) + py) % py, y1 = (y0 + 1) % py;
  const a = hashInt(x0, y0, seed), b = hashInt(x1, y0, seed);
  const c = hashInt(x0, y1, seed), d = hashInt(x1, y1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

/** Tileable fbm over [0,px)x[0,py) (x,y expected in lattice units). */
export function tileFbm(x, y, px, py, oct = 4, seed = 0, gain = 0.5, lac = 2) {
  let v = 0, amp = 0.5, norm = 0, fx = x, fy = y, ax = px, ay = py;
  for (let i = 0; i < oct; i++) {
    v += amp * tileNoise(fx, fy, ax, ay, seed + i * 17);
    norm += amp;
    fx *= lac; fy *= lac; ax = Math.round(ax * lac); ay = Math.round(ay * lac);
    amp *= gain;
  }
  return v / norm;
}

/** Tileable ridged fbm (sharp crests), 0..1. */
export function tileRidged(x, y, px, py, oct = 4, seed = 0) {
  let v = 0, amp = 0.5, norm = 0, fx = x, fy = y, ax = px, ay = py;
  for (let i = 0; i < oct; i++) {
    const n = tileNoise(fx, fy, ax, ay, seed + i * 23);
    v += amp * (1 - Math.abs(n * 2 - 1));
    norm += amp;
    fx *= 2.03; fy *= 2.03; ax = Math.round(ax * 2.03); ay = Math.round(ay * 2.03);
    amp *= 0.5;
  }
  return v / norm;
}

/** Non-tiling world-space fbm (large period, deterministic). */
export function fbmWorld(x, y, oct = 4, seed = 0) {
  return tileFbm(x, y, 4096, 4096, oct, seed);
}
export function ridgedWorld(x, y, oct = 3, seed = 0) {
  return tileRidged(x, y, 4096, 4096, oct, seed);
}

export { clamp, lerp, smoothstep };

// ═════════════════════════════════════════════════════════════════════════════
//  2. Shared world shaping — one source of truth for the ground.
//     terrain.js builds the mesh from this; vegetation.js samples it for
//     placement; water.js mirrors the shoreline analytically for foam.
// ═════════════════════════════════════════════════════════════════════════════

export const TERRAIN_BOUNDS = {
  minX: -55, maxX: 55, minZ: -100, maxZ: 68,
  step: 1.0,
  // shoreline approximations used by the water shader for foam / contact
  sideShoreX: 31.2,
  backShoreZ: 47.8,
};

function rectMask(x, z, halfW, zMin, zMax, feather) {
  const mx = smoothstep(halfW + feather, halfW, Math.abs(x));
  const mz = smoothstep(zMin - feather, zMin, z) * smoothstep(zMax + feather, zMax, z);
  return mx * mz;
}

export function isInCauseway(x, z, pad = 0) {
  return Math.abs(x) <= WORLD.causeway.halfWidth + pad && z >= WORLD.causeway.minZ - pad && z <= WORLD.causeway.maxZ + pad;
}
export function isInStairs(x, z, pad = 0) {
  return Math.abs(x) <= 8.2 + pad && z >= WORLD.landing.minZ - pad && z <= WORLD.stairs.bottomZ + pad;
}

/**
 * Ground surface height at (x, z). The flooded court sits at ~-0.42 (riverbed),
 * banks rise past |x|≈30 and z≈47, the front apron rises beside the stairs
 * (z<-6, |x|>8.3), and far ground rises either side/behind the cathedral.
 * The causeway, stair/landing and cathedral footprints are forced low so the
 * terrain never pokes through built geometry.
 */
export function terrainHeight(x, z) {
  const ax = Math.abs(x);

  // Riverbed: gently rolling silt with low mounds.
  let h = -0.42;
  h += 0.075 * (fbmWorld(x * 0.33 + 2.3, z * 0.33 - 1.7, 3, 11) - 0.5) * 2;
  h += 0.03 * (fbmWorld(x * 1.15, z * 1.15, 2, 23) - 0.5) * 2;

  // Side banks (left / right of the drowned court).
  const sideT = smoothstep(28.0, 35.5, ax);
  const sideNoise = fbmWorld(x * 0.13 + 5.2, z * 0.13 - 2.1, 3, 31);
  h += sideT * (1.02 + 0.95 * sideNoise) + smoothstep(36.0, 55.0, ax) * 1.3;

  // Back bank behind the start.
  const backT = smoothstep(45.0, 52.0, z);
  const backNoise = fbmWorld(x * 0.12 + 1.7, z * 0.12 + 8.3, 3, 41);
  h += backT * (1.02 + 0.9 * backNoise) + smoothstep(52.0, 68.0, z) * 1.35;

  // Front apron / shore flanking the grand stair and the guardian statues.
  const frontT = smoothstep(-6.0, -8.2, z);
  const frontX = smoothstep(7.5, 8.9, ax);
  const frontH = frontT * frontX * (0.64 + 0.44 * fbmWorld(x * 0.22 + 3.3, z * 0.22 + 1.1, 3, 53));
  h += frontH;

  // Far ground either side of / behind the cathedral (frames the facade).
  const farT = smoothstep(-21.5, -34.0, z);
  const farX = smoothstep(11.5, 16.0, ax);
  const farH =
    farT * farX * (1.05 + 1.55 * fbmWorld(x * 0.085 + 9.1, z * 0.085 - 4.4, 3, 61)) +
    smoothstep(-60.0, -100.0, z) * 1.6;
  h += farH;

  // Lumpier banks & broken ground so slopes never read as smooth dunes.
  h += sideT * 0.42 * (fbmWorld(x * 0.46 + 1.2, z * 0.46 + 7.7, 2, 37) - 0.5) * 2;
  h += backT * 0.4 * (fbmWorld(x * 0.5 + 4.3, z * 0.5 + 2.9, 2, 43) - 0.5) * 2;

  // Micro relief only once we're on land (keeps the bed smooth under water).
  const land = smoothstep(-0.15, 0.35, h);
  h += land * (0.14 * (fbmWorld(x * 1.6, z * 1.6, 2, 71) - 0.5) * 2 + 0.065 * (fbmWorld(x * 3.7 + 2.1, z * 3.7 + 1.3, 2, 73) - 0.5) * 2);

  // Keep built footprints clear.
  const mCW = rectMask(x, z, 3.1, -6.4, 41.0, 0.9);
  h = lerp(h, Math.min(h, -0.30), mCW);
  const mStair = rectMask(x, z, 8.35, -22.6, -5.9, 0.5);
  h = lerp(h, Math.min(h, -0.32), mStair);
  const mCat = rectMask(x, z, 12.3, -100, -21.6, 1.6);
  h = lerp(h, Math.min(h, -0.62), mCat);

  return h;
}

export function waterDepth(x, z) {
  return WORLD.waterY - terrainHeight(x, z);
}

/**
 * Approximate signed distance (metres) from (x,z) to the nearest waterline /
 * obstacle water-contact, matching the analytic shader in water.js.
 * Positive = open water, 0 = contact line, negative = on land/obstacle.
 */
export function shoreInfo(x, z) {
  const ax = Math.abs(x);
  // causeway slab footprint (visual edge)
  const cwX = ax - 2.72;
  const cwZ = Math.max(WORLD.causeway.minZ - z, z - (WORLD.causeway.maxZ + 0.05));
  const cwSd = Math.max(cwX, cwZ);
  // side banks, back bank
  const sideSd = TERRAIN_BOUNDS.sideShoreX - ax;
  const backSd = TERRAIN_BOUNDS.backShoreZ - z;
  // front shore: stair foot at z=-6 for |x|<7.8; bank at z≈-7.25 for |x|>8.4
  const frontSd = lerp(z + 6.05, z + 7.25, smoothstep(7.8, 8.6, ax));
  let sd = Math.min(cwSd, sideSd, backSd, frontSd);
  // circular contacts (statue plinths in the water, beacons, in-water trees)
  for (const c of WATER_CONTACTS) {
    const d = Math.hypot(x - c.x, z - c.z) - c.r;
    if (d < sd) sd = d;
  }
  return sd;
}

/** Obstacles the water laps against (x, z, radius, foam strength). */
export const WATER_CONTACTS = [
  // statue plinths standing in the flooded court
  { x: -20.2, z: 11.6, r: 3.35, foam: 0.85 }, // weepingSaint
  { x: 20.6, z: 16.8, r: 2.95, foam: 0.85 }, // brokenColossus
  // beacon pedestals
  { x: -16.0, z: 9.2, r: 1.15, foam: 0.7 },
  { x: 16.2, z: 4.2, r: 1.15, foam: 0.7 },
  // trees standing in the water
  { x: -25.4, z: 26.0, r: 0.95, foam: 0.7 },
  { x: 23.4, z: 9.4, r: 0.85, foam: 0.7 },
  // hero boulders (must match terrain.js colliders)
  { x: -12.4, z: 39.2, r: 1.65, foam: 0.6 },
  { x: 15.6, z: 36.4, r: 1.5, foam: 0.6 },
  { x: -21.8, z: 28.8, r: 1.75, foam: 0.6 },
  { x: 22.0, z: 33.6, r: 1.6, foam: 0.6 },
  { x: -8.6, z: 19.6, r: 1.05, foam: 0.55 },
  { x: 10.4, z: 14.2, r: 1.05, foam: 0.55 },
];

// ═════════════════════════════════════════════════════════════════════════════
//  3. Texture plumbing
// ═════════════════════════════════════════════════════════════════════════════

const _cache = new Map();
function cached(key, fn) {
  if (!_cache.has(key)) _cache.set(key, fn());
  return _cache.get(key);
}

function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function canvasTexture(canvas, { srgb = true, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

const srgb = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
// canvas pixels are written as sRGB bytes directly, so parse hex → bytes.
function hexBytes(hex) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}
function mixBytes(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Build a normal map canvas from a height array. y-down rows (canvas order). */
function normalCanvas(H, S, strength = 2.4, wrap = true) {
  const cv = makeCanvas(S);
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const idx = (x, y) => {
    if (wrap) { x = ((x % S) + S) % S; y = ((y % S) + S) % S; }
    else { x = clamp(x, 0, S - 1); y = clamp(y, 0, S - 1); }
    return y * S + x;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const hL = H[idx(x - 1, y)], hR = H[idx(x + 1, y)];
      const hU = H[idx(x, y - 1)], hD = H[idx(x, y + 1)];
      const dx = (hR - hL) * 0.5 * strength * S * 0.02;
      const dy = (hD - hU) * 0.5 * strength * S * 0.02;
      // OpenGL tangent-space convention: +Y is up in UV space (canvas y up).
      let nx = -dx, ny = dy, nz = 1.0;
      const il = 1 / Math.hypot(nx, ny, nz);
      nx *= il; ny *= il; nz *= il;
      const o = (y * S + x) * 4;
      d[o] = (nx * 0.5 + 0.5) * 255;
      d[o + 1] = (ny * 0.5 + 0.5) * 255;
      d[o + 2] = (nz * 0.5 + 0.5) * 255;
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/** Build a grayscale data canvas (roughness stored in G channel). */
function grayCanvas(values, S) {
  const cv = makeCanvas(S);
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let i = 0; i < S * S; i++) {
    const v = clamp(values[i], 0, 1) * 255;
    d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// ═════════════════════════════════════════════════════════════════════════════
//  4. Ground / mud textures
// ═════════════════════════════════════════════════════════════════════════════

export function getMudTextures() {
  return cached('mud', () => {
    const S = 512;
    const H = new Float32Array(S * S);
    const R = new Float32Array(S * S);
    const color = new Uint8ClampedArray(S * S * 4);
    const cSilt = hexBytes(0x211f1b);
    const cBrown = hexBytes(0x2e2922);
    const cClay = hexBytes(0x31312e);
    const cMoss = hexBytes(0x26341c);
    const cMossHi = hexBytes(0x3c4a26);
    const cWet = hexBytes(0x121413);
    const cRoot = hexBytes(0x3b3024);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const n1 = tileFbm(u * 6, v * 6, 6, 6, 4, 301);
        const n2 = tileFbm(u * 14, v * 14, 14, 14, 3, 337);
        const n3 = tileFbm(u * 38, v * 38, 38, 38, 2, 389);
        // mud cracks: thin dark veins
        const cr = Math.abs(tileFbm(u * 7 + 2.1, v * 7 + 0.4, 7, 7, 3, 411) - 0.5);
        const crack = smoothstep(0.035, 0.006, cr);
        // damp/moss masks
        const mossM = smoothstep(0.52, 0.72, tileFbm(u * 5 + 1.3, v * 5 + 3.1, 5, 5, 3, 433)) *
          smoothstep(0.35, 0.65, tileFbm(u * 17, v * 17, 17, 17, 2, 457));
        const wetM = smoothstep(0.48, 0.68, tileFbm(u * 4 + 4, v * 4 + 1, 4, 4, 3, 479));

        let c = mixBytes(cSilt, cBrown, smoothstep(0.3, 0.7, n1));
        c = mixBytes(c, cClay, smoothstep(0.5, 0.85, n2) * 0.55);
        c = mixBytes(c, cWet, wetM * 0.55);
        c = mixBytes(c, cMoss, mossM * 0.8);
        c = mixBytes(c, cMossHi, mossM * smoothstep(0.55, 0.85, n3) * 0.55);
        c = mixBytes(c, cRoot, smoothstep(0.62, 0.8, n3) * 0.5);
        c = mixBytes(c, cWet, crack * 0.8);
        const grain = 0.86 + 0.28 * n3;
        const o = (y * S + x) * 4;
        color[o] = c[0] * grain;
        color[o + 1] = c[1] * grain;
        color[o + 2] = c[2] * grain;
        color[o + 3] = 255;

        let h = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
        h -= crack * 0.55;
        h += mossM * 0.08;
        H[y * S + x] = h;
        R[y * S + x] = 0.66 + 0.2 * n2 - wetM * 0.26 - crack * 0.12 + mossM * 0.1;
      }
    }

    // Scatter pebbles and stones (wrapped) for scale + sparkle.
    const pr = rng(5183);
    for (let i = 0; i < 340; i++) {
      const cx = pr() * S, cy = pr() * S;
      const rad = 1.5 + pr() * pr() * 7.5;
      const bright = 0.72 + pr() * 0.55;
      const wet = pr() * 0.5;
      const tone = pr() < 0.4 ? 0x4e524d : pr() < 0.7 ? 0x3f423d : 0x5a5446;
      const pc = hexBytes(tone);
      const r2 = rad * rad;
      const x0 = Math.floor(cx - rad - 1), x1 = Math.ceil(cx + rad + 1);
      const y0 = Math.floor(cy - rad - 1), y1 = Math.ceil(cy + rad + 1);
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          const dx = xx - cx, dy = yy - cy;
          const dd = dx * dx + dy * dy;
          if (dd > r2) continue;
          const t = 1 - dd / r2;
          const edge = smoothstep(0, 0.35, t);
          const wx = ((xx % S) + S) % S, wy = ((yy % S) + S) % S;
          const o = (wy * S + wx) * 4;
          const shade = (0.72 + 0.5 * t) * bright;
          color[o] = lerp(color[o], pc[0] * shade, edge * 0.9);
          color[o + 1] = lerp(color[o + 1], pc[1] * shade, edge * 0.9);
          color[o + 2] = lerp(color[o + 2], pc[2] * shade, edge * 0.9);
          H[wy * S + wx] += edge * 0.45 * Math.sqrt(rad) * 0.12;
          R[wy * S + wx] = lerp(R[wy * S + wx], 0.32 + wet * 0.35, edge * 0.8);
        }
      }
    }

    const colCv = makeCanvas(S);
    colCv.getContext('2d').putImageData(new ImageData(color, S, S), 0, 0);
    const nrmCv = normalCanvas(H, S, 2.6, true);
    return {
      map: canvasTexture(colCv, { srgb: true }),
      normalMap: canvasTexture(nrmCv, { srgb: false }),
      roughnessMap: canvasTexture(grayCanvas(R, S), { srgb: false }),
    };
  });
}

// ═════════════════════════════════════════════════════════════════════════════
//  5. Wet stone textures (causeway slabs, boulders, rubble)
// ═════════════════════════════════════════════════════════════════════════════

export function getStoneTextures() {
  return cached('stone', () => {
    const S = 512;
    const H = new Float32Array(S * S);
    const R = new Float32Array(S * S);
    const color = new Uint8ClampedArray(S * S * 4);
    const cBase = hexBytes(0x445058);
    const cDark = hexBytes(0x252e34);
    const cLight = hexBytes(0x6c7981);
    const cWarm = hexBytes(0x4c4740);
    const cBlue = hexBytes(0x3a4c59);
    const cCrack = hexBytes(0x10161b);
    const cMoss = hexBytes(0x2e3e1e);
    const cMossHi = hexBytes(0x4a5a2a);
    const cLichen = hexBytes(0x8d9280);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const n1 = tileFbm(u * 5 + 0.4, v * 5 + 1.7, 5, 5, 4, 601);
        const n2 = tileFbm(u * 13 + 2.2, v * 13 + 0.6, 13, 13, 3, 631);
        const n3 = tileFbm(u * 34, v * 34, 34, 34, 2, 661);
        const n4 = tileFbm(u * 9 + 3.7, v * 9 + 5.1, 9, 9, 3, 691);

        // two generations of cracks
        const c1 = Math.abs(tileFbm(u * 4 + 1.1, v * 4 + 2.3, 4, 4, 4, 701) - 0.5);
        const c2 = Math.abs(tileFbm(u * 11 + 5.4, v * 11 + 1.9, 11, 11, 3, 733) - 0.5);
        const crack = Math.max(smoothstep(0.02, 0.003, c1), smoothstep(0.015, 0.002, c2) * 0.6);
        // pitting
        const pit = smoothstep(0.76, 0.9, n3) * smoothstep(0.5, 0.68, n2);
        // moss creeping in cracks & patches
        const mossPatch = smoothstep(0.52, 0.7, tileFbm(u * 4 + 2.8, v * 4 + 0.9, 4, 4, 3, 761)) *
          smoothstep(0.38, 0.62, tileFbm(u * 15 + 1, v * 15 + 4, 15, 15, 2, 797));
        const moss = clamp(mossPatch * 0.85 + crack * mossPatch * 0.6, 0, 1);

        let c = mixBytes(cDark, cBase, smoothstep(0.28, 0.66, n1));
        c = mixBytes(c, cBlue, smoothstep(0.45, 0.8, n4) * 0.7);
        c = mixBytes(c, cLight, smoothstep(0.62, 0.86, n2) * 0.55);
        c = mixBytes(c, cWarm, smoothstep(0.6, 0.82, tileFbm(u * 6 + 5, v * 6 + 2, 6, 6, 3, 811)) * 0.2);
        c = mixBytes(c, cCrack, clamp(crack * 0.9 + pit * 0.55, 0, 1));
        c = mixBytes(c, cMoss, moss * 0.85);
        c = mixBytes(c, cMossHi, moss * smoothstep(0.5, 0.85, n3) * 0.6);
        const lich = smoothstep(0.83, 0.93, tileFbm(u * 22, v * 22, 22, 22, 2, 829)) * (1 - moss);
        c = mixBytes(c, cLichen, lich * 0.5);
        // wet darkening streaks
        const streak = smoothstep(0.55, 0.8, tileFbm(u * 3 + 7.1, v * 9 + 3.3, 3, 9, 3, 853));
        c = mixBytes(c, cDark, streak * 0.35);
        const grain = 0.88 + 0.25 * n3;
        const o = (y * S + x) * 4;
        color[o] = c[0] * grain;
        color[o + 1] = c[1] * grain;
        color[o + 2] = c[2] * grain;
        color[o + 3] = 255;

        let h = 0.4 + n1 * 0.45 + n2 * 0.2 + n3 * 0.1 - crack * 0.75 - pit * 0.3 + moss * 0.12;
        H[y * S + x] = h;
        // wet stone: broad glossy patches, drier raised areas, rough moss/cracks
        R[y * S + x] = 0.33 + 0.24 * n2 + 0.1 * n4 + crack * 0.34 + moss * 0.36 + lich * 0.22 - streak * 0.12;
      }
    }

    const colCv = makeCanvas(S);
    colCv.getContext('2d').putImageData(new ImageData(color, S, S), 0, 0);
    const nrmCv = normalCanvas(H, S, 3.8, true);
    return {
      map: canvasTexture(colCv, { srgb: true }),
      normalMap: canvasTexture(nrmCv, { srgb: false }),
      roughnessMap: canvasTexture(grayCanvas(R, S), { srgb: false }),
      _color: color,
      _rough: R,
    };
  });
}

// ═════════════════════════════════════════════════════════════════════════════
//  6. Bark textures (trees, roots, vines)
// ═════════════════════════════════════════════════════════════════════════════

export function getBarkTextures() {
  return cached('bark', () => {
    const S = 512;
    const H = new Float32Array(S * S);
    const R = new Float32Array(S * S);
    const color = new Uint8ClampedArray(S * S * 4);
    const cDeep = hexBytes(0x1f1d1a);
    const cBase = hexBytes(0x38332c);
    const cGrey = hexBytes(0x4f4a41);
    const cWarm = hexBytes(0x5a4a36);
    const cMoss = hexBytes(0x2e3b20);
    const cMossHi = hexBytes(0x4a5829);
    const cLichen = hexBytes(0x8a8d79);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        // twisted vertical ridges (periodic in both axes)
        const warp = 0.75 * Math.sin(v * Math.PI * 2 * 2 + 0.7) + 0.35 * Math.sin(v * Math.PI * 2 * 3 + 2.1);
        const ridgeA = tileFbm((u * 9 + warp), v * 4, 9, 4, 3, 901);
        const ridgeB = tileFbm((u * 20 - warp * 0.6), v * 9, 20, 9, 2, 937);
        const groove = smoothstep(0.42, 0.6, Math.abs(ridgeA - 0.5) * 2);
        const nFine = tileFbm(u * 30, v * 22, 30, 22, 2, 967);
        const nBig = tileFbm(u * 3 + 1, v * 3 + 2, 3, 3, 3, 991);
        const mossM = smoothstep(0.55, 0.74, tileFbm(u * 4 + 2.2, v * 4 + 0.3, 4, 4, 3, 1013)) *
          smoothstep(0.35, 0.65, nFine);
        const lich = smoothstep(0.84, 0.94, tileFbm(u * 16 + 3, v * 16 + 7, 16, 16, 2, 1039));

        let c = mixBytes(cDeep, cBase, smoothstep(0.25, 0.7, ridgeA));
        c = mixBytes(c, cGrey, smoothstep(0.55, 0.85, ridgeB) * 0.6);
        c = mixBytes(c, cWarm, smoothstep(0.58, 0.82, nBig) * 0.45);
        c = mixBytes(c, cDeep, (1 - groove) * 0.55);
        c = mixBytes(c, cMoss, mossM * 0.8);
        c = mixBytes(c, cMossHi, mossM * smoothstep(0.5, 0.8, nFine) * 0.6);
        c = mixBytes(c, cLichen, lich * 0.6);
        const grain = 0.82 + 0.36 * nFine;
        const o = (y * S + x) * 4;
        color[o] = c[0] * grain;
        color[o + 1] = c[1] * grain;
        color[o + 2] = c[2] * grain;
        color[o + 3] = 255;

        const h = ridgeA * 0.7 + groove * 0.35 + ridgeB * 0.2 + nFine * 0.12;
        H[y * S + x] = h;
        R[y * S + x] = 0.72 + 0.16 * ridgeB + mossM * 0.12 - groove * 0.08;
      }
    }

    const colCv = makeCanvas(S);
    colCv.getContext('2d').putImageData(new ImageData(color, S, S), 0, 0);
    const nrmCv = normalCanvas(H, S, 3.4, true);
    return {
      map: canvasTexture(colCv, { srgb: true }),
      normalMap: canvasTexture(nrmCv, { srgb: false }),
      roughnessMap: canvasTexture(grayCanvas(R, S), { srgb: false }),
    };
  });
}

// ═════════════════════════════════════════════════════════════════════════════
//  7. Foliage atlases (drawn with canvas 2D)
// ═════════════════════════════════════════════════════════════════════════════

export const LEAF_ATLAS = { cols: 4, rows: 4, count: 16 };

/** UV rect for an atlas cell (row-major from top-left in the canvas). */
export function leafCellUV(cell, inset = 0.006) {
  const { cols, rows } = LEAF_ATLAS;
  const c = cell % cols, r = Math.floor(cell / cols);
  return {
    u0: c / cols + inset,
    v0: 1 - (r + 1) / rows + inset,
    u1: (c + 1) / cols - inset,
    v1: 1 - r / rows - inset,
  };
}

function newRng(seed) {
  return rng(seed);
}
const lerpAngle = (a, b, t) => a + (b - a) * t;

/** Draw a single pointed leaf with highlight + midrib. Angle 0 points +X. */
function drawLeaf(ctx, x, y, len, wid, angle, fill, hi, shade, veinCol) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // base shape
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.22, -wid, len * 0.7, -wid * 0.92, len, 0);
  ctx.bezierCurveTo(len * 0.7, wid * 0.92, len * 0.22, wid, 0, 0);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  // shaded lower half
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.22, wid, len * 0.7, wid * 0.92, len, 0);
  ctx.bezierCurveTo(len * 0.62, wid * 0.3, len * 0.28, wid * 0.28, 0, 0);
  ctx.closePath();
  ctx.fillStyle = shade;
  ctx.globalAlpha = 0.55;
  ctx.fill();
  ctx.globalAlpha = 1;
  // lit upper half
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.22, -wid, len * 0.7, -wid * 0.92, len, 0);
  ctx.bezierCurveTo(len * 0.66, -wid * 0.36, len * 0.3, -wid * 0.32, 0, 0);
  ctx.closePath();
  ctx.fillStyle = hi;
  ctx.globalAlpha = 0.6;
  ctx.fill();
  ctx.globalAlpha = 1;
  // midrib
  ctx.strokeStyle = veinCol;
  ctx.lineWidth = Math.max(1, len * 0.032);
  ctx.beginPath();
  ctx.moveTo(len * 0.06, 0);
  ctx.quadraticCurveTo(len * 0.5, -wid * 0.05, len * 0.9, 0);
  ctx.stroke();
  // side veins
  ctx.lineWidth = Math.max(0.7, len * 0.016);
  ctx.globalAlpha = 0.5;
  for (let i = 1; i <= 3; i++) {
    const t = 0.16 + i * 0.18;
    ctx.beginPath();
    ctx.moveTo(len * t, 0);
    ctx.lineTo(len * (t + 0.16), -wid * 0.62);
    ctx.moveTo(len * t, 0);
    ctx.lineTo(len * (t + 0.16), wid * 0.62);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// Palettes: [fill, highlight, shade, vein]
const GOLD_PALETTE = [
  ['#bd8c34', '#d8b25c', '#8d6222', '#5c3d14'],
  ['#c69a3e', '#e0be6c', '#986d26', '#62441a'],
  ['#a97c2c', '#c9a44c', '#7d581d', '#513612'],
  ['#9c7228', '#bd9545', '#6f4e1b', '#46300f'],
  ['#cfaa4e', '#e8cd80', '#a47f31', '#6a4c1c'],
  ['#b88934', '#d6ac58', '#876021', '#5a3d15'],
];
const GREEN_PALETTE = [
  ['#43522a', '#63763e', '#2e3a1c', '#1e2713'],
  ['#4d5c2d', '#718646', '#364322', '#232e17'],
  ['#394724', '#566733', '#28331a', '#1a2210'],
  ['#576633', '#7c8f4b', '#3e4b25', '#2a341a'],
];
const CRIMSON_PALETTE = [
  ['#5e2c1d', '#84462a', '#3e1c12', '#28110b'],
  ['#6e3522', '#94502f', '#482116', '#2e140d'],
  ['#4f2619', '#703b26', '#341810', '#220e09'],
];
const TWIG_COLORS = ['#2e241c', '#3b2d22', '#241c16'];

function leafCluster(ctx, cellX, cellY, size, seed, palette, density = 1, sparse = false) {
  const r = newRng(seed);
  const cx = cellX + size * 0.5;
  const cy = cellY + size * 0.52;
  const R = size * 0.4;
  // ── twig skeleton: a curving main stem + side branches
  const twigs = [];
  const mainLen = R * (sparse ? 1.5 : 1.25);
  const mainA = -Math.PI / 2 + (r() - 0.5) * 0.35;
  const main = [{ x: cx - Math.cos(mainA) * mainLen * 0.28, y: cy + R * 0.78 }];
  const segs = 6;
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    main.push({
      x: cx + Math.cos(mainA) * mainLen * (t - 0.15) + Math.sin(t * 5.2 + seed) * R * 0.14,
      y: cy + R * 0.78 - Math.sin(t * Math.PI * 0.62) * mainLen * 0.9,
    });
  }
  twigs.push(main);
  const sideCount = sparse ? 3 : 3 + Math.floor(r() * 2);
  for (let s = 0; s < sideCount; s++) {
    const base = main[1 + Math.floor(r() * (segs - 1))];
    const dirA = (r() < 0.5 ? -1 : 1) * (0.55 + r() * 0.6);
    const len = R * (0.5 + r() * 0.5);
    const tw = [{ x: base.x, y: base.y }];
    for (let i = 1; i <= 3; i++) {
      const t = i / 3;
      tw.push({
        x: base.x + Math.cos(mainA + dirA) * len * t,
        y: base.y + Math.sin(mainA + dirA) * len * t - Math.sin(t * Math.PI) * R * 0.1,
      });
    }
    twigs.push(tw);
  }

  // ── draw twigs
  ctx.strokeStyle = TWIG_COLORS[Math.floor(r() * TWIG_COLORS.length)];
  ctx.lineCap = 'round';
  for (const tw of twigs) {
    ctx.lineWidth = Math.max(2, size * 0.016 * (0.7 + r() * 0.6));
    ctx.beginPath();
    ctx.moveTo(tw[0].x, tw[0].y);
    for (let i = 1; i < tw.length - 1; i++) {
      const mx = (tw[i].x + tw[i + 1].x) * 0.5, my = (tw[i].y + tw[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(tw[i].x, tw[i].y, mx, my);
    }
    const last = tw[tw.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }

  // ── leaves along twigs (back-to-front for depth)
  const leaves = [];
  const perTwig = sparse ? 2 : Math.round(5 * density);
  for (let ti = 0; ti < twigs.length; ti++) {
    const tw = twigs[ti];
    const count = ti === 0 ? perTwig + (sparse ? 1 : 3) : perTwig;
    for (let k = 0; k < count; k++) {
      const t = 0.2 + (k / Math.max(1, count - 1)) * 0.82 + (r() - 0.5) * 0.08;
      const idx = clamp(t * (tw.length - 1), 0, tw.length - 1.001);
      const i0 = Math.floor(idx), ft = idx - i0;
      const px = lerp(tw[i0].x, tw[i0 + 1].x, ft);
      const py = lerp(tw[i0].y, tw[i0 + 1].y, ft);
      const twAng = Math.atan2(tw[i0 + 1].y - tw[i0].y, tw[i0 + 1].x - tw[i0].x);
      const side = r() < 0.5 ? -1 : 1;
      const ang = twAng + side * (0.55 + r() * 0.75);
      const len = size * (0.115 + r() * 0.065) * (sparse ? 1.05 : 1);
      const wid = len * (0.36 + r() * 0.14);
      const pal = palette[Math.floor(r() * palette.length)];
      leaves.push({ px: px + (r() - 0.5) * size * 0.05, py: py + (r() - 0.5) * size * 0.05, len, wid, ang, pal, shade: r() });
    }
  }
  // a few free-floating leaves to fill the silhouette
  const extra = sparse ? 0 : 4;
  for (let k = 0; k < extra; k++) {
    const a = r() * Math.PI * 2, d = R * (0.25 + r() * 0.62);
    const ang = r() * Math.PI * 2;
    const len = size * (0.11 + r() * 0.055);
    leaves.push({
      px: cx + Math.cos(a) * d, py: cy + Math.sin(a) * d * 0.86,
      len, wid: len * (0.36 + r() * 0.14), ang,
      pal: palette[Math.floor(r() * palette.length)], shade: r(),
    });
  }
  // sort darker leaves first (depth), then draw
  leaves.sort((a, b) => a.shade - b.shade);
  for (const L of leaves) {
    const [fill, hi, shade, vein] = L.pal;
    drawLeaf(ctx, L.px, L.py, L.len, L.wid, L.ang, fill, hi, shade, vein);
  }
}

export function getLeafAtlas() {
  return cached('leafAtlas', () => {
    const S = 1024;
    const cv = makeCanvas(S);
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const cell = S / 4;
    // Cell layout: 0-5 gold, 6-8 green, 9-11 sparse gold, 12-13 crimson, 14-15 bare twigs
    for (let c = 0; c < 16; c++) {
      const x = (c % 4) * cell;
      const y = Math.floor(c / 4) * cell;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, cell, cell);
      ctx.clip();
      if (c <= 5) {
        leafCluster(ctx, x, y, cell, 1100 + c * 37, GOLD_PALETTE, 1.0 + (c % 2) * 0.18, false);
      } else if (c <= 8) {
        leafCluster(ctx, x, y, cell, 1300 + c * 41, GREEN_PALETTE, 0.95, false);
      } else if (c <= 11) {
        leafCluster(ctx, x, y, cell, 1500 + c * 43, GOLD_PALETTE, 0.8, true);
      } else if (c <= 13) {
        leafCluster(ctx, x, y, cell, 1700 + c * 47, CRIMSON_PALETTE, 0.85, true);
      } else {
        leafCluster(ctx, x, y, cell, 1900 + c * 53, GOLD_PALETTE, 0.5, true);
      }
      ctx.restore();
    }
    return canvasTexture(cv, { srgb: true, repeat: false, aniso: 4 });
  });
}

/** Ivy sprig atlas: 2x2 variants drawn pale so instance colours can tint them. */
export function getIvyTexture() {
  return cached('ivy', () => {
    const S = 512;
    const cv = makeCanvas(S);
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const cell = S / 2;

    const drawIvyLeaf = (x, y, len, wid, angle, tone, r) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      const fill = tone === 0 ? '#a2b087' : tone === 1 ? '#b3bf95' : '#93a37a';
      const hi = tone === 0 ? '#c3cfa6' : '#d0dab0';
      const shade = '#6c7a58';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-len * 0.08, -wid * 0.55, len * 0.16, -wid * 1.0, len * 0.42, -wid * 0.74);
      ctx.bezierCurveTo(len * 0.55, -wid * 0.9, len * 0.84, -wid * 0.55, len, 0);
      ctx.bezierCurveTo(len * 0.84, wid * 0.55, len * 0.55, wid * 0.9, len * 0.42, wid * 0.74);
      ctx.bezierCurveTo(len * 0.16, wid * 1.0, -len * 0.08, wid * 0.55, 0, 0);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      // lit half
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-len * 0.08, -wid * 0.55, len * 0.16, -wid * 1.0, len * 0.42, -wid * 0.74);
      ctx.bezierCurveTo(len * 0.55, -wid * 0.9, len * 0.84, -wid * 0.55, len, 0);
      ctx.bezierCurveTo(len * 0.6, -wid * 0.2, len * 0.2, -wid * 0.2, 0, 0);
      ctx.closePath();
      ctx.fillStyle = hi;
      ctx.globalAlpha = 0.72;
      ctx.fill();
      ctx.globalAlpha = 1;
      // shadow edge
      ctx.strokeStyle = shade;
      ctx.lineWidth = Math.max(1.5, len * 0.025);
      ctx.globalAlpha = 0.65;
      ctx.stroke();
      ctx.globalAlpha = 1;
      // veins
      ctx.strokeStyle = '#5d6a4b';
      ctx.lineWidth = Math.max(1.3, len * 0.024);
      ctx.beginPath();
      ctx.moveTo(len * 0.04, 0);
      ctx.lineTo(len * 0.88, 0);
      ctx.moveTo(len * 0.28, 0);
      ctx.lineTo(len * 0.44, -wid * 0.62);
      ctx.moveTo(len * 0.28, 0);
      ctx.lineTo(len * 0.44, wid * 0.62);
      ctx.stroke();
      ctx.restore();
    };

    for (let c = 0; c < 4; c++) {
      const ox = (c % 2) * cell, oy = Math.floor(c / 2) * cell;
      const r = newRng(3100 + c * 59);
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox + 2, oy + 2, cell - 4, cell - 4);
      ctx.clip();
      // curling stem
      ctx.strokeStyle = '#5a5638';
      ctx.lineCap = 'round';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ox + cell * 0.22, oy + cell * 0.86);
      ctx.bezierCurveTo(ox + cell * 0.34, oy + cell * 0.62, ox + cell * 0.5, oy + cell * 0.48, ox + cell * 0.74, oy + cell * 0.3);
      ctx.stroke();
      // leaves alternating along the stem
      const stems = [
        [0.34, 0.7, 0.36, -0.9, 0.42, 0.86, 1],
        [0.46, 0.56, 0.34, -0.35, 0.44, 0.82, 0],
        [0.56, 0.46, 0.32, 0.7, 0.42, 0.84, 1],
        [0.66, 0.36, 0.3, -0.3, 0.4, 0.8, 2],
        [0.38, 0.76, 0.3, 0.5, 0.38, 0.86, 2],
        [0.72, 0.26, 0.28, 1.15, 0.38, 0.8, 0],
      ];
      for (const s of stems) {
        const x = ox + cell * s[0] + (r() - 0.5) * 10;
        const y = oy + cell * s[1] + (r() - 0.5) * 10;
        drawIvyLeaf(x, y, cell * s[2], cell * s[2] * s[4] * 0.9, s[3] + (r() - 0.5) * 0.25, s[6], r);
      }
      ctx.restore();
    }
    return canvasTexture(cv, { srgb: true, repeat: false, aniso: 4 });
  });
}

export function getFernTexture() {
  return cached('fern', () => {
    const W = 256, Hh = 512;
    const cv = makeCanvas(W, Hh);
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, W, Hh);
    const r = newRng(3701);
    // central rachis
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      pts.push({ x: W * 0.5 + Math.sin(t * 2.4 + 0.4) * W * 0.07 * t, y: Hh * (0.985 - t * 0.94), t });
    }
    // pinnae: drawn from base to tip, lowest first (so tips overlap correctly)
    const pinnae = [];
    for (let i = 2; i <= 24; i++) {
      const t = i / 24;
      const base = pts[Math.min(20, Math.round(t * 20))];
      const len = W * 0.42 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)), 0.72) * (1 - t * 0.35);
      for (const side of [-1, 1]) {
        pinnae.push({ x: base.x, y: base.y, len, t, side, ang: side * (1.28 - t * 0.32) * -1 });
      }
    }
    for (const p of pinnae) {
      // each pinna = a small pointed leaflet with serrated/lobed edge
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.side > 0 ? -0.3 - (1 - p.t) * 0.42 : Math.PI + 0.3 + (1 - p.t) * 0.42);
      const L = p.len, wdt = L * 0.3;
      const grad = ctx.createLinearGradient(0, 0, L, 0);
      grad.addColorStop(0, '#3f5a2a');
      grad.addColorStop(0.55, '#587537');
      grad.addColorStop(1, '#7f9a4b');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const lobes = 7;
      for (let k = 1; k <= lobes; k++) {
        const tt = k / lobes;
        const ww = wdt * Math.sin(Math.PI * Math.min(1, tt * 1.12)) * (1 - tt * 0.25);
        ctx.quadraticCurveTo(L * (tt - 0.05), -ww * 1.15, L * tt, -ww * 0.62);
      }
      ctx.quadraticCurveTo(L * 1.06, 0, L, 0);
      for (let k = lobes; k >= 1; k--) {
        const tt = k / lobes;
        const ww = wdt * Math.sin(Math.PI * Math.min(1, tt * 1.12)) * (1 - tt * 0.25);
        ctx.quadraticCurveTo(L * (tt - 0.05), ww * 1.15, L * tt, ww * 0.62);
      }
      ctx.closePath();
      ctx.fill();
      // midrib
      ctx.strokeStyle = 'rgba(40,58,26,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(L * 0.94, 0);
      ctx.stroke();
      ctx.restore();
    }
    // rachis on top
    ctx.strokeStyle = '#4a6030';
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,170,95,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x - 1, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x - 1, p.y);
    ctx.stroke();
    return canvasTexture(cv, { srgb: true, repeat: false, aniso: 4 });
  });
}

export function getLilyPadTexture() {
  return cached('lilyPad', () => {
    const S = 256;
    const cv = makeCanvas(S);
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const cx = S / 2, cy = S / 2, R = S * 0.46;
    // pad with a wedge notch at the top-right
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R, -0.32, Math.PI * 2 - 0.52, false);
    ctx.closePath();
    const g = ctx.createRadialGradient(-R * 0.25, -R * 0.25, R * 0.08, 0, 0, R);
    g.addColorStop(0, '#8aa85e');
    g.addColorStop(0.55, '#6a8a48');
    g.addColorStop(1, '#4a6833');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#324a23';
    ctx.lineWidth = 4;
    ctx.stroke();
    // radial veins
    ctx.strokeStyle = 'rgba(196,214,144,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 13; i++) {
      const a = -0.32 + (i / 13) * Math.PI * 2 * 0.96;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * R * 0.14, Math.sin(a) * R * 0.14);
      ctx.lineTo(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86);
      ctx.stroke();
    }
    // brown blemish + glint
    ctx.fillStyle = 'rgba(88,66,36,0.4)';
    ctx.beginPath();
    ctx.ellipse(R * 0.34, R * 0.2, R * 0.2, R * 0.12, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return canvasTexture(cv, { srgb: true, repeat: false, aniso: 4 });
  });
}

export function getLilyFlowerTexture() {
  return cached('lilyFlower', () => {
    const S = 256;
    const cv = makeCanvas(S);
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const cx = S / 2, cy = S / 2;
    const r = newRng(4201);
    const petal = (angle, len, wid, col, ring) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.3, -wid, len * 0.82, -wid * 0.85, len, 0);
      ctx.bezierCurveTo(len * 0.82, wid * 0.85, len * 0.3, wid, 0, 0);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = ring ? 'rgba(120,90,80,0.45)' : 'rgba(255,240,225,0.5)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    };
    // outer petals
    for (let i = 0; i < 11; i++) {
      petal((i / 11) * Math.PI * 2 + (r() - 0.5) * 0.12, S * 0.44, S * 0.11, i % 2 ? '#e9c9bd' : '#f2d8cc', true);
    }
    // middle petals
    for (let i = 0; i < 9; i++) {
      petal((i / 9) * Math.PI * 2 + 0.3 + (r() - 0.5) * 0.15, S * 0.32, S * 0.085, i % 2 ? '#f6e3d8' : '#fbece2', false);
    }
    // inner petals
    for (let i = 0; i < 7; i++) {
      petal((i / 7) * Math.PI * 2 + 0.7, S * 0.21, S * 0.065, '#fff4ea', false);
    }
    // golden heart
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, S * 0.1);
    g.addColorStop(0, '#f6d36a');
    g.addColorStop(0.6, '#d99b35');
    g.addColorStop(1, '#8a5a1c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, S * 0.085, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2, d = r() * S * 0.075;
      ctx.fillStyle = '#ffe89a';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvasTexture(cv, { srgb: true, repeat: false, aniso: 4 });
  });
}

// ═════════════════════════════════════════════════════════════════════════════
//  8. Water support textures: tileable ripple-normal field + foam
// ═════════════════════════════════════════════════════════════════════════════

export function getWaterNormalTexture() {
  return cached('waterNormal', () => {
    const S = 512;
    const H = new Float32Array(S * S);
    const r = newRng(9001);
    // Tileable wave components (integer frequencies) — short-crested, varied directions.
    const waves = [];
    for (let i = 0; i < 16; i++) {
      const f = 2 + Math.floor(r() * 5);
      const a = r() * Math.PI * 2;
      const nx = Math.round(Math.cos(a) * f), ny = Math.round(Math.sin(a) * f);
      if (nx === 0 && ny === 0) continue;
      const ff = Math.hypot(nx, ny);
      waves.push({ nx, ny, amp: 0.24 / Math.pow(ff, 0.9), phase: r() * Math.PI * 2 });
    }
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        let h = 0;
        for (const w of waves) {
          h += w.amp * Math.sin(Math.PI * 2 * (w.nx * u + w.ny * v) + w.phase);
        }
        // organic cap ripples dominate over the directional swell
        h += 0.95 * (tileFbm(u * 5, v * 5, 5, 5, 3, 9101) - 0.5);
        h += 0.52 * (tileFbm(u * 12, v * 12, 12, 12, 3, 9133) - 0.5);
        h += 0.22 * (tileFbm(u * 26, v * 26, 26, 26, 2, 9161) - 0.5);
        H[y * S + x] = h;
      }
    }
    // gradient → normal field (tileable central difference)
    const data = new Uint8Array(S * S * 4);
    const at = (x, y) => H[((y + S) % S) * S + ((x + S) % S)];
    const NX = new Float32Array(S * S), NY = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const gx = (at(x + 1, y) - at(x - 1, y)) * 9.0;
        const gy = (at(x, y + 1) - at(x, y - 1)) * 9.0;
        NX[y * S + x] = -gx;
        NY[y * S + x] = -gy;
      }
    }
    for (let i = 0; i < S * S; i++) {
      let nx = NX[i], ny = NY[i];
      const l = Math.hypot(nx, ny);
      // soft-clip magnitude so the field stays ripply, not chaotic
      const m = 1 - Math.exp(-l / 0.62);
      if (l > 1e-6) { nx = (nx / l) * m; ny = (ny / l) * m; }
      data[i * 4] = (nx * 0.5 + 0.5) * 255;
      data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
      data[i * 4 + 2] = clamp(H[i] * 0.35 + 0.5, 0, 1) * 255;
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  });
}

export function getFoamTexture() {
  return cached('foam', () => {
    const S = 256;
    const data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const n1 = tileFbm(u * 5, v * 5, 5, 5, 4, 7001);
        const n2 = tileFbm(u * 13, v * 13, 13, 13, 3, 7033);
        const ridge = tileRidged(u * 7 + 1.2, v * 7 + 2.4, 7, 7, 3, 7063);
        const bubble = tileFbm(u * 32, v * 32, 32, 32, 2, 7091);
        const o = (y * S + x) * 4;
        data[o] = clamp(n1 * 0.65 + ridge * 0.35, 0, 1) * 255;       // R: blobby foam
        data[o + 1] = clamp(n2 * 0.55 + bubble * 0.45, 0, 1) * 255;  // G: fine fizz
        data[o + 2] = clamp(ridge * 0.8 + n2 * 0.2, 0, 1) * 255;     // B: streak
        data[o + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

/** Force all textures to build up-front (avoids first-frame hitches). */
export function warmNatureTextures() {
  getMudTextures();
  getStoneTextures();
  getBarkTextures();
  getLeafAtlas();
  getIvyTexture();
  getFernTexture();
  getLilyPadTexture();
  getLilyFlowerTexture();
  getWaterNormalTexture();
  getFoamTexture();
}

export function disposeNatureTextures() {
  for (const v of _cache.values()) {
    if (v && v.isTexture) v.dispose();
    else if (v && typeof v === 'object') {
      for (const k of Object.keys(v)) {
        const t = v[k];
        if (t && t.isTexture) t.dispose();
      }
    }
  }
  _cache.clear();
}
