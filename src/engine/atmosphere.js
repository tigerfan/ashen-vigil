// Atmosphere & practical light FX: procedural flames, embers, drifting ash and
// golden spores, low mist banks, interior god-ray shafts, and flickering lights.
// Everything here lives on layer 1 (main camera only) unless noted.
import * as THREE from 'three';
import { WORLD, LAYERS, QUALITY } from '../config.js';
import { rng } from '../core/utils.js';

// ── Shared procedural textures ─────────────────────────────────────────────
function makeGlowTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,240,210,1)');
  grad.addColorStop(0.18, 'rgba(255,205,140,0.85)');
  grad.addColorStop(0.42, 'rgba(255,150,70,0.35)');
  grad.addColorStop(0.72, 'rgba(255,110,40,0.09)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeMistTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const rand = rng(991);
  // Tileable-ish value noise for soft cloud wisps.
  const grid = 8;
  const vals = new Float32Array((grid + 1) * (grid + 1));
  for (let i = 0; i < vals.length; i++) vals[i] = rand();
  const sm = (t) => t * t * (3 - 2 * t);
  const vn = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = sm(x - xi), fy = sm(y - yi);
    const v = (ix, iy) => vals[((iy % grid) + grid) % grid * (grid + 1) + (((ix % grid) + grid) % grid)];
    return (v(xi, yi) * (1 - fx) + v(xi + 1, yi) * fx) * (1 - fy) + (v(xi, yi + 1) * (1 - fx) + v(xi + 1, yi + 1) * fx) * fy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let n = 0, amp = 0.55, fx = u * 4, fy = v * 4;
      for (let o = 0; o < 4; o++) {
        n += amp * vn(fx, fy);
        fx *= 2.03; fy *= 2.03; amp *= 0.5;
      }
      const dx = (u - 0.5) * 2, dy = (v - 0.5) * 2;
      const r = Math.sqrt(dx * dx + dy * dy);
      const fall = Math.max(0, 1 - r);
      const a = Math.max(0, Math.min(1, (n - 0.28) * 1.9)) * fall * fall;
      const i = (y * size + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.floor(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const flameVert = /* glsl */ `
  varying vec2 vUv;
  uniform float uWidth;
  uniform float uHeight;
  void main() {
    vUv = uv;
    vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    center.xy += vec2(position.x * uWidth, position.y * uHeight);
    gl_Position = projectionMatrix * center;
  }
`;

const flameFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uSeed;
  uniform float uIntensity;
  uniform vec3 uColorHot;
  uniform vec3 uColorCool;
  uniform float uHeight;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.07 + 7.3; a *= 0.5; }
    return v;
  }

  void main() {
    float t = uTime;
    float y = vUv.y;
    float x = (vUv.x - 0.5) * 2.0;
    // Rising turbulence: two counter-scrolling noise fields.
    vec2 q = vec2(x * 1.5 + uSeed, y * 2.0 - t * 1.9);
    float n = fbm(q * 1.8 + vec2(0.0, t * 0.7)) * 0.62 + fbm(q * 3.6 - vec2(t * 0.25, 0.0)) * 0.38;
    // Leaning, curling flame silhouette.
    float sway = sin(y * 5.0 + t * 3.2 + uSeed * 6.0) * 0.16 * y + sin(y * 11.0 - t * 4.8) * 0.06 * y;
    x += sway;
    float yStretch = y * (0.92 + 0.12 * n);
    float width = mix(0.74, 0.09, pow(clamp(yStretch, 0.0, 1.0), 1.35));
    float body = smoothstep(width, width * 0.12, abs(x) + (n - 0.5) * 0.62 * pow(y, 0.8));
    body *= smoothstep(0.0, 0.075, y) * smoothstep(1.0, 0.42, y + (n - 0.5) * 0.42);
    // Tongues: secondary flicker licks.
    float lick = smoothstep(0.62, 0.9, fbm(vec2(x * 2.4 + 4.0, y * 3.4 - t * 2.7 + uSeed))) * smoothstep(0.25, 0.75, y);
    body = max(body, lick * smoothstep(1.0, 0.55, y) * 0.55);

    float core = smoothstep(width * 0.62, 0.0, abs(x) + (n - 0.5) * 0.26);
    float heat = clamp(core * 1.25 + (1.0 - y) * 0.42 + n * 0.28 - 0.15, 0.0, 1.0);
    vec3 col = mix(uColorCool, uColorHot, smoothstep(0.1, 0.82, heat));
    col += vec3(1.0, 0.80, 0.50) * pow(heat, 2.4) * 0.85;
    col *= 0.85 + 1.25 * pow(heat, 1.5);

    float alpha = clamp(body * uIntensity, 0.0, 1.0);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const shaftVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const shaftFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColor;
  uniform float uSeed;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 5.1; a *= 0.5; }
    return v;
  }
  void main() {
    float across = abs(vUv.x - 0.5) * 2.0;      // 0 center → 1 edge
    float along = vUv.y;                         // 0 at source → 1 at floor
    float edge = pow(1.0 - smoothstep(0.0, 1.0, across), 1.7);
    float ends = smoothstep(0.0, 0.12, along) * smoothstep(1.0, 0.62, along);
    float dust = 0.55 + 0.45 * fbm(vec2(vUv.x * 5.0 + uSeed, along * 7.0 - uTime * 0.22 + uSeed));
    float streak = 0.7 + 0.3 * noise(vec2(vUv.x * 17.0 + uSeed * 3.0, along * 2.0 - uTime * 0.12));
    float a = edge * ends * dust * streak * uIntensity;
    gl_FragColor = vec4(uColor * a, a);
  }
