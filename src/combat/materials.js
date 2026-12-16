// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Combat materials
//  Fully procedural PBR surface textures (canvas) for the Hollow Penitents and
//  The Drowned Warden, plus a shader patch that adds:
//    • ash-dissolve with a glowing ember erosion edge
//    • hit flash
//    • emissive drive (eyes / blade runes / core) via uGlow
//    • phase-2 spectral rim glow via uRage
//    • cloth wind flutter (procedural, bind-space)
//  No external assets. Textures are generated once and cached.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { clamp, lerp, rng, smoothstep } from '../core/utils.js';

// ── Fast tileable value noise ────────────────────────────────────────────────
function makeNoise(seed, period = 64) {
  const rand = rng(seed);
  const T = new Float32Array(period * period);
  for (let i = 0; i < T.length; i++) T[i] = rand();
  const at = (x, y) => T[((y % period) + period) % period * period + (((x % period) + period) % period)];

  function val(x, y, per) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % per) + per) % per, x1 = (x0 + 1) % per;
    const y0 = ((yi % per) + per) % per, y1 = (y0 + 1) % per;
    const a = at(x0, y0), b = at(x1, y0), c = at(x0, y1), d = at(x1, y1);
    return a + (b - a) * ux + (c - a + (d - c - b + a) * ux) * uy;
  }
  // Tileable fbm: `freq` must be a positive integer so the pattern wraps over u,v ∈ [0,1).
  function fbm(u, v, freq, oct = 4, gain = 0.5, off = 0) {
    let amp = 1, sum = 0, norm = 0;
    let f = Math.max(1, Math.round(freq));
    for (let i = 0; i < oct; i++) {
      sum += amp * val(u * f + off + i * 3.7, v * f + off * 0.7 + i * 5.3, f);
      norm += amp;
      amp *= gain;
      f *= 2;
    }
    return sum / norm;
  }
  return { fbm, val, at };
}

const NOISE_A = makeNoise(1013, 64);
const NOISE_B = makeNoise(7717, 64);
const NOISE_C = makeNoise(3391, 64);

// ── Mask painting with canvas 2D (scratches, filigree, weave lines, embroidery) ──
function paintMask(size, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  drawFn(ctx, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const out = new Float32Array(size * size);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4] / 255;
  return out;
}

