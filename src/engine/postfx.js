// Cinematic post-processing pipeline:
//   RenderPass → Volumetric fog/god-ray raymarch → Unreal bloom → ACES output
//   → film grade (aberration, split-tone, vignette, grain, damage, fade) → FXAA
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { QUALITY, WORLD } from '../config.js';

const volVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const volFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tDepth;
  uniform mat4 uInvProj;
  uniform mat4 uCamWorld;
  uniform vec3 uCamPos;
  uniform float uTime;
  uniform float uFrame;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbientColor;
  uniform float uDensity;
  uniform float uStrength;
  uniform vec3 uLightPos[6];
  uniform vec3 uLightColor[6];
  uniform int uLightCount;
  uniform vec2 uResolution;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
               mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  float densityAt(vec3 p) {
    // Low ground mist hugging the flooded court, thinning with height.
    float ground = exp(-max(p.y, 0.0) * 0.24);
    float base = 0.006 + 0.022 * ground;
    // Drowned haze banked over the water.
    base += 0.014 * exp(-abs(p.y - 0.7) * 0.9);
    // Cathedral interior: dust-laden warm air.
    float interior = smoothstep(-20.5, -26.0, p.z) * smoothstep(13.2, 9.6, abs(p.x));
    base += interior * 0.022;
    // Slow drifting fog banks (cheap 2D field laid along the wind).
    vec2 q = vec2(p.x + p.z * 0.35 + uTime * 0.045, p.z * 0.8 - p.x * 0.15 + p.y * 0.35 - uTime * 0.02);
    float n = noise2(q * 0.13);
    float n2 = noise2(q * 0.37 + vec2(4.7, 1.3));
    base *= mix(0.48, 1.8, n * 0.68 + n2 * 0.32);
    return base;
  }

  void main() {
    float depth = texture2D(tDepth, vUv).x;

    // Reconstruct world-space endpoint of the view ray from depth.
    vec4 ndc = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 viewP = uInvProj * ndc;
    viewP /= viewP.w;
    vec3 world = (uCamWorld * vec4(viewP.xyz, 1.0)).xyz;
    vec3 rd = world - uCamPos;
    float sceneDist = length(rd);
    rd /= max(sceneDist, 0.0001);

    float maxDist = min(sceneDist, 105.0);
    // Don't fog the sky itself beyond the horizon; the sky shader already handles it.
    if (depth > 0.99999) maxDist = 96.0;

    vec3 sdir = normalize(uSunDir);
    float cosSun = max(dot(rd, sdir), 0.0);
    // Strong forward scattering toward the eclipse; soft wrap elsewhere.
    float phase = 0.24 + 0.76 * pow(cosSun, 5.0) + 0.14 * pow(cosSun, 1.5);

    int steps = FOG_STEPS;
    float stepLen = maxDist / float(steps);
    float t = stepLen * ign(gl_FragCoord.xy + vec2(uFrame * 7.31, uFrame * 3.17));
    vec3 acc = vec3(0.0);
    float trans = 1.0;
    float sunPhase = phase;
    for (int i = 0; i < FOG_STEPS; i++) {
      vec3 p = uCamPos + rd * t;
      float dens = densityAt(p);
      float interior = smoothstep(-20.5, -26.0, p.z) * smoothstep(13.2, 9.6, abs(p.x));
      vec3 scatter = uSunColor * sunPhase * (1.0 - interior * 0.72);
      scatter += uAmbientColor * (0.55 + interior * 0.6);
      // Fire and beacon light catching the mist.
      for (int l = 0; l < 6; l++) {
        if (l >= uLightCount) break;
        vec3 lv = uLightPos[l] - p;
        float d2 = dot(lv, lv);
        float att = 1.0 / (1.0 + d2 * 0.22);
        att *= smoothstep(38.0, 6.0, sqrt(d2));
        scatter += uLightColor[l] * att;
      }
      float s = dens * stepLen;
      acc += trans * scatter * s * uStrength;
      trans *= exp(-s * 0.065);
      t += stepLen;
    }

    // Output: rgb = in-scattered light (HDR), a = transmittance.
    gl_FragColor = vec4(acc, clamp(trans, 0.0, 1.0));
  }
