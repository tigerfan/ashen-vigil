// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Combat dev harness (dev/combat.html only; not shipped in main)
//  Builds a proxy courtyard + nave at the real config coordinates, reuses the
//  lead's sky / lighting / postfx for an authentic look, and exposes
//  window.__DEV for scripted screenshots and the 40 s simulation.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { WORLD, getGroundHeight } from '../config.js';
import { createSky } from '../engine/sky.js';
import { createLighting } from '../engine/lighting.js';
import { createPostFX } from '../engine/postfx.js';
import { createEnemies, PENITENT, WARDEN, PLAYER_ATTACK } from './enemies.js';
import { getPenitentPoses, animatePenitent } from './penitent.js';
import { getWardenPoses, animateWarden } from './warden.js';

const canvas = document.getElementById('scene');
const W = window.innerWidth;
const H = window.innerHeight;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.42;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.info.autoReset = false;
renderer.setClearColor(0x070b10, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x1a252e, 0.0064);
const camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 760);
camera.position.set(1.5, 3.2, 44.8);
camera.lookAt(0, 9.2, -22);
camera.layers.enable(1);

const sky = createSky({ quality: 'high' });
scene.add(sky.mesh);
sky.update(0, 0, camera);
sky.buildEnvironment(renderer, scene, 0.58);
const lights = createLighting({ scene, quality: 'high' });
const postfx = createPostFX({ renderer, scene, camera, quality: 'high' });
postfx.setSun(lights.keyDir, new THREE.Color(0xffb472));
// Dev-only readability fill: proxy scene lacks the real water/fog/atmosphere bounce.
const ambientFill = new THREE.AmbientLight(0x3d5168, 1.5);
scene.add(ambientFill);
const skyBounce = new THREE.DirectionalLight(0xa9c0e8, 1.65);
skyBounce.position.set(22, 16, 34);
skyBounce.target.position.set(0, 2, 8);
scene.add(skyBounce); scene.add(skyBounce.target);
const courtWarm = new THREE.DirectionalLight(0xffb070, 0.85);
courtWarm.position.set(-14, 9, -20);
courtWarm.target.position.set(0, 2, 12);
scene.add(courtWarm); scene.add(courtWarm.target);

// Studio lights for closeup inspection of silhouettes/materials.
const studioKey = new THREE.DirectionalLight(0xfff1dc, 0);
studioKey.position.set(4, 7, 8);
scene.add(studioKey);
const studioFill = new THREE.DirectionalLight(0xa9c4ee, 0);
studioFill.position.set(-7, 4, 5);
scene.add(studioFill);
const studioRim = new THREE.DirectionalLight(0xffa860, 0);
studioRim.position.set(-2, 6, -9);
scene.add(studioRim);
let studioOn = false;
function studio(on) {
  studioOn = !!on;
  studioKey.intensity = studioOn ? 2.6 : 0;
  studioFill.intensity = studioOn ? 1.5 : 0;
  studioRim.intensity = studioOn ? 2.2 : 0;
  renderer.toneMappingExposure = studioOn ? 1.05 : 1.42;
  postfx.setExposure(renderer.toneMappingExposure);
}

// ── Proxy world (read-only stand-in for the real modules) ────────────────────
const fogLights = [];
function mkStone(color, rough = 0.6, metal = 0.12) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: 0.85 });
}
const stone = mkStone(0x3a424c, 0.6, 0.12);
const stoneDark = mkStone(0x181d23, 0.74, 0.08);
const stoneWet = mkStone(0x333d45, 0.36, 0.24);
const bedMat = new THREE.MeshStandardMaterial({ color: 0x1e1e1b, roughness: 0.96, metalness: 0.0 });
const waterMat = new THREE.MeshStandardMaterial({ color: 0x1a3038, roughness: 0.16, metalness: 0.55, envMapIntensity: 1.5, emissive: 0x0c1a22, emissiveIntensity: 1.2 });
const glowMat = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(r, g, b), toneMapped: false });
const warmGlow = glowMat(2.6, 1.35, 0.55);
const coolGlow = glowMat(0.45, 0.95, 1.7);
const roseGlow = glowMat(2.4, 1.1, 0.45);
const apseGlow = glowMat(1.45, 0.74, 0.32);
const lanternGlow = glowMat(1.5, 0.82, 0.38);

function box(w, h, d, x, y, z, mat, cast = true, receive = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = receive;
  scene.add(m);
  return m;
}
function cyl(rt, rb, h, x, y, z, mat, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
  return m;
}
function addPoint(x, y, z, color, intensity, distance, fog = false) {
  const l = new THREE.PointLight(color, intensity, distance, 2);
  l.position.set(x, y, z);
  scene.add(l);
  if (fog) fogLights.push({ position: l.position, color: l.color, intensity: 1.0 });
  return l;
}