`;

const moteVert = /* glsl */ `
  attribute float aSeed;
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uFall;
  uniform float uDrift;
  uniform float uSwirl;
  uniform float uBaseY;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    float s = aSeed * 37.0;
    p.x += sin(uTime * 0.17 + s) * uDrift + sin(uTime * 0.41 + s * 2.3) * uSwirl * 0.35;
    p.z += cos(uTime * 0.13 + s * 1.7) * uDrift;
    if (uFall > 0.001) {
      p.y = mod(p.y - uTime * uFall + 30.0, 30.0) - 2.0;
      p.x += uTime * 0.55;
      p.x = mod(p.x + 32.0, 64.0) - 32.0;
    } else {
      p.y += sin(uTime * 0.62 + s * 3.1) * 0.55 + sin(uTime * 0.23 + s) * 0.35;
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 1.0);
    gl_PointSize = aSize * uPixelRatio * (230.0 / dist);
    gl_PointSize = clamp(gl_PointSize, 1.0, 42.0);
    vColor = aColor;
    float tw = 0.62 + 0.38 * sin(uTime * (0.9 + aSeed * 2.0) + s * 5.0);
    vAlpha = tw * smoothstep(120.0, 33.0, dist) * smoothstep(0.6, 4.0, dist);
  }
`;

const moteFrag = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uOpacity;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q);
    if (d > 0.5) discard;
    float a = pow(smoothstep(0.5, 0.0, d), 2.4);
    gl_FragColor = vec4(vColor * a * vAlpha * uOpacity, a * vAlpha * uOpacity);
  }
`;

function makePointsMaterial({ fall = 0, drift = 2, swirl = 1, opacity = 0.7, pixelRatio = 1 }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uFall: { value: fall },
      uDrift: { value: drift },
      uSwirl: { value: swirl },
      uBaseY: { value: 0 },
      uOpacity: { value: opacity },
    },
    vertexShader: moteVert,
    fragmentShader: moteFrag,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
}

