// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — procedural stone / glass / metal materials + geometry toolkit
//  Everything here is generated at runtime from canvas + math. No external assets.
//  Owned by: architect.  Exports: getMaterials(), createStoneMaterial(),
//  createStainedGlassMaterial(), createBronzeMaterial(), mergeGeos(), GeoBatch,
//  makeup primitives (boxGeo, archFrameShape, loft, tubeAlong, latheGeo, ...).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { clamp, lerp, smoothstep, rng } from '../core/utils.js';

// ═══════════════════════════════════════════════════════════════════════════
//  1. Fast deterministic noise (tileable)
// ═══════════════════════════════════════════════════════════════════════════
function ihash(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, px, py, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  let x0 = ix, y0 = iy, x1 = ix + 1, y1 = iy + 1;
  if (px > 0) { x0 = ((x0 % px) + px) % px; x1 = ((x1 % px) + px) % px; }
  if (py > 0) { y0 = ((y0 % py) + py) % py; y1 = ((y1 % py) + py) % py; }
  const a = ihash(x0, y0, seed), b = ihash(x1, y0, seed);
  const c = ihash(x0, y1, seed), d = ihash(x1, y1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
/** Tileable fbm. u,v in [0,1); fx,fy = integer cycles per tile. */
function fbm(u, v, fx, fy, seed, oct = 3) {
  let sum = 0, amp = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * vnoise(u * fx, v * fy, fx, fy, seed + i * 131);
    n += amp; amp *= 0.5; fx *= 2; fy *= 2;
  }
  return sum / n;
}

// ═══════════════════════════════════════════════════════════════════════════
//  2. Canvas helpers
// ═══════════════════════════════════════════════════════════════════════════
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function texFromCanvas(canvas, { srgb = true, repeat = null, clampEdge = false } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (clampEdge) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
  else { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
const sstep = (a, b, x) => smoothstep(a, b, x);
const mix = (a, b, t) => a + (b - a) * t;

// ═══════════════════════════════════════════════════════════════════════════
//  3. Procedural stone textures  (albedo + normal + roughness)
// ═══════════════════════════════════════════════════════════════════════════
function stampCracks(H, C, mImg, N, cracks) {
  for (const cr of cracks) {
    const pts = cr.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], ay = pts[i][1], bx = pts[i + 1][0], by = pts[i + 1][1];
      const minx = Math.max(0, Math.floor(Math.min(ax, bx) - 4));
      const maxx = Math.min(N - 1, Math.ceil(Math.max(ax, bx) + 4));
      const miny = Math.max(0, Math.floor(Math.min(ay, by) - 4));
      const maxy = Math.min(N - 1, Math.ceil(Math.max(ay, by) + 4));
      const dx = bx - ax, dy = by - ay;
      const dd = dx * dx + dy * dy + 1e-6;
      for (let py = miny; py <= maxy; py++) {
        for (let px = minx; px <= maxx; px++) {
          const t = clamp(((px - ax) * dx + (py - ay) * dy) / dd, 0, 1);
          const d = Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
          const m = 1 - sstep(0.2, cr.w + 1.3, d);
          if (m <= 0.001) continue;
          const idx = py * N + px;
          if (m > C[idx]) C[idx] = m;
          H[idx] -= m * cr.depth;
          const o = idx * 4;
          const dk = 1 - m * 0.42;
          mImg.data[o] *= dk; mImg.data[o + 1] *= dk; mImg.data[o + 2] *= dk;
        }
      }
    }
  }
}

function genStoneSet(o = {}) {
  const N = o.size || 512;
  const seed = o.seed || 1;
  const base = o.base || [0.50, 0.47, 0.42];
  const mode = o.mode || 'ashlar'; // ashlar | monolith | flags | rubble
  const rows = o.rows || 6, cols = o.cols || 4;
  const joint = o.joint ?? 0.012;
  const blockDepth = o.blockDepth ?? 0.62;
  const mossAmt = o.moss ?? 0.3;
  const sootAmt = o.soot ?? 0.35;
  const streakAmt = o.streak ?? 0.35;
  const wetAmt = o.wet ?? 0.2;
  const lichenAmt = o.lichen ?? 0.15;
  const roughBase = o.rough ?? 0.82;
  const nStrength = o.normal ?? 3.2;

  const mapC = makeCanvas(N, N), nrmC = makeCanvas(N, N), rghC = makeCanvas(N, N);
  const mctx = mapC.getContext('2d'), nctx = nrmC.getContext('2d'), rctx = rghC.getContext('2d');
  const mImg = mctx.createImageData(N, N);
  const nImg = nctx.createImageData(N, N);
  const rImg = rctx.createImageData(N, N);
  const H = new Float32Array(N * N);
  const C = new Float32Array(N * N);
  const md = mImg.data;

  const isBlock = mode === 'ashlar' || mode === 'flags';
  const isFlag = mode === 'flags';
  const isRub = mode === 'rubble';
  const invN = 1 / N;

  for (let y = 0; y < N; y++) {
    const v = (y + 0.5) * invN;
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) * invN;
      const idx = y * N + x;

      // ---- cheap noise layers (tileable) ----
      const warp = vnoise(u * 4, v * 4, 4, 4, seed + 11) - 0.5;
      const nLow = fbm(u, v, 3, 3, seed + 1, 2);
      const nMid = fbm(u, v, 9, 9, seed + 2, 2);
      const nHi = vnoise(u * 32, v * 32, 32, 32, seed + 3);
      const nPit = vnoise(u * 64, v * 64, 64, 64, seed + 4);
      const streak = fbm(u, v, 16, 2, seed + 6, 2);
      const streak2 = vnoise(u * 34, v * 2, 34, 2, seed + 7);
      const uw = u + warp * 0.014;
      const vw = v + warp * 0.011;

      let h = 0.8;
      let jointMask = 0;
      let blockRand = 0.5;
      let edgeWear = 0;

      if (isBlock) {
        const rr = rows, cc = cols;
        let row = Math.floor(vw * rr);
        row = ((row % rr) + rr) % rr;
        let uu = uw * cc + (row & 1) * 0.5 + (isFlag ? 0.32 * (ihash(row, 7, seed) - 0.5) : 0.1 * (ihash(row, 3, seed) - 0.5));
        let col = Math.floor(uu);
        col = ((col % cc) + cc) % cc;
        const fu = uu - Math.floor(uu);
        const fv = vw * rr - Math.floor(vw * rr);
        const du = Math.min(fu, 1 - fu) / cc;
        const dv = Math.min(fv, 1 - fv) / rr;
        const bRand = ihash(col, row, seed + 31);
        const jw = joint * (0.6 + 0.8 * ihash(col, row, seed + 21));
        const chip = 0.55 * (nHi - 0.5) * jw + 0.8 * (nMid - 0.5) * jw;
        const ed = Math.min(du, dv) + chip;
        const bevel = jw * (isFlag ? 1.9 : 1.35);
        jointMask = 1 - sstep(0, bevel, ed);
        blockRand = bRand;
        edgeWear = 1 - sstep(0, jw * 3.4, ed);
        const face = 0.72 + 0.34 * bRand + 0.2 * (nLow - 0.5) + 0.12 * (nMid - 0.5) + 0.07 * (nHi - 0.5) + 0.05 * (nPit - 0.5);
        h = face * (1 - jointMask * blockDepth) - edgeWear * 0.1;
        if (isFlag) h += 0.1 * (1 - jointMask) + 0.08 * (nLow - 0.5);
      } else if (isRub) {
        const r1 = fbm(u, v, 5, 5, seed + 1, 3);
        const r2 = fbm(u, v, 13, 13, seed + 2, 2);
        const ridge = 1 - Math.abs(r2 * 2 - 1);
        h = 0.5 + 0.58 * r1 + 0.26 * ridge + 0.14 * (nHi - 0.5);
        edgeWear = 0.5;
      } else {
        // monolith: carved weathered limestone
        const strata = fbm(u, v, 2, 10, seed + 8, 2);
        h = 0.84 + 0.24 * (nLow - 0.5) + 0.18 * (nMid - 0.5) + 0.1 * (nHi - 0.5) + 0.12 * (strata - 0.5);
        h += 0.04 * Math.sin((u * 46 + v * 17 + 0.4 * nMid) * 6.2832);
        h += 0.024 * Math.sin((u * 23 - v * 9 + 0.3 * nLow) * 6.2832);
        const pit = sstep(0.64, 0.86, nPit) * sstep(0.3, 0.7, nHi);
        h -= pit * 0.22;
        edgeWear = sstep(0.55, 0.9, nLow);
      }
      // fine pitting / grain
      h -= (1 - sstep(0.7, 0.88, nPit)) * 0.085;
      h += 0.075 * (nHi - 0.5) + 0.05 * (nPit - 0.5);
      H[idx] = h;

      // ---- masks ----
      const mossPatch = nLow * 0.55 + nMid * 0.45;
      let mossMask = sstep(0.47, 0.72, mossPatch + jointMask * 0.34 + (isRub ? 0.14 : 0.0)) * mossAmt;
      if (mode === 'monolith') mossMask = sstep(0.55, 0.78, mossPatch + nMid * 0.1) * mossAmt;
      mossMask = clamp(mossMask, 0, 1);
      const sootMask = clamp(sstep(0.44, 0.82, nLow * 0.5 + streak * 0.45 + nMid * 0.25) * sootAmt + jointMask * 0.34 * sootAmt + edgeWear * 0.12, 0, 1);
      const streakMask = clamp(sstep(0.54, 0.84, streak * 0.72 + streak2 * 0.46) * streakAmt, 0, 1);
      const wetMask = clamp(sstep(0.48, 0.78, nLow * 0.6 + nMid * 0.55 + (isFlag ? jointMask * 0.4 : 0)) * wetAmt, 0, 1);
      const lichenMask = clamp(sstep(0.7, 0.86, nPit * 0.6 + nMid * 0.45) * lichenAmt, 0, 1);

      // ---- albedo ----
      let r = base[0], g = base[1], b = base[2];
      const blockVal = isBlock ? 0.68 + 0.64 * blockRand : 1.0;
      const bw = isBlock ? (ihash(Math.floor(uw * cols), Math.floor(vw * rows), seed + 77) - 0.5) * 0.16 : 0;
      const mott = 0.72 + 0.56 * nMid;
      let lum = blockVal * mott * (0.68 + 0.64 * nLow) * (0.78 + 0.44 * nHi) * (0.88 + 0.24 * nPit);
      r *= lum * (1 + bw + (nLow - 0.5) * 0.24);
      g *= lum * (1 + bw * 0.55 + (nLow - 0.5) * 0.14);
      b *= lum * (1 - bw * 0.5 - (nLow - 0.5) * 0.14);
      // mortar / crevice darkening
      const jk = 1 - jointMask * (isFlag ? 0.74 : 0.68);
      r *= jk; g *= jk; b *= jk;
      // soot / grime
      const sk = 1 - sootMask * 0.72;
      r *= sk; g *= sk * 0.97; b *= sk * 0.92;
      // damp runnels
      const wk = 1 - streakMask * 0.62;
      r *= wk; g *= wk * 0.99; b *= wk * 1.0;
      // wet puddles
      const pk = 1 - wetMask * 0.5;
      r *= pk; g *= pk * 1.03; b *= pk * 1.06;
      // moss
      const mr = 0.12 + 0.09 * nHi, mg = 0.19 + 0.11 * nHi, mb = 0.06 + 0.04 * nHi;
      r = lerp(r, mr, mossMask * 0.9); g = lerp(g, mg, mossMask * 0.9); b = lerp(b, mb, mossMask * 0.9);
      // lichen
      r = lerp(r, 0.46, lichenMask * 0.55); g = lerp(g, 0.48, lichenMask * 0.55); b = lerp(b, 0.37, lichenMask * 0.55);

      const o4 = idx * 4;
      md[o4] = clamp(r, 0, 1) * 255; md[o4 + 1] = clamp(g, 0, 1) * 255; md[o4 + 2] = clamp(b, 0, 1) * 255; md[o4 + 3] = 255;

      // ---- roughness ----
      let rough = roughBase + (nHi - 0.5) * 0.18 + (nMid - 0.5) * 0.1;
      rough = lerp(rough, 0.95, mossMask * 0.72);
      rough = lerp(rough, roughBase + 0.1, sootMask * 0.5);
      rough -= streakMask * 0.38;
      rough -= wetMask * 0.46;
      rough -= jointMask * (isFlag ? 0.22 : 0.06);
      rough -= lichenMask * 0.12;
      rough = clamp(rough, 0.16, 0.99);
      const rg = rough * 255;
      rImg.data[o4] = rg; rImg.data[o4 + 1] = rg; rImg.data[o4 + 2] = rg; rImg.data[o4 + 3] = 255;
    }
  }

  // ---- cracks ----
  const rnd = rng(seed * 9173 + 13);
  const cracks = [];
  const nCracks = o.cracks ?? 3;
  for (let c = 0; c < nCracks; c++) {
    let px = N * (0.12 + 0.76 * rnd());
    let py = N * (0.12 + 0.76 * rnd());
    let ang = -Math.PI * 0.5 + (rnd() - 0.5) * 2.4;
    const steps = Math.floor((N * (0.14 + 0.26 * rnd())) / 2);
    const pts = [];
    for (let s = 0; s < steps; s++) {
      pts.push([px, py]);
      ang += (rnd() - 0.5) * 0.64;
      px += Math.cos(ang) * 2; py += Math.sin(ang) * 2;
      if (px < N * 0.04 || px > N * 0.96 || py < N * 0.04 || py > N * 0.96) break;
    }
    if (pts.length > 3) cracks.push({ pts, w: 0.45 + rnd() * 0.65, depth: 0.16 + 0.24 * rnd() });
  }
  mctx.putImageData(mImg, 0, 0);
  stampCracks(H, C, mImg, N, cracks);
  mctx.putImageData(mImg, 0, 0);

  // ---- normals ----
  const ds = N >= 768 ? 3 : 2;
  const nd = nImg.data;
  for (let y = 0; y < N; y++) {
    const ym = ((y - ds + N) % N) * N, yp = ((y + ds) % N) * N, yc = y * N;
    for (let x = 0; x < N; x++) {
      const xm = (x - ds + N) % N, xp = (x + ds) % N;
      const nx = (H[yc + xm] - H[yc + xp]) * nStrength;
      const ny = (H[yp + x] - H[ym + x]) * nStrength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o4 = (yc + x) * 4;
      nd[o4] = (nx * inv * 0.5 + 0.5) * 255;
      nd[o4 + 1] = (ny * inv * 0.5 + 0.5) * 255;
      nd[o4 + 2] = (inv * 0.5 + 0.5) * 255;
      nd[o4 + 3] = 255;
    }
  }
  nctx.putImageData(nImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  const tile = o.tile || 3.8;
  const rp = [1 / tile, 1 / tile];
  return {
    map: texFromCanvas(mapC, { srgb: true, repeat: rp }),
    normalMap: texFromCanvas(nrmC, { srgb: false, repeat: rp }),
    roughnessMap: texFromCanvas(rghC, { srgb: false, repeat: rp }),
    tile,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  4. Stained glass textures (rose, lancets, apse)
// ═══════════════════════════════════════════════════════════════════════════
const GLASS = {
  ruby: ['#a0141c', '#4a060c', '#e2362c'],
  crimson: ['#bd2a1c', '#640d0e', '#ee5c34'],
  gold: ['#e0a83c', '#8f5210', '#ffe08a'],
  amber: ['#dc8c26', '#7e3d0a', '#ffc878'],
  cobalt: ['#243a9e', '#0b0f3c', '#5570e6'],
  deepBlue: ['#142468', '#070b26', '#3650b0'],
  teal: ['#0f6e7a', '#062c38', '#42b4b2'],
  emerald: ['#176e3c', '#072a18', '#4fb866'],
  violet: ['#4e2a88', '#1f0e40', '#9060d8'],
  rose: ['#a83a5c', '#54142a', '#e07a94'],
  bone: ['#ccb88c', '#86683f', '#ffedc4'],
};
const LEAD = '#0a0b10';

function glassFill(ctx, x, y, w, h, pal, vertical = false) {
  const g = vertical ? ctx.createLinearGradient(x, y, x, y + h) : ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, pal[0]); g.addColorStop(0.55, pal[2] || pal[0]); g.addColorStop(1, pal[1]);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}
function leadStroke(ctx, lw = 5) {
  ctx.strokeStyle = LEAD; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
}
function polar(cx, cy, R, r, a) {
  return [cx + Math.cos(a) * R * r, cy + Math.sin(a) * R * r];
}
function glassMottle(ctx, w, h, seed = 1, strength = 1) {
  const rnd = rng(seed * 1337 + 5);
  const tmp = makeCanvas(w, h), tc = tmp.getContext('2d');
  tc.drawImage(ctx.canvas, 0, 0);
  // soft light/dark blotches
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 110; i++) {
    const x = rnd() * w, y = rnd() * h, r = (0.02 + rnd() * 0.13) * Math.max(w, h);
    const dark = rnd() < 0.55;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    if (dark) { g.addColorStop(0, `rgba(4,5,12,${0.16 * strength})`); g.addColorStop(1, 'rgba(4,5,12,0)'); }
    else { g.addColorStop(0, `rgba(255,232,190,${0.13 * strength})`); g.addColorStop(1, 'rgba(255,232,190,0)'); }
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // vertical streaky variation
  for (let i = 0; i < 22; i++) {
    const x = rnd() * w, ww = (0.015 + rnd() * 0.06) * w;
    const g = ctx.createLinearGradient(x, 0, x + ww, 0);
    g.addColorStop(0, 'rgba(255,240,210,0)');
    g.addColorStop(0.5, `rgba(255,240,210,${0.05 * strength})`);
    g.addColorStop(1, 'rgba(255,240,210,0)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, ww, h);
  }
  ctx.restore();
}

/** Small robe figure for glass lights. Coordinates relative to cx, base y. */
function drawGlassFigure(ctx, cx, cy, h, opts = {}) {
  const robe = opts.robe || GLASS.crimson, mantle = opts.mantle || GLASS.cobalt, halo = opts.halo || GLASS.gold;
  const headR = h * 0.085;
  // halo
  ctx.beginPath(); ctx.arc(cx, cy - h * 0.30, h * 0.16, 0, 6.2832);
  glassFill(ctx, cx - h * 0.16, cy - h * 0.46, h * 0.32, h * 0.32, halo);
  ctx.fill(); leadStroke(ctx, h * 0.018);
  // robe body
  ctx.beginPath();
  ctx.moveTo(cx - h * 0.08, cy - h * 0.26);
  ctx.quadraticCurveTo(cx - h * 0.20, cy - h * 0.05, cx - h * 0.24, cy + h * 0.42);
  ctx.lineTo(cx + h * 0.24, cy + h * 0.42);
  ctx.quadraticCurveTo(cx + h * 0.20, cy - h * 0.05, cx + h * 0.08, cy - h * 0.26);
  ctx.closePath();
  glassFill(ctx, cx - h * 0.24, cy - h * 0.26, h * 0.48, h * 0.7, robe, true);
  ctx.fill(); leadStroke(ctx, h * 0.022);
  // folds
  ctx.beginPath();
  for (let i = -2; i <= 2; i++) {
    ctx.moveTo(cx + i * h * 0.055, cy - h * 0.16);
    ctx.quadraticCurveTo(cx + i * h * 0.075, cy + h * 0.14, cx + i * h * 0.095, cy + h * 0.40);
  }
  leadStroke(ctx, h * 0.014);
  // mantle over shoulders
  ctx.beginPath();
  ctx.moveTo(cx - h * 0.16, cy - h * 0.22);
  ctx.quadraticCurveTo(cx - h * 0.22, cy - h * 0.02, cx - h * 0.15, cy + h * 0.12);
  ctx.lineTo(cx - h * 0.05, cy + h * 0.05);
  ctx.lineTo(cx, cy - h * 0.14);
  ctx.lineTo(cx + h * 0.05, cy + h * 0.05);
  ctx.lineTo(cx + h * 0.15, cy + h * 0.12);
  ctx.quadraticCurveTo(cx + h * 0.22, cy - h * 0.02, cx + h * 0.16, cy - h * 0.22);
  ctx.closePath();
  glassFill(ctx, cx - h * 0.2, cy - h * 0.22, h * 0.4, h * 0.36, mantle);
  ctx.fill(); leadStroke(ctx, h * 0.02);
  // head
  ctx.beginPath(); ctx.arc(cx, cy - h * 0.30, headR, 0, 6.2832);
  glassFill(ctx, cx - headR, cy - h * 0.30 - headR, headR * 2, headR * 2, GLASS.bone);
  ctx.fill(); leadStroke(ctx, h * 0.018);
  // hair / veil
  ctx.beginPath();
  ctx.arc(cx, cy - h * 0.315, headR * 1.18, Math.PI * 1.05, Math.PI * 1.95);
  ctx.strokeStyle = LEAD; ctx.lineWidth = h * 0.045; ctx.stroke();
  // hands at chest
  ctx.beginPath(); ctx.arc(cx, cy - h * 0.08, h * 0.045, 0, 6.2832);
  glassFill(ctx, cx - h * 0.045, cy - h * 0.125, h * 0.09, h * 0.09, GLASS.bone);
  ctx.fill(); leadStroke(ctx, h * 0.016);
  // feet / hem band
  ctx.fillStyle = 'rgba(12,10,8,0.55)';
  ctx.fillRect(cx - h * 0.25, cy + h * 0.40, h * 0.5, h * 0.035);
}

function drawQuarries(ctx, x, y, w, h, palA, palB, cell = 26) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const cols = Math.ceil(w / cell) + 2, rows = Math.ceil(h / cell) + 2;
  for (let j = -1; j < rows; j++) {
    for (let i = -1; i < cols; i++) {
      const cx = x + i * cell + (j & 1 ? cell * 0.5 : 0), cy = y + j * cell * 0.82;
      const pal = ((i + j) & 1) ? palA : palB;
      ctx.beginPath();
      ctx.moveTo(cx, cy - cell * 0.55); ctx.lineTo(cx + cell * 0.55, cy); ctx.lineTo(cx, cy + cell * 0.55); ctx.lineTo(cx - cell * 0.55, cy); ctx.closePath();
      const g = ctx.createLinearGradient(cx - cell * 0.5, cy - cell * 0.5, cx + cell * 0.5, cy + cell * 0.5);
      g.addColorStop(0, pal[0]); g.addColorStop(0.5, pal[2] || pal[0]); g.addColorStop(1, pal[1]);
      ctx.fillStyle = g; ctx.fill();
      leadStroke(ctx, 3.2);
      if (((i * 3 + j * 5) & 3) === 0) {
        ctx.beginPath(); ctx.arc(cx, cy, cell * 0.12, 0, 6.2832);
        ctx.fillStyle = GLASS.gold[0]; ctx.fill(); leadStroke(ctx, 2);
      }
    }
  }
  ctx.restore();
}

function genLancetGlass(o = {}) {
  const W = o.w || 512, Hh = o.h || 1024;
  const c = makeCanvas(W, Hh), ctx = c.getContext('2d');
  const scheme = o.scheme || 'passion';
  const apse = !!o.apse;
  const broken = !!o.broken;
  ctx.fillStyle = LEAD; ctx.fillRect(0, 0, W, Hh);

  const border = apse ? 24 : 20;
  // background glow fields
  const bg = ctx.createLinearGradient(0, 0, 0, Hh);
  if (apse) { bg.addColorStop(0, '#232a6a'); bg.addColorStop(0.4, '#3a1c4a'); bg.addColorStop(1, '#1a1638'); }
  else if (scheme === 'watcher') { bg.addColorStop(0, '#113a58'); bg.addColorStop(0.5, '#122a52'); bg.addColorStop(1, '#0d2138'); }
  else { bg.addColorStop(0, '#1a2358'); bg.addColorStop(0.5, '#221a48'); bg.addColorStop(1, '#151738'); }
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, Hh);

  if (apse) {
    // ── grand apse window: veiled queen with eclipse halo ────────────────
    const cxm = W / 2;
    // outer border light strips
    for (let y = border + 16; y < Hh - border - 24; y += 64) {
      const pal = [GLASS.crimson, GLASS.gold, GLASS.teal, GLASS.gold][Math.floor(y / 64) % 4];
      ctx.beginPath(); ctx.rect(border + 8, y, 26, 48); glassFill(ctx, border + 8, y, 26, 48, pal, true); ctx.fill(); leadStroke(ctx, 5);
      ctx.beginPath(); ctx.rect(W - border - 34, y, 26, 48); glassFill(ctx, W - border - 34, y, 26, 48, pal, true); ctx.fill(); leadStroke(ctx, 5);
    }
    // pointed arch field
    ctx.beginPath();
    ctx.moveTo(border + 46, Hh - border - 20);
    ctx.lineTo(border + 46, 260);
    ctx.quadraticCurveTo(border + 46, 90, cxm, 42);
    ctx.quadraticCurveTo(W - border - 46, 90, W - border - 46, 260);
    ctx.lineTo(W - border - 46, Hh - border - 20);
    ctx.closePath();
    glassFill(ctx, border + 46, 40, W - 2 * border - 92, Hh - 90, GLASS.deepBlue, true);
    ctx.fill(); leadStroke(ctx, 10);
    ctx.save(); ctx.clip();

    // upper eclipse medallion
    const my = 200, mr = 96;
    ctx.beginPath(); ctx.arc(cxm, my, mr, 0, 6.2832); glassFill(ctx, cxm - mr, my - mr, mr * 2, mr * 2, GLASS.gold); ctx.fill(); leadStroke(ctx, 8);
    ctx.beginPath(); ctx.arc(cxm, my, mr * 0.68, 0, 6.2832); glassFill(ctx, cxm - mr, my - mr, mr, mr, GLASS.gold, true); ctx.fill(); leadStroke(ctx, 5);
    ctx.beginPath(); ctx.arc(cxm, my, mr * 0.44, 0, 6.2832); ctx.fillStyle = '#150e0b'; ctx.fill(); leadStroke(ctx, 5);
    ctx.beginPath(); ctx.arc(cxm + 8, my - 6, mr * 0.4, 0, 6.2832); ctx.fillStyle = '#f6c463'; ctx.fill();
    ctx.beginPath(); ctx.arc(cxm + 4, my - 3, mr * 0.34, 0, 6.2832); ctx.fillStyle = '#1a0f0a'; ctx.fill();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.2832;
      ctx.beginPath(); ctx.moveTo(cxm + Math.cos(a) * mr * 0.72, my + Math.sin(a) * mr * 0.72);
      ctx.lineTo(cxm + Math.cos(a) * mr * 0.94, my + Math.sin(a) * mr * 0.94); leadStroke(ctx, 5);
    }

    // flanking angel / mourner figures
    drawGlassFigure(ctx, cxm - 112, 620, 300, { robe: GLASS.cobalt, mantle: GLASS.violet, halo: GLASS.gold });
    drawGlassFigure(ctx, cxm + 112, 620, 300, { robe: GLASS.emerald, mantle: GLASS.cobalt, halo: GLASS.gold });
    // central veiled queen
    // halo
    ctx.beginPath(); ctx.arc(cxm, 420, 92, 0, 6.2832); glassFill(ctx, cxm - 92, 328, 184, 184, GLASS.gold); ctx.fill(); leadStroke(ctx, 8);
    ctx.beginPath(); ctx.arc(cxm, 420, 70, 0, 6.2832); glassFill(ctx, cxm - 70, 350, 140, 140, GLASS.amber); ctx.fill(); leadStroke(ctx, 4);
    // veil / mantle body
    ctx.beginPath();
    ctx.moveTo(cxm - 42, 470);
    ctx.bezierCurveTo(cxm - 120, 500, cxm - 150, 640, cxm - 178, 860);
    ctx.lineTo(cxm + 178, 860);
    ctx.bezierCurveTo(cxm + 150, 640, cxm + 120, 500, cxm + 42, 470);
    ctx.closePath(); glassFill(ctx, cxm - 178, 470, 356, 390, GLASS.crimson, true); ctx.fill(); leadStroke(ctx, 10);
    // inner robe
    ctx.beginPath();
    ctx.moveTo(cxm - 26, 492); ctx.bezierCurveTo(cxm - 70, 540, cxm - 88, 680, cxm - 104, 850);
    ctx.lineTo(cxm + 104, 850); ctx.bezierCurveTo(cxm + 88, 680, cxm + 70, 540, cxm + 26, 492);
    ctx.closePath(); glassFill(ctx, cxm - 104, 492, 208, 360, GLASS.gold, true); ctx.fill(); leadStroke(ctx, 7);
    // fold lines
    ctx.beginPath();
    for (let i = -3; i <= 3; i++) {
      ctx.moveTo(cxm + i * 20, 560);
      ctx.bezierCurveTo(cxm + i * 26, 660, cxm + i * 34, 760, cxm + i * 42, 855);
    }
    leadStroke(ctx, 4.5);
    // veil over head
    ctx.beginPath();
    ctx.moveTo(cxm - 62, 470);
    ctx.bezierCurveTo(cxm - 86, 380, cxm - 58, 318, cxm, 316);
    ctx.bezierCurveTo(cxm + 58, 318, cxm + 86, 380, cxm + 62, 470);
    ctx.bezierCurveTo(cxm + 40, 440, cxm + 34, 400, cxm, 398);
    ctx.bezierCurveTo(cxm - 34, 400, cxm - 40, 440, cxm - 62, 470);
    ctx.closePath(); glassFill(ctx, cxm - 86, 316, 172, 160, GLASS.deepBlue, true); ctx.fill(); leadStroke(ctx, 7);
    // face
    ctx.beginPath(); ctx.ellipse(cxm, 442, 27, 36, 0, 0, 6.2832); glassFill(ctx, cxm - 27, 406, 54, 72, GLASS.bone); ctx.fill(); leadStroke(ctx, 5);
    // crown
    ctx.beginPath();
    ctx.moveTo(cxm - 46, 392); ctx.lineTo(cxm - 54, 352); ctx.lineTo(cxm - 28, 368); ctx.lineTo(cxm - 20, 336);
    ctx.lineTo(cxm, 360); ctx.lineTo(cxm + 20, 336); ctx.lineTo(cxm + 28, 368); ctx.lineTo(cxm + 54, 352); ctx.lineTo(cxm + 46, 392);
    ctx.closePath(); glassFill(ctx, cxm - 54, 336, 108, 60, GLASS.gold); ctx.fill(); leadStroke(ctx, 5);
    // hands cradling a small lantern / flame
    ctx.beginPath(); ctx.arc(cxm, 596, 34, 0, 6.2832); glassFill(ctx, cxm - 34, 562, 68, 68, GLASS.gold); ctx.fill(); leadStroke(ctx, 6);
    ctx.beginPath(); ctx.arc(cxm, 596, 18, 0, 6.2832); ctx.fillStyle = '#fff2c0'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(cxm - 32, 610, 20, 13, 0.4, 0, 6.2832); glassFill(ctx, cxm - 52, 597, 40, 26, GLASS.bone); ctx.fill(); leadStroke(ctx, 4);
    ctx.beginPath(); ctx.ellipse(cxm + 32, 610, 20, 13, -0.4, 0, 6.2832); glassFill(ctx, cxm + 12, 597, 40, 26, GLASS.bone); ctx.fill(); leadStroke(ctx, 4);

    // lower arcade of quarries
    drawQuarries(ctx, border + 46, 880, W - 2 * border - 92, Hh - border - 900, GLASS.cobalt, GLASS.deepBlue, 30);
    ctx.restore();
  } else {
    // ── two-light lancet window ───────────────────────────────────────────
    const margin = border + 6;
    const gap = 16;
    const lw = (W - margin * 2 - gap) / 2;
    const lx = [margin, margin + lw + gap];
    const topY = 96, botY = Hh - border - 16;
    const isWatcher = scheme === 'watcher';
    const schemes = isWatcher
      ? [
          { robe: GLASS.emerald, mantle: GLASS.cobalt, halo: GLASS.gold, bg: GLASS.teal },
          { robe: GLASS.amber, mantle: GLASS.violet, halo: GLASS.gold, bg: GLASS.cobalt },
        ]
      : [
          { robe: GLASS.crimson, mantle: GLASS.cobalt, halo: GLASS.gold, bg: GLASS.ruby },
          { robe: GLASS.cobalt, mantle: GLASS.crimson, halo: GLASS.gold, bg: GLASS.cobalt },
        ];

    // pointed top medallion spanning both lights
    ctx.beginPath();
    ctx.moveTo(W * 0.26, 156); ctx.quadraticCurveTo(W * 0.3, 48, W * 0.5, 34);
    ctx.quadraticCurveTo(W * 0.7, 48, W * 0.74, 156); ctx.closePath();
    glassFill(ctx, W * 0.24, 30, W * 0.52, 130, isWatcher ? GLASS.teal : GLASS.crimson, true);
    ctx.fill(); leadStroke(ctx, 8);
    // trefoil in top
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i - 1) * 1.25;
      const tx = W * 0.5 + Math.cos(a) * 40, ty = 112 + Math.sin(a) * 40;
      ctx.beginPath(); ctx.arc(tx, ty, 32, 0, 6.2832);
      glassFill(ctx, tx - 32, ty - 32, 64, 64, i === 1 ? GLASS.gold : GLASS.amber); ctx.fill(); leadStroke(ctx, 6);
    }
    ctx.beginPath(); ctx.arc(W * 0.5, 118, 12, 0, 6.2832); ctx.fillStyle = GLASS.gold[2]; ctx.fill(); leadStroke(ctx, 4);

    for (let li = 0; li < 2; li++) {
      const x0 = lx[li], x1 = x0 + lw, cxm = (x0 + x1) / 2;
      const sch = schemes[li];
      // light body with pointed head
      ctx.beginPath();
      ctx.moveTo(x0, botY); ctx.lineTo(x0, 272);
      ctx.quadraticCurveTo(x0, 190, cxm, 156);
      ctx.quadraticCurveTo(x1, 190, x1, 272);
      ctx.lineTo(x1, botY); ctx.closePath();
      glassFill(ctx, x0, 156, lw, botY - 156, sch.bg, true); ctx.fill(); leadStroke(ctx, 9);
      ctx.save(); ctx.clip();
      // background pane split
      glassFill(ctx, x0, 156, lw, 150, sch.bg, true); ctx.fill();
      // head medallion
      ctx.beginPath(); ctx.arc(cxm, 246, lw * 0.33, 0, 6.2832);
      glassFill(ctx, cxm - lw * 0.33, 246 - lw * 0.33, lw * 0.66, lw * 0.66, GLASS.gold); ctx.fill(); leadStroke(ctx, 6);
      ctx.beginPath(); ctx.arc(cxm, 246, lw * 0.2, 0, 6.2832); glassFill(ctx, cxm - 40, 206, 80, 80, li ? GLASS.violet : GLASS.ruby); ctx.fill(); leadStroke(ctx, 5);
      // saint figure
      drawGlassFigure(ctx, cxm, 500, 340, { robe: sch.robe, mantle: sch.mantle, halo: sch.halo });
      // canopy / niche above figure
      ctx.beginPath(); ctx.moveTo(x0, 330); ctx.lineTo(x0, 300); ctx.quadraticCurveTo(cxm, 250, x1, 300); ctx.lineTo(x1, 330); ctx.closePath();
      glassFill(ctx, x0, 290, lw, 40, GLASS.gold); ctx.fill(); leadStroke(ctx, 6);
      // lower quarries
      drawQuarries(ctx, x0, 690, lw, 210, li ? GLASS.cobalt : GLASS.teal, GLASS.deepBlue, 28);
      // bottom band
      for (let k = 0; k < 4; k++) {
        const bx = x0 + 4 + k * (lw - 8) / 4, bw = (lw - 8) / 4 - 4;
        ctx.beginPath(); ctx.rect(bx, 916, bw, 56);
        glassFill(ctx, bx, 916, bw, 56, [GLASS.ruby, GLASS.gold, GLASS.teal, GLASS.gold][k], true); ctx.fill(); leadStroke(ctx, 5);
      }
      ctx.restore();
    }
    // center mullion ornaments / small quatrefoils
    for (let k = 0; k < 5; k++) {
      const qy = 340 + k * 132;
      ctx.beginPath(); ctx.arc(W * 0.5, qy, 16, 0, 6.2832); glassFill(ctx, W * 0.46, qy - 20, 40, 40, GLASS.gold); ctx.fill(); leadStroke(ctx, 4);
    }
    // side border strips
    for (let y = 190; y < Hh - border - 40; y += 82) {
      ctx.beginPath(); ctx.rect(5, y, border - 2, 58); glassFill(ctx, 5, y, border - 2, 58, [GLASS.gold, GLASS.crimson, GLASS.teal][Math.floor(y / 82) % 3], true); ctx.fill(); leadStroke(ctx, 4);
      ctx.beginPath(); ctx.rect(W - border - 3, y, border - 2, 58); glassFill(ctx, W - border - 3, y, border - 2, 58, [GLASS.gold, GLASS.crimson, GLASS.teal][Math.floor(y / 82) % 3], true); ctx.fill(); leadStroke(ctx, 4);
    }
  }

  // glass texture overlays
  glassMottle(ctx, W, Hh, o.seed || 3, 1);
  // soft overall light bloom overlay (brightness variation)
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  const vg = ctx.createRadialGradient(W * 0.5, Hh * 0.42, 10, W * 0.5, Hh * 0.42, Math.max(W, Hh) * 0.65);
  vg.addColorStop(0, 'rgba(255,238,205,0.10)'); vg.addColorStop(0.6, 'rgba(255,230,190,0.02)'); vg.addColorStop(1, 'rgba(6,8,18,0.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, Hh);
  ctx.restore();

  if (broken) {
    // shattered panes & missing chunks (alpha cut)
    const rnd = rng((o.seed || 3) * 919 + 7);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const chunks = apse ? 3 : 5;
    for (let i = 0; i < chunks; i++) {
      const cx = W * (0.16 + rnd() * 0.68), cy = Hh * (0.16 + rnd() * 0.7);
      const rr = W * (0.08 + rnd() * 0.2);
      ctx.beginPath();
      const n = 6 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 6.2832 + rnd() * 0.5;
        const rad = rr * (0.45 + rnd() * 0.9);
        const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad * 1.35;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // large missing bottom-right corner crudely torn
    ctx.save(); ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.moveTo(W, Hh - 170); ctx.lineTo(W - 90, Hh - 120); ctx.lineTo(W - 40, Hh - 40); ctx.lineTo(W, Hh); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  if (o.tall) {
    const tall = makeCanvas(W, 1536);
    const tctx = tall.getContext('2d');
    tctx.drawImage(c, 0, 0, W, Hh, 0, 0, W, 1536);
    return tall;
  }
  return c;
}

function genRoseGlass(N = 1024) {
  const c = makeCanvas(N, N), ctx = c.getContext('2d');
  const cx = N / 2, cy = N / 2, R = N * 0.494;
  ctx.fillStyle = LEAD; ctx.fillRect(0, 0, N, N);

  // deep jewel background
  const g0 = ctx.createRadialGradient(cx, cy, R * 0.12, cx, cy, R);
  g0.addColorStop(0, '#2a478e'); g0.addColorStop(0.55, '#1a2f66'); g0.addColorStop(1, '#0e183c');
  ctx.fillStyle = g0; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.fill();

  // outer ring of 24 jewel cells
  const outer = 24;
  for (let i = 0; i < outer; i++) {
    const a0 = i * 6.2832 / outer, a1 = (i + 1) * 6.2832 / outer, am = (a0 + a1) / 2;
    const r0 = R * 0.865, r1 = R * 0.985;
    ctx.beginPath(); ctx.arc(cx, cy, r1, a0, a1); ctx.arc(cx, cy, r0, a1, a0, true); ctx.closePath();
    const pal = [GLASS.gold, GLASS.ruby, GLASS.cobalt, GLASS.amber, GLASS.crimson, GLASS.deepBlue, GLASS.emerald, GLASS.cobalt][i % 8];
    const gr = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
    gr.addColorStop(0, pal[1]); gr.addColorStop(0.5, pal[0]); gr.addColorStop(1, pal[2] || pal[0]);
    ctx.fillStyle = gr; ctx.fill(); leadStroke(ctx, 6);
    const rm = (r0 + r1) / 2;
    const rx = cx + Math.cos(am) * rm, ry = cy + Math.sin(am) * rm;
    ctx.beginPath(); ctx.arc(rx, ry, R * 0.048, 0, 6.2832);
    glassFill(ctx, rx - R * 0.05, ry - R * 0.05, R * 0.1, R * 0.1, GLASS.gold); ctx.fill(); leadStroke(ctx, 4);
    ctx.beginPath(); ctx.arc(rx, ry, R * 0.018, 0, 6.2832); ctx.fillStyle = '#fff3c8'; ctx.fill();
  }

  // 12 spandrel stars between petals
  for (let i = 0; i < 12; i++) {
    const am = (i + 0.5) * 6.2832 / 12 - Math.PI / 2;
    const sx = cx + Math.cos(am) * R * 0.64, sy = cy + Math.sin(am) * R * 0.64;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(am);
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.07); ctx.quadraticCurveTo(R * 0.015, -R * 0.015, R * 0.055, 0);
    ctx.quadraticCurveTo(R * 0.015, R * 0.015, 0, R * 0.07); ctx.quadraticCurveTo(-R * 0.015, R * 0.015, -R * 0.055, 0);
    ctx.quadraticCurveTo(-R * 0.015, -R * 0.015, 0, -R * 0.07); ctx.closePath();
    glassFill(ctx, -R * 0.07, -R * 0.07, R * 0.14, R * 0.14, GLASS.gold); ctx.fill(); leadStroke(ctx, 4);
    ctx.restore();
  }

  // 12 main petals
  const petals = 12;
  const petalPals = [
    [GLASS.crimson, GLASS.gold], [GLASS.gold, GLASS.ruby], [GLASS.cobalt, GLASS.amber], [GLASS.ruby, GLASS.gold],
    [GLASS.amber, GLASS.crimson], [GLASS.deepBlue, GLASS.gold], [GLASS.crimson, GLASS.amber], [GLASS.gold, GLASS.crimson],
    [GLASS.emerald, GLASS.gold], [GLASS.cobalt, GLASS.crimson], [GLASS.ruby, GLASS.amber], [GLASS.amber, GLASS.cobalt],
  ];
  for (let i = 0; i < petals; i++) {
    const ac = i * 6.2832 / petals - Math.PI / 2;
    const pt = (r, da) => polar(cx, cy, R, r, ac + da);
    const pts = [
      pt(0.295, -0.145), pt(0.40, -0.235), pt(0.58, -0.245), pt(0.74, -0.165), pt(0.855, 0),
      pt(0.74, 0.165), pt(0.58, 0.245), pt(0.40, 0.235), pt(0.295, 0.145),
    ];
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.quadraticCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1]);
      ctx.quadraticCurveTo(pts[3][0], pts[3][1], pts[4][0], pts[4][1]);
      ctx.quadraticCurveTo(pts[5][0], pts[5][1], pts[6][0], pts[6][1]);
      ctx.quadraticCurveTo(pts[7][0], pts[7][1], pts[8][0], pts[8][1]);
      ctx.closePath();
    };
    const pal = petalPals[i];
    path();
    const gx = cx + Math.cos(ac) * R * 0.3, gy = cy + Math.sin(ac) * R * 0.3;
    const gx2 = cx + Math.cos(ac) * R * 0.85, gy2 = cy + Math.sin(ac) * R * 0.85;
    const pg = ctx.createLinearGradient(gx, gy, gx2, gy2);
    pg.addColorStop(0, pal[0][1]); pg.addColorStop(0.45, pal[0][0]); pg.addColorStop(1, pal[1][0]);
    ctx.fillStyle = pg; ctx.fill();
    // inner border
    ctx.save(); ctx.clip();
    ctx.lineWidth = R * 0.035; ctx.strokeStyle = pal[1][2] || pal[1][0]; ctx.globalAlpha = 0.55;
    path(); ctx.stroke(); ctx.globalAlpha = 1;
    // motif inside
    const mx = cx + Math.cos(ac) * R * 0.56, my = cy + Math.sin(ac) * R * 0.56;
    if (i % 2 === 0) {
      // little saint / angel in gold & crimson
      ctx.save(); ctx.translate(mx, my); ctx.rotate(ac + Math.PI / 2);
      const hh = R * 0.3;
      drawGlassFigure(ctx, 0, 0, hh, { robe: pal[1], mantle: pal[0], halo: GLASS.gold });
      ctx.restore();
    } else {
      // quatrefoil rosette
      ctx.save(); ctx.translate(mx, my); ctx.rotate(ac);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4;
        ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.05, Math.sin(a) * R * 0.05, R * 0.052, 0, 6.2832);
        glassFill(ctx, -R * 0.1, -R * 0.1, R * 0.2, R * 0.2, k % 2 ? GLASS.gold : pal[1]); ctx.fill(); leadStroke(ctx, 4);
      }
      ctx.beginPath(); ctx.arc(0, 0, R * 0.03, 0, 6.2832); glassFill(ctx, -R * 0.03, -R * 0.03, R * 0.06, R * 0.06, GLASS.amber); ctx.fill(); leadStroke(ctx, 3);
      ctx.restore();
    }
    ctx.restore();
    path(); leadStroke(ctx, 9);
  }

  // inner ring: 12 small roundels
  for (let i = 0; i < 12; i++) {
    const a = i * 6.2832 / 12 - Math.PI / 2;
    const rx = cx + Math.cos(a) * R * 0.245, ry = cy + Math.sin(a) * R * 0.245;
    ctx.beginPath(); ctx.arc(rx, ry, R * 0.052, 0, 6.2832);
    glassFill(ctx, rx - R * 0.052, ry - R * 0.052, R * 0.104, R * 0.104, i % 2 ? GLASS.gold : GLASS.ruby); ctx.fill(); leadStroke(ctx, 5);
    ctx.beginPath(); ctx.arc(rx, ry, R * 0.02, 0, 6.2832); ctx.fillStyle = '#fff0c0'; ctx.fill();
  }
  // hub: the eclipse
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.19, 0, 6.2832); glassFill(ctx, cx - R * 0.19, cy - R * 0.19, R * 0.38, R * 0.38, GLASS.gold); ctx.fill(); leadStroke(ctx, 8);
  for (let i = 0; i < 24; i++) {
    const a = i * 6.2832 / 24;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.13, cy + Math.sin(a) * R * 0.13);
    ctx.lineTo(cx + Math.cos(a) * R * 0.175, cy + Math.sin(a) * R * 0.175); leadStroke(ctx, 5);
  }
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.135, 0, 6.2832); ctx.fillStyle = '#1c120c'; ctx.fill(); leadStroke(ctx, 7);
  // corona crescent
  ctx.beginPath(); ctx.arc(cx + R * 0.022, cy - R * 0.018, R * 0.105, 0, 6.2832); glassFill(ctx, cx - R * 0.12, cy - R * 0.12, R * 0.24, R * 0.24, GLASS.gold); ctx.fill(); leadStroke(ctx, 4);
  ctx.beginPath(); ctx.arc(cx + R * 0.008, cy - R * 0.006, R * 0.086, 0, 6.2832); ctx.fillStyle = '#1a110d'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.028, 0, 6.2832); ctx.fillStyle = '#fff4cc'; ctx.fill();

  // structural iron rings / lead
  for (const rr of [0.19, 0.30, 0.865, 0.988]) {
    ctx.beginPath(); ctx.arc(cx, cy, R * rr, 0, 6.2832); ctx.strokeStyle = LEAD; ctx.lineWidth = rr > 0.8 ? 12 : 8; ctx.stroke();
  }

  glassMottle(ctx, N, N, 11, 1.15);
  // radial light bloom
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  const vg = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R);
  vg.addColorStop(0, 'rgba(255,240,200,0.13)'); vg.addColorStop(0.35, 'rgba(255,232,190,0.04)'); vg.addColorStop(0.8, 'rgba(255,225,180,0.0)'); vg.addColorStop(1, 'rgba(6,8,18,0.46)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, N, N);
  ctx.restore();

  // a few dark broken panes and torn holes
  const rnd = rng(4177);
  ctx.save(); ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 4; i++) {
    const a = rnd() * 6.2832, rr = R * (0.34 + rnd() * 0.5);
    const hx = cx + Math.cos(a) * rr, hy = cy + Math.sin(a) * rr;
    ctx.beginPath();
    const n = 5 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const aa = (k / n) * 6.2832 + rnd() * 0.6, rad = R * (0.025 + rnd() * 0.06);
      const px = hx + Math.cos(aa) * rad, py = hy + Math.sin(aa) * rad;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // dark soot patches (chipped/charred)
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 9; i++) {
    const a = rnd() * 6.2832, rr = R * (0.3 + rnd() * 0.55);
    const hx = cx + Math.cos(a) * rr, hy = cy + Math.sin(a) * rr;
    const rad = R * (0.05 + rnd() * 0.09);
    const gr = ctx.createRadialGradient(hx, hy, 0, hx, hy, rad);
    gr.addColorStop(0, 'rgba(8,7,6,0.72)'); gr.addColorStop(1, 'rgba(8,7,6,0)');
    ctx.fillStyle = gr; ctx.fillRect(hx - rad, hy - rad, rad * 2, rad * 2);
  }
  ctx.restore();
  return c;
}