function buildWorld() {
  // ── Court ────────────────────────────────────────────────────────────────
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(90, 76), bedMat);
  bed.rotation.x = -Math.PI / 2;
  bed.position.set(0, -0.42, 22);
  bed.receiveShadow = true;
  scene.add(bed);

  const water = new THREE.Mesh(new THREE.PlaneGeometry(78, 64), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.0, 23);
  water.receiveShadow = true;
  scene.add(water);

  // causeway + stairs + landing
  box(5.4, 0.56, 46.5, 0, -0.14, 17.25, stoneWet);
  for (let i = 0; i < 16; i++) {
    const top = 0.14 + (i + 1) * 0.11;
    const zc = -6 - (i + 0.5) * 0.625;
    box(14.4, top + 0.5, 0.66, 0, (top - 0.5) / 2, zc, stone, true, true);
  }
  box(16.4, 2.4, 6.0, 0, 0.7, -19.0, stone);
  box(0.8, 1.25, 6.0, 8.6, 2.52, -19.0, stone);
  box(0.8, 1.25, 6.0, -8.6, 2.52, -19.0, stone);

  // facade + portal opening (|x| <= 3.2)
  box(16.8, 34, 1.2, -11.6, 17, -22.6, stone);
  box(16.8, 34, 1.2, 11.6, 17, -22.6, stone);
  box(6.4, 25.4, 1.2, 0, 21.3, -22.6, stone);
  // portal arch cheeks + keystone suggestion
  box(1.0, 1.6, 1.6, 3.0, 8.6, -22.6, stone);
  box(1.0, 1.6, 1.6, -3.0, 8.6, -22.6, stone);
  // towers + spires (one ruined)
  box(9.2, 42, 9.2, -15.2, 21, -22.6, stoneDark);
  box(9.2, 42, 9.2, 15.2, 21, -22.6, stoneDark);
  const spireL = new THREE.Mesh(new THREE.ConeGeometry(6.2, 16, 4), stoneDark);
  spireL.position.set(-15.2, 50, -22.6); spireL.rotation.y = Math.PI / 4; spireL.castShadow = true; scene.add(spireL);
  const spireR = new THREE.Mesh(new THREE.ConeGeometry(6.2, 5.5, 4), stoneDark);
  spireR.position.set(15.2, 44.7, -22.6); spireR.rotation.y = Math.PI / 4; scene.add(spireR);
  const gable = new THREE.Mesh(new THREE.ConeGeometry(8.5, 12, 4), stone);
  gable.position.set(0, 40, -22.6); gable.rotation.y = Math.PI / 4; gable.castShadow = true; scene.add(gable);
  // rose window
  const rose = new THREE.Mesh(new THREE.CircleGeometry(5.4, 40), roseGlow);
  rose.position.set(0, 25.5, -21.9);
  scene.add(rose);
  const roseRing = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.45, 8, 40), stoneDark);
  roseRing.position.set(0, 25.5, -21.85);
  scene.add(roseRing);

  // braziers (fire anchors) + beacons
  for (const a of WORLD.fireAnchors) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8), warmGlow);
    s.position.set(a.x, a.y - 0.22, a.z); scene.add(s);
    addPoint(a.x, a.y + 0.25, a.z, 0xffa050, 48, 18, true);
  }
  for (const b of WORLD.beacons) {
    if (b.id === 'altar') continue;
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), warmGlow);
    s.position.set(b.x, b.anchorY + 0.35, b.z); scene.add(s);
    addPoint(b.x, b.anchorY + 0.7, b.z, 0xff9a4a, 55, 22, true);
  }

  // statue proxies (silhouette + scale)
  const statue = (x, z, h, plinth, w = 2.4) => {
    box(plinth * 1.5, plinth + 0.42, plinth * 1.5, x, (plinth - 0.42) / 2, z, stoneDark);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.32, w * 0.5, h, 10), stoneDark);
    body.position.set(x, plinth + h * 0.5, z); body.castShadow = true; scene.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(w * 0.3, 12, 10), stoneDark);
    head.position.set(x, plinth + h + w * 0.1, z); head.castShadow = true; scene.add(head);
  };
  statue(WORLD.statues.guardianLeft.x, WORLD.statues.guardianLeft.z, 8.8, 2.8);
  statue(WORLD.statues.guardianRight.x, WORLD.statues.guardianRight.z, 8.8, 2.8);
  statue(WORLD.statues.weepingSaint.x, WORLD.statues.weepingSaint.z, 12.5, 2.2, 3.2);
  statue(WORLD.statues.brokenColossus.x, WORLD.statues.brokenColossus.z, 4.2, 1.4, 3.0);

  // ── Nave ─────────────────────────────────────────────────────────────────
  box(22.8, 0.5, 57.0, 0, 1.65, -50.5, stoneWet); // floor top 1.9
  box(1.0, 25, 58, 11.9, 13.9, -50.0, stoneDark);
  box(1.0, 25, 58, -11.9, 13.9, -50.0, stoneDark);
  box(25, 25, 1.4, 0, 13.9, -79.6, stoneDark); // apse wall
  box(24, 0.7, 58, 0, 25.2, -50.0, stoneDark); // ceiling
  for (const z of [-35, -50, -65]) box(22.6, 0.9, 1.1, 0, 19.2, z, stoneDark, false, false);
  // columns
  for (const z of WORLD.nave.columnZs) {
    for (const s of [1, -1]) {
      const x = s * WORLD.nave.columnX;
      box(2.1, 0.75, 2.1, x, 2.28, z, stone);
      cyl(0.74, 0.82, 10.9, x, 8.1, z, stone, 18);
      box(1.95, 0.7, 1.95, x, 13.9, z, stone);
      box(0.7, 10.2, 1.5, s * 11.2, 6.9, z, stone);
    }
  }
  // stained glass along the walls + apse glow
  const glassCols = [[0.35, 0.6, 1.7], [1.7, 0.85, 0.35], [0.9, 0.35, 1.5], [0.35, 1.4, 1.2], [1.8, 0.7, 0.3]];
  WORLD.nave.columnZs.forEach((z, i) => {
    for (const s of [1, -1]) {
      const m = glowMat(...glassCols[(i + (s > 0 ? 0 : 2)) % glassCols.length]);
      const g = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 5.0), m);
      g.position.set(s * 11.38, 8.6, z - 3.7);
      g.rotation.y = -s * Math.PI / 2;
      scene.add(g);
    }
  });
  for (const [x, w, h] of [[-5.2, 2.4, 9], [0, 3.2, 12], [5.2, 2.4, 9]]) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(w, h), apseGlow);
    g.position.set(x, 8.5, -78.8);
    scene.add(g);
  }
  const apseDisc = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.22, 8, 32), roseGlow);
  apseDisc.position.set(0, 14.8, -78.7);
  scene.add(apseDisc);

  // altar dais, altar, reliquary
  box(8.4, 0.35, 5.8, 0, 2.075, -73.4, stone);
  box(3.4, 1.3, 1.7, 0, 2.9, -73.6, stone);
  box(4.0, 0.22, 2.0, 0, 3.62, -73.6, stoneDark);
  const rel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 3.4, 12), stoneDark);
  rel.position.set(0, 5.2, -75.3); rel.castShadow = true; scene.add(rel);
  const relHead = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), stoneDark);
  relHead.position.set(0, 7.15, -75.3); scene.add(relHead);
  const relHalo = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.16, 8, 36), roseGlow);
  relHalo.position.set(0, 6.6, -76.3);
  scene.add(relHalo);
  // candles
  for (const x of [-1.2, -0.7, 0.7, 1.2]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.5, 8), warmGlow);
    c.position.set(x, 3.95, -73.1); scene.add(c);
  }
  addPoint(0, 4.6, -72.2, 0xffb060, 32, 24, true);
  addPoint(-2.0, 3.9, -73.4, 0xffa050, 5, 9);
  addPoint(2.0, 3.9, -73.4, 0xffa050, 5, 9);

  // hanging lanterns in the nave
  for (const [x, z, inten] of [[0, -31.5, 8], [0, -46.0, 10], [0, -64.0, 9]]) {
    box(0.24, 0.36, 0.24, x, 6.3, z, lanternGlow, false, false);
    box(0.05, 14, 0.05, x, 13.6, z, stoneDark, false, false);
    addPoint(x, 6.3, z, 0xffb060, inten, 17, true);
  }
  addPoint(8.6, 11.5, -39.0, 0x7fa8ff, 11, 16);
  addPoint(-8.6, 11.5, -57.0, 0x7fa8ff, 10, 16);

  // sanctuary lamp glow near the boss
  addPoint(0, 4.2, -60.5, 0xffb060, 5, 12);
  addPoint(0, 10.0, -46.0, 0x7fa8ff, 22, 34);
  addPoint(-6.0, 8.0, -62.0, 0x8fb4ff, 12, 22);
}

