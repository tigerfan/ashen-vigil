// Cinematic lighting rig for the drowned cathedral.
// Key: antique-gold Eclipse low behind the cathedral (back/rim light, shadows).
// Fill: cool storm-sky bounce from the front-right. Plus hemi and practicals
// (practicals are managed by atmosphere.js).
import * as THREE from 'three';
import { WORLD, QUALITY } from '../config.js';

export function createLighting({ scene, quality = 'high' }) {
  const q = QUALITY[quality] || QUALITY.high;

  const keyDir = new THREE.Vector3(
    WORLD.keyLightDir.x,
    WORLD.keyLightDir.y,
    WORLD.keyLightDir.z,
  ).normalize();
  const fillDir = new THREE.Vector3(
    WORLD.fillLightDir.x,
    WORLD.fillLightDir.y,
    WORLD.fillLightDir.z,
  ).normalize();

  // ── Key: the Eclipse ─────────────────────────────────────────────
  const key = new THREE.DirectionalLight(0xffb878, 3.25);
  key.name = 'EclipseKey';
  const keyTarget = new THREE.Object3D();
  keyTarget.position.set(0, 8, -8);
  scene.add(keyTarget);
  key.target = keyTarget;
  key.position.copy(keyTarget.position).addScaledVector(keyDir, 105);
  key.castShadow = true;
  key.shadow.mapSize.set(q.shadow, q.shadow);
  key.shadow.camera.near = 12;
  key.shadow.camera.far = 220;
  key.shadow.camera.left = -46;
  key.shadow.camera.right = 46;
  key.shadow.camera.top = 46;
  key.shadow.camera.bottom = -42;
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.06;
  key.shadow.radius = 2.2;
  key.shadow.blurSamples = 12;
  scene.add(key);

  // ── Cool sky fill from front-right ────────────────────────────────
  const fill = new THREE.DirectionalLight(0x9db9ea, 1.75);
  fill.name = 'SkyFill';
  const fillTarget = new THREE.Object3D();
  fillTarget.position.set(0, 6, -10);
  scene.add(fillTarget);
  fill.target = fillTarget;
  fill.position.copy(fillTarget.position).addScaledVector(fillDir, 60);
  scene.add(fill);

  // ── Warm water-bounce from the front-low, softens facade shadows ──
  const bounce = new THREE.DirectionalLight(0xffc48a, 0.34);
  bounce.name = 'WaterBounce';
  bounce.position.set(4, 8, 48);
  bounce.target.position.set(0, 12, -22);
  scene.add(bounce);
  scene.add(bounce.target);

  const hemi = new THREE.HemisphereLight(0x5b7696, 0x241d17, 0.62);
  scene.add(hemi);

  const state = { inside: 0 };

  const base = {
    key: key.intensity,
    fill: fill.intensity,
    bounce: bounce.intensity,
    hemi: hemi.intensity,
  };

  function update(dt, elapsed, inside = state.inside) {
    state.inside = inside;
    const o = 1 - inside;
    // Inside the nave the cool fill is swallowed by stone; firelight takes over.
    key.intensity = base.key * (0.42 + 0.58 * o);
    fill.intensity = base.fill * (0.30 + 0.70 * o);
    bounce.intensity = base.bounce * (0.25 + 0.75 * o);
    hemi.intensity = base.hemi * (0.55 + 0.45 * o);
    key.color.setHex(0xffb878);
  }

  return { key, fill, bounce, hemi, keyDir, fillDir, update, state };
}