// ═══════════════════════════════════════════════════════════════════════════
//  5. Metals, wood, cloth textures
// ═══════════════════════════════════════════════════════════════════════════
function genMetalSet(o = {}) {
  const N = o.size || 512;
  const seed = o.seed || 5;
  const base = o.base || [0.52, 0.36, 0.16];
  const patinaColor = o.patina || [0.20, 0.42, 0.34];
  const patinaAmt = o.patinaAmt ?? 0.35;
  const rustColor = o.rust || [0.36, 0.16, 0.08];
  const rustAmt = o.rustAmt ?? 0.0;
  const roughBase = o.rough ?? 0.42;
  const metalBase = o.metal ?? 1.0;
  const hammer = o.hammer ?? 0.35;
  const scratches = o.scratches ?? 0.5;

  const mapC = makeCanvas(N, N), nrmC = makeCanvas(N, N), rghC = makeCanvas(N, N), metC = makeCanvas(N, N);
  const mctx = mapC.getContext('2d'), nctx = nrmC.getContext('2d'), rctx = rghC.getContext('2d'), mtctx = metC.getContext('2d');
  const mImg = mctx.createImageData(N, N), nImg = nctx.createImageData(N, N), rImg = rctx.createImageData(N, N), mtImg = mtctx.createImageData(N, N);
  const H = new Float32Array(N * N);
  const md = mImg.data;

  // scratches: precompute a few line fields cheaply
  const rnd = rng(seed * 733 + 3);
  const lines = [];
  for (let i = 0; i < 26 * scratches; i++) {
    lines.push({ x: rnd() * N, y: rnd() * N, a: rnd() * 6.2832, len: 20 + rnd() * 160, s: rnd() });
  }
  for (let y = 0; y < N; y++) {
    const v = (y + 0.5) / N;
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N;
      const n1 = fbm(u, v, 3, 3, seed + 1, 3);
      const n2 = fbm(u, v, 8, 8, seed + 2, 3);
      const n3 = fbm(u, v, 24, 24, seed + 3, 2);
      const n4 = fbm(u, v, 52, 52, seed + 4, 2);
      const patch = fbm(u, v, 5, 5, seed + 21, 3);
      const patch2 = fbm(u, v, 11, 11, seed + 22, 2);
      // hammered / cast surface
      let h = 0.72 + hammer * (0.26 * n2 + 0.1 * n3) + 0.08 * n4;
      if (o.wood) {
        // wood grain along v
        h = 0.7 + 0.18 * fbm(u, v, 14, 2, seed + 5, 3) + 0.12 * n3;
      }
      H[y * N + x] = h;

      const pMask = clamp(sstep(0.50, 0.76, patch * 0.75 + patch2 * 0.35) * patinaAmt, 0, 1);
      const rMask = rustAmt > 0 ? clamp(sstep(0.56, 0.82, fbm(u, v, 6, 6, seed + 31, 3)) * rustAmt * 1.6, 0, 1) : 0;

      let r = base[0] * (0.74 + 0.52 * n2), g = base[1] * (0.74 + 0.52 * n2), b = base[2] * (0.74 + 0.52 * n2);
      // bright worn edges
      const polish = sstep(0.62, 0.85, n1) * 0.28;
      r += polish * 0.5; g += polish * 0.42; b += polish * 0.3;
      // dark tarnish
      const dark = 1 - sstep(0.4, 0.75, n2) * 0.35;
      r *= dark; g *= dark; b *= dark;
      // patina
      r = lerp(r, patinaColor[0] * (0.7 + 0.6 * n3), pMask);
      g = lerp(g, patinaColor[1] * (0.7 + 0.6 * n3), pMask);
      b = lerp(b, patinaColor[2] * (0.7 + 0.6 * n3), pMask);
      // rust
      r = lerp(r, rustColor[0] * (0.7 + 0.6 * n3), rMask);
      g = lerp(g, rustColor[1] * (0.7 + 0.6 * n3), rMask);
      b = lerp(b, rustColor[2] * (0.7 + 0.6 * n3), rMask);

      const o4 = (y * N + x) * 4;
      md[o4] = clamp(r, 0, 1) * 255; md[o4 + 1] = clamp(g, 0, 1) * 255; md[o4 + 2] = clamp(b, 0, 1) * 255; md[o4 + 3] = 255;

      let rough = roughBase + (n3 - 0.5) * 0.24 + (n4 - 0.5) * 0.12 - polish * 0.28;
      rough = lerp(rough, 0.86, pMask * 0.8);
      rough = lerp(rough, 0.92, rMask * 0.9);
      rough = clamp(rough, 0.12, 0.98);
      const rg = rough * 255;
      rImg.data[o4] = rg; rImg.data[o4 + 1] = rg; rImg.data[o4 + 2] = rg; rImg.data[o4 + 3] = 255;

      let met = metalBase * (1 - pMask * 0.82) * (1 - rMask * 0.92);
      if (o.wood) met = 0;
      const mg = clamp(met, 0, 1) * 255;
      mtImg.data[o4] = mg; mtImg.data[o4 + 1] = mg; mtImg.data[o4 + 2] = mg; mtImg.data[o4 + 3] = 255;
    }
  }
  // scratches stamped into H & albedo
  for (const ln of lines) {
    const steps = Math.ceil(ln.len);
    for (let s = 0; s < steps; s++) {
      const px = Math.round(ln.x + Math.cos(ln.a) * s), py = Math.round(ln.y + Math.sin(ln.a) * s);
      if (px < 1 || py < 1 || px >= N - 1 || py >= N - 1) continue;
      const idx = py * N + px;
      H[idx] -= 0.075 * (1 - s / steps) * (0.4 + ln.s);
      const o4 = idx * 4;
      const br = 1 + 0.3 * ln.s;
      md[o4] = clamp(md[o4] / 255 * br, 0, 1) * 255; md[o4 + 1] = clamp(md[o4 + 1] / 255 * br, 0, 1) * 255; md[o4 + 2] = clamp(md[o4 + 2] / 255 * br, 0, 1) * 255;
      rImg.data[o4] = clamp(rImg.data[o4] / 255 - 0.15, 0.1, 1) * 255;
    }
  }
  mctx.putImageData(mImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);
  mtctx.putImageData(mtImg, 0, 0);

  // normals
  const strength = o.normal ?? 3.2;
  const ds = 2, nd = nImg.data;
  for (let y = 0; y < N; y++) {
    const ym = ((y - ds + N) % N) * N, yp = ((y + ds) % N) * N, yc = y * N;
    for (let x = 0; x < N; x++) {
      const xm = (x - ds + N) % N, xp = (x + ds) % N;
      const nx = (H[yc + xm] - H[yc + xp]) * strength;
      const ny = (H[yp + x] - H[ym + x]) * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o4 = (yc + x) * 4;
      nd[o4] = (nx * inv * 0.5 + 0.5) * 255; nd[o4 + 1] = (ny * inv * 0.5 + 0.5) * 255; nd[o4 + 2] = (inv * 0.5 + 0.5) * 255; nd[o4 + 3] = 255;
    }
  }
  nctx.putImageData(nImg, 0, 0);

  const tile = o.tile || 1.6;
  const rp = [1 / tile, 1 / tile];
  return {
    map: texFromCanvas(mapC, { srgb: true, repeat: rp }),
    normalMap: texFromCanvas(nrmC, { srgb: false, repeat: rp }),
    roughnessMap: texFromCanvas(rghC, { srgb: false, repeat: rp }),
    metalnessMap: texFromCanvas(metC, { srgb: false, repeat: rp }),
    tile,
  };
}