// ── Height → tangent-space normal map ────────────────────────────────────────
function normalFromHeight(height, size, strength, wrap = true) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const S = size;
  const idx = (x, y) => {
    if (wrap) { x = (x + S) % S; y = (y + S) % S; }
    else { x = clamp(x, 0, S - 1); y = clamp(y, 0, S - 1); }
    return y * S + x;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const hl = height[idx(x - 1, y)], hr = height[idx(x + 1, y)];
      const hu = height[idx(x, y - 1)], hd = height[idx(x, y + 1)];
      const dx = (hr - hl) * strength;
      const dy = (hu - hd) * strength; // +v is up = decreasing row
      let nx = -dx, ny = -dy, nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= inv; ny *= inv; nz *= inv;
      const o = (y * S + x) * 4;
      d[o] = (nx * 0.5 + 0.5) * 255;
      d[o + 1] = (ny * 0.5 + 0.5) * 255;
      d[o + 2] = (nz * 0.5 + 0.5) * 255;
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function finishTexture(canvas, { srgb = false, repeat = 1, aniso = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = aniso;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generic surface builder. `sample(u, v)` returns:
 *   { r,g,b (sRGB 0..1), rough (0..1), metal (0..1), height (0..1) }
 */
function buildSurface(size, seed, sample, { normalStrength = 2.4, roughTint = 1 } = {}) {
  const colCanvas = document.createElement('canvas');
  colCanvas.width = colCanvas.height = size;
  const cctx = colCanvas.getContext('2d');
  const cimg = cctx.createImageData(size, size);
  const cd = cimg.data;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');
  const rimg = rctx.createImageData(size, size);
  const rd = rimg.data;

  const height = new Float32Array(size * size);
  const out = { r: 0, g: 0, b: 0, rough: 0.5, metal: 0, height: 0.5 };

  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      sample(u, v, out);
      const o = (y * size + x) * 4;
      cd[o] = clamp(out.r, 0, 1) * 255;
      cd[o + 1] = clamp(out.g, 0, 1) * 255;
      cd[o + 2] = clamp(out.b, 0, 1) * 255;
      cd[o + 3] = 255;
      // roughness in G, metalness in B (three reads G for roughnessMap, B for metalnessMap)
      rd[o] = 255;
      rd[o + 1] = clamp(out.rough * roughTint, 0.04, 1) * 255;
      rd[o + 2] = clamp(out.metal, 0, 1) * 255;
      rd[o + 3] = 255;
      height[y * size + x] = out.height;
    }
  }
  cctx.putImageData(cimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  const normalCanvas = normalFromHeight(height, size, normalStrength, true);
  return {
    map: finishTexture(colCanvas, { srgb: true }),
    normalMap: finishTexture(normalCanvas, { srgb: false }),
    roughMap: finishTexture(roughCanvas, { srgb: false }),
  };
}

// ── Palettes ─────────────────────────────────────────────────────────────────
const C = {
  iron: [0.34, 0.37, 0.42],
  ironBright: [0.72, 0.75, 0.8],
  ironDark: [0.1, 0.11, 0.13],
  rust: [0.42, 0.215, 0.10],
  rustBright: [0.58, 0.32, 0.14],
  verdigris: [0.20, 0.42, 0.36],
  verdigrisBright: [0.34, 0.62, 0.52],
  gold: [0.74, 0.60, 0.34],
  goldBright: [0.96, 0.83, 0.55],
  goldTarnish: [0.32, 0.26, 0.15],
  goldDark: [0.16, 0.13, 0.08],
  steel: [0.50, 0.52, 0.57],
  steelDark: [0.17, 0.18, 0.21],
  steelBright: [0.82, 0.84, 0.88],
  clothDark: [0.13, 0.115, 0.12],
  clothMid: [0.24, 0.20, 0.19],
  oxblood: [0.42, 0.10, 0.10],
  oxbloodDark: [0.15, 0.035, 0.04],
  dust: [0.40, 0.35, 0.29],
  cloakDark: [0.07, 0.11, 0.125],
  cloakMid: [0.13, 0.20, 0.21],
  cloakGold: [0.72, 0.55, 0.25],
  bone: [0.82, 0.76, 0.63],
  boneDark: [0.36, 0.31, 0.24],
  boneCrack: [0.11, 0.09, 0.07],
  boneGrime: [0.42, 0.38, 0.29],
};

function mixc(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// ── Surface recipes ──────────────────────────────────────────────────────────
const SIZE_HQ = 512;
const SIZE_MQ = 384;

function makeIron() {
  // Scratches drawn into a mask (wrapped copies keep the tile seamless).
  const scratch = paintMask(SIZE_HQ, (ctx, S) => {
    const rand = rng(4411);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 90; i++) {
      const x = rand() * S, y = rand() * S, a = (rand() - 0.5) * 0.9 + (rand() < 0.3 ? 1.57 : 0);
      const len = 12 + rand() * 90;
      ctx.lineWidth = 0.6 + rand() * 1.5;
      const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        ctx.beginPath(); ctx.moveTo(x + ox * S, y + oy * S); ctx.lineTo(x2 + ox * S, y2 + oy * S); ctx.stroke();
      }
    }
    // a few deeper gouges
    ctx.strokeStyle = 'rgba(255,255,255,1)';
    for (let i = 0; i < 12; i++) {
      const x = rand() * S, y = rand() * S, a = rand() * 6.28, len = 30 + rand() * 70;
      ctx.lineWidth = 2.0 + rand() * 1.6;
      const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        ctx.beginPath(); ctx.moveTo(x + ox * S, y + oy * S); ctx.lineTo(x2 + ox * S, y2 + oy * S); ctx.stroke();
      }
    }
  });
  const S = SIZE_HQ;
  return buildSurface(S, 11, (u, v, o) => {
    const n1 = NOISE_A.fbm(u, v, 4, 4, 0.55, 1.3);       // big tarnish patches
    const n2 = NOISE_B.fbm(u, v, 12, 4, 0.5, 2.1);       // mottling
    const n3 = NOISE_C.fbm(u, v, 40, 3, 0.55, 0.7);      // fine grain
    const n4 = NOISE_A.fbm(u, v, 8, 3, 0.5, 4.9);
    const xi = Math.floor(u * S) % S, yi = Math.floor(v * S) % S;
    const sc = scratch[yi * S + xi];
    const rustM = smoothstep(0.56, 0.78, n1 * 0.55 + n4 * 0.45);
    const verdM = smoothstep(0.66, 0.84, NOISE_B.fbm(u, v, 6, 3, 0.5, 3.3) * 0.7 + n2 * 0.3) * 0.85;
    const tarnish = smoothstep(0.42, 0.72, n2);
    const pits = smoothstep(0.72, 0.9, NOISE_C.fbm(u, v, 64, 2, 0.5, 1.1));
    const wear = smoothstep(0.66, 0.86, NOISE_B.fbm(u, v, 24, 2, 0.5, 5.7)) * (1 - rustM * 0.7);

    let c = mixc(C.iron, C.ironDark, tarnish * 0.72);
    c = mixc(c, C.rust, rustM * 0.8);
    c = mixc(c, C.verdigris, verdM * 0.62);
    c = mixc(c, C.ironBright, wear * 0.38 + sc * 0.5);
    const grain = 0.8 + 0.42 * n3;
    o.r = c[0] * grain; o.g = c[1] * grain; o.b = c[2] * grain;
    o.rough = clamp(0.34 + 0.26 * n2 + 0.46 * rustM + 0.52 * verdM + 0.22 * sc - 0.16 * wear, 0.18, 0.96);
    o.metal = clamp(0.94 - 0.62 * rustM - 0.78 * verdM - 0.42 * tarnish * 0.6 - 0.3 * pits + 0.06 * wear, 0.04, 1);
    o.height = clamp(
      0.52 + 0.2 * (n1 - 0.5) + 0.12 * (n2 - 0.5) + 0.07 * (n3 - 0.5) + 0.1 * (n4 - 0.5)
      - 0.3 * pits - 0.16 * rustM - 0.1 * verdM - 0.32 * sc + 0.1 * wear,
      0, 1,
    );
  }, { normalStrength: 3.2 });
}

