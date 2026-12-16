// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Flooded court water with true planar reflections.
//  Owned by: nature.
//
//  createWater({ quality, renderer }) → {
//    group, mesh,
//    update(dt, elapsed, camera, renderer, scene),   // call once/frame BEFORE the main render
//    addRipple(x, z, strength),                       // footstep / wade / splash ripples
//    setSun(dir, color), setRain(v), setQuality(q), resize(),
//    stats, dispose()
//  }
//
//  Reflection pass:
//    • Mirror camera across the y=0 plane, oblique near-plane clipped at y=0
//      (nothing below the waterline is reflected).
//    • Renders scene with a camera whose layers = 0 only → the water mesh and
//      all layer-1 FX (fire, glows, particles, mist) are excluded automatically.
//    • Scene sky (layer 0) and scene.fog are included.
//    • HalfFloat linear HDR render target, sized from QUALITY[quality].reflection.
//    • Renderer state (render target, xr, shadow auto-update, autoClear,
//      viewport/scissor) is saved and restored; shadow maps are not re-rendered.
//    • Water mesh itself lives on LAYERS.FX (layer 1); the main camera must
//      render layers 0 and 1 (camera.layers.enable(1)).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { WORLD, QUALITY, LAYERS } from '../config.js';
import {
  WATER_CONTACTS,
  TERRAIN_BOUNDS,
  getWaterNormalTexture,
  getFoamTexture,
  clamp,
} from './natureTextures.js';

const RIPPLE_SLOTS = 12;
const REFLECTION_CLIP_BIAS = 0.003;