function genWoodSet() {
  const N = 512;
  const seed = 91;
  const mapC = makeCanvas(N, N), nrmC = makeCanvas(N, N), rghC = makeCanvas(N, N);
  const mctx = mapC.getContext('2d'), nctx = nrmC.getContext('2d'), rctx = rghC.getContext('2d');
  const mImg = mctx.createImageData(N, N), nImg = nctx.createImageData(N, N), rImg = rctx.createImageData(N, N);
  const H = new Float32Array(N * N);
  const md = mImg.data;
  const planks = 5;
  for (let y = 0; y < N; y++) {
    const v = (y + 0.5) / N;
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N;
      const pu = u * planks;
      const pi = Math.floor(pu) % planks;
      const fu = pu - Math.floor(pu);
      const edge = Math.min(fu, 1 - fu) / planks;
      const jointM = 1 - sstep(0.002, 0.011, edge);
      const grain = fbm(u + pi * 0.37, v, 22, 2, seed + pi * 7, 3);
      const grain2 = fbm(u, v, 42, 5, seed + 31 + pi * 3, 2);
      const knot = sstep(0.7, 0.9, fbm(u, v, 6, 3, seed + 47 + pi, 2));
      let h = 0.72 + 0.3 * grain + 0.14 * grain2 - jointM * 0.55 - knot * 0.14;
      h += 0.04 * Math.sin(v * 70 + pi * 2);
      H[y * N + x] = h;
      const tone = 0.72 + 0.5 * ihash(pi, 3, seed);
      let r = 0.25 * tone * (0.62 + 0.85 * grain), g = 0.15 * tone * (0.6 + 0.85 * grain), b = 0.085 * tone * (0.52 + 0.8 * grain);
      const dk = 1 - jointM * 0.82;
      r *= dk; g *= dk; b *= dk;
      // soot / damp
      const soot = sstep(0.45, 0.8, fbm(u, v, 5, 5, seed + 61, 2));
      r *= 1 - soot * 0.4; g *= 1 - soot * 0.4; b *= 1 - soot * 0.4;
      const o = (y * N + x) * 4;
      md[o] = clamp(r, 0, 1) * 255; md[o + 1] = clamp(g, 0, 1) * 255; md[o + 2] = clamp(b, 0, 1) * 255; md[o + 3] = 255;
      const rough = clamp(0.74 + (grain - 0.5) * 0.28 + jointM * 0.18 - knot * 0.1, 0.35, 0.98);
      const rg = rough * 255;
      rImg.data[o] = rg; rImg.data[o + 1] = rg; rImg.data[o + 2] = rg; rImg.data[o + 3] = 255;
    }
  }
  mctx.putImageData(mImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);
  const ds = 2, nd = nImg.data, strength = 4.2;
  for (let y = 0; y < N; y++) {
    const ym = ((y - ds + N) % N) * N, yp = ((y + ds) % N) * N, yc = y * N;
    for (let x = 0; x < N; x++) {
      const xm = (x - ds + N) % N, xp = (x + ds) % N;
      const nx = (H[yc + xm] - H[yc + xp]) * strength;
      const ny = (H[yp + x] - H[ym + x]) * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o = (yc + x) * 4;
      nd[o] = (nx * inv * 0.5 + 0.5) * 255; nd[o + 1] = (ny * inv * 0.5 + 0.5) * 255; nd[o + 2] = (inv * 0.5 + 0.5) * 255; nd[o + 3] = 255;
    }
  }
  nctx.putImageData(nImg, 0, 0);
  const rp = [1 / 2.2, 1 / 2.2];
  return {
    map: texFromCanvas(mapC, { srgb: true, repeat: rp }),
    normalMap: texFromCanvas(nrmC, { srgb: false, repeat: rp }),
    roughnessMap: texFromCanvas(rghC, { srgb: false, repeat: rp }),
  };
}