function makeGold() {
  // Engraved filigree / scrollwork bands drawn on a mask (wraps in both axes).
  const S = SIZE_HQ;
  const filigree = paintMask(S, (ctx, s) => {
    const rand = rng(9091);
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    // horizontal ornamental bands
    const bands = [0.12, 0.38, 0.63, 0.88];
    for (const by of bands) {
      for (let ox = 0; ox < s; ox += s) {
        const y0 = by * s;
        // wavy spine
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let x = 0; x <= s; x += 6) {
          const y = y0 + Math.sin((x / s) * Math.PI * 8) * s * 0.028;
          if (x === 0) ctx.moveTo(x + ox, y); else ctx.lineTo(x + ox, y);
        }
        ctx.stroke();
        // scroll pairs
        for (let x = 12; x < s; x += 44) {
          const y = y0 + Math.sin((x / s) * Math.PI * 8) * s * 0.028;
          for (const dir of [-1, 1]) {
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            for (let t = 0; t <= 1; t += 0.08) {
              const ang = dir * (t * 4.4) + (dir > 0 ? 0.4 : Math.PI - 0.4);
              const r = 4 + t * 10;
              const px = x + ox + Math.cos(ang) * r * 1.25;
              const py = y + dir * 5 + Math.sin(ang) * r;
              if (t === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(x + ox, y0 + s * 0.056, 2.4, 0, 6.283); ctx.fill();
        }
      }
    }
    // vertical dividers + diamond dots
    for (let i = 0; i < 8; i++) {
      const x = (i + 0.5) / 8 * s;
      for (let ox = 0; ox < s; ox += s) {
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(x + ox, 0); ctx.lineTo(x + ox, s); ctx.stroke();
      }
    }
    // random dings & nicks
    for (let i = 0; i < 40; i++) {
      const x = rand() * s, y = rand() * s;
      ctx.lineWidth = 1 + rand() * 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 24, y + (rand() - 0.5) * 24); ctx.stroke();
    }
  });
  return buildSurface(S, 23, (u, v, o) => {
    const n1 = NOISE_A.fbm(u, v, 4, 4, 0.55, 0.7);
    const n2 = NOISE_B.fbm(u, v, 11, 4, 0.5, 3.7);
    const n3 = NOISE_C.fbm(u, v, 36, 3, 0.55, 2.2);
    const n4 = NOISE_B.fbm(u, v, 7, 3, 0.5, 6.1);
    const xi = Math.floor(u * S) % S, yi = Math.floor(v * S) % S;
    const fil = filigree[yi * S + xi];
    const verdM = smoothstep(0.52, 0.78, n1 * 0.45 + n4 * 0.35 + n2 * 0.2);
    const tarnish = smoothstep(0.45, 0.74, n2 * 0.7 + n1 * 0.3);
    const pits = smoothstep(0.74, 0.9, NOISE_C.fbm(u, v, 56, 2, 0.5, 4.4));
    const worn = smoothstep(0.55, 0.82, n3) * (1 - fil * 0.5);

    let c = mixc(C.gold, C.goldTarnish, tarnish * 0.62);
    c = mixc(c, C.goldDark, fil * 0.72);
    c = mixc(c, C.verdigris, verdM * 0.62);
    c = mixc(c, C.goldBright, worn * 0.34 * (1 - verdM * 0.6));
    const grain = 0.82 + 0.36 * n3;
    o.r = c[0] * grain; o.g = c[1] * grain; o.b = c[2] * grain;
    o.rough = clamp(0.24 + 0.2 * n2 + 0.5 * verdM + 0.3 * tarnish + 0.26 * fil - 0.12 * worn, 0.12, 0.94);
    o.metal = clamp(0.96 - 0.78 * verdM - 0.45 * fil - 0.35 * tarnish * 0.6 - 0.4 * pits, 0.04, 1);
    o.height = clamp(
      0.54 + 0.16 * (n1 - 0.5) + 0.1 * (n2 - 0.5) + 0.06 * (n3 - 0.5) - 0.38 * fil - 0.26 * pits - 0.12 * verdM,
      0, 1,
    );
  }, { normalStrength: 3.0 });
}

function makeSteel(tint = C.steel, dark = C.steelDark, rustAmt = 1) {
  const S = SIZE_HQ;
  const scratch = paintMask(S, (ctx, s) => {
    const rand = rng(5519);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 70; i++) {
      const x = rand() * s, y = rand() * s;
      const a = (rand() < 0.7 ? 1.57 : rand() * 3.14) + (rand() - 0.5) * 0.3;
      const len = 14 + rand() * 110;
      ctx.lineWidth = 0.7 + rand() * 1.4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
    for (let i = 0; i < 26; i++) {
      const x = rand() * s, y = rand() * s;
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.ellipse(x, y, 1 + rand() * 4, 0.6 + rand() * 1.6, rand() * 3, 0, 6.283); ctx.fill();
    }
  });
  return buildSurface(S, 37, (u, v, o) => {
    const n1 = NOISE_A.fbm(u, v, 5, 4, 0.55, 2.4);
    const n2 = NOISE_B.fbm(u, v, 14, 4, 0.5, 0.9);
    const n3 = NOISE_C.fbm(u, v, 42, 3, 0.55, 3.3);
    const xi = Math.floor(u * S) % S, yi = Math.floor(v * S) % S;
    const sc = scratch[yi * S + xi];
    const tarnish = smoothstep(0.42, 0.74, n1 * 0.6 + n2 * 0.4);
    const rustM = smoothstep(0.62, 0.84, NOISE_A.fbm(u, v, 7, 3, 0.5, 5.2) * 0.7 + n2 * 0.3) * rustAmt;
    const edge = smoothstep(0.6, 0.86, n3);
    let c = mixc(tint, dark, tarnish * 0.78);
    c = mixc(c, C.rust, rustM * 0.72);
    c = mixc(c, C.steelBright, edge * 0.42 + sc * 0.6);
    const grain = 0.84 + 0.34 * n3;
    o.r = c[0] * grain; o.g = c[1] * grain; o.b = c[2] * grain;
    o.rough = clamp(0.26 + 0.22 * n2 + 0.42 * rustM + 0.24 * sc - 0.08 * edge, 0.12, 0.95);
    o.metal = clamp(0.96 - 0.66 * rustM - 0.35 * tarnish * 0.5, 0.05, 1);
    o.height = clamp(0.52 + 0.18 * (n1 - 0.5) + 0.1 * (n2 - 0.5) + 0.06 * (n3 - 0.5) - 0.28 * sc - 0.16 * rustM - 0.1 * edge, 0, 1);
  }, { normalStrength: 2.6 });
}

function makeCloth() {
  const S = SIZE_MQ;
  return buildSurface(S, 53, (u, v, o) => {
    const n1 = NOISE_A.fbm(u, v, 3, 4, 0.55, 0.4);
    const n2 = NOISE_B.fbm(u, v, 9, 3, 0.5, 2.8);
    const n3 = NOISE_C.fbm(u, v, 28, 2, 0.5, 4.1);
    // woven threads: fine crosshatch, slightly irregular
    const wu = u * 96 + Math.sin(v * 18) * 0.8;
    const wv = v * 96 + Math.sin(u * 14) * 0.8;
    const weave = (Math.sin(wu) * 0.5 + 0.5) * 0.55 + (Math.sin(wv) * 0.5 + 0.5) * 0.45;
    const thread = smoothstep(0.42, 0.72, weave);
    const stainM = smoothstep(0.56, 0.8, n1 * 0.6 + n2 * 0.4);
    const oxM = smoothstep(0.62, 0.85, NOISE_A.fbm(u, v, 6, 3, 0.5, 6.3) * 0.6 + n2 * 0.4);
    const dustM = smoothstep(0.6, 0.86, NOISE_C.fbm(u, v, 5, 3, 0.5, 1.9));
    let c = mixc(C.clothDark, C.clothMid, 0.25 + 0.55 * n2);
    c = mixc(c, C.oxbloodDark, oxM * 0.7);
    c = mixc(c, C.dust, dustM * 0.42 + stainM * 0.14);
    const shade = 0.66 + 0.55 * thread;
    o.r = c[0] * shade; o.g = c[1] * shade; o.b = c[2] * shade;
    o.rough = clamp(0.82 + 0.16 * n3 - 0.1 * thread, 0.55, 1);
    o.metal = 0.0;
    o.height = clamp(0.46 + 0.22 * (thread - 0.5) + 0.2 * (n1 - 0.5) + 0.12 * (n2 - 0.5) + 0.06 * (n3 - 0.5), 0, 1);
  }, { normalStrength: 2.0 });
}

function makeCloak() {
  const S = SIZE_MQ;
  // Gold-embroidered hem / rune bands near the top & bottom edges.
  const embroidery = paintMask(S, (ctx, s) => {
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    const rows = [0.075, 0.115, 0.9];
    for (const ry of rows) {
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, ry * s); ctx.lineTo(s, ry * s); ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, (ry + 0.02) * s); ctx.lineTo(s, (ry + 0.02) * s); ctx.stroke();
    }
    // rune / eclipse sigils between the top bands
    for (let i = 0; i < 7; i++) {
      const cx = (i + 0.5) / 7 * s, cy = 0.095 * s, r = s * 0.012;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - r * 1.3, cy); ctx.lineTo(cx + r * 1.3, cy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy - r * 1.3); ctx.lineTo(cx, cy + r * 1.3); ctx.stroke();
    }
    // vertical vine tendrils
    for (let i = 0; i < 10; i++) {
      const x = (i + 0.5) / 10 * s;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let y = s * 0.14; y < s * 0.86; y += 5) {
        const px = x + Math.sin(y * 0.035 + i * 1.7) * s * 0.014;
        if (y === s * 0.14) ctx.moveTo(px, y); else ctx.lineTo(px, y);
      }
      ctx.stroke();
    }
  });
  return buildSurface(S, 67, (u, v, o) => {
    const n1 = NOISE_A.fbm(u, v, 3, 4, 0.55, 1.8);
    const n2 = NOISE_B.fbm(u, v, 10, 3, 0.5, 0.6);
    const n3 = NOISE_C.fbm(u, v, 30, 2, 0.5, 2.9);
    const wu = u * 88 + Math.sin(v * 16) * 0.8;
    const wv = v * 88 + Math.sin(u * 12) * 0.8;
    const weave = (Math.sin(wu) * 0.5 + 0.5) * 0.55 + (Math.sin(wv) * 0.5 + 0.5) * 0.45;
    const thread = smoothstep(0.42, 0.72, weave);
    const xi = Math.floor(u * S) % S, yi = Math.floor(v * S) % S;
    const emb = embroidery[yi * S + xi];
    const oxM = smoothstep(0.6, 0.84, NOISE_A.fbm(u, v, 5, 3, 0.5, 4.4) * 0.7 + n2 * 0.3);
    const dust = smoothstep(0.58, 0.84, n1 * 0.5 + n3 * 0.5);

    let c = mixc(C.cloakDark, C.cloakMid, 0.2 + 0.62 * n2);
    c = mixc(c, C.oxbloodDark, oxM * 0.55);
    c = mixc(c, C.dust, dust * 0.22);
    c = mixc(c, C.cloakGold, emb * 0.82);
    const shade = 0.64 + 0.56 * thread;
    o.r = c[0] * shade; o.g = c[1] * shade; o.b = c[2] * shade;
    o.rough = clamp(0.78 + 0.16 * n3 - 0.34 * emb - 0.08 * thread, 0.36, 1);
    o.metal = clamp(emb * 0.72, 0, 1);
    o.height = clamp(0.48 + 0.2 * (thread - 0.5) + 0.22 * (n1 - 0.5) + 0.1 * (n2 - 0.5) + 0.16 * emb, 0, 1);
  }, { normalStrength: 2.2 });
}