`;

const compFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tFog;
  void main() {
    vec3 scene = texture2D(tScene, vUv).rgb;
    vec4 fog = texture2D(tFog, vUv);
    vec3 col = scene * fog.a + fog.rgb;
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

class VolumetricPass extends Pass {
  constructor(camera, width, height, steps) {
    super();
    this.camera = camera;
    this.needsSwap = true;
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      tScene: { value: null },
      tFog: { value: null },
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uFrame: { value: 0 },
      uSunDir: { value: new THREE.Vector3(WORLD.keyLightDir.x, WORLD.keyLightDir.y, WORLD.keyLightDir.z).normalize() },
      uSunColor: { value: new THREE.Color(0xffad70) },
      uAmbientColor: { value: new THREE.Color(0x3b5c79) },
      uDensity: { value: 1.0 },
      uStrength: { value: 1.0 },
      uLightPos: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0, -999, 0)) },
      uLightColor: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0, 0, 0)) },
      uLightCount: { value: 0 },
      uResolution: { value: new THREE.Vector2(width, height) },
    };
    this.fogMaterial = new THREE.ShaderMaterial({
      name: 'VolumetricFog',
      uniforms: this.uniforms,
      vertexShader: volVert,
      fragmentShader: volFrag,
      defines: { FOG_STEPS: Math.round(steps) },
      depthTest: false,
      depthWrite: false,
    });
    this.compMaterial = new THREE.ShaderMaterial({
      name: 'VolumetricComposite',
      uniforms: this.uniforms,
      vertexShader: volVert,
      fragmentShader: compFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.material = this.fogMaterial;
    this.fsQuad = new FullScreenQuad(this.fogMaterial);
    this.compQuad = new FullScreenQuad(this.compMaterial);
    this.fogRT = new THREE.WebGLRenderTarget(Math.max(2, Math.floor(width * 0.5)), Math.max(2, Math.floor(height * 0.5)), {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.fogRT.texture.name = 'AshenFog';
    this.fogRT.texture.generateMipmaps = false;
    this.setSize(width, height);
  }
  setSteps(steps) {
    const s = Math.round(steps);
    if (this.fogMaterial.defines.FOG_STEPS !== s) {
      this.fogMaterial.defines.FOG_STEPS = s;
      this.fogMaterial.needsUpdate = true;
    }
  }
  setSize(w, h) {
    this.uniforms.uResolution.value.set(w, h);
    this.fogRT.setSize(Math.max(2, Math.floor(w * 0.5)), Math.max(2, Math.floor(h * 0.5)));
  }
  render(renderer, writeBuffer, readBuffer) {
    this.camera.updateMatrixWorld();
    const fogU = this.fogMaterial.uniforms;
    fogU.tDepth.value = readBuffer.depthTexture;
    fogU.uInvProj.value.copy(this.camera.projectionMatrixInverse);
    fogU.uCamWorld.value.copy(this.camera.matrixWorld);
    fogU.uCamPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    // Stage 1: volumetric raymarch at half resolution.
    this.fsQuad.material = this.fogMaterial;
    renderer.setRenderTarget(this.fogRT);
    this.fsQuad.render(renderer);
    // Stage 2: soft composite over the full-resolution HDR scene.
    const compU = this.compMaterial.uniforms;
    compU.tScene.value = readBuffer.texture;
    compU.tFog.value = this.fogRT.texture;
    this.compQuad.material = this.compMaterial;
    renderer.setRenderTarget(writeBuffer);
    this.compQuad.render(renderer);
  }
  dispose() {
    this.fogRT.dispose();
    this.fogMaterial.dispose();
    this.compMaterial.dispose();
    this.fsQuad.dispose();
    this.compQuad.dispose();
  }
}

const gradeShader = {
  name: 'CinematicGrade',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uVignette: { value: 1.0 },
    uGrain: { value: 0.038 },
    uAberration: { value: 0.0016 },
    uSaturation: { value: 1.035 },
    uContrast: { value: 1.055 },
    uDamage: { value: 0 },
    uFade: { value: 0 },
    uFlash: { value: 0 },
    uWarmth: { value: 0 },
    uResolutionBase: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uGrain, uAberration, uSaturation, uContrast;
    uniform float uDamage, uFade, uFlash, uWarmth;
    uniform vec2 uResolution;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    vec3 sampleScene(vec2 uv) {
      return texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).rgb;
    }

    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c, c);
      // Lens chromatic aberration, stronger toward the frame edge.
      vec2 ca = c * r2 * uAberration * 8.0;
      vec3 col;
      col.r = sampleScene(uv + ca).r;
      col.g = sampleScene(uv).g;
      col.b = sampleScene(uv - ca).b;

      // Gentle S-curve contrast in display space.
      col = (col - 0.5) * uContrast + 0.5;
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, uSaturation);

      // Split tone: teal shadows, antique-gold highlights.
      vec3 shadowTint = vec3(0.87, 0.985, 1.115);
      vec3 highTint = vec3(1.065, 1.01, 0.92);
      col *= mix(shadowTint, highTint, smoothstep(0.08, 0.82, lum));
      col *= 1.0 + uWarmth * vec3(0.08, 0.03, -0.05);

      // Vignette (anamorphic, slightly oval).
      float vr = length(c * vec2(1.08, 1.0));
      float vig = 1.0 - smoothstep(0.32, 0.86, vr) * 0.62 * uVignette;
      col *= vig;

      // Film grain, luminance-weighted so blacks stay clean.
      vec2 gp = uv * uResolution + vec2(uTime * 73.1, uTime * 37.7);
      float g = hash12(floor(gp)) - 0.5;
      float g2 = hash12(floor(gp * 0.5) + 17.0) - 0.5;
      col += (g * 0.65 + g2 * 0.35) * uGrain * (0.35 + 0.65 * smoothstep(0.02, 0.5, lum));

      // Damage: crimson creeping in from the frame edge.
      float edge = smoothstep(0.22, 0.78, vr);
      col = mix(col, vec3(0.42, 0.02, 0.015) + col * 0.3, clamp(uDamage * edge * 1.25, 0.0, 0.85));
      col += uFlash * vec3(1.0, 0.76, 0.42) * edge;

      // Fade to black / white for transitions.
      col = mix(col, vec3(0.0), clamp(uFade, 0.0, 1.0));

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export function createPostFX({ renderer, scene, camera, quality = 'high' }) {
  let currentQuality = quality;
  let renderScale = 1.0;
  const q = QUALITY[quality] || QUALITY.high;
  const size = renderer.getSize(new THREE.Vector2());
  const pixelRatio = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
  renderer.setPixelRatio(pixelRatio);

  const w = Math.max(2, Math.floor(size.x * pixelRatio));
  const h = Math.max(2, Math.floor(size.y * pixelRatio));

  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  rt.texture.name = 'AshenSceneColor';
  rt.depthTexture = new THREE.DepthTexture(w, h);
  rt.depthTexture.format = THREE.DepthFormat;
  rt.depthTexture.type = THREE.UnsignedIntType;
  rt.depthTexture.minFilter = THREE.NearestFilter;
  rt.depthTexture.magFilter = THREE.NearestFilter;

  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(size.x, size.y);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const fogSteps = q.fogSteps;
  const volumetricPass = new VolumetricPass(camera, w, h, fogSteps);
  composer.addPass(volumetricPass);

  const bloomPass = new UnrealBloomPass(new THREE.Vector2(Math.max(64, Math.floor(w * 0.5)), Math.max(64, Math.floor(h * 0.5))), q.bloom ? 0.31 : 0.0, 0.62, 1.05);
  bloomPass.enabled = !!q.bloom;
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const gradePass = new ShaderPass(gradeShader);
  gradePass.uniforms.uResolution.value.set(w, h);
  composer.addPass(gradePass);

  const fxaaPass = new FXAAPass();
  composer.addPass(fxaaPass);

  const state = {
    fade: 0,
    fadeTarget: 0,
    fadeSpeed: 2.2,
    damage: 0,
    flash: 0,
    inside: 0,
    warmth: 0,
    bloomStrength: q.bloom ? 0.26 : 0,
  };

  function setSize(width, height) {
    const pr = renderer.getPixelRatio();
    composer.setSize(width, height);
    bloomPass.resolution.set(Math.max(64, Math.floor(width * pr * 0.5)), Math.max(64, Math.floor(height * pr * 0.5)));
    gradePass.uniforms.uResolution.value.set(Math.floor(width * pr), Math.floor(height * pr));
    fogStepsRef.setSize(width * pr, height * pr);
  }

  const fogStepsRef = volumetricPass;

  function update(dt, elapsed) {
    state.fade += (state.fadeTarget - state.fade) * Math.min(1, dt * state.fadeSpeed);
    state.damage *= Math.exp(-dt * 2.4);
    state.flash *= Math.exp(-dt * 3.2);
    gradePass.uniforms.uTime.value = elapsed;
    gradePass.uniforms.uFade.value = state.fade;
    gradePass.uniforms.uDamage.value = state.damage;
    gradePass.uniforms.uFlash.value = state.flash;
    gradePass.uniforms.uWarmth.value = state.warmth;
    volumetricPass.uniforms.uTime.value = elapsed;
    volumetricPass.uniforms.uFrame.value = (elapsed * 60.0) % 1000;
    volumetricPass.uniforms.uStrength.value = 0.028 + state.inside * 0.014;
  }

  function render(dt) {
    composer.render(dt);
  }

  function setLightSources(sources) {
    const n = Math.min(6, sources.length);
    for (let i = 0; i < 6; i++) {
      if (i < n) {
        const s = sources[i];
        volumetricPass.uniforms.uLightPos.value[i].copy(s.position);
        const c = s.color;
        const k = s.intensity ?? 1;
        volumetricPass.uniforms.uLightColor.value[i].set(c.r * k, c.g * k, c.b * k);
      } else {
        volumetricPass.uniforms.uLightPos.value[i].set(0, -999, 0);
        volumetricPass.uniforms.uLightColor.value[i].set(0, 0, 0);
      }
    }
    volumetricPass.uniforms.uLightCount.value = n;
  }

  function setSun(dir, color) {
    volumetricPass.uniforms.uSunDir.value.copy(dir);
    volumetricPass.uniforms.uSunColor.value.copy(color);
  }

  function setBloom(strength) {
    bloomPass.strength = strength;
    state.bloomStrength = strength;
  }

  function setExposure(v) {
    renderer.toneMappingExposure = v;
  }

  return {
    composer,
    passes: { renderPass, volumetricPass, bloomPass, outputPass, gradePass, fxaaPass },
    uniforms: gradePass.uniforms,
    state,
    update,
    render,
    setSize,
    setLightSources,
    setSun,
    setBloom,
    setExposure,
    setDamage(v) {
      state.damage = Math.max(state.damage, v);
    },
    pulseFlash(v = 0.5) {
      state.flash = Math.max(state.flash, v);
    },
    fadeTo(v, speed = 2.2) {
      state.fadeTarget = v;
      state.fadeSpeed = speed;
    },
    setFadeImmediate(v) {
      state.fade = v;
      state.fadeTarget = v;
    },
    setInside(v) {
      state.inside = v;
    },
    setQuality(newQuality) {
      const nq = QUALITY[newQuality] || QUALITY.high;
      currentQuality = newQuality;
      volumetricPass.setSteps(nq.fogSteps);
      bloomPass.enabled = !!nq.bloom;
      bloomPass.strength = nq.bloom ? 0.31 : 0;
      const pr = Math.min(window.devicePixelRatio || 1, nq.pixelRatio) * renderScale;
      renderer.setPixelRatio(pr);
      const s = renderer.getSize(new THREE.Vector2());
      setSize(s.x, s.y);
    },
    setRenderScale(scale) {
      renderScale = Math.max(0.6, Math.min(1.0, scale));
      const nq = QUALITY[currentQuality] || QUALITY.high;
      const pr = Math.min(window.devicePixelRatio || 1, nq.pixelRatio) * renderScale;
      renderer.setPixelRatio(pr);
      const s = renderer.getSize(new THREE.Vector2());
      setSize(s.x, s.y);
    },
    getRenderScale() { return renderScale; },
    dispose() {
      composer.dispose();
    },
  };
}
