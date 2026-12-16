// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Combat FX
//  Pooled, allocation-free combat effects: ember/spark/ash particles, ground
//  telegraph decals (rings / arcs / lanes), slash trails, spectral waves and
//  expanding shockwave rings. Everything lives on layer 1 (main camera only).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { clamp, lerp, smoothstep, rng } from '../core/utils.js';
import { LAYERS } from '../config.js';

const rand = rng(90210);

// ── Particles ────────────────────────────────────────────────────────────────
const PARTICLE_VERT = /* glsl */`
attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;
varying vec3 vColor;
varying float vAlpha;
uniform float uScale;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(1.0, aSize * uScale / max(0.25, -mv.z));
  gl_Position = projectionMatrix * mv;
}
`;
const PARTICLE_FRAG_ADD = /* glsl */`
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.04, d);
  a *= a;
  gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
}
`;
const PARTICLE_FRAG_ALPHA = /* glsl */`
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.08, d);
  gl_FragColor = vec4(vColor, a * vAlpha);
}
`;

class ParticlePool {
  constructor(capacity, additive, group) {
    this.cap = capacity;
    this.cursor = 0;
    this.additive = additive;
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size0 = new Float32Array(capacity);
    this.size1 = new Float32Array(capacity);
    this.col = new Float32Array(capacity * 3);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.turb = new Float32Array(capacity);
    this.alpha0 = new Float32Array(capacity);
    this.aSize = new Float32Array(capacity);
    this.aColor = new Float32Array(capacity * 3);
    this.aAlpha = new Float32Array(capacity);
    for (let i = 0; i < capacity; i++) this.aAlpha[i] = 0;

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.sizeAttr = new THREE.BufferAttribute(this.aSize, 1);
    this.colAttr = new THREE.BufferAttribute(this.aColor, 3);
    this.alphaAttr = new THREE.BufferAttribute(this.aAlpha, 1);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    geo.setAttribute('aColor', this.colAttr);
    geo.setAttribute('aAlpha', this.alphaAttr);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 760 } },
      vertexShader: PARTICLE_VERT,
      fragmentShader: additive ? PARTICLE_FRAG_ADD : PARTICLE_FRAG_ALPHA,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.layers.set(LAYERS.FX);
    this.points.renderOrder = 12;
    group.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, life, size0, size1, r, g, b, alpha = 1, gravity = 0, drag = 1.5, turb = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.cap;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.size0[i] = size0; this.size1[i] = size1;
    this.col[i3] = r; this.col[i3 + 1] = g; this.col[i3 + 2] = b;
    this.alpha0[i] = alpha;
    this.grav[i] = gravity; this.drag[i] = drag; this.turb[i] = turb;
  }

  update(dt) {
    const { cap, pos, vel, life, maxLife, size0, size1, col, aSize, aColor, aAlpha, grav, drag, turb } = this;
    for (let i = 0; i < cap; i++) {
      if (life[i] <= 0) { if (aAlpha[i] !== 0) aAlpha[i] = 0; continue; }
      life[i] -= dt;
      const i3 = i * 3;
      if (life[i] <= 0) { aAlpha[i] = 0; continue; }
      const t = 1 - life[i] / maxLife[i];
      const k = Math.exp(-drag[i] * dt);
      vel[i3] *= k; vel[i3 + 2] *= k;
      vel[i3 + 1] = vel[i3 + 1] * k + grav[i] * dt;
      if (turb[i]) {
        vel[i3] += Math.sin(life[i] * 6.3 + i * 1.7) * turb[i] * dt;
        vel[i3 + 2] += Math.cos(life[i] * 5.1 + i * 2.3) * turb[i] * dt;
      }
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
      const fadeIn = Math.min(1, t / 0.08);
      const fadeOut = 1 - smoothstep(0.55, 1.0, t);
      aAlpha[i] = fadeIn * fadeOut * this.alpha0[i];
      aSize[i] = size0[i] + (size1[i] - size0[i]) * t;
      aColor[i3] = col[i3]; aColor[i3 + 1] = col[i3 + 1]; aColor[i3 + 2] = col[i3 + 2];
    }
    this.posAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.aAlpha.fill(0);
    this.alphaAttr.needsUpdate = true;
  }
}

