// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Knight materials
//  Fully procedural PBR texture set (canvas generated, zero external assets):
//    tarnished dark steel, worn gold trim, leather, chainmail, oxblood cape
//    (with embroidered Eclipse sigil), lining, tabard, plume, rune-etched blade.
//  All textures are generated once and cached; materials are per-knight and
//  disposed through the returned dispose().
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';

// ── tiny deterministic math helpers ─────────────────────────────────────────
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function hash2i(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoiseTile(x, y, period, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const p = Math.max(1, period | 0);
  const x0 = ((ix % p) + p) % p, x1 = (x0 + 1) % p;
  const y0 = ((iy % p) + p) % p, y1 = (y0 + 1) % p;
  const a = hash2i(x0, y0, seed), b = hash2i(x1, y0, seed);
  const c = hash2i(x0, y1, seed), d = hash2i(x1, y1, seed);
  const ab = a + (b - a) * ux;
  const cd = c + (d - c) * ux;
  return ab + (cd - ab) * uy;
}
function fbmTile(u, v, period, octaves, seed) {
  let val = 0, amp = 0.5, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    val += amp * vnoiseTile(u * period * f, v * period * f, period * f, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return val / norm;
}
function ridgedTile(u, v, period, octaves, seed) {
  let val = 0, amp = 0.5, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    const n = vnoiseTile(u * period * f, v * period * f, period * f, seed + o * 17);
    val += amp * (1 - Math.abs(n * 2 - 1));
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return val / norm;
}
function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── canvas / texture plumbing ───────────────────────────────────────────────
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
/** Paint a canvas pixel by pixel. fn(x,y,u,v) -> [r,g,b] (0..255) or [r,g,b,a] */
function paint(w, h, fn) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  let i = 0;
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const col = fn(x, y, u, v);
      d[i++] = col[0]; d[i++] = col[1]; d[i++] = col[2]; d[i++] = col.length > 3 ? col[3] : 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
/** Grayscale height canvas from fn(x,y,u,v) -> 0..1 */
function heightCanvas(w, h, fn) {
  return paint(w, h, (x, y, u, v) => {
    const g = clamp01(fn(x, y, u, v)) * 255;
    return [g, g, g];
  });
}
/** Create a normal map canvas from a grayscale height canvas. Wraps seamlessly. */
function normalFromHeight(heightCv, strength = 4) {
  const w = heightCv.width, h = heightCv.height;
  const ctx = heightCv.getContext('2d');
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h);
  const octx = out.getContext('2d');
  const img = octx.createImageData(w, h);
  const d = img.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  let i = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hL = H(x - 1, y), hR = H(x + 1, y), hU = H(x, y - 1), hD = H(x, y + 1);
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= il; ny *= il; nz *= il;
      d[i++] = Math.round((nx * 0.5 + 0.5) * 255);
      d[i++] = Math.round((ny * 0.5 + 0.5) * 255);
      d[i++] = Math.round((nz * 0.5 + 0.5) * 255);
      d[i++] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}
/** Turn a grayscale canvas into a roughness map canvas (writes to RGB). */
function grayToRough(cv, lo = 0, hi = 1) {
  const w = cv.width, h = cv.height;
  const ctx = cv.getContext('2d');
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = Math.round((lo + (d[i] / 255) * (hi - lo)) * 255);
    d[i] = g; d[i + 1] = g; d[i + 2] = g;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
function toTex(canvas, { srgb = false, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

// ── heraldry: the Eclipse / Drowned Oath sigil ──────────────────────────────
/**
 * Draw the Ashen Vigil sigil: a crowned eclipse pierced by a downward sword.
 * cx, cy, r in canvas pixels. Style: { color, dark, alpha }.
 */
export function drawSigil(ctx, cx, cy, r, style = {}) {
  const color = style.color || '#c9a35a';
  const dark = style.dark || 'rgba(38,26,12,0.85)';
  const alpha = style.alpha ?? 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha *= alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const paintShape = (fn) => {
    ctx.save();
    ctx.translate(r * 0.035, r * 0.045);
    ctx.fillStyle = dark; ctx.strokeStyle = dark;
    fn();
    ctx.restore();
    ctx.fillStyle = color; ctx.strokeStyle = color;
    fn();
  };

  // Crown spikes on the upper arc
  paintShape(() => {
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      const a = -Math.PI / 2 + i * 0.44;
      const aL = a - 0.15, aR = a + 0.15;
      const r0 = r * 0.94, r1 = r * (i === 0 ? 1.32 : i === -1 || i === 1 ? 1.21 : 1.12);
      ctx.moveTo(Math.cos(aL) * r0, Math.sin(aL) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.lineTo(Math.cos(aR) * r0, Math.sin(aR) * r0);
      ctx.closePath();
    }
    ctx.fill();
  });

  // Outer ring
  paintShape(() => {
    ctx.lineWidth = r * 0.095;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.93, 0, Math.PI * 2);
    ctx.stroke();
  });
  // Inner hairline ring
  paintShape(() => {
    ctx.lineWidth = r * 0.028;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.79, 0, Math.PI * 2);
    ctx.stroke();
  });
  // Crescent (horns up), cradling the eclipse
  paintShape(() => {
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.66, Math.PI * 0.10, Math.PI * 0.90, false);
    ctx.arc(0, r * 0.30, r * 0.55, Math.PI * 0.86, Math.PI * 0.14, true);
    ctx.closePath();
    ctx.fill();
  });
  // Sun/eclipse disc
  paintShape(() => {
    ctx.beginPath();
    ctx.arc(0, r * 0.06, r * 0.27, 0, Math.PI * 2);
    ctx.fill();
  });
  // Sword (pommel at top, tip at bottom)
  paintShape(() => {
    ctx.beginPath();
    ctx.moveTo(-r * 0.082, -r * 0.20);
    ctx.lineTo(-r * 0.082, r * 0.70);
    ctx.lineTo(0, r * 0.96);
    ctx.lineTo(r * 0.082, r * 0.70);
    ctx.lineTo(r * 0.082, -r * 0.20);
    ctx.closePath();
    ctx.fill();
    // crossguard
    ctx.beginPath();
    ctx.moveTo(-r * 0.40, -r * 0.335);
    ctx.quadraticCurveTo(-r * 0.30, -r * 0.24, -r * 0.14, -r * 0.24);
    ctx.lineTo(-r * 0.14, -r * 0.14);
    ctx.lineTo(-r * 0.40, -r * 0.14);
    ctx.quadraticCurveTo(-r * 0.48, -r * 0.22, -r * 0.40, -r * 0.335);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(r * 0.40, -r * 0.335);
    ctx.quadraticCurveTo(r * 0.30, -r * 0.24, r * 0.14, -r * 0.24);
    ctx.lineTo(r * 0.14, -r * 0.14);
    ctx.lineTo(r * 0.40, -r * 0.14);
    ctx.quadraticCurveTo(r * 0.48, -r * 0.22, r * 0.40, -r * 0.335);
    ctx.closePath();
    ctx.fill();
    // grip
    ctx.fillRect(-r * 0.042, -r * 0.74, r * 0.084, r * 0.44);
    // pommel
    ctx.beginPath();
    ctx.arc(0, -r * 0.80, r * 0.095, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/** Distress a gold-thread layer: speckle erase + scratches (destination-out). */
function distressLayer(ctx, w, h, seed, amount = 0.55) {
  const rand = rng(seed);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  // blotchy wear
  for (let i = 0; i < 260; i++) {
    const x = rand() * w, y = rand() * h;
    const r = 1 + rand() * 9;
    ctx.globalAlpha = (0.15 + rand() * 0.55) * amount;
    ctx.beginPath();
    ctx.ellipse(x, y, r * (0.6 + rand()), r * (0.5 + rand() * 0.8), rand() * 3, 0, Math.PI * 2);
    ctx.fillStyle = '#000';
    ctx.fill();
  }
  // scuffs / pulled threads
  ctx.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const x = rand() * w, y = rand() * h;
    const len = 6 + rand() * 40;
    const a = rand() * Math.PI * 2;
    ctx.globalAlpha = 0.2 + rand() * 0.5;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 0.6 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.restore();
}

// ── texture generators ──────────────────────────────────────────────────────

function genSteel() {
  const W = 512, H = 512;
  const albedo = paint(W, H, (x, y, u, v) => {
    const n1 = fbmTile(u * 5, v * 5, 5, 4, 11);       // large patina clouds
    const n2 = fbmTile(u * 14, v * 14, 14, 3, 23);   // medium mottle
    const n3 = fbmTile(u * 52, v * 52, 52, 2, 37);   // fine grain
    let r = 0.35 + 0.07 * n2 + 0.035 * n1, g = r + 0.02, b = r + 0.05; // cool blue-grey steel
    // warm tarnish patches (subtle)
    const tarn = smoothstep(0.56, 0.9, n1) * 0.5;
    r = lerp(r, 0.43, tarn); g = lerp(g, 0.35, tarn); b = lerp(b, 0.26, tarn);
    // dark grime blotches
    const grime = smoothstep(0.66, 0.9, 1 - n2) * 0.45;
    r *= 1 - grime * 0.55; g *= 1 - grime * 0.52; b *= 1 - grime * 0.46;
    // fine grain
    const gr = (n3 - 0.5) * 0.06;
    r += gr; g += gr; b += gr;
    return [clamp01(r) * 255, clamp01(g) * 255, clamp01(b) * 255];
  });
  {
    const ctx = albedo.getContext('2d');
    const rand = rng(77);
    // brushed & scratched passes
    for (let i = 0; i < 150; i++) {
      const x = rand() * W, y = rand() * H;
      const a = (rand() - 0.5) * 0.9 + (rand() < 0.3 ? Math.PI / 2 : 0);
      const len = 8 + rand() * 80;
      ctx.strokeStyle = rand() < 0.72 ? `rgba(212,216,222,${0.04 + rand() * 0.18})` : `rgba(14,16,20,${0.08 + rand() * 0.24})`;
      ctx.lineWidth = 0.5 + rand() * 1.0;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
    // rust specks
    for (let i = 0; i < 70; i++) {
      const x = rand() * W, y = rand() * H;
      ctx.fillStyle = `rgba(${120 + rand() * 40},${62 + rand() * 24},${24 + rand() * 16},${0.06 + rand() * 0.2})`;
      ctx.beginPath(); ctx.arc(x, y, 0.7 + rand() * 2.2, 0, Math.PI * 2); ctx.fill();
    }
    // a few deep gouges
    for (let i = 0; i < 12; i++) {
      const x = rand() * W, y = rand() * H;
      const a = rand() * Math.PI * 2;
      const len = 20 + rand() * 70;
      ctx.strokeStyle = `rgba(8,9,12,${0.3 + rand() * 0.3})`;
      ctx.lineWidth = 0.8 + rand() * 1.3;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
      ctx.strokeStyle = `rgba(200,204,210,${0.1 + rand() * 0.14})`;
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(x + 1, y + 1.4); ctx.lineTo(x + Math.cos(a) * len + 1, y + Math.sin(a) * len + 1.4); ctx.stroke();
    }
  }

  // Height → normal: gentle forged undulation + scratches (no pebbling)
  const height = heightCanvas(W, H, (x, y, u, v) => {
    const dent = fbmTile(u * 7, v * 7, 7, 3, 51);
    const fine = fbmTile(u * 34, v * 34, 34, 2, 61);
    const brush = fbmTile(u * 10, v * 64, 64, 2, 71);
    return 0.5 + (dent - 0.5) * 0.26 + (fine - 0.5) * 0.08 + (brush - 0.5) * 0.08;
  });
  {
    const ctx = height.getContext('2d');
    const rand = rng(131);
    for (let i = 0; i < 110; i++) {
      const x = rand() * W, y = rand() * H;
      const a = (rand() - 0.5) * 1.0;
      const len = 10 + rand() * 80;
      ctx.strokeStyle = `rgba(20,20,20,${0.25 + rand() * 0.45})`;
      ctx.lineWidth = 0.6 + rand() * 1.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
  }
  const normal = normalFromHeight(height, 2.6);

  // Roughness: glossy tarnished steel with rougher patina
  const rough = paint(W, H, (x, y, u, v) => {
    const n1 = fbmTile(u * 5, v * 5, 5, 4, 11);
    const n2 = fbmTile(u * 14, v * 14, 14, 3, 23);
    const n3 = fbmTile(u * 52, v * 52, 52, 2, 37);
    let r = 0.3 + 0.16 * n2 + 0.16 * smoothstep(0.5, 0.85, n1) - 0.08 * (1 - n2) + (n3 - 0.5) * 0.08;
    r = clamp01(r);
    const g = Math.round(r * 255);
    return [g, g, g];
  });
  {
    const ctx = rough.getContext('2d');
    const rand = rng(211);
    for (let i = 0; i < 80; i++) {
      const x = rand() * W, y = rand() * H;
      const a = (rand() - 0.5) * 1.0;
      const len = 12 + rand() * 60;
      ctx.strokeStyle = `rgba(60,60,60,${0.15 + rand() * 0.3})`;
      ctx.lineWidth = 0.6 + rand() * 1.0;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
  }
  return { albedo, normal, rough };
}

function genGold() {
  const W = 512, H = 512;
  const albedo = paint(W, H, (x, y, u, v) => {
    const n1 = fbmTile(u * 6, v * 6, 6, 4, 113);
    const n2 = fbmTile(u * 16, v * 16, 16, 3, 127);
    const n3 = fbmTile(u * 46, v * 46, 46, 2, 139);
    // antique brass / worn gold
    let r = 0.79 + 0.07 * n2, g = 0.70 + 0.06 * n2, b = 0.46 + 0.05 * n2;
    // tarnish / dirt in recesses
    const tarn = smoothstep(0.5, 0.86, n1) * 0.72;
    r = lerp(r, 0.47, tarn); g = lerp(g, 0.40, tarn); b = lerp(b, 0.25, tarn);
    // bright worn highlights
    const wear = smoothstep(0.68, 0.94, n2) * 0.42;
    r = lerp(r, 0.96, wear); g = lerp(g, 0.89, wear); b = lerp(b, 0.68, wear);
    const gr = (n3 - 0.5) * 0.07;
    return [clamp01(r + gr) * 255, clamp01(g + gr) * 255, clamp01(b + gr * 0.6) * 255];
  });
  {
    const ctx = albedo.getContext('2d');
    const rand = rng(311);
    for (let i = 0; i < 90; i++) {
      const x = rand() * W, y = rand() * H;
      const a = rand() * Math.PI * 2;
      const len = 6 + rand() * 50;
      ctx.strokeStyle = rand() < 0.55 ? `rgba(248,234,190,${0.06 + rand() * 0.2})` : `rgba(56,42,22,${0.1 + rand() * 0.28})`;
      ctx.lineWidth = 0.5 + rand() * 0.9;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
    for (let i = 0; i < 60; i++) {
      const x = rand() * W, y = rand() * H;
      ctx.fillStyle = `rgba(50,36,18,${0.12 + rand() * 0.28})`;
      ctx.beginPath(); ctx.arc(x, y, 0.6 + rand() * 1.6, 0, Math.PI * 2); ctx.fill();
    }
  }
  const height = heightCanvas(W, H, (x, y, u, v) => {
    const dent = fbmTile(u * 9, v * 9, 9, 3, 161);
    const fine = fbmTile(u * 40, v * 40, 40, 2, 173);
    return 0.5 + (dent - 0.5) * 0.24 + (fine - 0.5) * 0.12;
  });
  {
    const ctx = height.getContext('2d');
    const rand = rng(331);
    for (let i = 0; i < 90; i++) {
      const x = rand() * W, y = rand() * H;
      const a = rand() * Math.PI * 2;
      const len = 8 + rand() * 55;
      ctx.strokeStyle = `rgba(18,18,18,${0.28 + rand() * 0.36})`;
      ctx.lineWidth = 0.6 + rand() * 1.0;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
  }
  const normal = normalFromHeight(height, 2.3);
  const rough = paint(W, H, (x, y, u, v) => {
    const n1 = fbmTile(u * 6, v * 6, 6, 4, 113);
    const n2 = fbmTile(u * 16, v * 16, 16, 3, 127);
    const r = clamp01(0.27 + 0.22 * smoothstep(0.45, 0.85, n1) + 0.12 * (1 - n2) + 0.07 * n2);
    const g = Math.round(r * 255);
    return [g, g, g];
  });
  return { albedo, normal, rough };
}

function genLeather() {
  const W = 256, H = 256;
  const albedo = paint(W, H, (x, y, u, v) => {
    const n1 = fbmTile(u * 7, v * 7, 7, 4, 211);
    const grain = ridgedTile(u * 34, v * 34, 34, 3, 223);
    const n3 = fbmTile(u * 5, v * 5, 5, 3, 227);
    let r = 0.22 + 0.09 * n3 + 0.08 * grain, g = r * 0.74, b = r * 0.56;
    const scuff = smoothstep(0.66, 0.92, n1) * 0.55;
    r = lerp(r, 0.46, scuff); g = lerp(g, 0.35, scuff); b = lerp(b, 0.25, scuff);
    const dark = smoothstep(0.6, 0.9, 1 - n1) * 0.5;
    r *= 1 - dark * 0.55; g *= 1 - dark * 0.55; b *= 1 - dark * 0.5;
    return [clamp01(r) * 255, clamp01(g) * 255, clamp01(b) * 255];
  });
  const height = heightCanvas(W, H, (x, y, u, v) => {
    const grain = ridgedTile(u * 30, v * 30, 30, 3, 241);
    const crease = ridgedTile(u * 9, v * 9, 9, 3, 251);
    return 0.5 + (grain - 0.5) * 0.55 + (crease - 0.5) * 0.35;
  });
  const normal = normalFromHeight(height, 4.2);
  const rough = paint(W, H, (x, y, u, v) => {
    const n1 = fbmTile(u * 7, v * 7, 7, 3, 211);
    const r = clamp01(0.62 + 0.2 * n1 + 0.1 * fbmTile(u * 30, v * 30, 30, 2, 223));
    const g = Math.round(r * 255);
    return [g, g, g];
  });
  return { albedo, normal, rough };
}

function genMail() {
  const W = 512, H = 512;
  // Staggered interlocking rings → height
  const cols = 26, rows = 24;
  const ringHeight = (u, v) => {
    const px = u * cols, py = v * rows;
    let best = 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cx = Math.round(px + ox * 0.5) + 0.5 * (((Math.round(py + oy) % 2) + 2) % 2);
        const cy = Math.round(py + oy) + 0.0;
        const dx = (px - cx) * 1.0, dy = (py - cy) * 1.0;
        const d = Math.sqrt(dx * dx + dy * dy);
        const R = 0.46, rr = 0.17;
        const t = (d - R) / rr;
        if (Math.abs(t) < 1) {
          const h = Math.sqrt(1 - t * t);
          if (h > best) best = h;
        }
      }
    }
    return best;
  };
  const height = heightCanvas(W, H, (x, y, u, v) => {
    // pixel-space rings for crispness
    const cell = 20;
    const row = Math.floor(y / cell);
    const off = (row % 2) * cell * 0.5;
    const ry = (y % cell) / cell - 0.5;
    let best = 0;
    for (let k = -1; k <= 1; k++) {
      const cxp = (Math.floor((x - off) / cell) + k) * cell + off + cell * 0.5;
      const dx = (x - cxp) / cell;
      const d = Math.sqrt(dx * dx + ry * ry * 0.92);
      const R = 0.46, rr = 0.16;
      const t = (d - R) / rr;
      if (Math.abs(t) < 1) {
        const h = Math.sqrt(1 - t * t);
        if (h > best) best = h;
      }
    }
    return best;
  });
  const normal = normalFromHeight(height, 7.0);
  const hData = height.getContext('2d').getImageData(0, 0, W, H).data;
  const albedo = paint(W, H, (x, y, u, v) => {
    const h = hData[(y * W + x) * 4] / 255;
    const n = fbmTile(u * 12, v * 12, 12, 2, 271);
    const base = 0.10 + h * 0.42 + (n - 0.5) * 0.1;
    return [clamp01(base * 0.95) * 255, clamp01(base * 1.0) * 255, clamp01(base * 1.1) * 255];
  });
  const rough = paint(W, H, (x, y, u, v) => {
    const h = hData[(y * W + x) * 4] / 255;
    const r = clamp01(0.62 - h * 0.32 + fbmTile(u * 10, v * 10, 10, 2, 281) * 0.1);
    const g = Math.round(r * 255);
    return [g, g, g];
  });
  return { albedo, normal, rough };
}

/** The blade: rune-etched dark steel with honed edges. UV: u across width, v along length. */
function genBlade() {
  const W = 512, H = 1024;
  // 1) Rune mask (transparent bg, white strokes; canvas y = (1 - v) * H, so tip at top)
  const maskCv = makeCanvas(W, H);
  const mctx = maskCv.getContext('2d');
  mctx.strokeStyle = '#fff';
  mctx.fillStyle = '#fff';
  mctx.lineCap = 'round';
  mctx.lineJoin = 'round';
  const glyphs = [
    [[[-0.55, -1], [-0.55, 1]], [[-0.55, -0.65], [0.55, -0.1]], [[-0.55, 0.4], [0.55, 1]]],
    [[[-0.5, -1], [0.5, 0]], [[0.5, 0], [-0.5, 1]], [[-0.5, 0], [0.5, 0]]],
    [[[0, -1], [0, 1]], [[-0.55, -0.5], [0.55, -0.5]], [[-0.55, 0.55], [0.55, 0.55]]],
    [[[-0.55, 1], [0, -1]], [[0, -1], [0.55, 1]], [[-0.3, 0.35], [0.3, 0.35]]],
    [[[-0.55, -1], [0.55, -0.35]], [[-0.55, 0], [0.55, 0.65]], [[-0.55, 1], [0.55, 1]]],
    [[[0, -1], [0.55, -0.35]], [[0.55, -0.35], [-0.55, 0.35]], [[-0.55, 0.35], [0.55, 1]]],
    [[[-0.55, -1], [-0.55, 1]], [[-0.55, -1], [0.55, -0.35]], [[-0.55, 1], [0.55, 0.35]]],
    [[[-0.55, -0.6], [0.55, -1]], [[-0.55, 0.6], [0.55, 1]], [[-0.55, -0.6], [-0.55, 0.6]]],
    [[[0, -1], [0, 1]], [[0, -1], [0.55, -0.5]], [[-0.55, 0.5], [0, 1]]],
    [[[-0.55, -1], [0.55, 0]], [[-0.55, 1], [0.55, 0]], [[-0.55, 0], [0.55, 0]]],
    [[[-0.55, 0], [0, -1]], [[0, -1], [0.55, 0]], [[0, -1], [0, 0.5]], [[-0.4, 0.8], [0.4, 1]]],
    [[[-0.55, -1], [0.55, -1], [0.55, 0], [-0.55, 0]], [[-0.55, 0], [0.55, 1]]],
  ];
  const drawGlyph = (ctx, idx, cx, cy, sc, lw) => {
    ctx.lineWidth = lw;
    for (const path of glyphs[((idx % glyphs.length) + glyphs.length) % glyphs.length]) {
      ctx.beginPath();
      for (let i = 0; i < path.length; i++) {
        const px = cx + path[i][0] * sc, py = cy + path[i][1] * sc;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  };
  // main rune column down the fuller (v from 0.16 → 0.82)
  const runeCount = 13;
  for (let i = 0; i < runeCount; i++) {
    const t = i / (runeCount - 1);
    const y = lerp(H * 0.85, H * 0.17, t);
    const idx = (i * 5 + 2) % glyphs.length;
    const sc = 18 - t * 4;
    drawGlyph(mctx, idx, 256, y, sc, 5.4);
    if (i < runeCount - 1) {
      const y2 = lerp(H * 0.85, H * 0.17, (i + 0.5) / (runeCount - 1));
      mctx.beginPath();
      mctx.arc(256, y2, 2.6, 0, Math.PI * 2);
      mctx.fill();
    }
  }
  // rune ring near the ricasso
  mctx.lineWidth = 5;
  mctx.beginPath(); mctx.arc(256, H * 0.93, 34, 0, Math.PI * 2); mctx.stroke();
  mctx.lineWidth = 2.4;
  mctx.beginPath(); mctx.arc(256, H * 0.93, 23, 0, Math.PI * 2); mctx.stroke();
  drawGlyph(mctx, 3, 256, H * 0.93, 12, 4.4);
  // tiny edge glyphs near the base
  for (let s = -1; s <= 1; s += 2) {
    for (let i = 0; i < 3; i++) {
      drawGlyph(mctx, i * 3 + s + 4, 256 + s * 150, H * (0.88 - i * 0.045), 9, 3.4);
    }
  }
  const maskData = mctx.getImageData(0, 0, W, H).data;
  const mAt = (x, y) => maskData[(y * W + x) * 4 + 3] / 255;

  // 2) Emission: orange halo + hot ember core
  const tintCv = makeCanvas(W, H);
  {
    const tctx = tintCv.getContext('2d');
    tctx.drawImage(maskCv, 0, 0);
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = '#ff8a38';
    tctx.fillRect(0, 0, W, H);
  }
  const emitCv = makeCanvas(W, H);
  {
    const ectx = emitCv.getContext('2d');
    ectx.fillStyle = '#000';
    ectx.fillRect(0, 0, W, H);
    ectx.globalCompositeOperation = 'lighter';
    ectx.filter = 'blur(9px)';
    ectx.globalAlpha = 0.85;
    ectx.drawImage(tintCv, 0, 0);
    ectx.filter = 'blur(3px)';
    ectx.globalAlpha = 1;
    ectx.drawImage(tintCv, 0, 0);
    ectx.filter = 'blur(0.6px)';
    ectx.drawImage(maskCv, 0, 0);
    ectx.filter = 'none';
    ectx.globalAlpha = 1;
    ectx.globalCompositeOperation = 'source-over';
  }

  // 3) Albedo: honed silver edges, dark fuller, damascus ripple, gold rune inlay
  const albedo = paint(W, H, (x, y, u, v) => {
    const m = mAt(x, y);
    const edge = Math.min(1, Math.max(smoothstep(0.19, 0.04, u), smoothstep(0.81, 0.96, u)));
    const fuller = smoothstep(0.33, 0.43, u) * smoothstep(0.67, 0.57, u);
    const n1 = fbmTile(u * 5, v * 3, 5, 3, 401);
    const brush = fbmTile(u * 46, v * 9, 46, 2, 409);
    const dam = 0.5 + 0.5 * Math.sin(v * 62 + Math.sin(v * 21 + u * 8) * 2.4 + u * 12);
    let base = 0.4 + 0.08 * n1 + 0.07 * (brush - 0.5) + 0.09 * (dam - 0.5);
    base = lerp(base, 0.2 + 0.05 * n1, fuller * 0.85);
    base = lerp(base, 0.72 + 0.08 * brush, edge * 0.92);
    let r = base * 0.94, g = base * 0.99, b = base * 1.08;
    // rune inlay: warm gold
    r = lerp(r, 0.97, m); g = lerp(g, 0.72, m); b = lerp(b, 0.36, m);
    return [clamp01(r) * 255, clamp01(g) * 255, clamp01(b) * 255];
  });

  // 4) Normal: brushed steel + engraved runes
  const height = heightCanvas(W, H, (x, y, u, v) => {
    const m = mAt(x, y);
    const brush = fbmTile(u * 6, v * 80, 80, 2, 431);
    const ripple = fbmTile(u * 20, v * 9, 20, 3, 439);
    const fuller = smoothstep(0.34, 0.44, u) * smoothstep(0.66, 0.56, u);
    return 0.5 + (brush - 0.5) * 0.16 + (ripple - 0.5) * 0.26 - fuller * 0.1 - m * 0.6;
  });
  const normal = normalFromHeight(height, 2.6);

  // 5) Roughness: honed edges glossy, fuller rough
  const rough = paint(W, H, (x, y, u, v) => {
    const m = mAt(x, y);
    const edge = Math.min(1, Math.max(smoothstep(0.19, 0.04, u), smoothstep(0.81, 0.96, u)));
    let r = 0.52 + 0.1 * fbmTile(u * 8, v * 6, 8, 3, 443);
    r = lerp(r, 0.28, edge * 0.9);
    r = lerp(r, 0.34, m);
    const g = Math.round(clamp01(r) * 255);
    return [g, g, g];
  });

  return { albedo, normal, rough, emissive: emitCv };
}

function genCapeOuter() {
  const W = 512, H = 1024;
  const albedo = paint(W, H, (x, y, u, v) => {
    // v=0 top (shoulders) .. v=1 hem; canvas y = (1-v)*H → hem at top rows
    const n1 = fbmTile(u * 4, v * 4, 4, 4, 501);
    const n2 = fbmTile(u * 11, v * 11, 11, 3, 509);
    const n3 = fbmTile(u * 44, v * 44, 44, 2, 517);
    // vertical fold shading
    const fold = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 5.0 + n1 * 3.4 + v * 1.2);
    const fold2 = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 2.0 - n1 * 2.0 + 0.7);
    let r = 0.20 + 0.16 * n2 + 0.08 * n1;
    let g = 0.028 + 0.045 * n2 + 0.02 * n1;
    let b = 0.030 + 0.040 * n2 + 0.018 * n1;
    // worn / faded folds catching light
    const worn = smoothstep(0.55, 0.95, fold * 0.6 + n2 * 0.5) * 0.5;
    r = lerp(r, 0.46, worn * 0.55); g = lerp(g, 0.115, worn * 0.55); b = lerp(b, 0.085, worn * 0.55);
    // crease darkening
    const shade = 0.62 + 0.46 * (0.55 * fold + 0.45 * fold2);
    r *= shade; g *= shade; b *= shade;
    // grime & ash toward the hem, and darker under the mantle at the top
    const hem = smoothstep(0.72, 1.0, v);
    r = lerp(r, 0.16, hem * 0.62); g = lerp(g, 0.105, hem * 0.74); b = lerp(b, 0.075, hem * 0.74);
    const top = 1 - smoothstep(0.0, 0.12, v);
    r *= 1 - top * 0.42; g *= 1 - top * 0.42; b *= 1 - top * 0.42;
    // stains
    const stain = smoothstep(0.6, 0.88, fbmTile(u * 6, v * 9, 6, 3, 523));
    r *= 1 - stain * 0.35; g *= 1 - stain * 0.3; b *= 1 - stain * 0.3;
    const gr = (n3 - 0.5) * 0.06;
    return [clamp01(r + gr) * 255, clamp01(g + gr * 0.4) * 255, clamp01(b + gr * 0.4) * 255];
  });

  // Embroidery layer (gold-thread sigil, border band, edge lines) on temp canvas
  const embCv = makeCanvas(W, H);
  const ectx = embCv.getContext('2d');
  const gold = '#d7b46a';
  // central sigil: v≈0.43 → y = (1-0.43)*H
  const sigY = (1 - 0.43) * H;
  drawSigil(ectx, W * 0.5, sigY, W * 0.225, { color: gold, dark: 'rgba(30,18,8,0.9)' });
  // border band above the hem (~v 0.80-0.845)
  const bandY1 = (1 - 0.795) * H, bandY2 = (1 - 0.842) * H;
  ectx.strokeStyle = gold; ectx.lineWidth = 3.2;
  ectx.beginPath(); ectx.moveTo(W * 0.06, bandY1); ectx.lineTo(W * 0.94, bandY1); ectx.stroke();
  ectx.beginPath(); ectx.moveTo(W * 0.06, bandY2); ectx.lineTo(W * 0.94, bandY2); ectx.stroke();
  ectx.lineWidth = 2.2;
  for (let i = 0; i < 13; i++) {
    const cx = W * (0.10 + i * 0.0667);
    const cy = (bandY1 + bandY2) / 2;
    const rr = 9;
    ectx.beginPath();
    ectx.moveTo(cx, cy - rr); ectx.lineTo(cx + rr, cy); ectx.lineTo(cx, cy + rr); ectx.lineTo(cx - rr, cy); ectx.closePath();
    ectx.stroke();
    ectx.beginPath(); ectx.arc(cx, cy, 2.6, 0, Math.PI * 2); ectx.fillStyle = gold; ectx.fill();
  }
  // side edge lines
  ectx.lineWidth = 2.4;
  for (const sx of [0.045, 0.955]) {
    ectx.beginPath(); ectx.moveTo(W * sx, (1 - 0.86) * H); ectx.lineTo(W * sx, (1 - 0.08) * H); ectx.stroke();
  }
  distressLayer(ectx, W, H, 601, 0.85);
  // composite embroidery over albedo with weave-like drop shadow
  {
    const ctx = albedo.getContext('2d');
    ctx.save();
    ctx.globalAlpha = 0.82;
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 1.5;
    ctx.drawImage(embCv, 0, 0);
    ctx.restore();
    // woven horizontal micro-lines to integrate threads
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const rand = rng(611);
    for (let i = 0; i < 1400; i++) {
      const yy = rand() * H;
      ctx.strokeStyle = `rgba(0,0,0,${0.04 + rand() * 0.06})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke();
    }
    ctx.restore();
  }

  // Normal map: twill weave + long folds + embroidery relief
  const embData = ectx.getImageData(0, 0, W, H).data;
  const height = heightCanvas(W, H, (x, y, u, v) => {
    const emb = embData[(y * W + x) * 4 + 3] / 255;
    const weave = Math.sin((x + y) * 1.15) * 0.5 + Math.sin((x - y * 0.8) * 0.75) * 0.3;
    const fold = fbmTile(u * 5.2, v * 2.0, 5, 3, 531);
    const wrinkle = fbmTile(u * 14, v * 7, 14, 2, 541);
    return 0.5 + weave * 0.14 + (fold - 0.5) * 0.62 + (wrinkle - 0.5) * 0.22 + emb * 0.35;
  });
  const normal = normalFromHeight(height, 5.2);

  const rough = paint(W, H, (x, y, u, v) => {
    const n = fbmTile(u * 6, v * 6, 6, 3, 551);
    const hem = smoothstep(0.72, 1.0, v);
    const r = clamp01(0.78 + 0.12 * n + hem * 0.06);
    const g = Math.round(r * 255);
    return [g, g, g];
  });
  return { albedo, normal, rough };
}

function genCapeLining() {
  const W = 256, H = 512;
  const albedo = paint(W, H, (x, y, u, v) => {
    const n1 = fbmTile(u * 5, v * 5, 5, 3, 701);
    const n2 = fbmTile(u * 16, v * 16, 16, 2, 709);
    let r = 0.085 + 0.09 * n1, g = 0.062 + 0.065 * n1, b = 0.066 + 0.06 * n1;
    // faint quilted diamond
    const q = Math.abs(((u * 9 + v * 9) % 1) - 0.5) + Math.abs(((u * 9 - v * 9) % 1 + 1) % 1 - 0.5);
    const seam = smoothstep(0.48, 0.5, q) * 0.25;
    r *= 1 - seam; g *= 1 - seam; b *= 1 - seam;
    const hem = smoothstep(0.74, 1.0, v);
    r = lerp(r, 0.12, hem * 0.5); g = lerp(g, 0.085, hem * 0.5); b = lerp(b, 0.07, hem * 0.5);
    const gr = (n2 - 0.5) * 0.03;
    return [clamp01(r + gr) * 255, clamp01(g + gr) * 255, clamp01(b + gr) * 255];
  });
  const height = heightCanvas(W, H, (x, y, u, v) => {
    const weave = Math.sin((x + y) * 0.9) * 0.5 + Math.sin((x - y) * 0.9) * 0.35;
    const fold = fbmTile(u * 5, v * 2.2, 5, 3, 721);
    const q = Math.abs(((u * 6 + v * 6) % 1) - 0.5) + Math.abs(((u * 6 - v * 6) % 1 + 1) % 1 - 0.5);
    return 0.5 + weave * 0.12 + (fold - 0.5) * 0.6 - smoothstep(0.47, 0.5, q) * 0.2;
  });
  const normal = normalFromHeight(height, 4.6);
  return { albedo, normal };
}

function genTabard() {
  const W = 256, H = 512;
  const albedo = paint(W, H, (x, y, u, v) => {
    const n1 = fbmTile(u * 4, v * 4, 4, 4, 801);
    const n2 = fbmTile(u * 12, v * 12, 12, 3, 809);
    const n3 = fbmTile(u * 42, v * 42, 42, 2, 817);
    const fold = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 2.2 + n1 * 2.6);
    let r = 0.30 + 0.12 * n2 + 0.06 * n1;
    let g = 0.042 + 0.03 * n2 + 0.012 * n1;
    let b = 0.040 + 0.028 * n2 + 0.01 * n1;
    const worn = smoothstep(0.58, 0.95, fold * 0.65 + n2 * 0.45) * 0.5;
    r = lerp(r, 0.52, worn * 0.5); g = lerp(g, 0.13, worn * 0.5); b = lerp(b, 0.095, worn * 0.5);
    const shade = 0.66 + 0.4 * fold;
    r *= shade; g *= shade; b *= shade;
    const hem = smoothstep(0.70, 1.0, v);
    r = lerp(r, 0.15, hem * 0.65); g = lerp(g, 0.10, hem * 0.72); b = lerp(b, 0.07, hem * 0.72);
    const gr = (n3 - 0.5) * 0.05;
    return [clamp01(r + gr) * 255, clamp01(g + gr * 0.4) * 255, clamp01(b + gr * 0.4) * 255];
  });
  // embroidery
  const embCv = makeCanvas(W, H);
  const ectx = embCv.getContext('2d');
  const gold = '#d9b972';
  drawSigil(ectx, W * 0.5, (1 - 0.40) * H, W * 0.31, { color: gold, dark: 'rgba(28,16,8,0.9)' });
  ectx.strokeStyle = gold; ectx.lineWidth = 3;
  for (const sx of [0.10, 0.90]) {
    ectx.beginPath(); ectx.moveTo(W * sx, H * 0.06); ectx.lineTo(W * sx, H * 0.86); ectx.stroke();
  }
  ectx.lineWidth = 2.6;
  ectx.beginPath(); ectx.moveTo(W * 0.10, H * 0.865); ectx.lineTo(W * 0.90, H * 0.865); ectx.stroke();
  distressLayer(ectx, W, H, 821, 0.8);
  {
    const ctx = albedo.getContext('2d');
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 1.5; ctx.shadowOffsetY = 1;
    ctx.drawImage(embCv, 0, 0);
    ctx.restore();
  }
  const embData = ectx.getImageData(0, 0, W, H).data;
  const height = heightCanvas(W, H, (x, y, u, v) => {
    const emb = embData[(y * W + x) * 4 + 3] / 255;
    const weave = Math.sin((x + y) * 1.4) * 0.5 + Math.sin((x - y) * 0.9) * 0.3;
    const fold = fbmTile(u * 4.5, v * 2.0, 4, 3, 831);
    return 0.5 + weave * 0.16 + (fold - 0.5) * 0.55 + emb * 0.35;
  });
  const normal = normalFromHeight(height, 4.6);
  return { albedo, normal };
}

function genPlume() {
  const W = 128, H = 256;
  const albedo = paint(W, H, (x, y, u, v) => {
    // strands along v
    const s1 = fbmTile(u * 26, v * 2.2, 26, 3, 901);
    const s2 = fbmTile(u * 60, v * 1.5, 60, 2, 909);
    const t = 0.25 + 0.65 * s1 + 0.2 * s2;
    // dark oxblood-black feathers with ember-red crests
    let r = 0.10 + 0.36 * t, g = 0.022 + 0.075 * t, b = 0.024 + 0.06 * t;
    const tip = smoothstep(0.55, 1.0, v);
    r = lerp(r, 0.42, tip * 0.35); g = lerp(g, 0.10, tip * 0.35); b = lerp(b, 0.06, tip * 0.35);
    return [clamp01(r) * 255, clamp01(g) * 255, clamp01(b) * 255];
  });
  const height = heightCanvas(W, H, (x, y, u, v) => {
    const s1 = fbmTile(u * 26, v * 2.2, 26, 3, 901);
    const s2 = fbmTile(u * 70, v * 1.6, 70, 2, 911);
    return 0.35 + 0.4 * s1 + 0.25 * s2;
  });
  const normal = normalFromHeight(height, 5.0);
  return { albedo, normal };
}

// ── cache ───────────────────────────────────────────────────────────────────
const TEX = new Map();
const RAW = new Map();
function cached(key, make) {
  if (!TEX.has(key)) TEX.set(key, make());
  return TEX.get(key);
}
function texSet(key, make) {
  return cached(key, () => {
    const raw = make();
    RAW.set(key, raw);
    const set = {};
    for (const k of Object.keys(raw)) {
      if (k === 'emissive') set[k] = toTex(raw[k], { srgb: true, repeat: false, aniso: 8 });
      else if (k === 'albedo') set[k] = toTex(raw[k], { srgb: true, repeat: true, aniso: 8 });
      else if (k === 'normal') set[k] = toTex(raw[k], { srgb: false, repeat: true, aniso: 8 });
      else if (k === 'rough') set[k] = toTex(raw[k], { srgb: false, repeat: true, aniso: 8 });
    }
    return set;
  });
}

/**
 * Build the full material set for the knight.
 * @param {{ envIntensity?: number }} opts
 */
export function createKnightMaterials(opts = {}) {
  const env = opts.envIntensity ?? 1.0;
  const T0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const timings = {};
  const timed = (key, fn) => {
    const t = typeof performance !== 'undefined' ? performance.now() : 0;
    const v = texSet(key, fn);
    timings[key] = Math.round((typeof performance !== 'undefined' ? performance.now() : 0) - t);
    return v;
  };
  const steelT = timed('steel', genSteel);
  const goldT = timed('gold', genGold);
  const leatherT = timed('leather', genLeather);
  const mailT = timed('mail', genMail);
  const bladeT = timed('blade', genBlade);
  const capeT = timed('cape', genCapeOuter);
  const liningT = timed('lining', genCapeLining);
  const tabardT = timed('tabard', genTabard);
  const plumeT = timed('plume', genPlume);
  if (typeof window !== 'undefined') {
    window.__KNIGHT_TEX_TIMINGS = timings;
    window.__KNIGHT_TEX_TOTAL = Math.round((typeof performance !== 'undefined' ? performance.now() : 0) - T0);
  }

  const steel = new THREE.MeshStandardMaterial({
    name: 'knight-steel',
    map: steelT.albedo,
    normalMap: steelT.normal,
    normalScale: new THREE.Vector2(0.82, 0.82),
    roughnessMap: steelT.rough,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.95 * env,
    color: 0xffffff,
  });

  const steelDark = new THREE.MeshStandardMaterial({
    name: 'knight-steel-dark',
    map: steelT.albedo,
    normalMap: steelT.normal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: steelT.rough,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.8 * env,
    color: 0x8f939a,
  });

  const gold = new THREE.MeshStandardMaterial({
    name: 'knight-gold',
    map: goldT.albedo,
    normalMap: goldT.normal,
    normalScale: new THREE.Vector2(0.78, 0.78),
    roughnessMap: goldT.rough,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.75 * env,
    color: 0xffffff,
  });

  const leather = new THREE.MeshStandardMaterial({
    name: 'knight-leather',
    map: leatherT.albedo,
    normalMap: leatherT.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: leatherT.rough,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.9 * env,
    color: 0xffffff,
  });

  const mail = new THREE.MeshStandardMaterial({
    name: 'knight-mail',
    map: mailT.albedo,
    normalMap: mailT.normal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: mailT.rough,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.7 * env,
    color: 0xc8ccd4,
  });

  const capeOuter = new THREE.MeshPhysicalMaterial({
    name: 'knight-cape-outer',
    map: capeT.albedo,
    normalMap: capeT.normal,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: capeT.rough,
    roughness: 1.0,
    metalness: 0.0,
    sheen: 0.4,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(0x7a2e24),
    envMapIntensity: 0.85 * env,
    side: THREE.FrontSide,
  });

  const capeLining = new THREE.MeshStandardMaterial({
    name: 'knight-cape-lining',
    map: liningT.albedo,
    normalMap: liningT.normal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.55 * env,
    side: THREE.FrontSide,
  });

  const tabard = new THREE.MeshPhysicalMaterial({
    name: 'knight-tabard',
    map: tabardT.albedo,
    normalMap: tabardT.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.86,
    metalness: 0.0,
    sheen: 0.5,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(0x8a3628),
    envMapIntensity: 0.75 * env,
    side: THREE.FrontSide,
  });

  const plume = new THREE.MeshStandardMaterial({
    name: 'knight-plume',
    map: plumeT.albedo,
    normalMap: plumeT.normal,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.7 * env,
    side: THREE.DoubleSide,
  });

  const blade = new THREE.MeshStandardMaterial({
    name: 'knight-blade',
    map: bladeT.albedo,
    normalMap: bladeT.normal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: bladeT.rough,
    roughness: 1.0,
    metalness: 1.0,
    emissiveMap: bladeT.emissive,
    emissive: new THREE.Color(0xffb45a),
    emissiveIntensity: 0.7,
    envMapIntensity: 1.5 * env,
    color: 0xffffff,
  });

  const gem = new THREE.MeshStandardMaterial({
    name: 'knight-gem',
    color: 0x2c0a07,
    emissive: new THREE.Color(0xff5a22),
    emissiveIntensity: 0.85,
    roughness: 0.16,
    metalness: 0.35,
    envMapIntensity: 2.0 * env,
  });

  const eyeGlow = new THREE.MeshBasicMaterial({
    name: 'knight-eye-glow',
    color: new THREE.Color(1.5, 0.72, 0.28),
    toneMapped: true,
  });

  const dark = new THREE.MeshStandardMaterial({
    name: 'knight-dark',
    color: 0x0a0b0d,
    roughness: 0.88,
    metalness: 0.15,
    envMapIntensity: 0.4 * env,
  });

  const materials = {
    steel, steelDark, gold, leather, mail, capeOuter, capeLining, tabard, plume, blade, gem, eyeGlow, dark,
  };

  function dispose() {
    for (const m of Object.values(materials)) m.dispose();
  }
  return { materials, dispose };
}

/** Dispose the shared procedural textures (call only when tearing down the whole app). */
export function disposeKnightTextures() {
  for (const set of TEX.values()) {
    for (const t of Object.values(set)) t.dispose();
  }
  TEX.clear();
  RAW.clear();
}

/** Dev helper: raw canvases keyed by texture set name. */
export function getRawCanvases() {
  return RAW;
}