buildWorld();
postfx.setLightSources(fogLights);

// ── Dummy player (simple knight silhouette for scale / aiming) ───────────────
const dummy = new THREE.Group();
{
  const steel = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.38, metalness: 0.9, envMapIntensity: 1.1 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x3a0f12, roughness: 0.85, metalness: 0.0 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.72, 6, 12), steel);
  body.position.y = 1.08; body.castShadow = true; dummy.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), steel);
  head.position.y = 1.74; head.castShadow = true; dummy.add(head);
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.36), steel);
  crest.position.set(0, 1.9, 0); crest.castShadow = true; dummy.add(crest);
  for (const s of [1, -1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.62, 4, 8), steel);
    leg.position.set(0.14 * s, 0.42, 0); leg.castShadow = true; dummy.add(leg);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.5, 4, 8), steel);
    arm.position.set(0.4 * s, 1.16, 0.04); arm.castShadow = true; dummy.add(arm);
  }
  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.1, 0.06), cloth);
  cape.position.set(0, 1.0, -0.3); cape.castShadow = true; dummy.add(cape);
  const sword = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.55, 0.025), steel);
  sword.position.set(-0.48, 1.1, 0.35); sword.rotation.x = 0.45; sword.castShadow = true; dummy.add(sword);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.08), steel);
  guard.position.set(-0.48, 1.72, 0.05); guard.castShadow = true; dummy.add(guard);
  scene.add(dummy);
}

// ── Player proxy + combat ────────────────────────────────────────────────────
const player = {
  pos: new THREE.Vector3(WORLD.playerStart.x, 0.14, WORLD.playerStart.z),
  yaw: Math.PI,
  radius: 0.42,
  invulnerable: false,
  alive: true,
};
let devTime = 0;
const log = {
  damage: [], enemyHit: [], enemyDeath: [], enemyWake: [], bossIntro: [], bossHealth: [], bossDefeated: [],
};
const handlers = {
  onPlayerDamage: ({ amount, heavy, x, z, source }) => {
    log.damage.push({ t: +devTime.toFixed(3), amount, heavy, x, z, source: source?.id, invulnerable: !!player.invulnerable, alive: player.alive !== false });
  },
  onEnemyHit: (p) => { log.enemyHit.push({ t: +devTime.toFixed(3), id: p.enemy?.id, damage: p.damage, heavy: p.heavy }); },
  onEnemyDeath: (p) => { log.enemyDeath.push({ t: +devTime.toFixed(3), id: p.enemy?.id, runes: p.runes, isBoss: !!p.enemy?.isBoss }); },
  onEnemyWake: (p) => { log.enemyWake.push({ t: +devTime.toFixed(3), id: p.enemy?.id }); },
  onBossIntro: (p) => { log.bossIntro.push({ t: +devTime.toFixed(3), ...p }); },
  onBossHealth: (p) => { log.bossHealth.push({ t: +devTime.toFixed(3), ...p }); },
  onBossDefeated: () => { log.bossDefeated.push({ t: +devTime.toFixed(3) }); },
};

let combat = null;
try {
  combat = createEnemies({ scene, quality: 'high', colliders: [], player, handlers });
  scene.add(combat.group);
  console.log('[dev] combat created:', combat.enemies.length, 'enemies');
} catch (err) {
  console.error('[dev] combat create failed', err);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;left:10px;top:10px;color:#f88;z-index:99;font:12px monospace;white-space:pre-wrap">${err?.stack || err}</pre>`);
  throw err;
}

// ── Camera & loop ────────────────────────────────────────────────────────────
const camTarget = new THREE.Vector3(0, 1.5, 13);
function orbitCam({ tx = 0, ty = 1.5, tz = 13, dist = 7, yaw = 0.5, pitch = 10, fov = 60 } = {}) {
  const y = (yaw * Math.PI) / 180;
  const p = (pitch * Math.PI) / 180;
  camTarget.set(tx, ty, tz);
  camera.position.set(
    tx + Math.sin(y) * Math.cos(p) * dist,
    ty + Math.sin(p) * dist,
    tz + Math.cos(y) * Math.cos(p) * dist,
  );
  camera.lookAt(camTarget);
  camera.fov = fov;
  camera.updateProjectionMatrix();
}

let paused = false;
let elapsed = 0;
let lastNow = performance.now();
let insideSmooth = 0;
let rafId = 0;

function syncDummy() {
  dummy.position.copy(player.pos);
  dummy.rotation.y = player.yaw;
  dummy.visible = player.alive !== false;
}

function updateWorldAtmosphere(dt) {
  const insideTarget = camera.position.z < -22 ? 1 : 0;
  insideSmooth += (insideTarget - insideSmooth) * Math.min(1, dt * 2.0);
  lights.update(dt, elapsed, insideSmooth);
  postfx.setInside(insideSmooth);
  scene.fog.density = 0.0052 + (0.0095 - 0.0052) * insideSmooth;
  scene.fog.color.setRGB(
    0.075 + (0.115 - 0.075) * insideSmooth,
    0.105 + (0.092 - 0.105) * insideSmooth,
    0.13 + (0.07 - 0.13) * insideSmooth,
  );
  sky.update(dt, elapsed, camera);
}

function renderFrame(dt) {
  updateWorldAtmosphere(dt);
  postfx.update(dt, elapsed);
  renderer.shadowMap.needsUpdate = true;
  renderer.info.reset();
  postfx.render(dt);
}

function tick(dt) {
  elapsed += dt;
  devTime = elapsed;
  syncDummy();
  combat.update(dt, elapsed);
}

function frame(now) {
  rafId = requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  if (paused) return;
  tick(dt);
  renderFrame(dt);
}

function pause() { paused = true; }
function resume() { paused = false; lastNow = performance.now(); }
function step(n = 1, dt = 1 / 60, withRender = true) {
  for (let i = 0; i < n; i++) tick(dt);
  if (withRender) renderFrame(dt);
}

function setPlayer(x, z, yaw = player.yaw, opts = {}) {
  player.pos.set(x, getGroundHeight(x, z), z);
  player.yaw = yaw;
  player.targetYaw = yaw;
  if (opts.alive !== undefined) player.alive = opts.alive;
  if (opts.invulnerable !== undefined) player.invulnerable = opts.invulnerable;
  if (opts.y !== undefined) player.pos.y = opts.y;
  syncDummy();
}

function setPlayerYawToward(x, z) {
  player.yaw = Math.atan2(x - player.pos.x, z - player.pos.z);
  syncDummy();
}

function attack(index = 0, yaw = null) {
  const y = yaw === null ? player.yaw : yaw;
  const origin = new THREE.Vector3(player.pos.x, player.pos.y, player.pos.z);
  const forward = new THREE.Vector3(Math.sin(y), 0, Math.cos(y));
  const res = combat.playerAttackHit({ origin, forward, index });
  return res;
}