// ── Telegraph shaders ────────────────────────────────────────────────────────
const TG_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const TG_RING_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uProgress;
uniform float uAlpha;
uniform float uTime;
uniform float uFlash;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float outer = smoothstep(1.0, 0.955, r) * smoothstep(0.9, 0.94, r);
  float innerRim = smoothstep(0.7, 0.75, r) * smoothstep(0.82, 0.77, r) * 0.32;
  float fill = smoothstep(uProgress + 0.025, uProgress - 0.035, r) * (0.04 + 0.09 * smoothstep(0.05, 0.9, r));
  float edge = smoothstep(0.06, 0.0, abs(r - uProgress)) * 0.85 * step(0.02, uProgress) * step(uProgress, 0.995);
  float ticks = step(0.55, fract(ang / 6.2831853 * 20.0 + uTime * 0.2)) * smoothstep(0.93, 0.87, r) * smoothstep(0.79, 0.85, r) * 0.55;
  float swirl = smoothstep(0.84, 0.98, r) * (0.55 + 0.45 * sin(ang * 9.0 - uTime * 5.0));
  float a = (outer * (0.68 + 0.7 * uFlash) + innerRim + fill * (1.0 + uFlash * 1.6) + edge * 1.0 + ticks + swirl * 0.26) * smoothstep(1.0, 0.965, r);
  gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
}
`;
const TG_ARC_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uProgress;
uniform float uAlpha;
uniform float uTime;
uniform float uFlash;
void main() {
  float au = abs(vUv.x - 0.5) * 2.0;
  float v = vUv.y;
  float fill = smoothstep(uProgress + 0.03, uProgress - 0.045, v) * (0.035 + 0.085 * v);
  float edgeFill = smoothstep(0.07, 0.0, abs(v - uProgress)) * 0.8 * step(0.02, uProgress) * step(uProgress, 0.995);
  float outer = smoothstep(1.0, 0.94, v) * smoothstep(0.86, 0.92, v);
  float sides = smoothstep(0.93, 1.0, au) * 0.42;
  float chev = smoothstep(0.62, 0.92, sin(v * 15.0 - uTime * 6.0 + au * 5.0) * 0.5 + 0.5) * 0.1 * fill;
  float innerFade = smoothstep(0.0, 0.06, v);
  float a = (outer * (0.62 + 0.7 * uFlash) + fill * (1.0 + uFlash * 1.6) + edgeFill * 0.95 + sides + chev) * innerFade;
  gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
}
`;
const TG_LANE_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uProgress;
uniform float uAlpha;
uniform float uTime;
uniform float uFlash;
void main() {
  float au = abs(vUv.x - 0.5) * 2.0;
  float v = vUv.y;
  float fill = smoothstep(uProgress + 0.03, uProgress - 0.045, v) * (0.05 + 0.075 * (1.0 - au));
  float rails = smoothstep(0.84, 0.97, au) * 0.9;
  float tip = smoothstep(0.07, 0.0, abs(v - uProgress)) * 0.9 * step(0.02, uProgress) * step(uProgress, 0.995);
  float chev = smoothstep(0.7, 0.97, sin(v * 24.0 - uTime * 10.0) * 0.5 + 0.5) * 0.35 * smoothstep(0.55, 0.05, au);
  float a = (rails * 0.8 + fill * (1.0 + uFlash * 1.5) + tip * 0.9 + chev * fill) * smoothstep(1.0, 0.985, au);
  gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
}
`;
const TG_SHOCK_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uProgress;
uniform float uAlpha;
uniform float uTime;
uniform float uFlash;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float rr = mix(0.08, 0.94, uProgress);
  float ring = exp(-pow((r - rr) / 0.055, 2.0));
  float ring2 = exp(-pow((r - rr * 0.72) / 0.12, 2.0)) * 0.3;
  float haze = smoothstep(1.0, 0.2, r) * 0.18 * (1.0 - uProgress);
  float a = (ring + ring2 + haze) * uAlpha * (1.0 - smoothstep(0.7, 1.0, uProgress));
  gl_FragColor = vec4(uColor * a, 1.0);
}
`;
const TRAIL_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uProgress;
uniform float uAlpha;
uniform float uDir;
uniform float uTime;
void main() {
  float u = vUv.x;
  float v = vUv.y;
  float uu = uDir >= 0.0 ? u : (1.0 - u);
  float head = uProgress * 1.5 - 0.18;
  float band = smoothstep(head - 0.58, head - 0.08, uu) * smoothstep(head + 0.04, head - 0.08, uu);
  float rad = smoothstep(0.0, 0.32, v) * (0.22 + 0.95 * smoothstep(0.48, 0.98, v));
  float streak = 0.68 + 0.32 * sin(uu * 44.0 + v * 9.0 + uTime * 3.0);
  float core = smoothstep(0.8, 1.0, v) * 0.85;
  float a = band * rad * streak * (0.6 + core);
  gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
}
`;
const WAVE_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const WAVE_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec3 uColor;
uniform vec3 uColor2;
uniform float uAlpha;
uniform float uTime;
void main() {
  float u = vUv.x;
  float v = vUv.y;
  float edge = smoothstep(0.0, 0.1, u) * smoothstep(1.0, 0.9, u);
  float core = exp(-pow((v - 0.34) / 0.16, 2.0));
  float trail = smoothstep(1.0, 0.35, v) * 0.45;
  float streak = 0.72 + 0.28 * sin(u * 34.0 + v * 12.0 - uTime * 9.0);
  float a = (core * 1.0 + trail) * streak * edge;
  vec3 c = mix(uColor, uColor2, smoothstep(0.15, 0.8, v));
  gl_FragColor = vec4(c * a * uAlpha, 1.0);
}
`;