/** Deep crimson banner with gilded eclipse sigil, tattered hem (alpha cut). */
function genBannerTexture() {
  const W = 512, Hh = 1024;
  const c = makeCanvas(W, Hh), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, Hh);
  // cloth body
  const g = ctx.createLinearGradient(0, 0, 0, Hh);
  g.addColorStop(0, '#3a0a10'); g.addColorStop(0.12, '#6b1219'); g.addColorStop(0.55, '#561018'); g.addColorStop(0.85, '#3c0a10'); g.addColorStop(1, '#210508');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hh);
  // weave texture
  const rnd = rng(771);
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 1200; i++) {
    ctx.strokeStyle = `rgba(${rnd() < 0.5 ? '255,200,170' : '10,2,4'},${0.025 + rnd() * 0.045})`;
    ctx.lineWidth = 1;
    const y = rnd() * Hh;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + (rnd() - 0.5) * 3); ctx.stroke();
  }
  // vertical fold shading
  for (let i = 0; i < 7; i++) {
    const x = (i + 0.5) * W / 7 + (rnd() - 0.5) * 20;
    const fg = ctx.createLinearGradient(x - 34, 0, x + 34, 0);
    fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(0.45, 'rgba(0,0,0,0.30)'); fg.addColorStop(0.55, 'rgba(255,140,110,0.10)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fg; ctx.fillRect(x - 34, 0, 68, Hh);
  }
  // gold borders
  const gold = '#c69a4a', goldHi = '#f0cf86', goldDk = '#7a5a24';
  for (const bx of [20, W - 42]) {
    const bg = ctx.createLinearGradient(bx, 0, bx + 22, 0);
    bg.addColorStop(0, goldDk); bg.addColorStop(0.45, goldHi); bg.addColorStop(0.7, gold); bg.addColorStop(1, goldDk);
    ctx.fillStyle = bg; ctx.fillRect(bx, 0, 22, Hh);
    for (let y = 34; y < Hh - 60; y += 44) {
      ctx.beginPath(); ctx.moveTo(bx + 11, y); ctx.lineTo(bx + 20, y + 11); ctx.lineTo(bx + 11, y + 22); ctx.lineTo(bx + 2, y + 11); ctx.closePath();
      ctx.fillStyle = '#3a0a10'; ctx.fill();
    }
  }
  // top sleeve
  const sg = ctx.createLinearGradient(0, 0, 0, 56);
  sg.addColorStop(0, '#1a0c06'); sg.addColorStop(0.5, '#3a2412'); sg.addColorStop(1, '#120905');
  ctx.fillStyle = sg; ctx.fillRect(0, 0, W, 56);
  ctx.fillStyle = gold; ctx.fillRect(0, 52, W, 8);
  ctx.fillRect(0, 18, W, 4);
  // hanging rings
  for (let i = 0; i < 5; i++) {
    ctx.beginPath(); ctx.arc(60 + i * 98, 18, 13, 0, 6.2832); ctx.strokeStyle = '#8f7440'; ctx.lineWidth = 6; ctx.stroke();
  }
  // central sigil: eclipse crown
  const cx = W / 2, cy = 384;
  ctx.save();
  ctx.translate(cx, cy);
  // outer rays
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 6.2832;
    ctx.beginPath();
    const r0 = 112, r1 = i % 2 ? 142 : 170;
    ctx.moveTo(Math.cos(a - 0.035) * r0, Math.sin(a - 0.035) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a + 0.035) * r0, Math.sin(a + 0.035) * r0);
    ctx.closePath();
    const gg = ctx.createLinearGradient(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1);
    gg.addColorStop(0, gold); gg.addColorStop(1, goldHi);
    ctx.fillStyle = gg; ctx.fill();
  }
  // ring
  ctx.beginPath(); ctx.arc(0, 0, 112, 0, 6.2832); ctx.strokeStyle = gold; ctx.lineWidth = 18; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 112, 0, 6.2832); ctx.strokeStyle = goldHi; ctx.lineWidth = 5; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 98, 0, 6.2832); ctx.strokeStyle = goldDk; ctx.lineWidth = 5; ctx.stroke();
  // eclipse: dark disc + gold corona crescent
  ctx.beginPath(); ctx.arc(0, 0, 86, 0, 6.2832); ctx.fillStyle = '#1a0906'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, 86, 0, 6.2832); ctx.strokeStyle = goldHi; ctx.lineWidth = 6; ctx.stroke();
  ctx.beginPath(); ctx.arc(10, -8, 58, -2.2, 1.2); ctx.strokeStyle = '#f6d88e'; ctx.lineWidth = 13; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(14, -12, 50, 0, 6.2832); ctx.fillStyle = '#120604'; ctx.fill();
  // crown above
  ctx.save(); ctx.translate(0, -178);
  ctx.beginPath();
  ctx.moveTo(-62, 26); ctx.lineTo(-74, -28); ctx.lineTo(-40, -4); ctx.lineTo(-30, -48); ctx.lineTo(0, -14);
  ctx.lineTo(30, -48); ctx.lineTo(40, -4); ctx.lineTo(74, -28); ctx.lineTo(62, 26); ctx.closePath();
  const cg = ctx.createLinearGradient(0, -50, 0, 30); cg.addColorStop(0, goldHi); cg.addColorStop(0.5, gold); cg.addColorStop(1, goldDk);
  ctx.fillStyle = cg; ctx.fill();
  ctx.fillStyle = '#7a1420';
  for (const [px, py] of [[-48, 10], [-16, 4], [16, 4], [48, 10]]) { ctx.beginPath(); ctx.arc(px, py, 7, 0, 6.2832); ctx.fill(); }
  ctx.restore();
  // sword beneath
  ctx.beginPath();
  ctx.moveTo(-10, 148); ctx.lineTo(-4, 168); ctx.lineTo(-4, 356); ctx.lineTo(0, 388); ctx.lineTo(4, 356); ctx.lineTo(4, 168); ctx.lineTo(10, 148); ctx.closePath();
  const sg2 = ctx.createLinearGradient(-12, 0, 12, 0); sg2.addColorStop(0, goldDk); sg2.addColorStop(0.5, goldHi); sg2.addColorStop(1, goldDk);
  ctx.fillStyle = sg2; ctx.fill();
  ctx.restore();
  // lower text-like gothic band (abstract runes)
  ctx.save(); ctx.globalAlpha = 0.8;
  for (let i = 0; i < 11; i++) {
    const x = 74 + i * 33, y = 820;
    ctx.strokeStyle = gold; ctx.lineWidth = 4; ctx.beginPath();
    ctx.moveTo(x, y + 18); ctx.lineTo(x, y - 16); ctx.lineTo(x + 12, y - 16); ctx.moveTo(x, y); ctx.lineTo(x + 9, y); ctx.stroke();
  }
  ctx.restore();
  // stains & wear
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W, y = rnd() * Hh, r = 20 + rnd() * 90;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(12,8,6,${0.12 + rnd() * 0.2})`); gr.addColorStop(1, 'rgba(12,8,6,0)');
    ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
  // tattered hem and side rips (alpha cut)
  ctx.save(); ctx.globalCompositeOperation = 'destination-out';
  // bottom ragged strips
  ctx.beginPath();
  ctx.moveTo(0, Hh);
  let x = 0;
  while (x < W) {
    const w = 14 + rnd() * 34;
    const up = 24 + rnd() * 82;
    ctx.lineTo(x + w * 0.1, Hh - up * 0.4);
    ctx.lineTo(x + w * 0.55, Hh - up);
    ctx.lineTo(x + w * 0.9, Hh - up * 0.35);
    x += w;
  }
  ctx.lineTo(W, Hh); ctx.closePath(); ctx.fill();
  // holes
  for (let i = 0; i < 5; i++) {
    const hx = 60 + rnd() * (W - 120), hy = 520 + rnd() * 420, hr = 8 + rnd() * 20;
    ctx.beginPath();
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * 6.2832, rr = hr * (0.5 + rnd());
      const px = hx + Math.cos(a) * rr, py = hy + Math.sin(a) * rr * 1.6;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  }
  // edge tears
  for (let i = 0; i < 4; i++) {
    const ty = 120 + rnd() * 760, side = i % 2 ? W : 0, dir = side ? -1 : 1;
    ctx.beginPath(); ctx.moveTo(side, ty - 14); ctx.lineTo(side + dir * (10 + rnd() * 22), ty + rnd() * 20); ctx.lineTo(side, ty + 14); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  return c;
}

function genCarpetTexture() {
  const W = 512, Hh = 512;
  const c = makeCanvas(W, Hh), ctx = c.getContext('2d');
  const rnd = rng(909);
  // field
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#2c070b'); g.addColorStop(0.12, '#561017'); g.addColorStop(0.5, '#6a151d'); g.addColorStop(0.88, '#561017'); g.addColorStop(1, '#2c070b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hh);
  // weave
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 900; i++) {
    ctx.strokeStyle = `rgba(${rnd() < 0.5 ? '255,190,150' : '8,2,3'},${0.02 + rnd() * 0.035})`;
    ctx.lineWidth = 1;
    const y = rnd() * Hh;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + (rnd() - 0.5) * 4); ctx.stroke();
  }
  ctx.restore();
  // gold border bands
  const gold = '#b98f45', goldHi = '#e6c47b';
  for (const bx of [42, W - 72]) {
    ctx.fillStyle = '#2a1a0c'; ctx.fillRect(bx, 0, 30, Hh);
    ctx.fillStyle = gold; ctx.fillRect(bx + 6, 0, 4, Hh); ctx.fillRect(bx + 20, 0, 4, Hh);
    for (let y = 12; y < Hh; y += 64) {
      ctx.beginPath(); ctx.moveTo(bx + 15, y); ctx.lineTo(bx + 24, y + 14); ctx.lineTo(bx + 15, y + 28); ctx.lineTo(bx + 6, y + 14); ctx.closePath();
      ctx.fillStyle = goldHi; ctx.fill();
    }
  }
  // central repeating medallions
  for (let k = 0; k < 2; k++) {
    const cx = W / 2, cy = 128 + k * 256;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * 6.2832;
      ctx.save(); ctx.translate(cx + Math.cos(a) * 82, cy + Math.sin(a) * 82); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(14, 0); ctx.lineTo(0, 26); ctx.lineTo(-14, 0); ctx.closePath();
      ctx.fillStyle = i % 2 ? gold : '#8a2530'; ctx.fill();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(cx, cy, 54, 0, 6.2832); ctx.fillStyle = '#2a1a0c'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, 54, 0, 6.2832); ctx.strokeStyle = goldHi; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + 6, cy - 4, 34, -2.2, 1.2); ctx.strokeStyle = goldHi; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 32, 0, 6.2832); ctx.fillStyle = '#160c08'; ctx.fill();
  }
  // wear, damp stains
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 30; i++) {
    const x = rnd() * W, y = rnd() * Hh, r = 16 + rnd() * 80;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(10,6,4,${0.14 + rnd() * 0.24})`); gr.addColorStop(1, 'rgba(10,6,4,0)');
    ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
  // tattered edges & holes (alpha cut)
  ctx.save(); ctx.globalCompositeOperation = 'destination-out';
  for (const side of [0, W]) {
    const dir = side ? -1 : 1;
    let y = 0;
    while (y < Hh) {
      const len = 18 + rnd() * 46, bite = 3 + rnd() * 16;
      ctx.beginPath();
      ctx.moveTo(side, y); ctx.lineTo(side + dir * bite, y + len * 0.5); ctx.lineTo(side, y + len); ctx.closePath(); ctx.fill();
      y += len;
    }
  }
  for (let i = 0; i < 7; i++) {
    const hx = 90 + rnd() * (W - 180), hy = rnd() * Hh, hr = 5 + rnd() * 13;
    ctx.beginPath();
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * 6.2832, rr = hr * (0.5 + rnd());
      const px = hx + Math.cos(a) * rr, py = hy + Math.sin(a) * rr * 1.8;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  return c;
}