function getState() {
  return {
    t: +devTime.toFixed(3),
    player: { x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2), alive: player.alive, invulnerable: player.invulnerable },
    boss: combat.boss ? {
      id: combat.boss.id, x: +combat.boss.x.toFixed(2), z: +combat.boss.z.toFixed(2), yaw: +combat.boss.yaw.toFixed(2),
      hp: combat.boss.hp, maxHp: combat.boss.maxHp, alive: combat.boss.alive, aggro: combat.boss.aggro,
      phase: combat.boss.phase, state: combat.boss.state, timer: +combat.boss.timer.toFixed(2),
      attack: combat.boss.attack ? { move: combat.boss.attack.move, t: +combat.boss.attack.t.toFixed(2), hitDone: combat.boss.attack.hitDone } : null,
      rage: +combat.boss.rage.toFixed(2),
    } : null,
    enemies: combat.enemies.filter((e) => !e.isBoss).map((e) => ({
      id: e.id, x: +e.x.toFixed(2), z: +e.z.toFixed(2), y: +e.y.toFixed(2), yaw: +e.yaw.toFixed(2),
      hp: e.hp, alive: e.alive, aggro: e.aggro, state: e.state, attack: e.attack ? { move: e.attack.move, t: +e.attack.t.toFixed(2) } : null,
      dissolve: +e.dissolve.toFixed(2),
    })),
    markers: combat.getMarkers(),
    lock: (() => { const l = combat.getLockTarget(player.pos, 0); return l ? l.id : null; })(),
  };
}

function resetAll() {
  player.invulnerable = false;
  player.alive = true;
  player.pos.set(WORLD.playerStart.x, getGroundHeight(WORLD.playerStart.x, WORLD.playerStart.z), WORLD.playerStart.z);
  player.yaw = Math.PI;
  combat.setPlayerDead(false);
  combat.reset();
  syncDummy();
  for (const k in log) log[k].length = 0;
  devTime = elapsed;
}

// Static pose inspection: snap a rig to one of its authored poses and render.
function previewPose(kind, name, opts = {}) {
  const { x = 0, z = -40, yaw = 0, y = 1.9, rage = 0, glow = 1, dissolve = 0 } = opts;
  pause();
  if (kind === 'boss') {
    const e = combat.boss;
    const poses = getWardenPoses();
    e.rig.root.position.set(x, y, z);
    e.rig.root.rotation.y = yaw;
    e.rig.animator.snap(poses[name] || poses.READY);
    e.rig.shared.dissolve.value = dissolve;
    e.rig.shared.flash.value = 0;
    e.rig.shared.glow.value = glow;
    e.rig.shared.rage.value = rage;
    e.rig.core.group.visible = true;
    e.rig.halo.group.visible = true;
    e.view.state = 'combat'; e.view.phase = rage > 0.5 ? 2 : 1; e.view.rage = rage;
    animateWarden(e.rig, e.view, 0.016, elapsed);
    e.rig.animator.snap(poses[name] || poses.READY);
  } else {
    const idx = opts.index ?? 0;
    const e = combat.enemies[idx];
    const poses = getPenitentPoses(e.weapon);
    e.rig.root.position.set(x, y, z);
    e.rig.root.rotation.y = yaw;
    e.rig.animator.snap(poses[name] || poses.READY);
    e.rig.shared.dissolve.value = dissolve;
    e.rig.shared.flash.value = 0;
  }
  renderFrame(1 / 60);
}