const waterVertex = /* glsl */ `
  uniform mat4 uTextureMatrix;
  varying vec3 vWorld;
  varying vec4 vRefl;
  varying float vViewDist;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vRefl = uTextureMatrix * wp;
    vec4 mv = viewMatrix * wp;
    vViewDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const waterFragment = /* glsl */ `
  precision highp float;

  uniform sampler2D tReflection;
  uniform sampler2D tNormal;
  uniform sampler2D tFoam;
  uniform float uTime;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogMode;      // 0 none, 1 exp2, 2 linear
  uniform float uFogDensity;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec4 uRipples[12];   // x, z, birthTime, strength
  uniform vec4 uContacts[12];  // x, z, radius, foam
  uniform vec4 uCauseway;      // halfW, minZ, maxZ, unused
  uniform vec4 uShore;         // sideShoreX, backShoreZ, frontBankZ, stairsZ
  uniform vec2 uBankBlend;     // stairsHalfW, bankHalfW
  uniform float uRain;
  uniform float uReflectStrength;
  uniform float uDistort;
  uniform float uNormalScale;
  uniform float uSparkle;
  uniform vec3 uDeepColor;
  uniform vec3 uScatterColor;
  uniform vec3 uFoamColor;

  varying vec3 vWorld;
  varying vec4 vRefl;
  varying float vViewDist;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  vec2 hash22(vec2 p) {
    float n = hash21(p);
    return vec2(n, hash21(p + 17.13 + n * 3.71));
  }

  // Signed distance to the nearest shoreline / obstacle water-contact.
  float shoreDist(vec2 p) {
    float ax = abs(p.x);
    float cwX = ax - uCauseway.x;
    float cwZ = max(uCauseway.y - p.y, p.y - uCauseway.z);
    float sd = max(cwX, cwZ);
    sd = min(sd, uShore.x - ax);
    sd = min(sd, uShore.y - p.y);
    float frontSd = mix(p.y - uShore.w, p.y - uShore.z, smoothstep(uBankBlend.x, uBankBlend.y, ax));
    sd = min(sd, frontSd);
    for (int i = 0; i < 12; i++) {
      vec4 c = uContacts[i];
      sd = min(sd, length(p - c.xy) - c.z);
    }
    return sd;
  }

  // Expanding interactive ripple rings (footsteps, wading, splashes).
  vec2 rippleGrad(vec2 p, float t) {
    vec2 g = vec2(0.0);
    for (int i = 0; i < 12; i++) {
      vec4 rp = uRipples[i];
      float age = t - rp.z;
      if (rp.w > 0.001 && age > 0.0 && age < 5.5) {
        vec2 dv = p - rp.xy;
        float d = length(dv) + 1e-4;
        float fade = smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(4.2, 5.5, age));
        float rad = 0.28 + age * 1.15;
        float w = 0.3 + age * 0.26;
        float env = exp(-pow((d - rad) / w, 2.0)) * exp(-age * 0.72) * fade;
        g += (dv / d) * cos((d - rad) * 7.6) * env * rp.w;
        float rad2 = rad * 0.6;
        float env2 = exp(-pow((d - rad2) / (w * 0.82), 2.0)) * exp(-age * 0.92) * fade;
        g += (dv / d) * cos((d - rad2) * 10.4) * env2 * rp.w * 0.5;
      }
    }
    return g;
  }

  // Sparse procedural rain-drop rings on a jittered grid.
  vec2 rainRings(vec2 p, float t, float cell, float seed, float density) {
    vec2 q = p / cell;
    vec2 base = floor(q);
    vec2 g = vec2(0.0);
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 c = base + vec2(float(i), float(j));
        vec2 h = hash22(c + seed);
        if (h.x > density) continue;
        float period = 1.15 + h.y * 1.45;
        float age = mod(t * (0.8 + 0.45 * h.x) + h.x * 23.0 + h.y * 11.0, period);
        vec2 center = (c + 0.2 + 0.62 * hash22(c + seed + 19.7)) * cell;
        vec2 dv = p - center;
        float d = length(dv) + 1e-4;
        float rad = 0.035 + age * 0.6;
        float w = 0.045 + age * 0.08;
        float env = smoothstep(0.0, 0.045, age) * exp(-age * 2.1) * exp(-pow((d - rad) / w, 2.0));
        g += (dv / d) * cos((d - rad) * 36.0) * env;
      }
    }
    return g;
  }

  vec3 sampleRefl(vec2 uv) {
    return texture2D(tReflection, clamp(uv, vec2(0.002), vec2(0.998))).rgb;
  }

  void main() {
    vec2 p = vWorld.xz;
    float t = uTime;

    // ── Wind chop mask: calm mirror-like patches vs wind-roughened water
    float windN = texture2D(tFoam, p * 0.032 + vec2(t * 0.0035, t * 0.002)).r;
    float windN2 = texture2D(tFoam, p * 0.075 - vec2(t * 0.006, 0.0)).g;
    float windMask = clamp(0.32 + 0.95 * windN + 0.22 * windN2, 0.2, 1.35);

    // ── Layered procedural ripple normal field (scrolling tileable gradients)
    vec2 n1 = texture2D(tNormal, p * 0.062 + vec2(t * 0.0095, t * 0.0048)).rg * 2.0 - 1.0;
    vec2 n2 = texture2D(tNormal, p * 0.148 + vec2(-t * 0.0145, t * 0.0098)).rg * 2.0 - 1.0;
    vec2 n3 = texture2D(tNormal, p * 0.335 + vec2(t * 0.026, -t * 0.017)).rg * 2.0 - 1.0;
    vec2 micro = n1 * 0.52 + n2 * 0.31 + n3 * 0.17;

    // ── Long slow swells (gentle, mostly for shading)
    vec2 d1 = normalize(vec2(0.82, 0.42));
    vec2 d2 = normalize(vec2(-0.46, 0.88));
    vec2 d3 = normalize(vec2(0.58, -0.76));
    vec2 swell = d1 * cos(dot(p, d1) * 0.52 - t * 0.62) * 0.05
               + d2 * cos(dot(p, d2) * 0.83 - t * 0.80 + 1.7) * 0.032
               + d3 * cos(dot(p, d3) * 1.37 - t * 1.05 + 4.1) * 0.022;

    // ── Interactive ripples + rain
    vec2 rip = rippleGrad(p, t);
    vec2 rain = vec2(0.0);
    if (uRain > 0.001) {
      rain = rainRings(p, t, 1.18, 3.1, 0.44) * 0.85 + rainRings(p, t * 1.13, 0.79, 17.7, 0.32) * 0.55;
      rain *= uRain;
    }

    float sd = shoreDist(p);
    // Ripple energy is damped in the last half metre against solid contact.
    float openWater = smoothstep(0.05, 0.75, sd);
    float cwInside = step(abs(p.x), uCauseway.x) * step(uCauseway.y, p.y) * step(p.y, uCauseway.z);
    vec2 grad = (micro * 0.9 + swell) * windMask + (rip * 0.5 + rain * 0.42) * (0.3 + 0.7 * openWater);

    vec3 N = normalize(vec3(-grad.x * uNormalScale, 1.0, -grad.y * uNormalScale));
    vec3 V = normalize(uCamPos - vWorld);
    float NdotV = max(dot(N, V), 0.0);

    // ── Reflection lookup (projected from the mirror camera) with ripple distortion
    vec2 uv0 = vRefl.xy / max(vRefl.w, 1e-4);
    float distCam = length(uCamPos.xz - p);
    float nearK = clamp(1.35 - distCam * 0.02, 0.42, 1.12);
    vec2 uv = uv0 + grad * uDistort * nearK;

    // Roughness-weighted soft blur: 5 taps along the local ripple slope.
    vec2 blur = vec2(micro.x * 0.0085, micro.y * 0.0145 + 0.0018) * (0.45 + 0.55 * windMask) * (0.8 + 0.016 * min(distCam, 30.0));
    vec3 refl = sampleRefl(uv) * 0.40;
    refl += sampleRefl(uv + blur) * 0.17;
    refl += sampleRefl(uv - blur) * 0.17;
    refl += sampleRefl(uv + vec2(blur.y, -blur.x) * 0.8) * 0.13;
    refl += sampleRefl(uv - vec2(blur.y, -blur.x) * 0.8) * 0.13;
    // Soft HDR roll-off + slight desaturation: the eclipse glow reads as a rich gold
    // streak rather than a pale sheet, and the water body stays deep teal-black.
    refl = refl / (1.0 + 0.98 * refl);
    float reflLum = dot(refl, vec3(0.2126, 0.7152, 0.0722));
    refl = mix(refl, vec3(reflLum), 0.13) * vec3(1.0, 0.95, 0.9);

    // ── Shoreline foam, algae & contact darkening
    float wob = (texture2D(tFoam, p * 0.11 + vec2(t * 0.006, -t * 0.003)).r - 0.5) * 0.55
              + (texture2D(tFoam, p * 0.36 - vec2(t * 0.012, t * 0.008)).g - 0.5) * 0.26;
    float sdW = sd + wob;
    float contact = smoothstep(2.4, 0.0, sd);
    float edgeBand = smoothstep(0.52, 0.02, sdW);
    float fn1 = texture2D(tFoam, p * 0.58 + vec2(t * 0.016, t * 0.007)).r;
    float fn2 = texture2D(tFoam, p * 1.5 - vec2(t * 0.027, t * 0.011)).g;
    float lace = fn1 * 0.46 + fn2 * 0.54;
    float foam = smoothstep(0.68, 0.95, lace * 0.92 + edgeBand * 0.34) * smoothstep(0.55, 0.03, sdW) * (1.0 - cwInside);
    foam = clamp(foam * 0.95, 0.0, 1.0);

    // Contact darkening / wet AO in the reflection near walls & stone.
    refl *= mix(0.22, 1.0, smoothstep(0.0, 2.4, sd));

    // ── Fresnel
    float F = 0.015 + 0.985 * pow(1.0 - NdotV, 7.2);
    float Fr = clamp(F * uReflectStrength, 0.0, 0.94);
    vec3 reflTint = vec3(0.76, 0.86, 0.9);

    // ── Deep water body + sub-surface scatter + algae / silt near the shore
    float sss = 0.28 + 0.72 * pow(clamp(dot(V, -uSunDir) * 0.5 + 0.5, 0.0, 1.0), 2.0);
    vec3 body = uDeepColor + uScatterColor * sss * (0.45 + 0.5 * windMask);
    float algN = texture2D(tFoam, p * 0.115 + vec2(0.07, 0.03)).r;
    float algN2 = texture2D(tFoam, p * 0.34 + vec2(t * 0.004, 0.0)).g;
    float algae = smoothstep(0.56, 0.84, algN * 0.7 + algN2 * 0.3) * smoothstep(4.2, 0.6, sd);
    body = mix(body, vec3(0.006, 0.011, 0.004), algae * 0.7);
    body = mix(body, vec3(0.002, 0.0028, 0.0024), contact * 0.6);

    vec3 col = refl * reflTint * Fr + body * (1.0 - Fr * 0.85);

    // ── Eclipse specular glints (sparkle from high-frequency normal detail)
    vec2 nHi = texture2D(tNormal, p * 0.86 + vec2(t * 0.061, t * 0.043)).rg * 2.0 - 1.0;
    vec3 Ns = normalize(vec3(-(grad.x + nHi.x * 0.4 * windMask) * uNormalScale, 1.0, -(grad.y + nHi.y * 0.4 * windMask) * uNormalScale));
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float NdotH = max(dot(Ns, H), 0.0);
    float spec = pow(NdotH, 420.0) * 5.6 + pow(NdotH, 72.0) * 0.58 + pow(NdotH, 15.0) * 0.095;
    float specMask = (0.3 + 0.7 * windMask) * smoothstep(0.0, 1.7, sd) * uSparkle;
    col += uSunColor * spec * specMask;

    // ── Shore foam / scum (lit softly by sky + eclipse rim)
    vec3 foamLit = uFoamColor * (0.6 + 0.42 * max(dot(N, L), 0.0)) + uSunColor * 0.014;
    col = mix(col, foamLit, clamp(foam * 0.58, 0.0, 0.6));

    // ── Scene fog
    float fogF = 0.0;
    if (uFogMode > 1.5) {
      fogF = smoothstep(uFogNear, uFogFar, vViewDist);
    } else if (uFogMode > 0.5) {
      fogF = 1.0 - exp(-uFogDensity * uFogDensity * vViewDist * vViewDist);
    }
    col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

    gl_FragColor = vec4(max(col, 0.0), 1.0);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createWater({ quality = 'high', renderer: rendererOpt = null } = {}) {
  const q = QUALITY[quality] || QUALITY.high;
  let qualityName = QUALITY[quality] ? quality : 'high';
  let rendererRef = rendererOpt;

  // ── Geometry: world-space plane x∈[-38,38], z∈[-8,54], y=0 ──────────────
  const W = 76, D = 62, cz = 23;
  const geometry = new THREE.PlaneGeometry(W, D, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, cz);

  // ── Reflection render target (linear HDR) ────────────────────────────────
  let reflWidth = q.reflection;
  let reflHeight = Math.max(256, Math.round(reflWidth * 9 / 16));
  const reflectionRT = new THREE.WebGLRenderTarget(reflWidth, reflHeight, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  reflectionRT.texture.name = 'WaterReflection';
  reflectionRT.texture.colorSpace = THREE.NoColorSpace;
  reflectionRT.texture.wrapS = reflectionRT.texture.wrapT = THREE.ClampToEdgeWrapping;

  // ── Uniforms ──────────────────────────────────────────────────────────────
  const rippleUniforms = Array.from({ length: RIPPLE_SLOTS }, () => new THREE.Vector4(0, 0, -1000, 0));
  const contactUniforms = Array.from({ length: 12 }, (_, i) => {
    const c = WATER_CONTACTS[i];
    return c ? new THREE.Vector4(c.x, c.z, c.r, c.foam ?? 1) : new THREE.Vector4(0, 0, 0, 0);
  });

  const sunDir = new THREE.Vector3(WORLD.keyLightDir.x, WORLD.keyLightDir.y, WORLD.keyLightDir.z).normalize();

  const uniforms = {
    tReflection: { value: reflectionRT.texture },
    tNormal: { value: getWaterNormalTexture() },
    tFoam: { value: getFoamTexture() },
    uTextureMatrix: { value: new THREE.Matrix4() },
    uTime: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
    uSunDir: { value: sunDir.clone() },
    uSunColor: { value: new THREE.Vector3(1.55, 0.95, 0.44) },
    uFogColor: { value: new THREE.Color(0x15242c) },
    uFogMode: { value: 0 },
    uFogDensity: { value: 0.0 },
    uFogNear: { value: 10 },
    uFogFar: { value: 200 },
    uRipples: { value: rippleUniforms },
    uContacts: { value: contactUniforms },
    uCauseway: { value: new THREE.Vector4(WORLD.causeway.halfWidth - 0.02, WORLD.causeway.minZ, WORLD.causeway.maxZ + 0.06, 0) },
    uShore: {
      value: new THREE.Vector4(
        TERRAIN_BOUNDS.sideShoreX,
        TERRAIN_BOUNDS.backShoreZ,
        -7.25, // front bank waterline meanders around z≈-7.25
        -6.05, // stair foot waterline
      ),
    },
    uBankBlend: { value: new THREE.Vector2(7.8, 8.6) },
    uRain: { value: 0.42 },
    uReflectStrength: { value: 0.78 },
    uDistort: { value: 0.072 },
    uNormalScale: { value: 0.6 },
    uSparkle: { value: 1.0 },
    uDeepColor: { value: new THREE.Vector3(0.0012, 0.0052, 0.0066) },
    uScatterColor: { value: new THREE.Vector3(0.0038, 0.0145, 0.0165) },
    uFoamColor: { value: new THREE.Vector3(0.062, 0.076, 0.072) },
  };

  const material = new THREE.ShaderMaterial({
    name: 'AshenWater',
    uniforms,
    vertexShader: waterVertex,
    fragmentShader: waterFragment,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'FloodedCourtWater';
  mesh.frustumCulled = false;
  mesh.layers.set(LAYERS.FX); // layer 1: main camera only — never in the mirror
  mesh.renderOrder = 2;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.matrixWorld.copy(mesh.matrix);

  const group = new THREE.Group();
  group.name = 'Water';
  group.add(mesh);

  // ── Mirror camera + scratch objects (zero per-frame allocations) ─────────
  const virtualCamera = new THREE.PerspectiveCamera();
  virtualCamera.layers.set(0); // reflection pass: layer 0 ONLY
  virtualCamera.matrixAutoUpdate = true;

  const _reflPlane = new THREE.Plane();
  const _normal = new THREE.Vector3(0, 1, 0);
  const _reflWorldPos = new THREE.Vector3(0, 0, 0);
  const _camWorldPos = new THREE.Vector3();
  const _view = new THREE.Vector3();
  const _target = new THREE.Vector3();
  const _lookAt = new THREE.Vector3();
  const _rot = new THREE.Matrix4();
  const _clipPlane = new THREE.Vector4();
  const _q = new THREE.Vector4();
  const _bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const _prevViewport = new THREE.Vector4();
  const _prevScissor = new THREE.Vector4();

  const state = {
    time: 0,
    hasElapsed: false,
    rippleSlot: 0,
    lastAspect: 0,
    reflectionMs: 0,
    reflectionWidth: reflWidth,
    reflectionHeight: reflHeight,
    reflectionEnabled: true,
    debugDisableReflection: false,
  };

  function syncFog(scene) {
    const fog = scene && scene.fog;
    if (!fog) {
      uniforms.uFogMode.value = 0;
      return;
    }
    uniforms.uFogColor.value.copy(fog.color);
    if (fog.isFogExp2) {
      uniforms.uFogMode.value = 1;
      uniforms.uFogDensity.value = fog.density;
    } else if (fog.isFog) {
      uniforms.uFogMode.value = 2;
      uniforms.uFogNear.value = fog.near;
      uniforms.uFogFar.value = fog.far;
    } else {
      uniforms.uFogMode.value = 0;
    }
  }

  function resize(aspectIn) {
    let aspect = aspectIn || state.lastAspect || 16 / 9;
    if (!(aspect > 0.01)) aspect = 16 / 9;
    reflHeight = clamp(Math.round(reflWidth / aspect), 200, 1200);
    if (reflectionRT.width !== reflWidth || reflectionRT.height !== reflHeight) {
      reflectionRT.setSize(reflWidth, reflHeight);
    }
    state.reflectionWidth = reflWidth;
    state.reflectionHeight = reflHeight;
    state.lastAspect = aspect;
  }

  function renderReflection(camera, renderer, scene, elapsed) {
    const t0 = performance.now();
    // Fresh camera world matrix (controller may have just moved it this frame).
    if (camera.parent === null) camera.updateMatrixWorld();

    const camPos = _camWorldPos.setFromMatrixPosition(camera.matrixWorld);
    uniforms.uCamPos.value.copy(camPos);

    // Keep RT aspect in sync with the viewport (cheap, runs every frame).
    const aspect = camera.aspect && camera.aspect > 0.01 ? camera.aspect : 16 / 9;
    if (Math.abs(aspect - state.lastAspect) > 0.002) resize(aspect);

    // Don't run the pass if the camera is under the surface (no sensible mirror).
    if (camPos.y <= 0.015) return;

    // ── Mirror camera across the y=0 plane (Reflector-style construction) ──
    _view.subVectors(_reflWorldPos, camPos).reflect(_normal).negate().add(_reflWorldPos);
    _rot.extractRotation(camera.matrixWorld);
    _lookAt.set(0, 0, -1).applyMatrix4(_rot).add(camPos);
    _target.subVectors(_reflWorldPos, _lookAt).reflect(_normal).negate().add(_reflWorldPos);

    virtualCamera.position.copy(_view);
    virtualCamera.up.set(0, 1, 0).applyMatrix4(_rot).reflect(_normal);
    virtualCamera.lookAt(_target);
    virtualCamera.near = camera.near;
    virtualCamera.far = camera.far;
    virtualCamera.updateMatrixWorld();
    virtualCamera.projectionMatrix.copy(camera.projectionMatrix);

    // World → reflection-texture projection for the water vertex shader.
    uniforms.uTextureMatrix.value
      .copy(_bias)
      .multiply(virtualCamera.projectionMatrix)
      .multiply(virtualCamera.matrixWorldInverse);

    // ── Oblique near plane at y=0 (Lengyel): clip everything below the water ──
    _reflPlane.setFromNormalAndCoplanarPoint(_normal, _reflWorldPos);
    _reflPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
    _clipPlane.set(_reflPlane.normal.x, _reflPlane.normal.y, _reflPlane.normal.z, _reflPlane.constant);
    const pm = virtualCamera.projectionMatrix;
    _q.x = (Math.sign(_clipPlane.x) + pm.elements[8]) / pm.elements[0];
    _q.y = (Math.sign(_clipPlane.y) + pm.elements[9]) / pm.elements[5];
    _q.z = -1.0;
    _q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    _clipPlane.multiplyScalar(2.0 / _clipPlane.dot(_q));
    pm.elements[2] = _clipPlane.x;
    pm.elements[6] = _clipPlane.y;
    pm.elements[10] = _clipPlane.z + 1.0 - REFLECTION_CLIP_BIAS;
    pm.elements[14] = _clipPlane.w;

    // ── Save renderer state ────────────────────────────────────────────────
    const prevRT = renderer.getRenderTarget();
    const prevCubeFace = renderer.getActiveCubeFace();
    const prevMipLevel = renderer.getActiveMipmapLevel();
    const prevXr = renderer.xr.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevAutoClear = renderer.autoClear;
    const prevViewport = renderer.getViewport(_prevViewport);
    const prevScissor = renderer.getScissor(_prevScissor);
    const prevScissorTest = renderer.getScissorTest();

    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false; // reuse existing shadow maps (no double shadow cost)
    renderer.autoClear = true;
    renderer.setRenderTarget(reflectionRT);
    renderer.state.buffers.depth.setMask(true);
    renderer.render(scene, virtualCamera);

    // ── Restore renderer state ─────────────────────────────────────────────
    renderer.setRenderTarget(prevRT, prevCubeFace, prevMipLevel);
    renderer.xr.enabled = prevXr;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.autoClear = prevAutoClear;
    if (prevRT === null) {
      renderer.setViewport(prevViewport.x, prevViewport.y, prevViewport.z, prevViewport.w);
      renderer.setScissor(prevScissor.x, prevScissor.y, prevScissor.z, prevScissor.w);
      renderer.setScissorTest(prevScissorTest);
    }

    state.reflectionMs = performance.now() - t0;
    state.reflectionEnabled = true;
    state.time = elapsed;
  }

  function update(dt = 0.016, elapsed, camera, rendererArg, scene) {
    const r = rendererArg || rendererRef;
    const t = elapsed !== undefined ? elapsed : state.time + dt;
    state.time = t;
    uniforms.uTime.value = t;

    if (!camera || !r || !scene) return;

    // Model matrix is static; keep it valid in case the group was moved.
    mesh.updateMatrixWorld();

    if (state.debugDisableReflection) {
      state.reflectionEnabled = false;
      uniforms.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
      syncFog(scene);
      return;
    }

    syncFog(scene);
    renderReflection(camera, r, scene, t);
  }

  // ── Public helpers ─────────────────────────────────────────────────────────
  function addRipple(x, z, strength = 1.0) {
    const slot = rippleUniforms[state.rippleSlot];
    slot.set(x, z, state.time, clamp(strength, 0.05, 4.0));
    state.rippleSlot = (state.rippleSlot + 1) % RIPPLE_SLOTS;
  }

  function setSun(dir, color) {
    if (dir) uniforms.uSunDir.value.copy(dir).normalize();
    if (color !== undefined && color !== null) {
      if (color.isColor) uniforms.uSunColor.value.set(color.r, color.g, color.b).multiplyScalar(1.7);
      else if (Array.isArray(color)) uniforms.uSunColor.value.set(color[0], color[1], color[2]);
      else if (typeof color === 'number') {
        const c = new THREE.Color(color);
        uniforms.uSunColor.value.set(c.r, c.g, c.b).multiplyScalar(1.7);
      }
    }
  }
  function setRain(v) {
    uniforms.uRain.value = clamp(v, 0, 2);
  }
  function setReflectStrength(v) {
    uniforms.uReflectStrength.value = v;
  }
  function setQuality(newQ) {
    const nq = QUALITY[newQ];
    if (!nq) return;
    qualityName = newQ;
    reflWidth = nq.reflection;
    resize();
  }
  function dispose() {
    reflectionRT.dispose();
    geometry.dispose();
    material.dispose();
  }

  // Init aspect from renderer if provided.
  if (rendererRef) {
    const size = rendererRef.getSize(new THREE.Vector2());
    if (size.y > 0) {
      const a = size.x / size.y;
      reflHeight = clamp(Math.round(reflWidth / a), 200, 1200);
      reflectionRT.setSize(reflWidth, reflHeight);
      state.reflectionHeight = reflHeight;
      state.lastAspect = a;
    }
  }

  return {
    group,
    mesh,
    material,
    uniforms,
    reflectionRT,
    virtualCamera,
    update,
    addRipple,
    setSun,
    setRain,
    setReflectStrength,
    setQuality,
    resize,
    dispose,
    get quality() { return qualityName; },
    stats: state,
    state,
  };
}