// ═══════════════════════════════════════════════════════════════════════════
//  6. Material library
// ═══════════════════════════════════════════════════════════════════════════
let _materials = null;

function pbrStone(set, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    roughnessMap: set.roughnessMap,
    roughness: opts.roughness ?? 1.0,
    metalness: opts.metalness ?? 0.0,
    vertexColors: true,
    normalScale: new THREE.Vector2(opts.normalScale ?? 1.0, opts.normalScale ?? 1.0),
    envMapIntensity: opts.envMapIntensity ?? 0.8,
  });
  m.name = opts.name || 'stone';
  return m;
}
function pbrMetal(set, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    roughnessMap: set.roughnessMap,
    metalnessMap: set.metalnessMap,
    roughness: opts.roughness ?? 1.0,
    metalness: opts.metalness ?? 1.0,
    vertexColors: true,
    normalScale: new THREE.Vector2(opts.normalScale ?? 1.0, opts.normalScale ?? 1.0),
    envMapIntensity: opts.envMapIntensity ?? 1.4,
  });
  m.name = opts.name || 'metal';
  return m;
}
function glassMaterial(tex, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(0xffe4c0),
    emissiveIntensity: opts.intensity ?? 2.4,
    roughness: 0.42,
    metalness: 0.0,
    side: THREE.DoubleSide,
    alphaTest: opts.alphaTest ?? 0.0,
    transparent: false,
    envMapIntensity: 0.4,
  });
  m.name = opts.name || 'glass';
  return m;
}