// ── Scripted 40s simulation ──────────────────────────────────────────────────
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function runSim(totalSeconds = 48.0) {
  resetAll();
  pause();
  const report = {
    ok: true, totalSeconds, steps: 0,
    checks: [], failures: [], errors: [], damageEvents: [], phases: [],
    bounds: { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9 }, hpLog: [], bossLog: [], dmgSummary: [],
    durationRealMs: 0, finalState: null, botHpEnd: 100,
  };
  const t0 = performance.now();
  let simT = 0;
  const dt = 1 / 60;
  let botHp = 100;
  let invulnT = 0;
  const bot = { x: player.pos.x, z: player.pos.z };
  let playerDeadFlag = false;
  let lastBossState = '';
  const bossAttackMoves = new Set();
  const allBossMoves = new Set();
  let sawPhaseShift = false, sawPhase2 = false, waveSeen = false;

  function fail(msg) { report.failures.push(msg); }
  function check(name, cond, info) {
    report.checks.push({ name, ok: !!cond, info: info === undefined ? '' : String(info) });
    if (!cond) fail(name + (info !== undefined ? ` (${info})` : ''));
  }
  function setBot(x, z) {
    bot.x = x; bot.z = z;
    player.pos.set(x, getGroundHeight(x, z), z);
    syncDummy();
  }
  function faceTo(x, z) {
    player.yaw = Math.atan2(x - player.pos.x, z - player.pos.z);
    syncDummy();
  }
  function placeInFront(e, dist) {
    setBot(e.x + Math.sin(e.yaw) * dist, e.z + Math.cos(e.yaw) * dist);
    faceTo(e.x, e.z);
  }
  function doAttack(idx, e) {
    faceTo(e.x, e.z);
    return attack(idx, player.yaw);
  }

  function advance(nFrames, onStep) {
    for (let i = 0; i < nFrames; i++) {
      if (simT >= totalSeconds) return;
      invulnT = Math.max(0, invulnT - dt);
      player.invulnerable = invulnT > 0;
      if (!playerDeadFlag && botHp < 32) { botHp = 100; report.healed = (report.healed || 0) + 1; } // simulate flask / checkpoint
      player.pos.set(bot.x, getGroundHeight(bot.x, bot.z), bot.z);
      player.alive = !playerDeadFlag;
      syncDummy();
      const before = log.damage.length;
      devTime = simT;
      combat.update(dt, elapsed + dt);
      elapsed += dt;
      simT += dt;
      devTime = simT;
      report.steps++;
      for (let k = before; k < log.damage.length; k++) {
        const ev = log.damage[k];
        report.damageEvents.push(ev);
        if (ev.invulnerable) fail(`damage event fired while player invulnerable at t=${ev.t}`);
        if (!ev.alive) fail(`damage event fired while player dead at t=${ev.t}`);
        botHp = Math.max(0, botHp - ev.amount);
        invulnT = Math.max(invulnT, ev.heavy ? 0.95 : 0.8);
        report.hpLog.push({ t: +simT.toFixed(2), hp: botHp, amount: ev.amount, heavy: ev.heavy, source: ev.source });
      }
      // invariants every step
      for (let ei = 0; ei < combat.enemies.length; ei++) {
        const e = combat.enemies[ei];
        if (!Number.isFinite(e.x) || !Number.isFinite(e.z) || !Number.isFinite(e.y) || !Number.isFinite(e.yaw)) fail(`non-finite transform on ${e.id} at t=${simT.toFixed(2)}`);
        const z = e.zone === 'court' ? { minX: -26.6, maxX: 26.6, minZ: -6.1, maxZ: 43.6 } : { minX: -10.2, maxX: 10.2, minZ: -76.6, maxZ: -23.4 };
        if (e.x < z.minX - 0.05 || e.x > z.maxX + 0.05 || e.z < z.minZ - 0.05 || e.z > z.maxZ + 0.05) fail(`${e.id} out of bounds: (${e.x.toFixed(2)}, ${e.z.toFixed(2)})`);
        if (e.zone === 'nave' && Math.abs(e.y - 1.9) > 0.06) fail(`${e.id} nave y invalid: ${e.y}`);
        if (!Number.isFinite(e.rig.root.position.x) || !Number.isFinite(e.rig.root.rotation.y)) fail(`rig NaN ${e.id}`);
        if (Number.isNaN(e.rig.animator.cur[0])) fail(`animator NaN ${e.id}`);
        report.bounds.minX = Math.min(report.bounds.minX, e.x);
        report.bounds.maxX = Math.max(report.bounds.maxX, e.x);
        report.bounds.minZ = Math.min(report.bounds.minZ, e.z);
        report.bounds.maxZ = Math.max(report.bounds.maxZ, e.z);
      }
      const b = combat.boss;
      if (b.state !== lastBossState) { report.bossLog.push({ t: +simT.toFixed(2), state: b.state, phase: b.phase, hp: b.hp }); lastBossState = b.state; }
      if (b.attack && b.attack.move) { bossAttackMoves.add(b.attack.move); allBossMoves.add(b.attack.move); }
      if (b.state === 'phaseShift') sawPhaseShift = true;
      if (b.phase === 2) sawPhase2 = true;
      if (combat._fx.waves.length > 0) waveSeen = true;
      if (onStep) onStep();
      if (report.failures.length > 10) return;
    }
  }

  try {
    // ── 1. Dormant state ───────────────────────────────────────────────────
    report.phases.push('dormant');
    check('5 enemies (4 penitents + boss)', combat.enemies.length === 5, combat.enemies.length);
    check('boss present', !!combat.boss && combat.boss.isBoss === true);
    check('all dormant at start', combat.enemies.every((e) => e.state === 'dormant' && !e.aggro));
    check('no aggro markers at start', combat.getMarkers().every((m) => !m.aggro && !m.isBoss));
    check('lock target null at start', combat.getLockTarget(player.pos, 0) === null);
    advance(30);
    check('still dormant while player far', combat.enemies.every((e) => e.state === 'dormant'));
    check('no damage while idle', report.damageEvents.length === 0);

    // ── 2. Court: wake both penitents ──────────────────────────────────────
    report.phases.push('court-wake');
    const west = combat.enemies.find((e) => e.id === 'penitent-court-west');
    const east = combat.enemies.find((e) => e.id === 'penitent-court-east');
    setBot(-6.6, 15.0); faceTo(west.x, west.z);
    advance(3);
    check('west penitent wakes within 9m', west.aggro && west.state === 'waking', `${west.state} dist=${Math.hypot(player.pos.x - west.x, player.pos.z - west.z).toFixed(2)}`);
    check('onEnemyWake fired for west', log.enemyWake.some((w) => w.id === west.id));
    check('east penitent still dormant', east.state === 'dormant');
    check('lock target = aggroed penitent', combat.getLockTarget(player.pos, 0) === west);
    advance(84); // rise (1.36s)
    check('west finishes rise and engages', ['combat', 'attack'].includes(west.state), west.state);
    check('aggro marker present', combat.getMarkers().some((m) => m.id === west.id && m.aggro && m.alive));
    // approach east (wakes within 9m)
    setBot(0.9, 11.9);
    advance(3);
    check('east penitent wakes when approached', east.aggro, `${east.state} dist=${Math.hypot(player.pos.x - east.x, player.pos.z - east.z).toFixed(2)}`);
    advance(84);
    check('east finishes rise', ['combat', 'attack'].includes(east.state), east.state);

    // ── 3. Penitent strikes: damage callback + i-frames ────────────────────
    report.phases.push('penitent-damage');
    // stand in front of west and wait to be struck
    placeInFront(west, 2.1);
    let waited = 0, sawWindup = false;
    const dmgBefore = report.damageEvents.length;
    while (waited < 160 && report.damageEvents.length === dmgBefore && simT < totalSeconds) {
      if (west.state === 'attack') sawWindup = true;
      const d = Math.hypot(player.pos.x - west.x, player.pos.z - west.z);
      if (d > 2.35) placeInFront(west, 2.1);
      advance(1); waited++;
    }
    check('penitent telegraphs before hitting (saw attack state)', sawWindup);
    check('penitent strike calls onPlayerDamage', report.damageEvents.length > dmgBefore, report.damageEvents.slice(dmgBefore).map((e) => e.amount).join(','));
    if (report.damageEvents.length > dmgBefore) {
      const ev = report.damageEvents[dmgBefore];
      check('penitent damage in [14,20]', ev.amount >= 14 && ev.amount <= 20, ev.amount);
      check('penitent damage payload has source + coordinates', Number.isFinite(ev.x) && Number.isFinite(ev.z) && !!ev.source);
    }
    advance(48); // let i-frames tick down
    // Next incoming strike is i-framed: pop dodge invulnerability during the windup and stay put
    let dodgeTested = false;
    const dmgBeforeDodge = report.damageEvents.length;
    for (let k = 0; k < 170 && simT < totalSeconds; k++) {
      const attacker = [west, east].find((e) => e.alive && e.state === 'attack' && e.attack && e.attack.t < 0.56 && e.attack.t > 0.12);
      if (attacker && !dodgeTested && invulnT <= 0) { invulnT = 0.56; dodgeTested = true; }
      if (dodgeTested && invulnT <= 0) break;
      advance(1);
    }
    check('dodge window exercised on a windup', dodgeTested);
    check('no damage event during i-frames', report.damageEvents.slice(dmgBeforeDodge).every((e) => !e.invulnerable) && report.damageEvents.every((e) => !e.invulnerable));
    advance(20);

    // ── 4. Player combo → hit reactions → death dissolve ───────────────────
    report.phases.push('penitent-combo');
    invulnT = 0; player.invulnerable = false;
    const target = west.alive ? west : east;
    const comboDmg = [];
    let dedupeOk = true;
    placeInFront(target, 1.7);
    for (let i = 0; i < 3 && target.alive && simT < totalSeconds; i++) {
      placeInFront(target, 1.7);
      advance(1);
      const hpBefore = target.hp;
      const res = doAttack(i, target);
      const hitOnTarget = res.hits.find((h) => h.enemy === target);
      comboDmg.push(hitOnTarget ? hitOnTarget.damage : 0);
      if (!hitOnTarget || target.hp !== Math.max(0, hpBefore - hitOnTarget.damage)) fail(`combo swing ${i}: target hp mismatch`);
      const dup = doAttack(i, target);
      if (dup.hits.some((h) => h.enemy === target)) { dedupeOk = false; }
      advance(18);
    }
    check('combo 3 hits on target for 26/32/48', comboDmg.join(',') === '26,32,48', comboDmg.join(','));
    check('same-index duplicate swing is deduped', dedupeOk);
    check('target died to the 3-hit combo', !target.alive && target.hp === 0, `hp=${target.hp}`);
    check('onEnemyHit fired per hit', log.enemyHit.filter((h) => h.id === target.id).length >= 3, log.enemyHit.length);
    check('onEnemyDeath fired with 220 runes', log.enemyDeath.some((d) => d.id === target.id && d.runes === 220 && !d.isBoss));
    check('dead target state dying', target.state === 'dying', target.state);
    check('marker reports dead', combat.getMarkers().find((m) => m.id === target.id).alive === false);
    advance(15);
    check('dissolve in progress & still visible', target.dissolve > 0 && target.dissolve < 1 && target.rig.root.visible === true, `d=${target.dissolve.toFixed(2)}`);
    advance(105); // ≈ 2.0s total → fully dissolved
    check('target fully dissolved & hidden', target.state === 'dead' && target.rig.root.visible === false, `${target.state} vis=${target.rig.root.visible}`);
    check('no lock onto dead target', combat.getLockTarget(player.pos, 0) !== target);

    // kill the other court penitent with two heavy hits
    const other = target === west ? east : west;
    let g = 0;
    while (other.alive && g < 4 && simT < totalSeconds) {
      placeInFront(other, 1.7);
      invulnT = Math.max(invulnT, 0.5);
      advance(1);
      invulnT = 0; player.invulnerable = false;
      doAttack(2, other);
      advance(14);
      g++;
    }
    check('second court penitent killed', !other.alive, `hp=${other.hp} swings=${g}`);
    // kill any other aggroed court penitent (if east was killed first, west remains)
    advance(20);

    // ── 5. Nave penitents ──────────────────────────────────────────────────
    report.phases.push('nave-penitents');
    const nave1 = combat.enemies.find((e) => e.id === 'penitent-nave-west');
    const nave2 = combat.enemies.find((e) => e.id === 'penitent-nave-east');
    setBot(2.6, -32.9); faceTo(nave1.x, nave1.z);
    advance(4);
    check('nave enemies dormant until approached', nave1.state === 'waking' || nave1.state === 'combat', `${nave1.state}`);
    advance(84);
    // dodge its first strike with i-frames
    placeInFront(nave1, 2.0);
    let dodged = false;
    const dmgBeforeN = report.damageEvents.length;
    for (let k = 0; k < 160 && simT < totalSeconds; k++) {
      if (nave1.state === 'attack' && nave1.attack && nave1.attack.t > 0.12 && nave1.attack.t < 0.52 && !dodged && invulnT <= 0) { invulnT = 0.6; dodged = true; }
      if (dodged && invulnT <= 0) break;
      const d = Math.hypot(player.pos.x - nave1.x, player.pos.z - nave1.z);
      if (d > 2.4 && !dodged) placeInFront(nave1, 2.0);
      advance(1);
    }
    check('nave penitent windup dodged with i-frames', dodged && report.damageEvents.slice(dmgBeforeN).every((e) => !e.invulnerable), `dodged=${dodged} newDmg=${report.damageEvents.length - dmgBeforeN}`);
    invulnT = 0; player.invulnerable = false;
    g = 0;
    while (nave1.alive && g < 5 && simT < totalSeconds) {
      placeInFront(nave1, 1.7); advance(1); doAttack(g % 2 === 0 ? 2 : 1, nave1); advance(15); g++;
    }
    check('nave penitent 1 killed', !nave1.alive, `hp=${nave1.hp} swings=${g}`);
    advance(12);

    setBot(-2.9, -43.6); faceTo(nave2.x, nave2.z);
    advance(4);
    check('nave penitent 2 wakes', nave2.aggro && nave2.state !== 'dormant', `${nave2.state} dist=${Math.hypot(player.pos.x - nave2.x, player.pos.z - nave2.z).toFixed(2)}`);
    check('boss still dormant before z < -46', combat.boss.state === 'dormant' && !combat.boss.aggro, `${combat.boss.state} pz=${player.pos.z.toFixed(2)}`);
    advance(80);
    g = 0;
    while (nave2.alive && g < 5 && simT < totalSeconds) {
      placeInFront(nave2, 1.7);
      // keep the player north of z=-45.7 while fighting so the boss stays dormant
      if (player.pos.z < -45.6) setBot(Math.max(-9, nave2.x), -44.2);
      advance(1); invulnT = 0; player.invulnerable = false;
      doAttack(g % 2 === 0 ? 2 : 1, nave2); advance(15); g++;
    }
    check('nave penitent 2 killed', !nave2.alive, `hp=${nave2.hp} swings=${g}`);
    advance(12);

    // ── 6. Boss intro ──────────────────────────────────────────────────────
    report.phases.push('boss-intro');
    setBot(0, -47.4); player.yaw = Math.PI;
    advance(4);
    check('boss triggers intro at z < -46', combat.boss.state === 'intro' && combat.boss.aggro, `${combat.boss.state} pz=${player.pos.z.toFixed(1)}`);
    check('onBossIntro fired with name + subtitle', log.bossIntro.length === 1 && log.bossIntro[0].name === 'The Drowned Warden' && !!log.bossIntro[0].subtitle, JSON.stringify(log.bossIntro[0]));
    check('onBossHealth visible:true fired', log.bossHealth.some((h) => h.visible === true && h.hp === WARDEN.hp && h.maxHp === WARDEN.hp));
    check('lock prefers boss when awake', combat.getLockTarget(player.pos, 0) === combat.boss);
    check('boss marker shown with isBoss flag', combat.getMarkers().some((m) => m.id === 'warden' && m.isBoss && m.aggro));
    advance(212); // intro 3.4s
    check('boss intro completes into combat', combat.boss.state === 'combat', combat.boss.state);
    check('boss dealt no damage during intro', report.damageEvents.filter((e) => e.source === 'warden').length === 0);

    // ── 7. Boss phase 1 moves ──────────────────────────────────────────────
    report.phases.push('boss-phase1');
    const boss = combat.boss;
    invulnT = 0; player.invulnerable = false;

    // SLAM
    setBot(0, boss.z + 4.2); advance(16);
    let dmgMark = report.damageEvents.length;
    combat._debug.forceBossMove('slam');
    let guard = 0;
    while (guard < 110 && boss.attack && boss.attack.move === 'slam' && !boss.attack.hitDone && simT < totalSeconds) { advance(1); guard++; }
    advance(7);
    let hit = report.damageEvents.slice(dmgMark);
    check('slam connects in the ring', hit.length === 1 && hit[0].source === 'warden', JSON.stringify(hit.map((d) => d.amount)));
    if (hit.length) check('slam damage = 32 heavy', hit[0].amount === 32 && hit[0].heavy === true, `${hit[0].amount}/${hit[0].heavy}`);
    invulnT = 1.0;
    advance(30);

    // SWEEP (cancel recovery by forcing next move)
    invulnT = 0; player.invulnerable = false;
    placeInFront(boss, 2.7); advance(6);
    dmgMark = report.damageEvents.length;
    combat._debug.forceBossMove('sweep');
    guard = 0;
    while (guard < 110 && boss.attack && boss.attack.move === 'sweep' && !boss.attack.hitDone && simT < totalSeconds) { advance(1); guard++; }
    advance(7);
    hit = report.damageEvents.slice(dmgMark);
    check('sweep connects in the arc', hit.length === 1 && hit[0].source === 'warden', JSON.stringify(hit.map((d) => d.amount)));
    if (hit.length) check('sweep damage = 24 heavy', hit[0].amount === 24 && hit[0].heavy === true, `${hit[0].amount}/${hit[0].heavy}`);
    invulnT = 1.0;
    advance(20);

    // LUNGE
    invulnT = 0; player.invulnerable = false;
    setBot(boss.x, boss.z + 6.6); advance(8);
    dmgMark = report.damageEvents.length;
    combat._debug.forceBossMove('lunge');
    guard = 0;
    while (guard < 140 && boss.attack && boss.attack.move === 'lunge' && !boss.attack.hitDone && simT < totalSeconds) { advance(1); guard++; }
    advance(7);
    hit = report.damageEvents.slice(dmgMark);
    check('lunge connects in the lane', hit.length === 1 && hit[0].source === 'warden', JSON.stringify(hit.map((d) => d.amount)));
    if (hit.length) check('lunge damage = 28 heavy', hit[0].amount === 28 && hit[0].heavy === true, `${hit[0].amount}/${hit[0].heavy}`);
    invulnT = 1.0;
    advance(34);

    // POISE: heavy + light staggers the Warden (wait for a neutral window: poise is
    // intentionally unbreakable during lunge active/recovery)
    invulnT = 0; player.invulnerable = false;
    guard = 0;
    while (guard < 140 && boss.state !== 'combat') { advance(1); guard++; }
    placeInFront(boss, 2.6); advance(2);
    const hpBeforeHit = boss.hp;
    const r1 = doAttack(2, boss);
    const hit1 = r1.hits.find((h) => h.enemy === boss);
    check('heavy hit on boss: 48 x 0.9 = 43 damage', !!hit1 && hit1.damage === 43 && boss.hp === hpBeforeHit - 43, hit1 ? `${hit1.damage} hp=${boss.hp}` : 'miss');
    advance(2);
    const r2 = doAttack(0, boss);
    const hit2 = r2.hits.find((h) => h.enemy === boss);
    check('light hit on boss: 26 x 0.9 = 23 damage', !!hit2 && hit2.damage === 23, hit2 ? `${hit2.damage}` : 'miss');
    check('boss poise breaks into stagger', boss.state === 'stagger', `state=${boss.state}`);
    advance(60);
    check('boss recovers from stagger', boss.state === 'combat' || boss.state === 'attack', boss.state);
    check('onBossHealth updated on hits', log.bossHealth.some((h) => h.visible === true && h.hp === boss.hp));

    // ── 8. Phase 2 transition + moves ──────────────────────────────────────
    report.phases.push('boss-phase2');
    invulnT = 0; player.invulnerable = false;
    setBot(boss.x, boss.z + 7.4); advance(6);
    combat._debug.forceBossPhase2();
    advance(3);
    check('below 50% HP triggers phaseShift', boss.state === 'phaseShift', `${boss.state} hp=${boss.hp}`);
    advance(128); // phaseShift 2.1s
    check('boss enters phase 2', boss.phase === 2 && boss.state === 'combat', `phase=${boss.phase} state=${boss.state}`);
    check('phase 2 rage fully ramped', boss.rage >= 0.99, boss.rage);
    check('phase shift occurred', sawPhaseShift);

    // WAVE
    invulnT = 0; player.invulnerable = false;
    setBot(boss.x, boss.z + 7.0); advance(6);
    dmgMark = report.damageEvents.length;
    combat._debug.forceBossMove('wave');
    let wGuard = 0;
    while (wGuard < 170 && simT < totalSeconds) {
      if (combat._fx.waves.length === 3) waveSeen = true;
      if (report.damageEvents.length > dmgMark && wGuard > 10) break;
      advance(1); wGuard++;
      if (boss.state === 'combat' && wGuard > 20 && report.damageEvents.length > dmgMark) break;
    }
    advance(6);
    hit = report.damageEvents.slice(dmgMark);
    check('spectral wave spawns 3 crescents', waveSeen);
    check('wave connects in the lane', hit.length >= 1 && hit[0].source === 'warden', JSON.stringify(hit.map((d) => d.amount)));
    if (hit.length) check('wave damage = 22 non-heavy', hit[0].amount === 22 && hit[0].heavy === false, `${hit[0].amount}/${hit[0].heavy}`);
    invulnT = 1.2;
    advance(20);
    check('no damage fired while invulnerable (wave test)', report.damageEvents.every((e) => !e.invulnerable));

    // SWEEP → reverse sweep chain (phase 2); i-frame through both
    invulnT = 0; player.invulnerable = false;
    placeInFront(boss, 2.8); advance(6);
    bossAttackMoves.clear();
    invulnT = 3.4; player.invulnerable = true;
    const dmgBeforeChain = report.damageEvents.length;
    combat._debug.forceBossMove('sweep');
    guard = 0;
    while (guard < 240 && simT < totalSeconds) {
      advance(1); guard++;
      if (guard > 12 && boss.state === 'combat') break;
    }
    check('phase-2 sweep chains into reverse sweep', bossAttackMoves.has('sweep') && bossAttackMoves.has('sweepBack'), [...bossAttackMoves].join(','));
    check('i-framed double sweep deals no damage', report.damageEvents.length === dmgBeforeChain, `${report.damageEvents.length - dmgBeforeChain}`);
    invulnT = 0; player.invulnerable = false;

    // DOUBLE SLAM: first hits, second i-framed
    placeInFront(boss, 3.4); advance(8);
    dmgMark = report.damageEvents.length;
    combat._debug.forceBossMove('doubleSlam');
    let slamSeen = 0;
    guard = 0;
    while (guard < 180 && simT < totalSeconds) {
      if (boss.attack && boss.attack.move === 'slamFast') slamSeen++;
      if (report.damageEvents.length > dmgMark && invulnT <= 0) invulnT = 1.4; // i-frame the follow-up slam
      advance(1); guard++;
      if (guard > 20 && boss.state === 'combat') break;
    }
    hit = report.damageEvents.slice(dmgMark);
    check('double slam lands first hit', hit.length >= 1 && hit[0].source === 'warden', JSON.stringify(hit.map((d) => d.amount)));
    if (hit.length) check('double slam damage = 28 heavy', hit[0].amount === 28 && hit[0].heavy === true, `${hit[0].amount}/${hit[0].heavy}`);
    invulnT = 1.4;
    advance(24);
    invulnT = 0;

    // ── 9. Player dead → no damage callbacks ───────────────────────────────
    report.phases.push('player-dead');
    placeInFront(boss, 3.2); advance(10);
    const dmgDeadBefore = report.damageEvents.length;
    playerDeadFlag = true; player.alive = false;
    combat.setPlayerDead(true);
    combat._debug.forceBossMove('slam');
    advance(100);
    check('no damage events while player is dead', report.damageEvents.length === dmgDeadBefore, `${report.damageEvents.length - dmgDeadBefore} events`);
    playerDeadFlag = false; player.alive = true;
    combat.setPlayerDead(false);
    advance(20);

    // ── 10. Boss death ─────────────────────────────────────────────────────
    report.phases.push('boss-death');
    invulnT = 0; player.invulnerable = false;
    combat._debug.setBossHp(64);
    guard = 0;
    while (boss.alive && guard < 10 && simT < totalSeconds) {
      if (Math.hypot(boss.x - player.pos.x, boss.z - player.pos.z) > 3.6) placeInFront(boss, 2.6);
      invulnT = 0.6; player.invulnerable = true;
      advance(1);
      invulnT = 0; player.invulnerable = false;
      doAttack(2, boss);
      advance(12);
      guard++;
    }
    check('boss killed by player attacks', !boss.alive && boss.hp === 0, `hp=${boss.hp} swings=${guard}`);
    check('onEnemyDeath fired for boss', log.enemyDeath.some((d) => d.id === 'warden' && d.isBoss));
    check('onBossDefeated NOT fired at death start', log.bossDefeated.length === 0);
    check('boss state dying', boss.state === 'dying', boss.state);
    advance(30); // 0.5s into dissolve
    check('onBossDefeated still waiting mid-dissolve (0.5s)', log.bossDefeated.length === 0, log.bossDefeated.length);
    advance(36); // +0.6s → ≈ 1.15s
    check('onBossDefeated fires after dissolve starts', log.bossDefeated.length === 1, log.bossDefeated.length);
    check('onBossHealth visible:false fired', log.bossHealth.some((h) => h.visible === false));
    check('dead boss not a lock target', combat.getLockTarget(player.pos, 0) !== boss);
    advance(150); // → ≈ 3.6s
    check('boss fully dissolved & hidden', boss.state === 'dead' && boss.rig.root.visible === false, `${boss.state} vis=${boss.rig.root.visible}`);
    check('boss dissolve complete', boss.dissolve === 1, boss.dissolve);

    // ── 11. Reset & re-engage ──────────────────────────────────────────────
    report.phases.push('reset');
    combat.reset();
    check('reset revives all enemies', combat.enemies.every((e) => e.alive && e.hp === e.maxHp && e.state === 'dormant' && !e.aggro));
    check('reset returns enemies to homes', combat.enemies.every((e) => Math.abs(e.x - e.home.x) < 0.01 && Math.abs(e.z - e.home.z) < 0.01));
    check('reset hides boss bar', log.bossHealth[log.bossHealth.length - 1].visible === false);
    check('reset clears lock target', combat.getLockTarget(player.pos, 0) === null);
    check('reset restores boss phase 1 + visible', boss.phase === 1 && boss.rig.root.visible === true && !boss.aggro);
    setBot(-6.6, 15.0); faceTo(west.x, west.z);
    advance(6);
    check('enemies can wake again after reset', west.aggro, west.state);
    advance(84);
    check('wake cycle completes after reset', ['combat', 'attack'].includes(west.state), west.state);
    check('lock target works after reset', combat.getLockTarget(player.pos, 0) === west);
    advance(20);

    // ── Final summary ──────────────────────────────────────────────────────
    check('no NaN / out-of-bounds / invariant failures', report.failures.length === 0, report.failures.slice(0, 5).join(' | '));
    check('all damage events fired live & vulnerable', report.damageEvents.every((d) => !d.invulnerable && d.alive));
    check('damage only from expected sources', report.damageEvents.every((d) => d.source === 'warden' || d.source?.startsWith('penitent')));
    check('boss reached phase 2', sawPhase2);
    check('boss used slam, sweep, lunge, wave, double slam, sweepBack', ['slam', 'sweep', 'lunge', 'wave', 'slamFast', 'sweepBack'].every((m) => allBossMoves.has(m)), [...allBossMoves].join(','));
    report.bossAttackMoves = [...allBossMoves];
    report.damageTotals = { events: report.damageEvents.length, total: report.damageEvents.reduce((a, e) => a + e.amount, 0), healed: report.healed || 0 };
  } catch (err) {
    report.errors.push(String(err && err.stack ? err.stack : err));
    report.failures.push('exception: ' + String(err));
  }
  report.durationRealMs = Math.round(performance.now() - t0);
  report.simTime = +simT.toFixed(2);
  report.ok = report.failures.length === 0 && report.errors.length === 0;
  report.botHpEnd = botHp;
  report.finalState = getState();
  report.dmgSummary = report.damageEvents.map((e) => ({ t: e.t, src: e.source, amt: e.amount, heavy: e.heavy }));
  pause();
  return report;
}

// ── Boot ─────────────────────────────────────────────────────────────────────
resetAll();
orbitCam({ tx: 0, ty: 1.6, tz: 16, dist: 12, yaw: 0.5, pitch: 8 });
renderFrame(1 / 60);
rafId = requestAnimationFrame(frame);

window.__DEV = {
  ready: true,
  THREE, scene, camera, renderer, combat, player, log, sky, lights, postfx,
  pause, resume, step, render: () => renderFrame(1 / 60),
  setPlayer, setPlayerYawToward, setInvuln: (v) => { player.invulnerable = !!v; },
  setPlayerAlive: (v) => { player.alive = !!v; },
  orbitCam, attack, getState, resetAll, runSim,
  studio, previewPose,
  debug: combat._debug,
  fx: combat._fx,
  setTime: (t) => { elapsed = t; },
  stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
};
console.log('[dev] ready');