// ── FX system ────────────────────────────────────────────────────────────────
export function createFx(group) {
  const fxGroup = new THREE.Group();
  fxGroup.name = 'CombatFX';
  group.add(fxGroup);

  const embers = new ParticlePool(900, true, fxGroup);
  const ash = new ParticlePool(320, false, fxGroup);

  // ── Telegraph pools ───────────────────────────────────────────────────────
  const ringGeo = new THREE.PlaneGeometry(2, 2);
  ringGeo.rotateX(-Math.PI / 2);
  const laneGeo = (() => {
    const g = new THREE.BufferGeometry();
    const pos = [], uv = [], idx = [];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      pos.push(j - 0.5, 0, i); uv.push(j, i);
    }
    idx.push(0, 2, 1, 1, 2, 3);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  })();
  const arcGeoCache = new Map();
  function getArcGeo(halfArc) {
    const key = Math.round(halfArc * 100) / 100;
    if (arcGeoCache.has(key)) return arcGeoCache.get(key);
    const segs = 36, rows = 8;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = lerp(-key, key, u);
      for (let j = 0; j <= rows; j++) {
        const v = j / rows;
        const r = 0.08 + 0.92 * v;
        pos.push(Math.sin(a) * r, 0, Math.cos(a) * r);
        uv.push(u, v);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < rows; j++) {
        const a = i * (rows + 1) + j, b = a + 1, c = a + rows + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    arcGeoCache.set(key, g);
    return g;
  }
  const shockGeo = new THREE.PlaneGeometry(2, 2);
  shockGeo.rotateX(-Math.PI / 2);

  function makeTgMaterial(kind) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(2.2, 1.1, 0.4) },
        uProgress: { value: 0 },
        uAlpha: { value: 0 },
        uTime: { value: 0 },
        uFlash: { value: 0 },
      },
      vertexShader: TG_VERT,
      fragmentShader: kind === 'ring' ? TG_RING_FRAG : kind === 'arc' ? TG_ARC_FRAG : kind === 'lane' ? TG_LANE_FRAG : TG_SHOCK_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      toneMapped: false, side: THREE.DoubleSide,
    });
  }
  const tgPools = { ring: [], arc: [], lane: [] };
  const tgActive = [];
  const tgFree = { ring: [], arc: [], lane: [] };

  function acquireTg(kind) {
    let mesh = tgFree[kind].pop();
    if (!mesh) {
      let geo;
      if (kind === 'ring') geo = ringGeo;
      else if (kind === 'lane') geo = laneGeo;
      else geo = getArcGeo(1.0);
      mesh = new THREE.Mesh(geo, makeTgMaterial(kind));
      mesh.visible = false;
      mesh.layers.set(LAYERS.FX);
      mesh.renderOrder = 4;
      mesh.frustumCulled = false;
      fxGroup.add(mesh);
      tgPools[kind].push(mesh);
    }
    return mesh;
  }
  // Every telegraph slot is generic; arena geometry can be swapped per show.
  const freeSlots = [];
  const allTg = [];

  function showTelegraph(o) {
    const kind = o.kind || 'ring';
    let slot = freeSlots.pop();
    if (!slot) {
      slot = {
        kind: '', mesh: null, active: false,
        t: 0, dur: 1, linger: 0.16, hideReq: false,
        x: 0, y: 0, z: 0, yaw: 0, radius: 1,
      };
      allTg.push(slot);
    }
    // pick pooled mesh of right kind
    let mesh = tgFree[kind].pop();
    if (!mesh) {
      const geo = kind === 'ring' ? ringGeo : kind === 'lane' ? laneGeo : getArcGeo(1.0);
      mesh = new THREE.Mesh(geo, makeTgMaterial(kind));
      mesh.visible = false;
      mesh.layers.set(LAYERS.FX);
      mesh.renderOrder = 4;
      mesh.frustumCulled = false;
      fxGroup.add(mesh);
      tgPools[kind].push(mesh);
    }
    slot.kind = kind;
    slot.mesh = mesh;
    slot.active = true;
    slot.t = 0;
    slot.dur = Math.max(0.08, o.dur ?? 0.8);
    slot.linger = o.linger ?? 0.16;
    slot.x = o.x ?? 0; slot.y = o.y ?? 0; slot.z = o.z ?? 0; slot.yaw = o.yaw ?? 0;
    slot.radius = o.radius ?? 1;
    slot.hideReq = false;
    slot.hideAt = undefined;
    const u = mesh.material.uniforms;
    u.uColor.value.setRGB(o.color?.[0] ?? 2.2, o.color?.[1] ?? 1.1, o.color?.[2] ?? 0.4);
    u.uProgress.value = 0;
    u.uAlpha.value = 0;
    u.uFlash.value = 0;
    u.uTime.value = 0;
    if (kind === 'arc') {
      mesh.geometry = getArcGeo(o.halfAngle ?? 0.9);
      mesh.scale.set(slot.radius, 1, slot.radius);
    } else if (kind === 'lane') {
      mesh.scale.set(o.width ?? 2.2, 1, o.length ?? 5);
    } else {
      mesh.scale.set(slot.radius, 1, slot.radius);
    }
    mesh.position.set(slot.x, slot.y + 0.035, slot.z);
    mesh.rotation.y = slot.yaw;
    mesh.visible = true;
    return slot;
  }

  function hideTelegraph(slot) {
    if (!slot || !slot.active) return;
    if (slot.hideReq) return;
    slot.hideReq = true;
    slot.hideAt = slot.t;
  }

  function updateTelegraphs(dt, elapsed) {
    for (let i = 0; i < allTg.length; i++) {
      const s = allTg[i];
      if (!s.active) continue;
      s.t += dt;
      const u = s.mesh.material.uniforms;
      const p = clamp(s.t / s.dur, 0, 1);
      u.uProgress.value = p;
      u.uTime.value = elapsed;
      const flash = s.t > s.dur ? clamp(1 - (s.t - s.dur) / s.linger, 0, 1) : 0;
      u.uFlash.value = flash * 1.4;
      let alpha = smoothstep(0, 0.1, s.t) * (0.75 + 0.25 * p);
      if (s.t > s.dur) alpha = 0.6 + 0.6 * flash;
      if (s.hideReq) alpha *= clamp(1 - (s.t - (s.hideAt ?? 0)) / 0.13, 0, 1);
      u.uAlpha.value = alpha;
      if (s.hideReq ? s.t > (s.hideAt ?? 0) + 0.14 : s.t > s.dur + s.linger) {
        s.active = false;
        s.mesh.visible = false;
        s.hideReq = false;
        s.hideAt = undefined;
        const kind = s.kind;
        tgFree[kind].push(s.mesh);
        s.mesh = null;
        freeSlots.push(s);
      }
    }
  }

  function clearTelegraphs() {
    for (const s of allTg) {
      if (!s.active) continue;
      s.active = false;
      if (s.mesh) {
        s.mesh.visible = false;
        tgFree[s.kind].push(s.mesh);
        s.mesh = null;
      }
      freeSlots.push(s);
    }
  }

  // ── Slash trails ──────────────────────────────────────────────────────────
  const trailGeoCache = new Map();
  function getTrailGeo(key, cfg) {
    if (trailGeoCache.has(key)) return trailGeoCache.get(key);
    const { halfArc = 1.1, r0 = 0.8, r1 = 2.9, yStart = 1.25, yEnd = 1.25, tilt = 0.12, bulge = 0.0, segs = 30, rows = 5 } = cfg;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = lerp(-halfArc, halfArc, u);
      const yy = lerp(yStart, yEnd, u);
      for (let j = 0; j <= rows; j++) {
        const v = j / rows;
        const r = lerp(r0, r1, v);
        const y = yy + tilt * (v - 0.35) + bulge * Math.sin(u * Math.PI);
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
        uv.push(u, v);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < rows; j++) {
        const a = i * (rows + 1) + j, b = a + 1, c = a + rows + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    trailGeoCache.set(key, g);
    return g;
  }
  const trailPool = [];
  const trailActive = [];

  function playTrail(o) {
    let m = trailPool.pop();
    if (!m) {
      m = new THREE.Mesh(getTrailGeo('cleave', { halfArc: 1.1 }), new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(2.4, 1.1, 0.35) },
          uProgress: { value: 0 }, uAlpha: { value: 0 }, uDir: { value: 1 }, uTime: { value: 0 },
        },
        vertexShader: TG_VERT, fragmentShader: TRAIL_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
      }));
      m.frustumCulled = false;
      m.layers.set(LAYERS.FX);
      m.renderOrder = 6;
      fxGroup.add(m);
    }
    const cfg = o.geo || {};
    m.geometry = getTrailGeo(o.key || 'cleave', cfg);
    const u = m.material.uniforms;
    u.uColor.value.setRGB(o.color?.[0] ?? 2.4, o.color?.[1] ?? 1.1, o.color?.[2] ?? 0.35);
    u.uProgress.value = 0; u.uAlpha.value = 0; u.uDir.value = o.dir ?? 1; u.uTime.value = 0;
    m.position.set(o.x, o.y ?? 0, o.z);
    m.rotation.set(o.pitch ?? 0, o.yaw ?? 0, o.roll ?? 0);
    m.visible = true;
    const slot = { mesh: m, t: 0, dur: o.dur ?? 0.34, follow: o.follow || null, visible: true };
    trailActive.push(slot);
    return slot;
  }

  function updateTrails(dt, elapsed) {
    for (let i = trailActive.length - 1; i >= 0; i--) {
      const s = trailActive[i];
      s.t += dt;
      const p = clamp(s.t / s.dur, 0, 1);
      const u = s.mesh.material.uniforms;
      u.uProgress.value = p;
      u.uAlpha.value = smoothstep(0, 0.12, p) * (1 - smoothstep(0.58, 1.0, p));
      u.uTime.value = elapsed;
      if (s.follow) {
        s.mesh.position.set(s.follow.x, s.follow.y ?? 0, s.follow.z);
        s.mesh.rotation.y = s.follow.yaw ?? 0;
      }
      if (s.t >= s.dur) {
        s.mesh.visible = false;
        trailPool.push(s.mesh);
        trailActive.splice(i, 1);
      }
    }
  }

  function clearTrails() {
    for (const s of trailActive) { s.mesh.visible = false; trailPool.push(s.mesh); }
    trailActive.length = 0;
  }

  // ── Shockwave rings ───────────────────────────────────────────────────────
  const shockPool = [];
  const shockActive = [];
  function shockwave(o) {
    let m = shockPool.pop();
    if (!m) {
      m = new THREE.Mesh(shockGeo, makeTgMaterial('shock'));
      m.layers.set(LAYERS.FX); m.renderOrder = 5; m.frustumCulled = false;
      fxGroup.add(m);
    }
    const u = m.material.uniforms;
    u.uColor.value.setRGB(o.color?.[0] ?? 2.4, o.color?.[1] ?? 1.4, o.color?.[2] ?? 0.6);
    u.uProgress.value = 0; u.uAlpha.value = 0; u.uFlash.value = 0; u.uTime.value = 0;
    m.position.set(o.x, (o.y ?? 0) + 0.04, o.z);
    m.scale.setScalar(o.radius ?? 3.2);
    m.visible = true;
    shockActive.push({ mesh: m, t: 0, dur: o.dur ?? 0.55, alpha: o.alpha ?? 1.0 });
  }
  function updateShocks(dt) {
    for (let i = shockActive.length - 1; i >= 0; i--) {
      const s = shockActive[i];
      s.t += dt;
      const p = clamp(s.t / s.dur, 0, 1);
      const u = s.mesh.material.uniforms;
      u.uProgress.value = p;
      u.uAlpha.value = s.alpha * smoothstep(0, 0.08, p);
      if (s.t >= s.dur) {
        s.mesh.visible = false;
        shockPool.push(s.mesh);
        shockActive.splice(i, 1);
      }
    }
  }
  function clearShocks() {
    for (const s of shockActive) { s.mesh.visible = false; shockPool.push(s.mesh); }
    shockActive.length = 0;
  }

  // ── Spectral waves (crescent projectiles) ─────────────────────────────────
  const waveGeo = (() => {
    const segs = 26, rows = 5, halfArc = 1.12, R = 1.62, thick = 0.46;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = lerp(-halfArc, halfArc, u);
      for (let j = 0; j <= rows; j++) {
        const v = j / rows;
        const rr = R + (v - 0.28) * thick;
        const x = Math.sin(a) * rr;
        const y = 1.12 + Math.cos(a) * rr - 0.72;
        const z = Math.cos(a) * 0.52 + (0.5 - v) * 0.1;
        pos.push(x, y, z);
        uv.push(u, v);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < rows; j++) {
        const a = i * (rows + 1) + j, b = a + 1, c = a + rows + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  })();
  const wavePool = [];
  const waves = [];
  function spawnWave(o) {
    let m = wavePool.pop();
    if (!m) {
      m = new THREE.Mesh(waveGeo, new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(2.4, 1.6, 0.5) },
          uColor2: { value: new THREE.Color(0.5, 2.2, 1.9) },
          uAlpha: { value: 1 }, uTime: { value: 0 },
        },
        vertexShader: WAVE_VERT, fragmentShader: WAVE_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
      }));
      m.frustumCulled = false;
      m.layers.set(LAYERS.FX);
      m.renderOrder = 7;
      fxGroup.add(m);
    }
    const u = m.material.uniforms;
    u.uColor.value.setRGB(o.color?.[0] ?? 2.6, o.color?.[1] ?? 1.7, o.color?.[2] ?? 0.55);
    u.uColor2.value.setRGB(o.color2?.[0] ?? 0.55, o.color2?.[1] ?? 2.3, o.color2?.[2] ?? 2.0);
    u.uAlpha.value = 0;
    u.uTime.value = 0;
    const yaw = o.yaw ?? 0;
    const dirX = Math.sin(yaw), dirZ = Math.cos(yaw);
    m.position.set(o.x, o.y ?? 0, o.z);
    m.rotation.y = yaw;
    m.visible = true;
    const w = {
      mesh: m, x: o.x, z: o.z, y: o.y ?? 0, yaw, dirX, dirZ,
      speed: o.speed ?? 9, maxDist: o.maxDist ?? 13, dist: 0,
      t: 0, life: (o.maxDist ?? 13) / (o.speed ?? 9) + 0.25,
      hit: false, dead: false, damage: o.damage ?? 22, heavy: !!o.heavy,
      radius: o.radius ?? 1.35,
    };
    waves.push(w);
    return w;
  }
  function removeWave(w, fade = true) {
    if (!w || w.dead) return;
    w.dead = true;
    if (!fade) { w.mesh.visible = false; wavePool.push(w.mesh); }
  }
  function updateWaves(dt, elapsed) {
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.t += dt;
      w.dist += w.speed * dt;
      w.x += w.dirX * w.speed * dt;
      w.z += w.dirZ * w.speed * dt;
      w.mesh.position.set(w.x, w.y + 0.02 * Math.sin(elapsed * 9 + i), w.z);
      const u = w.mesh.material.uniforms;
      u.uTime.value = elapsed;
      const fadeIn = smoothstep(0, 0.12, w.t);
      const fadeOut = 1 - smoothstep(w.life - 0.45, w.life, w.t);
      u.uAlpha.value = fadeIn * fadeOut;
      const sc = 0.72 + 0.4 * smoothstep(0, 0.35, w.t);
      w.mesh.scale.set(sc, sc, sc);
      if (w.dist >= w.maxDist || w.t >= w.life) {
        w.mesh.visible = false;
        wavePool.push(w.mesh);
        waves.splice(i, 1);
      }
    }
  }
  function clearWaves() {
    for (const w of waves) { w.mesh.visible = false; wavePool.push(w.mesh); }
    waves.length = 0;
  }

  // ── Emitter conveniences ──────────────────────────────────────────────────
  function emberBurst(x, y, z, count, opts = {}) {
    const {
      color = [3.2, 1.35, 0.42], speed = 1.6, up = 1.6, spread = 0.5, life = 1.1, size = 0.09,
      sizeEnd = 0.02, gravity = 1.6, drag = 1.1, radius = 0.25, alpha = 1.0, turb = 0.6,
    } = opts;
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * radius;
      const sp = speed * (0.35 + rand() * 0.9);
      const c = 0.75 + rand() * 0.5;
      embers.emit(
        x + Math.cos(a) * rr, y + (rand() - 0.3) * radius * 1.2, z + Math.sin(a) * rr,
        Math.cos(a) * sp * spread * 2, up * (0.35 + rand() * 1.0), Math.sin(a) * sp * spread * 2,
        life * (0.55 + rand() * 0.8), size * (0.6 + rand() * 0.8), sizeEnd,
        color[0] * c, color[1] * c, color[2] * c, alpha, gravity, drag, turb,
      );
    }
  }
  function ashBurst(x, y, z, count, opts = {}) {
    const {
      speed = 0.7, up = 0.5, spread = 0.7, life = 1.8, size = 0.16, sizeEnd = 0.34,
      gravity = -0.12, drag = 1.4, radius = 0.35, alpha = 0.5, color = [0.34, 0.3, 0.27],
    } = opts;
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * radius;
      const sp = speed * (0.35 + rand() * 0.9);
      const c = 0.7 + rand() * 0.6;
      ash.emit(
        x + Math.cos(a) * rr, y + (rand() - 0.2) * radius, z + Math.sin(a) * rr,
        Math.cos(a) * sp * spread * 2, up * (0.3 + rand()), Math.sin(a) * sp * spread * 2,
        life * (0.6 + rand() * 0.8), size * (0.6 + rand() * 0.8), sizeEnd,
        color[0] * c, color[1] * c, color[2] * c, alpha, gravity, drag, 0.35,
      );
    }
  }
  function hitSparks(x, y, z, dirX, dirZ, opts = {}) {
    const { color = [3.6, 2.4, 1.2], count = 14, speed = 5.5, heavy = false } = opts;
    emberBurst(x, y, z, heavy ? count + 10 : count, {
      color, speed: speed * (heavy ? 1.25 : 1), up: 2.2, spread: 1.0, life: 0.45, size: 0.075, sizeEnd: 0.012, gravity: 6.5, drag: 2.2, radius: 0.12, turb: 0.2,
    });
    // directional streak away from the blow
    for (let i = 0; i < (heavy ? 10 : 6); i++) {
      const a = (rand() - 0.5) * 1.5;
      const c = Math.cos(a), s = Math.sin(a);
      const dx = dirX * c - dirZ * s, dz = dirX * s + dirZ * c;
      const sp = speed * (0.6 + rand() * 0.9);
      embers.emit(x, y + (rand() - 0.5) * 0.2, z, dx * sp, 0.8 + rand() * 2.2, dz * sp, 0.3 + rand() * 0.3, 0.08, 0.015, color[0], color[1], color[2], 1, 5.0, 2.0, 0.2);
    }
  }
  function emberOne(x, y, z, opts = {}) {
    const { color = [3.0, 1.2, 0.4], up = 0.9, life = 1.2, size = 0.055, drift = 0.25, alpha = 0.9 } = opts;
    embers.emit(
      x + (rand() - 0.5) * 0.3, y, z + (rand() - 0.5) * 0.3,
      (rand() - 0.5) * drift * 2, up * (0.4 + rand() * 0.9), (rand() - 0.5) * drift * 2,
      life * (0.6 + rand() * 0.7), size * (0.6 + rand() * 0.8), 0.012,
      color[0], color[1], color[2], alpha, 0.35, 0.8, 0.8,
    );
  }
  function groundDust(x, y, z, radius, count = 18, color = [0.42, 0.4, 0.36]) {
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const sp = 1.4 + rand() * 2.2;
      ash.emit(
        x + Math.cos(a) * radius * 0.35, y + 0.08 + rand() * 0.2, z + Math.sin(a) * radius * 0.35,
        Math.cos(a) * sp, 0.25 + rand() * 0.65, Math.sin(a) * sp,
        0.9 + rand() * 0.8, 0.18, 0.5, color[0], color[1], color[2], 0.42, -0.05, 2.2, 0.3,
      );
    }
  }

  function update(dt, elapsed) {
    embers.update(dt);
    ash.update(dt);
    updateTelegraphs(dt, elapsed);
    updateTrails(dt, elapsed);
    updateShocks(dt);
    updateWaves(dt, elapsed);
  }

  function clearAll() {
    clearTelegraphs();
    clearTrails();
    clearShocks();
    clearWaves();
    embers.clear();
    ash.clear();
  }

  return {
    group: fxGroup,
    embers, ash,
    update, clearAll,
    telegraph: { show: showTelegraph, hide: hideTelegraph, clear: clearTelegraphs },
    trail: { play: playTrail, clear: clearTrails },
    shockwave, shock: shockwave,
    waves, spawnWave, removeWave, clearWaves,
    emberBurst, ashBurst, hitSparks, emberOne, groundDust,
  };
}