function buildMaterials() {
  const t0 = performance.now();
  // stone sets (512 fast; detailed normals + vertex tint carry the weathering)
  const ashlar = genStoneSet({
    size: 512, seed: 11, mode: 'ashlar', rows: 6, cols: 4, joint: 0.012, blockDepth: 0.66,
    base: [0.50, 0.47, 0.415], moss: 0.5, soot: 0.55, streak: 0.62, wet: 0.24, lichen: 0.22, cracks: 4,
    rough: 0.8, normal: 4.4, tile: 3.1,
  });
  const dark = genStoneSet({
    size: 512, seed: 23, mode: 'ashlar', rows: 5, cols: 3, joint: 0.015, blockDepth: 0.7,
    base: [0.31, 0.34, 0.35], moss: 0.68, soot: 0.4, streak: 0.42, wet: 0.68, lichen: 0.12, cracks: 4,
    rough: 0.62, normal: 4.6, tile: 2.7,
  });
  const pale = genStoneSet({
    size: 512, seed: 37, mode: 'monolith', base: [0.71, 0.66, 0.57],
    moss: 0.22, soot: 0.34, streak: 0.5, wet: 0.07, lichen: 0.34, cracks: 5,
    rough: 0.72, normal: 4.0, tile: 2.9,
  });
  const floor = genStoneSet({
    size: 512, seed: 53, mode: 'flags', rows: 3, cols: 2, joint: 0.018, blockDepth: 0.74,
    base: [0.29, 0.31, 0.31], moss: 0.42, soot: 0.3, streak: 0.22, wet: 0.72, lichen: 0.1, cracks: 5,
    rough: 0.46, normal: 4.2, tile: 4.2,
  });
  const rubble = genStoneSet({
    size: 384, seed: 67, mode: 'rubble', base: [0.42, 0.4, 0.34],
    moss: 0.5, soot: 0.46, streak: 0.34, wet: 0.4, lichen: 0.18, cracks: 6,
    rough: 0.88, normal: 5.0, tile: 2.1,
  });
  // metals / wood (256 fast)
  const bronze = genMetalSet({
    size: 256, seed: 5, base: [0.56, 0.4, 0.17], patina: [0.2, 0.42, 0.34], patinaAmt: 0.46,
    rough: 0.42, metal: 1.0, hammer: 0.5, scratches: 0.6, tile: 1.4,
  });
  const gold = genMetalSet({
    size: 256, seed: 9, base: [0.82, 0.6, 0.24], patina: [0.36, 0.29, 0.15], patinaAmt: 0.26,
    rough: 0.3, metal: 1.0, hammer: 0.3, scratches: 0.5, tile: 1.2,
  });
  const iron = genMetalSet({
    size: 256, seed: 13, base: [0.17, 0.18, 0.19], patina: [0.32, 0.17, 0.08], patinaAmt: 0.36, rust: [0.3, 0.14, 0.07], rustAmt: 0.44,
    rough: 0.58, metal: 0.82, hammer: 0.35, scratches: 0.8, tile: 1.4,
  });
  const wood = genWoodSet();
  // glass (200-500ms)
  const roseTex = texFromCanvas(genRoseGlass(768), { srgb: true, clampEdge: true });
  const lancetTex = texFromCanvas(genLancetGlass({ scheme: 'passion', seed: 3 }), { srgb: true, clampEdge: true });
  const lancetBrokenTex = texFromCanvas(genLancetGlass({ scheme: 'passion', seed: 4, broken: true }), { srgb: true, clampEdge: true });
  const aisleTex = texFromCanvas(genLancetGlass({ scheme: 'watcher', seed: 7 }), { srgb: true, clampEdge: true });
  const apseTex = texFromCanvas(genLancetGlass({ apse: true, seed: 5, tall: true }), { srgb: true, clampEdge: true });
  // cloth
  const bannerTex = texFromCanvas(genBannerTexture(), { srgb: true, clampEdge: true });
  const carpetTex = texFromCanvas(genCarpetTexture(), { srgb: true, clampEdge: false });

  const M = {};
  M.stone = pbrStone(ashlar, { name: 'ashlar', normalScale: 1.25, envMapIntensity: 0.75 });
  M.stoneDark = pbrStone(dark, { name: 'stoneDark', normalScale: 1.3, envMapIntensity: 0.85 });
  M.stonePale = pbrStone(pale, { name: 'stonePale', normalScale: 1.25, envMapIntensity: 0.8 });
  M.stoneFloor = pbrStone(floor, { name: 'stoneFloor', normalScale: 1.25, envMapIntensity: 1.15 });
  M.stoneRubble = pbrStone(rubble, { name: 'stoneRubble', normalScale: 1.35, envMapIntensity: 0.7 });
  M.bronze = pbrMetal(bronze, { name: 'bronze' });
  M.gold = pbrMetal(gold, { name: 'gold' });
  M.iron = pbrMetal(iron, { name: 'iron' });
  M.wood = pbrStone({ ...wood, roughnessMap: wood.roughnessMap }, { name: 'wood', roughness: 1.0, normalScale: 1.2, envMapIntensity: 0.45 });
  M.wood.metalness = 0.0;

  M.wax = new THREE.MeshStandardMaterial({
    color: 0xd8c49a, roughness: 0.56, metalness: 0.0, vertexColors: true,
    emissive: new THREE.Color(0xff9a4a), emissiveIntensity: 0.16, envMapIntensity: 0.6,
  });
  M.wax.name = 'wax';

  M.ember = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7a28).multiplyScalar(2.4), vertexColors: true });
  M.ember.name = 'ember';
  M.flame = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc060).multiplyScalar(3.4), vertexColors: true });
  M.flame.name = 'flame';
  M.glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd28a).multiplyScalar(2.8), vertexColors: true });
  M.glow.name = 'glow';

  M.glassRose = glassMaterial(roseTex, { intensity: 2.15, name: 'glassRose' });
  M.glassLancet = glassMaterial(lancetTex, { intensity: 1.7, name: 'glassLancet' });
  M.glassLancetBroken = glassMaterial(lancetBrokenTex, { intensity: 1.42, alphaTest: 0.5, name: 'glassLancetBroken' });
  M.glassAisle = glassMaterial(aisleTex, { intensity: 1.5, name: 'glassAisle' });
  M.glassApse = glassMaterial(apseTex, { intensity: 2.25, name: 'glassApse' });

  M.banner = new THREE.MeshStandardMaterial({
    map: bannerTex, normalMap: null, roughness: 0.92, metalness: 0.0,
    vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 0.45,
  });
  M.banner.name = 'banner';
  M.carpet = new THREE.MeshStandardMaterial({
    map: carpetTex, roughness: 0.94, metalness: 0.0, vertexColors: true,
    alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 0.35,
  });
  M.carpet.map.wrapT = THREE.RepeatWrapping;
  M.carpet.map.wrapS = THREE.ClampToEdgeWrapping;
  M.carpet.name = 'carpet';

  M.__textures = [ashlar, dark, pale, floor, rubble, bronze, gold, iron, wood, roseTex, lancetTex, lancetBrokenTex, aisleTex, apseTex, bannerTex, carpetTex];
  M.__buildMs = Math.round(performance.now() - t0);
  return M;
}