function makeBone() {
  const S = SIZE_MQ;
  return buildSurface(S, 71, (u, v, o) => {
    const n1 = NOISE_A.fbm(u, v, 4, 4, 0.55, 1.2);
    const n2 = NOISE_B.fbm(u, v, 12, 3, 0.5, 3.6);
    const n3 = NOISE_C.fbm(u, v, 34, 2, 0.5, 0.4);
    // long vertical cracks / grain
    const ridged = 1 - Math.abs(NOISE_A.fbm(u * 0.7, v * 2.4, 8, 3, 0.55, 4.2) * 2 - 1);
    const crack = smoothstep(0.86, 0.98, ridged) * smoothstep(0.5, 0.7, NOISE_B.fbm(u, v, 5, 2, 0.5, 1.5) + 0.15);
    const grimeM = smoothstep(0.5, 0.8, n1 * 0.6 + n2 * 0.4);
    let c = mixc(C.bone, C.boneGrime, grimeM * 0.65);
    c = mixc(c, C.boneDark, smoothstep(0.62, 0.9, n2) * 0.45);
    c = mixc(c, C.boneCrack, crack * 0.9);
    const grain = 0.84 + 0.36 * n3;
    o.r = c[0] * grain; o.g = c[1] * grain; o.b = c[2] * grain;
    o.rough = clamp(0.56 + 0.24 * n2 + 0.24 * grimeM + 0.16 * crack, 0.3, 0.98);
    o.metal = 0.0;
    o.height = clamp(0.54 + 0.24 * (n1 - 0.5) + 0.18 * (n2 - 0.5) + 0.08 * (n3 - 0.5) - 0.34 * crack, 0, 1);
  }, { normalStrength: 2.6 });
}