function createMoteField(count, bounds, opts = {}) {
  const rand = rng(opts.seed || 7);
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  const size = new Float32Array(count);
  const color = new Float32Array(count * 3);
  const palette = opts.palette || [
    new THREE.Color(0xffc47a),
    new THREE.Color(0xffe4b0),
    new THREE.Color(0xff9a50),
  ];
  for (let i = 0; i < count; i++) {
    pos[i * 3] = bounds.x[0] + rand() * (bounds.x[1] - bounds.x[0]);
    pos[i * 3 + 1] = bounds.y[0] + rand() * (bounds.y[1] - bounds.y[0]);
    pos[i * 3 + 2] = bounds.z[0] + rand() * (bounds.z[1] - bounds.z[0]);
    seed[i] = rand();
    size[i] = (opts.sizeMin ?? 0.5) + rand() * ((opts.sizeMax ?? 1.6) - (opts.sizeMin ?? 0.5));
    const c = palette[Math.floor(rand() * palette.length)];
    const k = (opts.brightness ?? 1) * (0.5 + rand() * 0.8);
    color[i * 3] = c.r * k;
    color[i * 3 + 1] = c.g * k;
    color[i * 3 + 2] = c.b * k;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
  const mat = makePointsMaterial({
    fall: opts.fall ?? 0.35,
    drift: opts.drift ?? 1.5,
    swirl: opts.swirl ?? 1,
    opacity: opts.opacity ?? 0.7,
    pixelRatio: opts.pixelRatio ?? 1,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.layers.set(LAYERS.FX);
  points.renderOrder = 20;
  return points;
}

// ── Main factory ───────────────────────────────────────────────────────────
export function createAtmosphere({ scene, quality = 'high', camera }) {
  const group = new THREE.Group();
  group.name = 'Atmosphere';
  scene.add(group);

  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  const glowTex = makeGlowTexture(128);
  const mistTex = makeMistTexture(256);

  const flameGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  flameGeo.translate(0, 0.5, 0);

  const fires = new Map();
  let fireAutoId = 0;

  function addFire({
    id,
    x,
    y,
    z,
    scale = 1,
    color = 0xff9a4a,
    intensity = 1,
    distance = 22,
    lit = true,
    glowScale = 1,
    light: withLight = true,
  }) {
    const fid = id || `fire-${fireAutoId++}`;
    const baseColor = new THREE.Color(color);
    const hot = baseColor.clone().lerp(new THREE.Color(0xfff0c0), 0.55);
    const cool = baseColor.clone().multiplyScalar(0.85).lerp(new THREE.Color(0xd83a10), 0.55);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSeed: { value: Math.random() * 20 },
        uIntensity: { value: 0 },
        uColorHot: { value: hot },
        uColorCool: { value: cool },
        uWidth: { value: 1.65 * scale },
        uHeight: { value: 1.85 * scale },
      },
      vertexShader: flameVert,
      fragmentShader: flameFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(flameGeo, mat);
    mesh.position.set(x, y, z);
    mesh.frustumCulled = false;
    mesh.layers.set(LAYERS.FX);
    mesh.renderOrder = 12;
    group.add(mesh);

    // Soft halo that reads as the fire's bloom in mist.
    const spriteMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: baseColor.clone().lerp(new THREE.Color(0xffb060), 0.35),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const halo = new THREE.Sprite(spriteMat);
    halo.position.set(x, y + 0.65 * scale, z);
    halo.scale.setScalar(3.1 * scale * glowScale);
    halo.layers.set(LAYERS.FX);
    halo.renderOrder = 11;
    group.add(halo);

    let light = null;
    if (withLight) {
      light = new THREE.PointLight(baseColor, 0, distance, 2.0);
      light.position.set(x, y + 0.7 * scale, z);
      light.castShadow = false;
      light.visible = true;
      group.add(light);
    }

    const handle = {
      id: fid,
      x, y, z, scale, color: baseColor, baseIntensity: intensity, distance,
      mesh, halo, light, mat, spriteMat,
      lit: false,
      level: 0,
      target: lit ? 1 : 0,
      flickerSeed: Math.random() * 100,
      setLit(v) { this.target = v ? 1 : 0; this.lit = !!v; },
      setIntensity(v) { this.target = v; },
      burst: 0,
    };
    if (lit) {
      handle.level = 1;
      handle.lit = true;
    }
    fires.set(fid, handle);
    return handle;
  }

  function igniteFire(id, lit = true) {
    const f = fires.get(id);
    if (f) f.setLit(lit);
    return f;
  }

  // Extra ember burst particles (used when beacons ignite / boss dies).
  const emberRand = rng(4242);
  const EMBER_MAX = 320;
  const emberPos = new Float32Array(EMBER_MAX * 3);
  const emberCol = new Float32Array(EMBER_MAX * 3);
  const emberVel = new Float32Array(EMBER_MAX * 3);
  const emberLife = new Float32Array(EMBER_MAX);
  const emberMaxLife = new Float32Array(EMBER_MAX);
  const emberSize = new Float32Array(EMBER_MAX);
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  emberGeo.setAttribute('color', new THREE.BufferAttribute(emberCol, 3));
  const emberMat = new THREE.PointsMaterial({
    map: glowTex,
    size: 0.14,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  embers.layers.set(LAYERS.FX);
  embers.renderOrder = 15;
  group.add(embers);
  let emberCursor = 0;
  let emberActive = 0;

  function spawnEmber(x, y, z, vx, vy, vz, life, r = 1, g = 0.58, b = 0.22) {
    const i = emberCursor;
    emberCursor = (emberCursor + 1) % EMBER_MAX;
    emberPos[i * 3] = x; emberPos[i * 3 + 1] = y; emberPos[i * 3 + 2] = z;
    emberVel[i * 3] = vx; emberVel[i * 3 + 1] = vy; emberVel[i * 3 + 2] = vz;
    emberLife[i] = life; emberMaxLife[i] = life;
    emberCol[i * 3] = r; emberCol[i * 3 + 1] = g; emberCol[i * 3 + 2] = b;
    emberActive = Math.max(emberActive, 1);
  }

  function burstEmbers(x, y, z, count = 40, color = 0xffb060, power = 3.5) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const a = emberRand() * Math.PI * 2;
      const r = emberRand() * 0.7;
      const up = 1.2 + emberRand() * power;
      spawnEmber(
        x + Math.cos(a) * r,
        y + emberRand() * 0.4,
        z + Math.sin(a) * r,
        Math.cos(a) * (0.4 + emberRand() * 1.8),
        up,
        Math.sin(a) * (0.4 + emberRand() * 1.8),
        1.4 + emberRand() * 2.4,
        c.r * (0.8 + emberRand() * 0.7), c.g * (0.8 + emberRand() * 0.7), c.b * (0.8 + emberRand() * 0.7),
      );
    }
  }

  // ── Ambient motes (GPU animated, zero per-frame CPU) ────────────────────
  const ashField = createMoteField(620, { x: [-36, 36], y: [0.2, 26], z: [-34, 54] }, {
    seed: 11, fall: 0.55, drift: 2.6, swirl: 0.8,
    sizeMin: 0.35, sizeMax: 1.15, brightness: 0.62, opacity: 0.6,
    palette: [new THREE.Color(0xd8c4a4), new THREE.Color(0xffd9a8), new THREE.Color(0x9da9b4)],
    pixelRatio,
  });
  group.add(ashField);

  const sporeField = createMoteField(220, { x: [-28, 28], y: [0.3, 5.5], z: [-16, 44] }, {
    seed: 29, fall: 0, drift: 0.9, swirl: 1.1,
    sizeMin: 0.55, sizeMax: 1.65, brightness: 1.2, opacity: 0.85,
    palette: [new THREE.Color(0xffd27e), new THREE.Color(0xffeab5), new THREE.Color(0x9fdc9a)],
    pixelRatio,
  });
  group.add(sporeField);

  const interiorDust = createMoteField(260, { x: [-10, 10], y: [2.4, 17], z: [-78, -22] }, {
    seed: 53, fall: 0, drift: 0.6, swirl: 0.7,
    sizeMin: 0.35, sizeMax: 1.2, brightness: 1.0, opacity: 0.72,
    palette: [new THREE.Color(0xffcd8c), new THREE.Color(0xffe7bd), new THREE.Color(0xd7b98e)],
    pixelRatio,
  });
  group.add(interiorDust);

  // ── Low mist banks ───────────────────────────────────────────────────────
  const mistRand = rng(808);
  const mists = [];
  const mistMatProto = new THREE.SpriteMaterial({
    map: mistTex,
    color: 0xa9b8c2,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.NormalBlending,
    fog: true,
  });
  for (let i = 0; i < 16; i++) {
    const mat = mistMatProto.clone();
    const s = new THREE.Sprite(mat);
    const x = -32 + mistRand() * 64;
    const z = -6 + mistRand() * 54;
    const sx = 14 + mistRand() * 18;
    s.position.set(x, 0.7 + mistRand() * 1.6, z);
    s.scale.set(sx, sx * (0.28 + mistRand() * 0.18), 1);
    s.layers.set(LAYERS.FX);
    s.renderOrder = 8;
    s.material.opacity = 0.07 + mistRand() * 0.085;
    s.userData = {
      x, z, baseY: s.position.y, speed: 0.18 + mistRand() * 0.35, phase: mistRand() * Math.PI * 2,
      baseOpacity: s.material.opacity,
    };
    group.add(s);
    mists.push(s);
  }
  // Warm dust banks inside the nave.
  for (let i = 0; i < 6; i++) {
    const mat = mistMatProto.clone();
    mat.color = new THREE.Color(0xd6b089);
    const s = new THREE.Sprite(mat);
    const x = -7 + mistRand() * 14;
    const z = -68 + mistRand() * 34;
    s.position.set(x, 2.8 + mistRand() * 2.4, z);
    const sx = 9 + mistRand() * 8;
    s.scale.set(sx, sx * 0.34, 1);
    s.layers.set(LAYERS.FX);
    s.renderOrder = 8;
    s.material.opacity = 0.055 + mistRand() * 0.06;
    s.userData = {
      x, z, baseY: s.position.y, speed: 0.12 + mistRand() * 0.2, phase: mistRand() * Math.PI * 2,
      baseOpacity: s.material.opacity, interior: true,
    };
    group.add(s);
    mists.push(s);
  }

  // ── Interior god-ray shafts ──────────────────────────────────────────────
  const shafts = [];
  for (const s of WORLD.shafts) {
    const from = new THREE.Vector3(s.x, s.y, s.z);
    const to = new THREE.Vector3(s.target.x, s.target.y, s.target.z);
    const dir = to.clone().sub(from);
    const len = dir.length();
    dir.normalize();
    const mid = from.clone().addScaledVector(dir, 0.5);
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(dir, up);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    const up2 = new THREE.Vector3().crossVectors(side, dir).normalize();
    for (let k = 0; k < 2; k++) {
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: s.intensity * 0.34 },
          uColor: { value: new THREE.Color(s.color) },
          uSeed: { value: 3.1 + shafts.length * 2.7 },
        },
        vertexShader: shaftVert,
        fragmentShader: shaftFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      const basis = new THREE.Matrix4();
      if (k === 0) basis.makeBasis(side, dir, up2);
      else {
        const s2 = side.clone().applyAxisAngle(dir, Math.PI / 2.6);
        const u2 = new THREE.Vector3().crossVectors(s2, dir).normalize();
        basis.makeBasis(s2, dir, u2);
      }
      mesh.quaternion.setFromRotationMatrix(basis);
      mesh.position.copy(mid);
      mesh.scale.set(s.width, len, 1);
      mesh.layers.set(LAYERS.FX);
      mesh.renderOrder = 9;
      mesh.frustumCulled = false;
      group.add(mesh);
      shafts.push(mesh);
    }
  }

  // ── Practical lights ─────────────────────────────────────────────────────
  const extraLights = [];
  function addStaticLight({ x, y, z, color = 0xffb060, intensity = 30, distance = 18, flicker = 0.12, phase = 0 }) {
    const light = new THREE.PointLight(color, intensity, distance, 2.0);
    light.position.set(x, y, z);
    light.castShadow = false;
    group.add(light);
    extraLights.push({ light, base: intensity, flicker, phase });
    return light;
  }

  const fogLights = [];
  const _v = new THREE.Vector3();

  function update(dt, elapsed, cam) {
    const t = elapsed;
    // Ambient fields
    ashField.material.uniforms.uTime.value = t;
    sporeField.material.uniforms.uTime.value = t;
    interiorDust.material.uniforms.uTime.value = t;
    ashField.material.uniforms.uPixelRatio.value = pixelRatio;
    sporeField.material.uniforms.uPixelRatio.value = pixelRatio;
    interiorDust.material.uniforms.uPixelRatio.value = pixelRatio;

    for (const s of shafts) {
      s.material.uniforms.uTime.value = t;
    }

    for (const m of mists) {
      const u = m.userData;
      const px = u.x + Math.sin(t * 0.07 + u.phase) * 3.5 + Math.sin(t * u.speed + u.phase) * 2.0;
      const pz = u.z + Math.cos(t * 0.05 + u.phase * 1.7) * 2.5;
      m.position.x = px;
      m.position.z = pz;
      m.position.y = u.baseY + Math.sin(t * 0.22 + u.phase) * 0.22;
      m.material.opacity = u.baseOpacity * (0.72 + 0.28 * Math.sin(t * 0.33 + u.phase));
    }

    fogLights.length = 0;

    // Fires
    for (const f of fires.values()) {
      f.level += (f.target - f.level) * Math.min(1, dt * 2.2);
      const flick = 0.82 + 0.18 * Math.sin(t * 9.3 + f.flickerSeed) + 0.08 * Math.sin(t * 23.7 + f.flickerSeed * 2.1);
      const lvl = f.level;
      f.mat.uniforms.uTime.value = t;
      f.mat.uniforms.uIntensity.value = lvl * flick * 0.95;
      f.halo.material.opacity = lvl * (0.22 + 0.09 * flick) * (0.6 + 0.4 * f.scale);
      f.halo.scale.setScalar((3.0 + 0.35 * Math.sin(t * 7.0 + f.flickerSeed)) * f.scale * 1.15);
      const showFx = lvl > 0.015;
      f.mesh.visible = showFx;
      f.halo.visible = showFx;
      if (f.light) {
        // NOTE: light count must stay constant — toggling visibility changes the
        // forward-renderer light count and forces every material to recompile.
        f.light.intensity = lvl * f.baseIntensity * (0.82 + 0.18 * flick);
      }
      if (lvl > 0.05 && f.light) {
        f.light.getWorldPosition(_v);
        fogLights.push({
          position: _v,
          color: f.color,
          intensity: lvl * f.baseIntensity * 0.016 * (0.8 + 0.2 * flick),
        });
      }
      // Continuous embers from strong fires.
      if (lvl > 0.4 && Math.random() < dt * 9.0 * f.scale) {
        const c = f.color;
        spawnEmber(
          f.x + (Math.random() - 0.5) * 0.35 * f.scale,
          f.y + 0.35 * f.scale + Math.random() * 0.5,
          f.z + (Math.random() - 0.5) * 0.35 * f.scale,
          (Math.random() - 0.5) * 0.5,
          0.9 + Math.random() * 1.7,
          (Math.random() - 0.5) * 0.5,
          1.1 + Math.random() * 1.9,
          c.r * (0.9 + Math.random() * 0.5), c.g * (0.75 + Math.random() * 0.4), c.b * 0.5 + Math.random() * 0.2,
        );
      }
    }

    // Extra static lights (candles, apse glow)
    for (const e of extraLights) {
      const fl = 1 + Math.sin(t * 8.3 + e.phase) * e.flicker + Math.sin(t * 19.1 + e.phase * 2.0) * e.flicker * 0.4;
      if (e.light.userData.base !== undefined) e.base = e.light.userData.base;
      e.light.intensity = e.base * fl;
      e.light.getWorldPosition(_v);
      fogLights.push({ position: _v, color: e.light.color, intensity: e.light.intensity * 0.008 });
    }

    // Embers
    if (emberActive) {
      let any = false;
      for (let i = 0; i < EMBER_MAX; i++) {
        if (emberLife[i] <= 0) continue;
        any = true;
        emberLife[i] -= dt;
        const k = Math.max(0, emberLife[i] / emberMaxLife[i]);
        emberVel[i * 3 + 1] += dt * 0.35;
        emberVel[i * 3] += Math.sin(t * 2.1 + i) * dt * 0.8;
        emberVel[i * 3 + 2] += Math.cos(t * 1.7 + i * 0.7) * dt * 0.8;
        emberPos[i * 3] += emberVel[i * 3] * dt;
        emberPos[i * 3 + 1] += emberVel[i * 3 + 1] * dt;
        emberPos[i * 3 + 2] += emberVel[i * 3 + 2] * dt;
        if (emberLife[i] <= 0) {
          emberPos[i * 3 + 1] = -999;
          emberCol[i * 3] = emberCol[i * 3 + 1] = emberCol[i * 3 + 2] = 0;
        } else {
          emberCol[i * 3] *= 0.985 + 0.015 * k;
        }
      }
      emberGeo.attributes.position.needsUpdate = true;
      emberGeo.attributes.color.needsUpdate = true;
      if (!any) emberActive = 0;
    }

    // Sort fog lights by closeness to camera & strength, keep best 8.
    if (cam) {
      _v.setFromMatrixPosition(cam.matrixWorld);
      for (const l of fogLights) {
        const dx = l.position.x - _v.x, dy = l.position.y - _v.y, dz = l.position.z - _v.z;
        l._score = l.intensity / (1 + (dx * dx + dy * dy + dz * dz) * 0.025);
      }
      fogLights.sort((a, b) => b._score - a._score);
    }
  }

  return {
    group,
    addFire,
    igniteFire,
    burstEmbers,
    addStaticLight,
    update,
    fogLights,
    fires,
    setPixelRatio(pr) {
      ashField.material.uniforms.uPixelRatio.value = pr;
    },
  };
}