export function getMaterials() {
  if (!_materials) _materials = buildMaterials();
  return _materials;
}
export function createStoneMaterial(kind = 'stone') {
  const M = getMaterials();
  return M[kind] || M.stone;
}
export function createStainedGlassMaterial(kind = 'rose') {
  const M = getMaterials();
  return M[`glass${kind.charAt(0).toUpperCase()}${kind.slice(1)}`] || M.glassRose;
}
export function createBronzeMaterial() {
  return getMaterials().bronze;
}

// ═══════════════════════════════════════════════════════════════════════════
//  7. Geometry toolkit — merging, batching, primitives
// ═══════════════════════════════════════════════════════════════════════════
/** Merge geometries with mixed indexed/non-indexed into one indexed geometry (pos/normal/uv/color). */
export function mergeGeos(list) {
  let vCount = 0, iCount = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    vCount += n;
    iCount += g.index ? g.index.count : n;
  }
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const col = new Float32Array(vCount * 3);
  const index = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  let vo = 0, io = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, c = g.attributes.color;
    pos.set(p.array, vo * 3);
    if (n) nor.set(n.array, vo * 3);
    if (t) uv.set(t.array, vo * 2);
    if (c) col.set(c.array, vo * 3); else col.fill(1, vo * 3, (vo + p.count) * 3);
    if (g.index) {
      const ia = g.index.array;
      for (let k = 0; k < ia.length; k++) index[io++] = ia[k] + vo;
    } else {
      for (let k = 0; k < p.count; k++) index[io++] = vo + k;
    }
    vo += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

const _tmpM = new THREE.Matrix4();
const _tmpQ = new THREE.Quaternion();
const _tmpE = new THREE.Euler();
const _tmpV = new THREE.Vector3();

function ensureGeoAttrs(g) {
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(arr, 2));
  }
  if (!g.attributes.color) {
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3).fill(1);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  return g;
}

/**
 * GeoBatch: accumulates geometries into per-material buckets, applying world-space
 * transforms and vertex colour tints, then merges into one mesh per material.
 * Supports nested pushTransform / popTransform for assembling figures in local space.
 */
export class GeoBatch {
  constructor(materials) {
    this.materials = materials || getMaterials();
    this.buckets = new Map();
    this.stack = [new THREE.Matrix4()];
    this.tris = 0;
    this.verts = 0;
  }
  push(t = {}) {
    const m = new THREE.Matrix4();
    if (t.matrix) m.copy(t.matrix);
    else {
      const pos = t.pos || [0, 0, 0], rot = t.rot || [0, 0, 0], sc = t.scale ?? 1;
      _tmpE.set(rot[0], rot[1], rot[2], t.order || 'YXZ');
      _tmpQ.setFromEuler(_tmpE);
      const s = Array.isArray(sc) ? sc : [sc, sc, sc];
      m.compose(_tmpV.set(pos[0], pos[1], pos[2]), _tmpQ, new THREE.Vector3(s[0], s[1], s[2]));
    }
    this.stack.push(new THREE.Matrix4().multiplyMatrices(this.stack[this.stack.length - 1], m));
    return this;
  }
  pop() { if (this.stack.length > 1) this.stack.pop(); return this; }
  with(t, fn) { this.push(t); try { fn(this); } finally { this.pop(); } return this; }