// ── Lazy texture cache ───────────────────────────────────────────────────────
let _surfaces = null;
export function getSurfaces() {
  if (_surfaces) return _surfaces;
  _surfaces = {
    iron: makeIron(),
    gold: makeGold(),
    steel: makeSteel(C.steel, C.steelDark, 1.0),
    goldSteel: makeSteel([0.74, 0.6, 0.34], [0.16, 0.13, 0.08], 0.75),
    cloth: makeCloth(),
    cloak: makeCloak(),
    bone: makeBone(),
  };
  return _surfaces;
}

export function disposeSurfaces() {
  if (!_surfaces) return;
  for (const k of Object.keys(_surfaces)) {
    const s = _surfaces[k];
    s.map.dispose(); s.normalMap.dispose(); s.roughMap.dispose();
  }
  _surfaces = null;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Shader patch — shared per-character uniforms drive dissolve, flash, glow,
//  spectral rage and cloth wind. One compiled program for all standard mats.
// ─────────────────────────────────────────────────────────────────────────────
export function makeCharacterUniforms({ windLow = 0.3, windHigh = 1.8 } = {}) {
  return {
    time: { value: 0 },
    dissolve: { value: 0 },
    flash: { value: 0 },
    glow: { value: 1 },
    rage: { value: 0 },
    windAmp: { value: 1 },
    windLow: { value: windLow },
    windHigh: { value: windHigh },
    rim: { value: 0 },
  };
}

const VERT_PARS = /* glsl */`
uniform float uTime;
uniform float uWindAmp;
uniform float uWindLow;
uniform float uWindHigh;
varying vec3 vDp;
`;

const VERT_BEGIN = /* glsl */`
#include <begin_vertex>
vDp = position;
{
  float windMask = 1.0 - smoothstep(uWindLow, uWindHigh, position.y);
  vec3 windOff = vec3(
    sin(uTime * 2.1 + position.y * 2.7 + position.x * 2.3),
    0.3 * sin(uTime * 1.4 + position.z * 3.1 + position.y * 1.9),
    cos(uTime * 1.8 + position.x * 2.6 + position.y * 2.3)
  );
  transformed += windOff * windMask * uWindAmp;
}
`;

const FRAG_PARS = /* glsl */`
uniform float uTime;
uniform float uDissolve;
uniform float uFlash;
uniform float uGlow;
uniform float uRage;
uniform float uRim;
uniform vec3 uEdgeColor;
uniform vec3 uRageColor;
uniform vec3 uRimColor;
uniform vec3 uFlashColor;
uniform float uRageMul;
varying vec3 vDp;

float ashHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.23, 0.37));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float ashNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(ashHash(i + vec3(0.0, 0.0, 0.0)), ashHash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(ashHash(i + vec3(0.0, 1.0, 0.0)), ashHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(ashHash(i + vec3(0.0, 0.0, 1.0)), ashHash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(ashHash(i + vec3(0.0, 1.0, 1.0)), ashHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float ashDissolveField(vec3 p) {
  float d = ashNoise(p * 3.4 + vec3(0.0, 1.7, 4.1)) * 0.62 + ashNoise(p * 8.7 + vec3(2.3, 0.4, 1.1)) * 0.38;
  return clamp(d + (p.y - 0.9) * 0.1, 0.0, 1.0);
}
float ashEdgeGlow;
`;

const FRAG_DISSOLVE = /* glsl */`
#include <clipping_planes_fragment>
ashEdgeGlow = 0.0;
{
  float dn = ashDissolveField(vDp);
  float dThresh = uDissolve * 1.16 - 0.08;
  if (uDissolve > 0.001 && dn < dThresh) discard;
  float band = smoothstep(0.17, 0.0, dn - dThresh);
  ashEdgeGlow = band * smoothstep(0.0, 0.06, uDissolve) * (1.0 - smoothstep(0.88, 1.0, uDissolve));
}
`;

const FRAG_EMISSIVE = /* glsl */`
#include <emissivemap_fragment>
totalEmissiveRadiance *= uGlow;
totalEmissiveRadiance += uFlash * uFlashColor;
totalEmissiveRadiance += ashEdgeGlow * uEdgeColor * 4.2;
{
  vec3 vdir = normalize(vViewPosition);
  float fres = pow(1.0 - clamp(abs(dot(normal, vdir)), 0.0, 1.0), 2.0);
  totalEmissiveRadiance += uRage * uRageColor * (0.16 + 0.95 * fres) * uRageMul;
  totalEmissiveRadiance += uRim * uRimColor * (0.22 + 1.5 * pow(1.0 - clamp(abs(dot(normal, vdir)), 0.0, 1.0), 1.5));
}
`;

/**
 * Patch a MeshStandardMaterial with the combat shader (dissolve, flash, glow,
 * rage rim, rim-glow drive, cloth wind). `shared` is the per-character uniform
 * object from makeCharacterUniforms().
 */
export function patchCharacterMaterial(mat, shared, opts = {}) {
  const {
    edgeColor = [1.7, 0.72, 0.22],
    rageColor = [0.22, 0.82, 0.78],
    rageMul = 0.4,
    flashColor = [1.9, 1.5, 0.95],
    rimColor = [1.2, 0.6, 0.22],
  } = opts;

  const own = {
    uEdgeColor: { value: new THREE.Color().fromArray(edgeColor) },
    uRageColor: { value: new THREE.Color().fromArray(rageColor) },
    uFlashColor: { value: new THREE.Color().fromArray(flashColor) },
    uRimColor: { value: new THREE.Color().fromArray(rimColor) },
    uRim: { value: 0 },
    uRageMul: { value: rageMul },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.time;
    shader.uniforms.uDissolve = shared.dissolve;
    shader.uniforms.uFlash = shared.flash;
    shader.uniforms.uGlow = shared.glow;
    shader.uniforms.uRage = shared.rage;
    shader.uniforms.uWindAmp = shared.windAmp;
    shader.uniforms.uWindLow = shared.windLow;
    shader.uniforms.uWindHigh = shared.windHigh;
    Object.assign(shader.uniforms, own);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', VERT_BEGIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <clipping_planes_fragment>', FRAG_DISSOLVE)
      .replace('#include <emissivemap_fragment>', FRAG_EMISSIVE);
  };
  mat.customProgramCacheKey = () => 'ashen-combat-v3';
  mat.userData.rimUniform = own.uRim;
  mat.needsUpdate = true;
  return mat;
}

