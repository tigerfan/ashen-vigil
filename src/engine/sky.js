// Procedural dusk sky: storm clouds, a burning eclipse low behind the cathedral,
// stars, horizon haze, and PMREM environment generation for PBR materials.
import * as THREE from 'three';
import { WORLD } from '../config.js';

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const skyFrag = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uGlow;
  uniform float uClouds;
  uniform float uEclipse;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 6; i++) {
      v += a * noise2(p);
      p = rot * p * 2.03 + 11.7;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;

    // ── Base gradient ──────────────────────────────────────────────
    float up = clamp(y, 0.0, 1.0);
    vec3 base = mix(uHorizon, uMid, smoothstep(0.0, 0.28, up));
    base = mix(base, uZenith, smoothstep(0.16, 0.85, up));
    // Below the horizon melts into dark flooded air.
    base = mix(base, uGround, smoothstep(0.0, -0.16, y));

    // ── Eclipse geometry ───────────────────────────────────────────
    vec3 sdir = normalize(uSunDir);
    float cosA = clamp(dot(d, sdir), -1.0, 1.0);
    float ang = acos(cosA);
    vec3 sx = normalize(cross(sdir, vec3(0.0, 1.0, 0.0)));
    vec3 sy = cross(sdir, sx);
    vec2 sp = vec2(dot(d, sx), dot(d, sy));
    float polar = atan(sp.y, sp.x);

    float discR = 0.060;
    float disc = smoothstep(discR + 0.005, discR - 0.003, ang);
    float ring = smoothstep(discR - 0.004, discR + 0.004, ang) * smoothstep(discR + 0.022, discR + 0.006, ang);
    float innerRim = exp(-pow((ang - discR - 0.002) / 0.007, 2.0));
    float halo = exp(-ang * 9.0) * 0.70 + exp(-ang * 2.8) * 0.24 + exp(-ang * 1.1) * 0.09;

    // Coronal streamers: noise sampled in polar coordinates around the eclipse.
    float rayN1 = fbm(vec2(polar * 5.5 + uTime * 0.02, log(ang * 9.0 + 1.0) * 1.9 - uTime * 0.015));
    float rayN2 = fbm(vec2(polar * 11.0 - uTime * 0.014 + 4.0, log(ang * 16.0 + 1.0) * 2.2 + 1.7));
    float rays = (smoothstep(0.40, 0.82, rayN1) * 0.68 + smoothstep(0.46, 0.88, rayN2) * 0.32);
    rays *= exp(-ang * 7.4) * smoothstep(discR - 0.002, discR + 0.055, ang);
    float beads = pow(noise2(vec2(polar * 13.0, 2.3)), 5.0);
    float corona = ring * 0.62 + innerRim * 1.35 + rays * 0.78 + beads * innerRim * 0.85;

    vec3 eclipseEdge = mix(vec3(1.0, 0.36, 0.09), vec3(1.0, 0.74, 0.38), smoothstep(0.05, 0.7, ring * 0.6 + innerRim * 0.9));
    eclipseEdge = mix(eclipseEdge, vec3(1.0, 0.93, 0.76), beads * innerRim * 0.7);
    vec3 eclipseCol = mix(vec3(1.0, 0.46, 0.16), eclipseEdge, smoothstep(0.0, 0.55, innerRim + ring));

    vec3 col = base;
    col += uGlow * (halo * 0.22 + rays * 0.26) * uEclipse;
    col = mix(col, vec3(0.0025, 0.003, 0.0045), disc * uEclipse * 0.985);
    col += eclipseCol * corona * uEclipse * 1.45;

    // Low horizon glow, strongest under the eclipse.
    float horiz = exp(-abs(y) * 13.0);
    float sunAz = exp(-pow(max(ang, 0.0) * 1.05 - 0.10, 2.0));
    col += uGlow * horiz * (0.10 + 0.50 * sunAz) * 0.42;

    // ── Stars (only high, clear sky) ───────────────────────────────
    vec3 starCell = floor(d * 340.0);
    float star = hash31(starCell);
    float starMask = smoothstep(0.9965, 1.0, star);
    float twinkle = 0.6 + 0.4 * sin(uTime * (1.2 + hash31(starCell + 4.0) * 3.0) + hash31(starCell + 9.0) * 30.0);
    col += vec3(0.55, 0.68, 0.95) * starMask * twinkle * smoothstep(0.12, 0.5, y) * 0.55;

    // ── Storm clouds ───────────────────────────────────────────────
    // Planar projection; near the horizon clouds compress into heavy banks.
    float proj = 1.0 / (max(y, 0.0) + 0.15);
    vec2 cuv = d.xz * proj * 0.70;
    vec2 wind = vec2(uTime * 0.0085, uTime * 0.0032);
    vec2 warp = vec2(fbm(cuv * 1.7 + wind * 1.8), fbm(cuv * 1.7 + vec2(5.2, 1.3) - wind * 1.4));
    float n = fbm(cuv * 1.5 + warp * 0.9 + wind);
    float n2 = fbm(cuv * 3.2 - warp * 0.7 + wind * 1.8 + 8.0);
    float cover = smoothstep(0.45 - uClouds * 0.13, 0.79, n * 0.72 + n2 * 0.28 + (1.0 - smoothstep(0.0, 0.34, y)) * 0.10);

    // Cloud lighting: eclipse rim + horizon glow + cool sky top.
    float eclipseProx = exp(-ang * 2.6);
    float rim = smoothstep(0.30, 0.80, n2) * (0.30 + 0.70 * eclipseProx);
    vec3 cloudDark = vec3(0.005, 0.009, 0.015);
    vec3 cloudMid = vec3(0.020, 0.034, 0.050);
    vec3 cloudWarm = vec3(0.31, 0.125, 0.042);
    vec3 cloudCol = mix(cloudDark, cloudMid, smoothstep(0.25, 0.75, n));
    cloudCol = mix(cloudCol, cloudWarm, clamp(pow(eclipseProx, 1.8) * (0.30 + rim * 1.05) + horiz * sunAz * 0.25, 0.0, 0.85));
    cloudCol += uGlow * pow(eclipseProx, 1.25) * rim * 0.55 * uEclipse;
    cloudCol += vec3(0.035, 0.055, 0.080) * smoothstep(0.45, 0.82, n) * (1.0 - eclipseProx) * 0.65;
    cloudCol = mix(cloudCol, base * 0.78, smoothstep(0.28, 0.0, y) * 0.5);

    float cloudAlpha = cover * smoothstep(-0.02, 0.12, y) * 0.95;
    cloudAlpha *= 1.0 - disc * 0.8;
    col = mix(col, cloudCol, cloudAlpha);

    // Eclipse light bleeding through thinner cloud.
    col += eclipseCol * corona * (1.0 - cloudAlpha) * 0.38;

    // Horizon fog band swallowing the far shore.
    float haze = exp(-abs(y) * 8.5) * (0.22 + 0.35 * sunAz);
    col = mix(col, vec3(0.10, 0.085, 0.075) + uGlow * 0.10 * sunAz, haze * 0.45);

    // Dither to kill banding.
    float dither = (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
    col += dither;

    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

export function createSky({ quality = 'high' } = {}) {
  const sunDir = new THREE.Vector3(
    WORLD.keyLightDir.x,
    WORLD.keyLightDir.y,
    WORLD.keyLightDir.z,
  ).normalize();

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDir.clone() },
    uZenith: { value: new THREE.Color(0x030912) },
    uMid: { value: new THREE.Color(0x0b2032) },
    uHorizon: { value: new THREE.Color(0x454240) },
    uGround: { value: new THREE.Color(0x070c11) },
    uGlow: { value: new THREE.Color(0xff8a3a) },
    uClouds: { value: 0.72 },
    uEclipse: { value: 1.0 },
  };

  const material = new THREE.ShaderMaterial({
    name: 'AshenSky',
    uniforms,
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });

  const geometry = new THREE.SphereGeometry(520, 64, 40);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'SkyDome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.matrixAutoUpdate = false;

  function update(dt, elapsed, camera) {
    uniforms.uTime.value = elapsed;
    if (camera) mesh.position.copy(camera.position);
    mesh.updateMatrix();
    mesh.matrixWorld.copy(mesh.matrix);
  }

  /**
   * Render the sky into a PMREM cube for PBR environment lighting/reflections.
   * Must be called once after the renderer exists.
   */
  function buildEnvironment(renderer, scene, intensity = 0.62) {
    const envScene = new THREE.Scene();
    const envMat = material.clone();
    envMat.uniforms = THREE.UniformsUtils.clone(uniforms);
    envMat.uniforms.uTime.value = 12.0;
    envMat.uniforms.uClouds.value = 0.65;
    const envMesh = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 32), envMat);
    envMesh.frustumCulled = false;
    envScene.add(envMesh);
    // A dark warm "water" hemisphere so metals pick up a grounding bounce.
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(78, 32),
      new THREE.MeshBasicMaterial({ color: 0x16110d, side: THREE.DoubleSide }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.5;
    envScene.add(ground);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();
    const rt = pmrem.fromScene(envScene, 0.035, 0.5, 200);
    scene.environment = rt.texture;
    scene.environmentIntensity = intensity;
    pmrem.dispose();
    envMat.dispose();
    envMesh.geometry.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    return rt.texture;
  }

  return { mesh, material, uniforms, update, buildEnvironment, sunDir };
}