  /**
   * add(matName, geo, opts): pos/rot/scale/matrix, tint=[r,g,b], tintFn(x,y,z)=>[r,g,b],
   * uvScale (meters multiplier), uvOffset.
   */
  add(matName, geo, opts = {}) {
    const mat = this.materials[matName];
    if (!mat) throw new Error(`GeoBatch: unknown material "${matName}"`);
    const g = geo.clone();
    // local matrix
    let local = null;
    if (opts.matrix) local = opts.matrix;
    else if (opts.pos || opts.rot || opts.scale !== undefined || opts.quat) {
      const pos = opts.pos || [0, 0, 0], rot = opts.rot || [0, 0, 0], sc = opts.scale ?? 1;
      if (opts.quat) _tmpQ.copy(opts.quat);
      else { _tmpE.set(rot[0], rot[1], rot[2], opts.order || 'YXZ'); _tmpQ.setFromEuler(_tmpE); }
      const s = Array.isArray(sc) ? sc : [sc, sc, sc];
      local = new THREE.Matrix4().compose(new THREE.Vector3(pos[0], pos[1], pos[2]), _tmpQ, new THREE.Vector3(s[0], s[1], s[2]));
    }
    const total = local ? new THREE.Matrix4().multiplyMatrices(this.stack[this.stack.length - 1], local) : this.stack[this.stack.length - 1];
    if (!total.equals(IDENTITY)) g.applyMatrix4(total);
    ensureGeoAttrs(g);
    // UV transform (for shifting texture offsets per-piece)
    if (opts.uvScale || opts.uvOffset) {
      const uv = g.attributes.uv;
      const su = opts.uvScale?.[0] ?? opts.uvScale ?? 1, sv = opts.uvScale?.[1] ?? opts.uvScale ?? 1;
      const ou = opts.uvOffset?.[0] ?? 0, ov = opts.uvOffset?.[1] ?? 0;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su + ou, uv.getY(i) * sv + ov);
    }
    // vertex colour
    const col = g.attributes.color;
    const tint = opts.tint || [1, 1, 1];
    if (opts.tintFn) {
      const p = g.attributes.position;
      const out = [0, 0, 0];
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const c = opts.tintFn(x, y, z, out);
        col.setXYZ(i, col.getX(i) * c[0] * tint[0], col.getY(i) * c[1] * tint[1], col.getZ(i) * c[2] * tint[2]);
      }
    } else if (tint[0] !== 1 || tint[1] !== 1 || tint[2] !== 1) {
      for (let i = 0; i < col.count; i++) col.setXYZ(i, col.getX(i) * tint[0], col.getY(i) * tint[1], col.getZ(i) * tint[2]);
    }
    if (!this.buckets.has(matName)) this.buckets.set(matName, []);
    this.buckets.get(matName).push(g);
    const cnt = g.index ? g.index.count : g.attributes.position.count;
    this.tris += cnt / 3;
    this.verts += g.attributes.position.count;
  }
  /** Add an already-transformed geometry (no clone, takes ownership) — fast path. */
  addOwned(matName, g, opts = {}) {
    ensureGeoAttrs(g);
    if (opts.tint) {
      const col = g.attributes.color;
      const t = opts.tint;
      for (let i = 0; i < col.count; i++) col.setXYZ(i, t[0], t[1], t[2]);
    }
    if (!this.buckets.has(matName)) this.buckets.set(matName, []);
    this.buckets.get(matName).push(g);
    const cnt = g.index ? g.index.count : g.attributes.position.count;
    this.tris += cnt / 3;
    this.verts += g.attributes.position.count;
  }
  build(parent, { castShadow = true, receiveShadow = true, name = '', castMaterials = null } = {}) {
    const meshes = [];
    for (const [matName, geos] of this.buckets) {
      if (!geos.length) continue;
      const merged = mergeGeos(geos);
      const mat = this.materials[matName];
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${name}:${matName}`;
      const noShadow = matName === 'ember' || matName === 'flame' || matName === 'glow' || matName.startsWith('glass');
      mesh.castShadow = castShadow && !noShadow && !matName.startsWith('glass') && (!castMaterials || castMaterials.includes(matName));
      mesh.receiveShadow = receiveShadow && !matName.startsWith('glass') && matName !== 'ember' && matName !== 'flame' && matName !== 'glow';
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
      meshes.push(mesh);
      for (const g of geos) g.dispose();
    }
    this.buckets.clear();
    return meshes;
  }
}
const IDENTITY = new THREE.Matrix4();

/** InstancedMesh helper. items: [{pos, rot, scale, tint}] */
export function makeInstanced(material, geo, items, { castShadow = true, receiveShadow = true, name = '' } = {}) {
  ensureGeoAttrs(geo);
  const mesh = new THREE.InstancedMesh(geo, material, items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const colors = new Float32Array(items.length * 3);
  let anyTint = false;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const pos = it.pos || [0, 0, 0], rot = it.rot || [0, 0, 0], sc = it.scale ?? 1;
    e.set(rot[0], rot[1], rot[2], 'YXZ'); q.setFromEuler(e);
    const ss = Array.isArray(sc) ? sc : [sc, sc, sc];
    m.compose(v.set(pos[0], pos[1], pos[2]), q, s.set(ss[0], ss[1], ss[2]));
    mesh.setMatrixAt(i, m);
    if (it.tint) { anyTint = true; colors[i * 3] = it.tint[0]; colors[i * 3 + 1] = it.tint[1]; colors[i * 3 + 2] = it.tint[2]; }
    else { colors[i * 3] = 1; colors[i * 3 + 1] = 1; colors[i * 3 + 2] = 1; }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (anyTint) {
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.instanceColor.needsUpdate = true;
  }
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.frustumCulled = false;
  mesh.name = name;
  return mesh;
}

// ── primitives with metre-scaled UVs ────────────────────────────────────────
export function boxGeo(w, h, d, { uvOffset = 0 } = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) {
    const su = (f < 2) ? d : (f < 4 ? w : w);
    const sv = (f < 2) ? h : (f < 4 ? d : h);
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * su + uvOffset * 1.37, uv.getY(k) * sv + uvOffset * 0.73);
    }
  }
  return g;
}
export function planeGeo(w, h, { uvScale = 1 } = {}) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * uvScale, uv.getY(i) * h * uvScale);
  return g;
}
export function sphereGeo(rx, ry = rx, rz = rx, ws = 16, hs = 10) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  const uv = g.attributes.uv;
  const cu = Math.PI * (rx + rz), cv = Math.PI * ry;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * cu, uv.getY(i) * cv);
  g.scale(rx, ry, rz);
  return g;
}
export function cylinderGeo(rTop, rBot, h, seg = 12, open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open);
  const uv = g.attributes.uv;
  const cu = Math.PI * (rTop + rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * cu, uv.getY(i) * h);
  return g;
}
export function torusGeo(R, r, segU = 20, segV = 8, arc = Math.PI * 2) {
  const g = new THREE.TorusGeometry(R, r, segV, segU, arc);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * R, uv.getY(i) * 2 * Math.PI * r);
  return g;
}
export function coneGeo(r, h, seg = 8) {
  return cylinderGeo(0, r, h, seg);
}

// ── pointed arch helpers ────────────────────────────────────────────────────
/** Sample points of a pointed arch from left springing to right springing (inclusive of apex). */
export function archCurve(halfW, springY, rise, seg = 12) {
  const cx = (rise * rise - halfW * halfW) / (2 * halfW);
  const R = cx + halfW;
  const a1 = Math.atan2(rise, -cx);
  const left = [];
  for (let i = 0; i <= seg; i++) {
    const a = Math.PI + (a1 - Math.PI) * (i / seg);
    left.push([cx + Math.cos(a) * R, springY + Math.sin(a) * R]);
  }
  const pts = left.slice();
  for (let i = seg - 1; i >= 0; i--) pts.push([-left[i][0], left[i][1]]);
  return pts;
}
export function polyShape(pts) {
  const s = new THREE.Shape();
  for (let i = 0; i < pts.length; i++) { if (i) s.lineTo(pts[i][0], pts[i][1]); else s.moveTo(pts[i][0], pts[i][1]); }
  s.closePath();
  return s;
}
export function polyPath(pts) {
  const p = new THREE.Path();
  for (let i = 0; i < pts.length; i++) { if (i) p.lineTo(pts[i][0], pts[i][1]); else p.moveTo(pts[i][0], pts[i][1]); }
  p.closePath();
  return p;
}
/** Closed outline of an arch opening (with jambs down to baseY). */
export function archOpeningPts(halfW, springY, rise, baseY, seg = 12) {
  return [[-halfW, baseY], ...archCurve(halfW, springY, rise, seg), [halfW, baseY]];
}
export function archShape(halfW, springY, rise, baseY, seg = 12) {
  return polyShape(archOpeningPts(halfW, springY, rise, baseY, seg));
}
/** Portal / window surround: a full arch-frame ring from baseY up to outer arch. */
export function archFrameShape(wIn, wOut, springY, riseIn, riseOut, baseY, seg = 12) {
  const outer = [[-wOut, baseY], [-wOut, springY], ...archCurve(wOut, springY, riseOut, seg), [wOut, baseY]];
  const inner = archOpeningPts(wIn, springY, riseIn, baseY, seg).reverse();
  const s = polyShape(outer);
  s.holes.push(polyPath(inner));
  return s;
}
/** Arch-shaped pane (flat) with UVs remapped to the full window bounding box. */
export function archGlassGeo(halfW, springY, rise, baseY, seg = 10) {
  const g = new THREE.ShapeGeometry(archShape(halfW, springY, rise, baseY, seg), seg);
  const p = g.attributes.position, uv = g.attributes.uv;
  const yTop = springY + rise;
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, (p.getX(i) + halfW) / (2 * halfW), (p.getY(i) - baseY) / (yTop - baseY));
  }
  g.computeVertexNormals();
  return g;
}
/** Wall with a pointed arch notch rising from the bottom edge (for arcade walls). */
export function archSpandrelShape(halfOuter, springY, topY, halfInner, rise, seg = 12) {
  const pts = [[-halfOuter, springY], ...archCurve(halfInner, springY, rise, seg), [halfOuter, springY], [halfOuter, topY], [-halfOuter, topY]];
  return polyShape(pts);
}
/** Rectangular wall with one or more pointed-arch holes. holes: [{halfW, springY, rise, baseY, cx?}] */
export function wallWithArchHoles(halfW, y0, y1, holes, seg = 12) {
  const s = polyShape([[-halfW, y0], [halfW, y0], [halfW, y1], [-halfW, y1]]);
  for (const h of holes) {
    const cx = h.cx || 0;
    const pts = archOpeningPts(h.halfW, h.springY, h.rise, h.baseY, seg).reverse().map(([x, y]) => [x + cx, y]);
    s.holes.push(polyPath(pts));
  }
  return s;
}
/** Thin extruded pointed-arch slab (for dark window backs / recesses). */
export function archSlabGeo(halfW, springY, rise, baseY, depth = 0.14, seg = 10) {
  return extrudeGeo(archShape(halfW, springY, rise, baseY, seg), depth, { curveSegments: seg });
}

export function extrudeGeo(shape, depth, { curveSegments = 8, bevel = 0 } = {}) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1,
    steps: 1, curveSegments,
  });
  g.deleteAttribute('normal'); g.computeVertexNormals();
  return g;
}

// ── sculptural swept surfaces: loft, tube, lathe ─────────────────────────────
/**
 * Loft: a vertical/curved stack of rings. Each ring:
 *   { y, cx=0, cz=0, rx, rz, p=2 (superellipse), fold=0, foldFreq=10, foldPhase=0, foldSharp=1, foldTilt=0,
 *     rot=0 (yaw of ellipse), scale=1 }
 * Generates smooth cloth/body forms with optional drapery folds.
 */
export function loft(rings, { segments = 28, capTop = true, capBottom = true, uvScale = 1, foldSeed = 1 } = {}) {
  const R = rings.length, S = segments;
  const pos = [], uv = [], idx = [];
  const ringsPts = [];
  const perim = [];
  for (let i = 0; i < R; i++) {
    const r = rings[i];
    const pts = [];
    let perimeter = 0, prev = [0, 0];
    for (let j = 0; j <= S; j++) {
      const th = (j / S) * Math.PI * 2;
      const ca = Math.cos(th), sa = Math.sin(th);
      // superellipse radius
      const pp = r.p ?? 2;
      let rad;
      if (pp === 2) rad = (r.rx * r.rz) / Math.sqrt((r.rz * ca) ** 2 + (r.rx * sa) ** 2);
      else rad = Math.pow(Math.pow(Math.abs(ca / r.rx), pp) + Math.pow(Math.abs(sa / r.rz), pp), -1 / pp);
      // drapery folds
      let fm = 1;
      if (r.fold) {
        const freq = r.foldFreq ?? 10;
        const ph = r.foldPhase ?? 0;
        const tilt = r.foldTilt ?? 0;
        const sharp = r.foldSharp ?? 1.1;
        let f = 0.62 * Math.sin(th * freq + ph + r.y * tilt) + 0.38 * Math.sin(th * (freq * 1.7 + 1) + ph * 1.7 + r.y * tilt * 1.6 + 0.8);
        f = Math.sign(f) * Math.pow(Math.abs(f), 1 / sharp);
        fm = 1 + r.fold * f;
      }
      const rr = rad * fm * (r.scale ?? 1);
      // rotate ellipse yaw
      const yaw = r.rot ?? 0;
      const lx = ca * rr, lz = sa * rr;
      const x = (r.cx ?? 0) + lx * Math.cos(yaw) - lz * Math.sin(yaw);
      const z = (r.cz ?? 0) + lx * Math.sin(yaw) + lz * Math.cos(yaw);
      pts.push([x, r.y, z]);
      if (j > 0) perimeter += Math.hypot(x - prev[0], z - prev[1]);
      prev = [x, z];
      pos.push(x, r.y, z);
      uv.push((j / S) * (perimeter || 2), r.y * uvScale);
    }
    ringsPts.push(pts);
    perim.push(perimeter);
  }
  // fix u to use full perimeter
  for (let i = 0; i < R; i++) {
    for (let j = 0; j <= S; j++) uv[(i * (S + 1) + j) * 2] = (j / S) * perim[i];
  }
  for (let i = 0; i < R - 1; i++) {
    for (let j = 0; j < S; j++) {
      const a = i * (S + 1) + j, b = a + 1, c = a + (S + 1), d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  // caps
  const addCap = (ringIndex, flip) => {
    const r = rings[ringIndex];
    const ci = pos.length / 3;
    pos.push(r.cx ?? 0, r.y, r.cz ?? 0);
    uv.push(0, r.y * uvScale);
    const base = ringIndex * (S + 1);
    for (let j = 0; j < S; j++) {
      if (flip) idx.push(ci, base + j + 1, base + j);
      else idx.push(ci, base + j, base + j + 1);
    }
  };
  if (capBottom) addCap(0, false);
  if (capTop) addCap(R - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Tube along a 3D polyline with per-point radius (or [rx, rz] ellipse).
 * points: [[x,y,z],...], radii: number | number[] | [rx,rz] per point.
 */
export function tubeAlong(points, radii, { sides = 8, caps = true, uvScale = 1, closed = false, twist = 0 } = {}) {
  const n = points.length;
  if (n < 2) throw new Error('tubeAlong needs >=2 points');
  const P = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const rad = (i) => {
    if (typeof radii === 'number') return [radii, radii];
    const r = radii[Math.min(i, radii.length - 1)];
    return Array.isArray(r) ? r : [r, r];
  };
  // tangents
  const tang = [];
  for (let i = 0; i < n; i++) {
    let t;
    if (i === 0) t = P[1].clone().sub(P[0]);
    else if (i === n - 1) t = P[n - 1].clone().sub(P[n - 2]);
    else t = P[i + 1].clone().sub(P[i - 1]);
    if (t.lengthSq() < 1e-9) t.set(0, 1, 0);
    tang.push(t.normalize());
  }
  // parallel transport frames
  const normals = [];
  let nrm = new THREE.Vector3();
  if (Math.abs(tang[0].y) > 0.92) nrm.set(1, 0, 0); else nrm.set(0, 1, 0);
  nrm.cross(tang[0]).normalize();
  // ensure frame: binormal = tangent x normal
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      // project previous normal onto plane perpendicular to tangent
      nrm = nrm.clone().sub(tang[i].clone().multiplyScalar(nrm.dot(tang[i])));
      if (nrm.lengthSq() < 1e-6) { nrm.set(1, 0, 0).cross(tang[i]); }
      nrm.normalize();
    }
    normals.push(nrm.clone());
  }
  const pos = [], uv = [], idx = [];
  let cum = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) cum += P[i].distanceTo(P[i - 1]);
    const N = normals[i];
    const B = new THREE.Vector3().crossVectors(tang[i], N).normalize();
    const [rx, rz] = rad(i);
    const tw = twist * cum;
    for (let j = 0; j <= sides; j++) {
      const th = (j / sides) * Math.PI * 2 + tw;
      const cx = Math.cos(th) * rx, cy = Math.sin(th) * rz;
      const v = P[i].clone().addScaledVector(N, cx).addScaledVector(B, cy);
      pos.push(v.x, v.y, v.z);
      uv.push((j / sides) * 2 * Math.PI * Math.max(rx, rz), cum * uvScale);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j, b = a + 1, c = a + (sides + 1), d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  if (caps) {
    for (const [pi, flip] of [[0, true], [n - 1, false]]) {
      const ci = pos.length / 3;
      pos.push(P[pi].x, P[pi].y, P[pi].z); uv.push(0, 0);
      const base = pi * (sides + 1);
      for (let j = 0; j < sides; j++) {
        if (flip) idx.push(ci, base + j, base + j + 1); else idx.push(ci, base + j + 1, base + j);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Lathe around Y from profile [[r,y],...] (bottom → top). */
export function latheGeo(profile, { segments = 16, uvScale = 1 } = {}) {
  const S = segments, R = profile.length;
  const pos = [], uv = [], idx = [];
  let cumY = 0, cumR = 0;
  for (let i = 0; i < R; i++) {
    const [r, y] = profile[i];
    for (let j = 0; j <= S; j++) {
      const th = (j / S) * Math.PI * 2;
      const x = Math.cos(th) * r, z = Math.sin(th) * r;
      pos.push(x, y, z);
      uv.push((j / S) * Math.max(2 * Math.PI * Math.max(r, 0.05), 0.1), y * uvScale);
    }
  }
  for (let i = 0; i < R - 1; i++) {
    for (let j = 0; j < S; j++) {
      const a = i * (S + 1) + j, b = a + 1, c = a + (S + 1), d = c + 1;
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

/** Hanging chain geometry from y=0 down to -length (alternating oval links). */
export function chainGeo(length, { linkR = 0.11, tubeR = 0.022, spacing = 0.185 } = {}) {
  const parts = [];
  const n = Math.max(1, Math.floor(length / spacing));
  for (let i = 0; i < n; i++) {
    const g = torusGeo(linkR, tubeR, 8, 5);
    g.scale(1, 1.42, 1);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, -i * spacing - linkR * 1.2, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, i % 2 ? Math.PI / 2 : 0, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    g.applyMatrix4(m);
    parts.push(g);
  }
  return mergeGeos(parts);
}

/** Small helper to compose a transform matrix. */
export function mat4({ pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, order = 'YXZ' } = {}) {
  const e = new THREE.Euler(rot[0], rot[1], rot[2], order);
  const q = new THREE.Quaternion().setFromEuler(e);
  const s = Array.isArray(scale) ? scale : [scale, scale, scale];
  return new THREE.Matrix4().compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...s));
}

// Basic colour helpers exported for modules
export const C = {
  white: [1, 1, 1],
  warm: [1.06, 0.98, 0.86],
  cool: [0.9, 0.96, 1.06],
  moss: [0.62, 0.74, 0.52],
  damp: [0.6, 0.66, 0.7],
  wet: [0.46, 0.52, 0.56],
  soot: [0.55, 0.53, 0.5],
  pale: [1.08, 1.04, 0.95],
  dark: [0.55, 0.57, 0.62],
};
export function mixColor(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
export function mulColor(a, f) { return [a[0] * f, a[1] * f, a[2] * f]; }