export { C as PALETTE };

// ── Additive sprite textures (shared) ────────────────────────────────────────
let _glowTex = null;
export function getGlowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.2)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c);
  _glowTex.colorSpace = THREE.SRGBColorSpace;
  _glowTex.needsUpdate = true;
  return _glowTex;
}

let _haloTex = null;
export function getHaloTexture() {
  if (_haloTex) return _haloTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.42, 'rgba(255,255,255,0)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.68, 'rgba(255,255,255,1)');
  g.addColorStop(0.8, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // faint corona rays
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + (i % 2) * 0.08;
    const len = S * (0.28 + (i % 3) * 0.06);
    const grd = ctx.createLinearGradient(
      S / 2 + Math.cos(a) * S * 0.2, S / 2 + Math.sin(a) * S * 0.2,
      S / 2 + Math.cos(a) * len, S / 2 + Math.sin(a) * len,
    );
    grd.addColorStop(0, 'rgba(255,255,255,0.55)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = grd;
    ctx.lineWidth = 2 + (i % 2);
    ctx.beginPath();
    ctx.moveTo(S / 2 + Math.cos(a) * S * 0.2, S / 2 + Math.sin(a) * S * 0.2);
    ctx.lineTo(S / 2 + Math.cos(a) * len, S / 2 + Math.sin(a) * len);
    ctx.stroke();
  }
  _haloTex = new THREE.CanvasTexture(c);
  _haloTex.colorSpace = THREE.SRGBColorSpace;
  _haloTex.needsUpdate = true;
  return _haloTex;
}
