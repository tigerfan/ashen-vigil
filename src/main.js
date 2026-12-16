// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — main integration: renderer, loading, title/intro flow,
//  player & camera, combat wiring, objectives, UI/audio choreography, post FX.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { WORLD, QUALITY, getGroundHeight, isInWater, clamp, lerp, smoothstep } from './config.js';
import { createSky } from './engine/sky.js';
import { createLighting } from './engine/lighting.js';
import { createPostFX } from './engine/postfx.js';
import { createAtmosphere } from './engine/atmosphere.js';
import { createPlayerController } from './controls/player.js';
import { createGameplay } from './gameplay.js';
import { nextFrame, rng } from './core/utils.js';
import './styles.css';

const params = new URLSearchParams(location.search);
const queryQuality = params.get('q');
let storedQuality = null;
try { storedQuality = localStorage.getItem('ashen-quality'); } catch { /* ignore */ }
const qualityName = ['low', 'medium', 'high'].includes(queryQuality) ? queryQuality : (['low', 'medium', 'high'].includes(storedQuality) ? storedQuality : 'high');
const fixedPerf = params.has('q') || params.has('debug') || params.get('photo') === '1';
const autoPlay = params.get('play') === '1';
const forceTitle = params.get('title') === '1';
const photoParam = params.get('photo') === '1';
const debugParam = params.get('debug') === '1';

// ── Small fallbacks so the game still boots if a module fails to load ───────
function noopUI() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#d8b06a;font:600 14px Georgia,serif;letter-spacing:.25em;pointer-events:none;z-index:20';
  el.textContent = 'ASHEN VIGIL';
  document.getElementById('ui-root')?.appendChild(el);
  return new Proxy({}, {
    get(_, prop) {
      if (prop === 'setLoading') return (p, l) => { el.textContent = `${l || 'Loading'} · ${Math.round((p || 0) * 100)}%`; };
      if (prop === 'hideLoading') return () => { el.style.display = 'none'; };
      if (prop === 'showTitle') return () => {};
      if (prop === 'hideTitle') return () => {};
      if (prop === 'getTitleVisible') return () => false;
      if (prop === 'updateHUD') return () => {};
      return () => {};
    },
  });
}

class AudioBus {
  constructor(impl) {
    this.impl = impl;
    this.muted = false;
  }
  call(name, ...args) {
    const f = this.impl?.[name];
    if (typeof f === 'function') {
      try { return f.apply(this.impl, args); } catch (e) { console.warn('[audio]', name, e.message); }
    }
    return undefined;
  }
  start() { return this.call('start'); }
  update(dt) { return this.call('update', dt); }
  setMuted(v) { this.muted = v; return this.call('setMuted', v); }
  toggleMute() {
    this.muted = !this.muted;
    this.call('setMuted', this.muted);
    return this.muted;
  }
  setArea(a) { return this.call('setArea', a); }
  setTension(v) { return this.call('setTension', v); }
  footstep(o) { return this.call('footstep', o); }
  swing(i) { return this.call('swing', i); }
  hit(h) { return this.call('hit', h); }
  hurt() { return this.call('hurt'); }
  dodge() { return this.call('dodge'); }
  block() { return this.call('block'); }
  beacon() { return this.call('beacon'); }
  allBeacons() { return this.call('allBeacons'); }
  enemyDeath(e) { return this.call('enemyDeath', e); }
  bossRoar() { return this.call('bossRoar'); }
  pickup() { return this.call('pickup'); }
  uiClick() { return this.call('uiClick'); }
  uiMove() { return this.call('uiMove'); }
  bell() { return this.call('bell'); }
  death() { return this.call('death'); }
  victory() { return this.call('victory'); }
}

// ── Boot ────────────────────────────────────────────────────────────────────
async function boot() {
  const uiRoot = document.getElementById('ui-root');
  const canvas = document.getElementById('scene');

  // Load UI first so the loading screen appears immediately.
  let UI = null;
  try { UI = await import('./ui/ui.js'); } catch (e) { console.warn('UI module unavailable:', e.message); }
  const uiReady = !!UI?.createUI;
  // Handler functions are hoisted within boot(), so they can be wired right away.
  const ui = uiReady
    ? UI.createUI({
        onStart: () => startGame(false),
        onResume: () => resumeGame(),
        onRestart: () => restartGame(),
        onQuit: () => quitToTitle(),
        onToggleMute: () => toggleMute(),
        onQuality: (q) => applyQuality(q),
        onPhoto: () => togglePhoto(),
        onRespawn: () => { if (mode === 'dead' && deadTimer > 0.35) respawnNow(); },
      })
    : noopUI();
  let uiRef = ui;

  ui.setLoading?.(0.03, 'Lighting the eclipse');
  await nextFrame();

  // Renderer & scene.
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    stencil: false,
    depth: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  renderer.setClearColor(0x070b10, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x15232d, 0.0066);
  const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, 760);
  camera.position.set(-0.4, 3.0, 44.0);
  camera.lookAt(-7.0, 9.35, -22);
  camera.layers.enable(1);

  // Sky, environment, lighting, FX.
  const sky = createSky({ quality: qualityName });
  scene.add(sky.mesh);
  sky.update(0, 0, camera);
  sky.buildEnvironment(renderer, scene, 0.58);
  const lights = createLighting({ scene, quality: qualityName });
  const postfx = createPostFX({ renderer, scene, camera, quality: qualityName });
  const atmosphere = createAtmosphere({ scene, quality: qualityName, camera });

  // ── Load & build world modules ────────────────────────────────────────
  const timings = {};
  const mark = (name, t0) => { timings[name] = Math.round(performance.now() - t0); };
  let _t0 = performance.now();
  // Explicit literal dynamic imports so Vite bundles every module in production.
  const moduleLoaders = {
    'world/cathedral.js': () => import('./world/cathedral.js'),
    'world/statues.js': () => import('./world/statues.js'),
    'world/props.js': () => import('./world/props.js'),
    'world/terrain.js': () => import('./world/terrain.js'),
    'world/water.js': () => import('./world/water.js'),
    'world/vegetation.js': () => import('./world/vegetation.js'),
    'character/knight.js': () => import('./character/knight.js'),
    'combat/enemies.js': () => import('./combat/enemies.js'),
    'audio/soundscape.js': () => import('./audio/soundscape.js'),
  };
  const load = async (name, label, progress) => {
    ui.setLoading?.(progress, label);
    await nextFrame();
    try {
      return await moduleLoaders[name]();
    } catch (e) {
      console.warn(`[Ashen] module failed: ${name}`, e);
      return null;
    }
  };

  const mods = {
    cathedral: await load('world/cathedral.js', 'Raising the cathedral', 0.10),
    statues: await load('world/statues.js', 'Carving the monumental saints', 0.24),
    props: await load('world/props.js', 'Scattering the ruins', 0.36),
    terrain: await load('world/terrain.js', 'Drowning the courtyard', 0.46),
    water: await load('world/water.js', 'Filling the mirror', 0.54),
    vegetation: await load('world/vegetation.js', 'Summoning the overgrowth', 0.63),
    knight: await load('character/knight.js', 'Arming the pilgrim', 0.73),
    combat: await load('combat/enemies.js', 'Waking the hollow', 0.82),
    audio: await load('audio/soundscape.js', 'Tuning the choir', 0.88),
  };

  mark('modules-loaded', _t0);
  const world = {};
  const allColliders = [];

  // Cathedral
  if (mods.cathedral?.createCathedral) {
    try {
      _t0 = performance.now();
      world.cathedral = mods.cathedral.createCathedral({ quality: qualityName });
      mark('cathedral', _t0);
      scene.add(world.cathedral.group);
      allColliders.push(...(world.cathedral.colliders || []));
      for (const l of world.cathedral.lights || []) {
        // Keep only the hero lights; every extra point light is paid for by
        // every fragment, and the rose/tracery glow already reads via emissive.
        if (l.name === 'altarCandles' || l.name === 'roseGlow') continue;
        if (l.type === 'point' || l.intensity !== undefined) {
          atmosphere.addStaticLight({
            x: l.x, y: l.y, z: l.z, color: l.color ?? 0xffb060,
            intensity: l.intensity ?? 35, distance: l.distance ?? 18,
            flicker: l.flicker ? 0.12 : 0.04, phase: Math.random() * 9,
          });
        }
      }
    } catch (e) { console.error('[cathedral]', e); }
  }
  await nextFrame();

  // Statues
  if (mods.statues?.createStatues) {
    try {
      _t0 = performance.now();
      world.statues = mods.statues.createStatues({ quality: qualityName });
      mark('statues', _t0);
      scene.add(world.statues.group);
      allColliders.push(...(world.statues.colliders || []));
    } catch (e) { console.error('[statues]', e); }
  }
  await nextFrame();

  // Props
  let propFireAnchors = WORLD.fireAnchors.slice();
  if (mods.props?.createProps) {
    try {
      _t0 = performance.now();
      world.props = mods.props.createProps({ quality: qualityName });
      mark('props', _t0);
      scene.add(world.props.group);
      allColliders.push(...(world.props.colliders || []));
      if (world.props.fireAnchors?.length) {
        for (const a of world.props.fireAnchors) {
          const dup = propFireAnchors.some((f) => Math.hypot(f.x - a.x, f.z - a.z) < 1.8);
          if (!dup) propFireAnchors.push(a);
        }
      }
    } catch (e) { console.error('[props]', e); }
  }
  await nextFrame();

  // Terrain & water
  if (mods.terrain?.createTerrain) {
    try {
      _t0 = performance.now();
      world.terrain = mods.terrain.createTerrain({ quality: qualityName });
      mark('terrain', _t0);
      scene.add(world.terrain.group);
      allColliders.push(...(world.terrain.colliders || []));
    } catch (e) { console.error('[terrain]', e); }
  }
  let water = null;
  if (mods.water?.createWater) {
    try {
      water = mods.water.createWater({ quality: qualityName, renderer });
      if (water.group) scene.add(water.group);
      else if (water.mesh) scene.add(water.mesh);
      water.setSun?.(lights.keyDir, 0xffb472);
      water.setRain?.(0.28);
      world.water = water;
    } catch (e) { console.error('[water]', e); }
  }
  await nextFrame();

  // Vegetation
  if (mods.vegetation?.createVegetation) {
    try {
      _t0 = performance.now();
      world.vegetation = mods.vegetation.createVegetation({ quality: qualityName });
      mark('vegetation', _t0);
      scene.add(world.vegetation.group);
      allColliders.push(...(world.vegetation.colliders || []));
    } catch (e) { console.error('[vegetation]', e); }
  }
  await nextFrame();

  // Fire anchors: config + props anchors. Point lights are a precious budget
  // (every extra light costs every fragment in the forward renderer), so only
  // the hero fires carry real lights; the rest are flame + halo + emissive.
  const fires = [];
  for (const a of propFireAnchors) {
    const ax = Math.abs(a.x ?? 0), az = a.z ?? 0;
    // Only the two portal braziers carry a real point light; the rest of the
    // braziers, candles and lanterns read through flame, halo and emissive.
    const isPortalPair = az > -21.2 && az < -19.0 && ax > 3.5 && ax < 7.5;
    const withLight = isPortalPair;
    const f = atmosphere.addFire({
      x: a.x, y: a.y, z: a.z,
      scale: a.scale ?? 1,
      color: a.color ?? 0xff9a4a,
      intensity: (a.intensity ?? 1) * (withLight ? 46 : 34),
      distance: 20,
      lit: true,
      light: withLight,
      glowScale: 0.9,
    });
    fires.push(f);
  }
  // Interior candle clusters: flames + glow only — the cathedral's apse/altar
  // point lights and the volumetric shafts carry the illumination.
  for (const [x, y, z, s, i] of [
    [-2.8, 2.3, -71.6, 0.42, 26], [2.8, 2.3, -71.6, 0.42, 26],
    [-9.2, 2.4, -62.5, 0.34, 18], [9.2, 2.4, -62.5, 0.34, 18],
    [-9.0, 2.4, -33.0, 0.32, 16], [9.0, 2.4, -33.0, 0.32, 16],
  ]) {
    atmosphere.addFire({ x, y, z, scale: s, color: 0xffb060, intensity: i, distance: 10, lit: true, glowScale: 0.7, light: false });
  }

  // ── Knight ────────────────────────────────────────────────────────────
  let controller = null;
  let combat = null;
  let gameplay = null;
  let audio = new AudioBus(mods.audio?.Soundscape ? new mods.audio.Soundscape() : null);
  let lockOnTarget = null;
  let lockOnHeld = false;

  const playHooks = {
    onFootstep: ({ inWater: wet, speed } = {}) => {
      const inW = wet ?? controller?.state.inWater ?? false;
      audio.footstep({ inWater: inW, sprint: controller?.state.sprinting ?? false, surface: inW ? 'water' : 'stone' });
      if (inW && water && controller) {
        water.addRipple?.(controller.state.pos.x, controller.state.pos.z, 0.55 + Math.min(0.7, (speed || 0) * 0.08));
      }
    },
    onAttackSwing: ({ index } = {}) => {
      audio.swing(index ?? 0);
      if (controller) controller.state.staminaDelay = Math.max(controller.state.staminaDelay, 0.5);
    },
    onAttackHit: ({ index, origin, forward } = {}) => {
      if (!combat) return;
      const res = combat.playerAttackHit?.({ origin, forward, index });
      const hits = res?.hits || [];
      if (hits.length) {
        const heavy = index === 2;
        audio.hit?.(heavy);
        controller?.addShake(heavy ? 0.5 : 0.32);
        postfx.pulseFlash(heavy ? 0.32 : 0.18);
        for (const h of hits) {
          if (!h.killed) postfx.setDamage(0.0);
        }
      }
    },
    onDodge: () => {
      audio.dodge();
      if (controller?.state.inWater && water) {
        water.addRipple?.(controller.state.pos.x, controller.state.pos.z, 1.25);
      }
    },
    onHurt: () => {},
    onDeath: () => {},
  };

  let knight = null;
  if (mods.knight?.createKnight) {
    try {
      _t0 = performance.now();
      knight = mods.knight.createKnight({ quality: qualityName, ...playHooks });
      mark('knight', _t0);
      scene.add(knight.group);
    } catch (e) { console.error('[knight]', e); }
  }
  if (!knight) {
    // Fallback capsule knight so the game remains navigable.
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.1, 6, 12), new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.35, metalness: 0.85 }));
    m.position.y = 1.05; m.castShadow = true; g.add(m);
    knight = {
      group: g, height: 1.9, radius: 0.4,
      update() {}, attack() { return true; }, dodge() { return true; }, hurt() {}, die() {}, revive() {},
      getState() { return { attacking: false, dodging: false, dead: false, canAct: true }; },
    };
  }
  await nextFrame();

  // ── Colliders for the player ──────────────────────────────────────────
  // Guaranteed interior columns and altar footprint (modules may add more).
  for (const z of WORLD.nave.columnZs) {
    for (const sx of [-1, 1]) allColliders.push({ type: 'circle', x: sx * WORLD.nave.columnX, z, r: 0.92, camera: true, h: 14 });
  }
  allColliders.push({ type: 'box', minX: -2.9, maxX: 2.9, minZ: -76.5, maxZ: -73.2, camera: true, h: 5 });
  // Beacons, statues and tree trunks (in case modules omit them).
  for (const b of WORLD.beacons) allColliders.push({ type: 'circle', x: b.x, z: b.z, r: 1.12, camera: false });
  for (const [k, s] of Object.entries(WORLD.statues)) {
    allColliders.push({ type: 'circle', x: s.x, z: s.z, r: s.collider ?? 2.8, camera: true, h: 16 });
  }
  for (const t of WORLD.trees) allColliders.push({ type: 'circle', x: t.x, z: t.z, r: 0.72 * (t.scale || 1), camera: true, h: 12 });

  // Deduplicate colliders that are nearly identical (modules may supply their own).
  const deduped = [];
  for (const c of allColliders) {
    if (!c) continue;
    if (c.type === 'circle' || (c.x !== undefined && c.z !== undefined && c.minX === undefined)) {
      const rr = c.r ?? 0.85;
      if (deduped.some((d) => d.type === 'circle' && Math.hypot(d.x - c.x, d.z - c.z) < 0.05 && Math.abs((d.r ?? 0.85) - rr) < 0.06)) continue;
      deduped.push({ type: 'circle', x: c.x, z: c.z, r: rr, h: c.h, camera: c.camera, keepCamera: c.keepCamera });
    } else {
      if (deduped.some((d) => d.type === 'box' && Math.abs(d.minX - c.minX) < 0.05 && Math.abs(d.maxX - c.maxX) < 0.05 && Math.abs(d.minZ - c.minZ) < 0.05 && Math.abs(d.maxZ - c.maxZ) < 0.05)) continue;
      deduped.push({ type: 'box', minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, h: c.h ?? 4, camera: c.camera, keepCamera: c.keepCamera });
    }
  }
  const cameraColliders = deduped
    .filter((c) => c.camera !== false)
    .filter((c) => (c.type === 'circle' ? (c.r ?? 0.85) >= 0.75 : (c.maxX - c.minX) * (c.maxZ - c.minZ) >= 2.4 && (c.h ?? 4) >= 1.2))
    .map((c) => ({ ...c, h: c.h ?? 6 }));

  // ── Gameplay & controller ─────────────────────────────────────────────
  const events = [];
  let gameplayRef = null;

  gameplay = createGameplay({
    scene,
    atmosphere,
    onEvent: (type, payload) => {
      events.push({ type, payload });
      handleGameplayEvent(type, payload);
    },
  });
  gameplayRef = gameplay;

  controller = createPlayerController({
    camera,
    canvas,
    knight,
    colliders: deduped,
    cameraColliders,
    onInteract: () => interactPressed(),
    onFlask: () => useFlask(),
    onLockOn: () => toggleLockOn(),
    onPause: () => pauseGame(),
    onPhoto: () => togglePhoto(),
    onMute: () => toggleMute(),
    onPointerLockLost: () => {
      if (mode === 'playing' && !photoMode) pauseGame();
    },
  });
  // Place the knight at the start.
  controller.teleport(WORLD.playerStart.x, WORLD.playerStart.z, WORLD.playerStart.yaw);
  controller.state.cameraYaw = 0;
  controller.state.cameraPitch = 0.09;
  controller.state.cameraDist = 5.9;
  controller.state.cameraDistTarget = 5.9;

  // ── Enemies / boss ────────────────────────────────────────────────────
  let bossBarVisible = false;
  let bossIntroAt = -99;
  const playerProxy = {
    pos: new THREE.Vector3(WORLD.playerStart.x, 0.14, WORLD.playerStart.z),
    yaw: Math.PI,
    radius: 0.42,
    invulnerable: false,
    alive: true,
  };

  if (mods.combat?.createEnemies) {
    try {
      _t0 = performance.now();
      combat = mods.combat.createEnemies({
        scene,
        quality: qualityName,
        colliders: deduped,
        player: playerProxy,
        handlers: {
          onPlayerDamage: ({ amount, heavy, x, z, source }) => damagePlayer(amount, { heavy, source }),
          onBossIntro: ({ name, subtitle }) => {
            uiRef.hideAreaTitle?.();
            audio.bossRoar();
            controller.addShake(0.55);
            postfx.pulseFlash(0.25);
            if (ui.showBossIntro) ui.showBossIntro(name, subtitle);
            else ui.showBoss(name || 'The Drowned Warden', 1, 1);
            bossIntroAt = elapsed;
          },
          onBossHealth: ({ hp, maxHp, visible }) => {
            if (visible) {
              if (!bossBarVisible) {
                ui.showBoss?.('The Drowned Warden', hp, maxHp);
                bossBarVisible = true;
              }
              ui.updateBoss?.(hp, maxHp);
            } else {
              if (bossBarVisible) ui.hideBoss?.();
              bossBarVisible = false;
            }
          },
          onBossDefeated: () => {
            gameplay.setBossDead(true);
            audio.enemyDeath?.();
            audio.bell?.();
            controller.addShake(0.85);
            postfx.pulseFlash(0.55);
            ui.showToast?.({
              kicker: 'The Vigil Breaks',
              title: 'The Drowned Warden Falls',
              body: 'The last oath gives way. The Altar Pyre is free to wake — and the Drowned Crown waits above it.',
              duration: 7000,
            });
            stats.kills += 1;
            stats.runes += 1800;
            unlockObjectiveToast();
          },
          onEnemyDeath: ({ enemy, runes } = {}) => {
            if (enemy?.isBoss) return;
            audio.enemyDeath?.();
            stats.kills += 1;
            stats.runes += runes ?? 220;
            if (lockOnTarget === enemy) clearLockOn();
          },
          onEnemyWake: () => {
            audio.growl?.();
          },
          onEnemyHit: () => {},
        },
      });
      mark('combat', _t0);
      if (combat.group) scene.add(combat.group);
    } catch (e) { console.error('[combat]', e); combat = null; }
  }
  await nextFrame();

  // ── State machine variables ───────────────────────────────────────────
  let mode = 'title'; // title | intro | playing | paused | dead | ending
  let elapsed = 0;
  let started = false;
  let photoMode = photoParam;
  let lockPromptPulse = 0;
  let introT = 0;
  const INTRO_DUR = 2.8;
  let introFromPos = new THREE.Vector3();
  let introFromTarget = new THREE.Vector3();
  let titleTime = 0;

  let deadTimer = 0;
  let respawnPhase = 0;
  let deathCounted = false;
  let endingT = 0;
  let endingShown = false;
  let pausedByLock = false;

  const stats = {
    hp: 100,
    maxHp: 100,
    flasks: 3,
    maxFlasks: 3,
    runes: 0,
    kills: 0,
    deaths: 0,
  };

  let areaSeen = { court: false, nave: false };
  let lastArea = 'court';
  let tensionSmoothed = 0;
  let saveTimer = 0;
  let checkpoint = { x: WORLD.playerStart.x, z: WORLD.playerStart.z, yaw: WORLD.playerStart.yaw };

  const titlePose = {
    pos: new THREE.Vector3(1.4, 3.25, 45.2),
    target: new THREE.Vector3(0, 9.2, -22),
  };
  const _tmpVec = new THREE.Vector3();
  const _tmpVec2 = new THREE.Vector3();
  const _camDir = new THREE.Vector3();

  // ── Event routing ─────────────────────────────────────────────────────
  function handleGameplayEvent(type, payload = {}) {
    switch (type) {
      case 'beacon-lit': {
        audio.beacon();
        controller?.addShake(0.42);
        postfx.pulseFlash(0.36);
        atmosphere.burstEmbers(payload.beacon.x, payload.beacon.flameY + 0.3, payload.beacon.z, 36, 0xffc070, 3.6);
        ui.showToast?.({
          kicker: `Eclipse Pyre · ${payload.count} of ${payload.total}`,
          title: payload.beacon.name,
          body: payload.beacon.lore,
          duration: 6500,
        });
        // Checkpoint near the kindled pyre.
        if (payload.id === 'pilgrim') checkpoint = { x: -13.2, z: 9.2, yaw: 2.4 };
        else if (payload.id === 'mourner') checkpoint = { x: 13.4, z: 4.2, yaw: -2.4 };
        else if (payload.id === 'altar') checkpoint = { x: 0, z: -63.5, yaw: Math.PI };
        break;
      }
      case 'all-beacons': {
        audio.allBeacons?.();
        controller?.addShake(0.7);
        postfx.pulseFlash(0.55);
        setTimeout(() => {
          ui.showToast?.({
            kicker: 'The Eclipse Stirs',
            title: 'The Drowned Crown Awakens',
            body: 'All three pyres burn as one. Approach the altar and claim what the tide has kept.',
            duration: 8000,
          });
        }, 2200);
        break;
      }
      case 'blocked': {
        audio.uiClick?.();
        ui.showToast?.({
          kicker: 'The Vigil Holds',
          title: payload.title || 'The Warden Bars the Flame',
          body: payload.body || 'The Drowned Warden still keeps its vigil. Strike it down.',
          duration: 5500,
        });
        break;
      }
      case 'lore': {
        audio.uiClick?.();
        ui.showToast?.({
          kicker: payload.kicker || 'Lore',
          title: payload.title || '',
          body: payload.body || '',
          duration: 6000,
        });
        break;
      }
      case 'altar-claim': {
        startEnding();
        break;
      }
      default:
        break;
    }
  }

  function unlockObjectiveToast() {
    if (!gameplay.allLit()) {
      setTimeout(() => {
        if (mode === 'playing' || mode === 'paused') {
          ui.showToast?.({
            kicker: 'The Way Opens',
            title: 'Kindle the Altar Pyre',
            body: 'The Warden is fallen. Wake the final pyre before the altar, then claim the Drowned Crown.',
            duration: 7000,
          });
        }
      }, 2800);
    }
  }

  // ── Actions ───────────────────────────────────────────────────────────
  function startGame(auto = false) {
    if (started) return;
    started = true;
    audio.start();
    uiRef.hideTitle?.();
    if (auto || !uiReady) {
      mode = 'playing';
      controller.setEnabled(true);
      controller.state.cameraEnabled = true;
      controller.updateCameraImmediate();
      uiRef.showHUD?.();
      if (photoMode) uiRef.hideHUD?.();
      uiRef.showAreaTitle?.('THE DROWNED COURT', 'Before the Cathedral of the Drowned Oath');
      audio.setArea('courtyard');
      audio.bell?.();
      setTimeout(() => {
        uiRef.showToast?.({
          kicker: 'The Vigil Begins',
          title: 'A Pilgrim at the Drowned Threshold',
          body: 'Three Eclipse pyres have gone dark. Kindle them, and the Drowned Crown will answer.',
          duration: 7500,
        });
      }, 4800);
      return;
    }
    // Cinematic glide from the title orbit down behind the knight.
    mode = 'intro';
    introT = 0;
    introFromPos.copy(camera.position);
    introFromTarget.copy(titlePose.target).add(_tmpVec.set(0, 0, 0));
    // Use the actual current look direction as the blend source target.
    camera.getWorldDirection(_camDir);
    introFromTarget.copy(camera.position).addScaledVector(_camDir, 30);
    controller.setEnabled(false);
    controller.state.cameraEnabled = false;
    uiRef.hideHUD?.();
    controller.requestPointerLock?.();
    audio.bell?.();
  }

  function finishIntro() {
    mode = 'playing';
    controller.state.cameraEnabled = true;
    controller.updateCameraImmediate();
    controller.setEnabled(true);
    mode = 'playing';
    uiRef.showHUD?.();
    if (photoMode) uiRef.hideHUD?.();
    uiRef.showAreaTitle?.('THE DROWNED COURT', 'Before the Cathedral of the Drowned Oath');
    audio.setArea('courtyard');
    setTimeout(() => {
      if (mode !== 'playing' && mode !== 'paused') return;
      uiRef.showToast?.({
        kicker: 'The Vigil Begins',
        title: 'A Pilgrim at the Drowned Threshold',
        body: 'Three Eclipse pyres have gone dark. Kindle them, and the Drowned Crown will answer.',
        duration: 7500,
      });
    }, 4700);
  }

  function pauseGame() {
    if (mode !== 'playing') return;
    mode = 'paused';
    controller.setEnabled(false);
    controller.exitPointerLock?.();
    uiRef.setPrompt?.(null);
    uiRef.showPause?.();
    uiRef.setPaused?.(true);
    audio.uiClick?.();
  }

  function resumeGame() {
    if (mode !== 'paused') return;
    mode = 'playing';
    uiRef.setPaused?.(false);
    controller.setEnabled(true);
    controller.requestPointerLock?.();
    audio.uiClick?.();
  }

  function restartGame() {
    // Begin a fresh pilgrimage directly (skip title).
    location.href = location.pathname + '?play=1';
  }
  function quitToTitle() {
    location.href = location.pathname;
  }

  function toggleMute() {
    const m = audio.toggleMute();
    uiRef.setMuted?.(m);
    return m;
  }

  function togglePhoto() {
    if (mode === 'title' || mode === 'ending') return;
    photoMode = !photoMode;
    if (photoMode) uiRef.hideHUD?.();
    else if (mode === 'playing') uiRef.showHUD?.();
    if (photoMode) uiRef.setPrompt?.(null);
  }

  function applyQuality(q) {
    if (!['low', 'medium', 'high'].includes(q)) return;
    try {
      try { localStorage.setItem('ashen-quality', q); } catch { /* ignore */ }
      perf.scale = 1.0;
      perf.scaleWarm = 0;
      postfx.setQuality(q);
      const qq = QUALITY[q];
      if (lights.key.shadow.mapSize.x !== qq.shadow) {
        lights.key.shadow.mapSize.set(qq.shadow, qq.shadow);
        lights.key.shadow.map?.dispose();
        lights.key.shadow.map = null;
        lights.key.shadow.needsUpdate = true;
      }
      const w = window.innerWidth, h = window.innerHeight;
      renderer.setSize(w, h, false);
      postfx.setSize(w, h);
      if (water?.setQuality) water.setQuality(q);
      uiRef.setQuality?.(q);
    } catch (e) { console.warn('quality', e); }
  }

  function interactPressed() {
    if (mode !== 'playing') return;
    gameplay.interact(controller.state.pos);
  }

  function useFlask() {
    if (mode !== 'playing' || stats.hp <= 0) return;
    if (stats.flasks <= 0) {
      audio.uiClick?.();
      uiRef.showToast?.({ kicker: 'Empty', title: 'No Crimson Flask Remains', body: 'Rest at a kindled pyre to replenish your flasks.', duration: 3200 });
      return;
    }
    if (stats.hp >= stats.maxHp) return;
    stats.flasks -= 1;
    stats.hp = Math.min(stats.maxHp, stats.hp + 58);
    audio.pickup?.();
    postfx.pulseFlash(0.22);
    if (controller?.state.inWater && water) water.addRipple?.(controller.state.pos.x, controller.state.pos.z, 0.6);
    atmosphere.burstEmbers(controller.state.pos.x, controller.state.pos.y + 1.1, controller.state.pos.z, 16, 0xe89a68, 1.6);
  }

  function toggleLockOn() {
    if (mode !== 'playing' || !combat) return;
    if (lockOnTarget) { clearLockOn(); return; }
    const t = combat.getLockTarget?.(controller.state.pos, controller.state.cameraYaw);
    if (t) {
      lockOnTarget = t;
      controller.setLockTarget(t);
      audio.uiClick?.();
    }
  }
  function clearLockOn() {
    lockOnTarget = null;
    controller?.setLockTarget(null);
  }

  // ── Damage / death / respawn ──────────────────────────────────────────
  let invulnFlashTimer = 0;
  function damagePlayer(amount, { heavy = false, source = 'enemy' } = {}) {
    if (mode !== 'playing' || stats.hp <= 0) return;
    if (controller.isInvulnerable?.()) return;
    const dmg = Math.max(1, Math.round(amount));
    stats.hp = Math.max(0, stats.hp - dmg);
    stats.lastDamageAt = elapsed;
    controller.state.invulnerable = heavy ? 1.0 : 0.82;
    controller.addShake(heavy ? 0.82 : 0.5);
    postfx.setDamage(heavy ? 1.0 : 0.8);
    uiRef.flashDamage?.(heavy ? 1 : 0.72);
    audio.hurt?.();
    knight.hurt?.();
    if (stats.hp <= 0) beginDeath();
  }

  function beginDeath() {
    if (mode === 'dead' || mode === 'ending') return;
    mode = 'dead';
    deadTimer = 0;
    respawnPhase = 0;
    deathCounted = false;
    controller.setEnabled(false);
    controller.setDead(true);
    controller.exitPointerLock?.();
    knight.die?.();
    audio.death?.();
    uiRef.setPrompt?.(null);
    uiRef.hideBoss?.();
    bossBarVisible = false;
    // Ensure the knight faces the camera-friendly death pose.
    controller.state.vel.set(0, 0, 0);
    if (combat) combat.setPlayerDead?.(true);
    clearLockOn();
  }

  function respawnNow() {
    if (mode !== 'dead') return;
    // Teleport to checkpoint, restore vitals, reset enemies/boss.
    controller.setDead(false);
    controller.teleport(checkpoint.x, checkpoint.z, checkpoint.yaw ?? Math.PI);
    controller.state.cameraYaw = 0;
    controller.state.cameraPitch = 0.09;
    controller.updateCameraImmediate();
    stats.hp = stats.maxHp;
    stats.flasks = stats.maxFlasks;
    controller.state.stamina = controller.state.maxStamina;
    controller.state.exhausted = false;
    knight.revive?.();
    if (combat) {
      // If the Warden already fell, keep it dead and leave the nave as it is.
      if (!gameplay.state.bossDead) combat.reset?.();
      combat.setPlayerDead?.(false);
    }
    bossBarVisible = false;
    uiRef.hideBoss?.();
    uiRef.hideDeath?.();
    mode = 'playing';
    deadTimer = 0;
    respawnPhase = 0;
    postfx.fadeTo(0, 2.0);
    controller.setEnabled(true);
    controller.requestPointerLock?.();
    uiRef.showHUD?.();
    if (photoMode) uiRef.hideHUD?.();
    audio.bell?.();
    setTimeout(() => {
      if (mode === 'playing') {
        uiRef.showToast?.({ kicker: 'The Vigil Persists', title: 'Rise, Pilgrim', body: 'The flame remembers you. The pyres you kindled still burn.', duration: 5000 });
      }
    }, 1300);
  }

  function startEnding() {
    if (mode === 'ending') return;
    mode = 'ending';
    endingT = 0;
    endingShown = false;
    controller.setEnabled(false);
    controller.setFrozen(true);
    controller.exitPointerLock?.();
    clearLockOn();
    uiRef.setPrompt?.(null);
    audio.victory?.();
    postfx.pulseFlash(0.8);
    postfx.fadeTo(1, 2.0);
  }

  function showEndingNow() {
    endingShown = true;
    uiRef.hideHUD?.();
    uiRef.hideBoss?.();
    uiRef.showEnding?.({
      elapsed,
      beacons: gameplay.litCount(),
      beaconsTotal: WORLD.beacons.length,
      kills: stats.kills,
      deaths: stats.deaths,
      runes: stats.runes,
      title: 'THE ECLIPSE AWAKENS',
      subtitle: 'The Drowned Crown is yours. For the first time in a thousand years, the long night ends.',
    });
  }

  // ── Debug helper ──────────────────────────────────────────────────────
  const debugEl = document.createElement('div');
  debugEl.style.cssText = 'position:fixed;right:10px;bottom:8px;z-index:9999;font:11px/1.45 ui-monospace,Menlo,monospace;color:#dfe9e2;background:rgba(0,0,0,.55);padding:6px 9px;border-radius:4px;pointer-events:none;display:none;white-space:pre;text-align:right';
  document.body.appendChild(debugEl);
  if (debugParam) debugEl.style.display = 'block';
  let fpsFrames = 0, fpsTime = 0, fpsValue = 0;
  const perf = { frames: 0, time: 0, scale: 1.0, cooldown: 0, scaleWarm: 0 };

  // ── Window resize ─────────────────────────────────────────────────────
  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      const w = window.innerWidth, h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      postfx.setSize(w, h);
      water?.resize?.(w / h);
    });
  });

  // ── One-shot update orchestration ─────────────────────────────────────
  function computeHUDState() {
    const s = controller.state;
    const markers = [];
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const addMarker = (x, z, kind, extra = {}) => {
      const dx = x - s.pos.x, dz = z - s.pos.z;
      const worldBearing = Math.atan2(dx, -dz);
      markers.push({ bearing: wrap(worldBearing - s.cameraYaw), kind, dist: Math.hypot(dx, dz), ...extra });
    };
    if (gameplay) {
      for (const m of gameplay.getMarkers()) addMarker(m.x, m.z, m.kind, { id: m.id });
    }
    if (combat) {
      for (const m of combat.getMarkers?.() || []) {
        if (!m.alive) continue;
        if (m.aggro || m.isBoss) addMarker(m.x, m.z, 'enemy', { boss: !!m.isBoss });
      }
      if (lockOnTarget) addMarker(lockOnTarget.x, lockOnTarget.z, 'enemy', { locked: true });
    }
    return {
      hp: stats.hp,
      maxHp: stats.maxHp,
      stamina: s.stamina,
      maxStamina: s.maxStamina,
      flasks: stats.flasks,
      maxFlasks: stats.maxFlasks,
      runes: stats.runes,
      beacons: gameplay.litCount(),
      beaconsTotal: WORLD.beacons.length,
      objective: gameplay.getObjective(),
      areaName: s.pos.z < -22.5 ? 'The Drowned Cathedral' : 'The Drowned Court',
      heading: s.cameraYaw,
      player: { x: s.pos.x, z: s.pos.z },
      markers,
      kills: stats.kills,
      deaths: stats.deaths,
    };
  }

  function updatePlaying(dt) {
    const s = controller.state;
    // Keep combat's player proxy in sync.
    playerProxy.pos.copy(s.pos);
    playerProxy.yaw = s.yaw;
    playerProxy.invulnerable = controller.isInvulnerable();
    playerProxy.alive = mode !== 'dead' && stats.hp > 0;

    // Wading ripples.
    if (s.inWater && s.wadingTimer > 0.42) {
      s.wadingTimer = 0;
      water?.addRipple?.(s.pos.x, s.pos.z, 0.6 + (s.sprinting ? 0.7 : 0.2));
    }
    // Footstep splashes while wading even when idle-ish (small lapping).
    if (s.inWater && !s.moving && Math.random() < dt * 0.8 && water) {
      water.addRipple?.(s.pos.x + (Math.random() - 0.5) * 0.5, s.pos.z + (Math.random() - 0.5) * 0.5, 0.3);
    }

    // Lock-on maintenance.
    if (lockOnTarget) {
      if (lockOnTarget.alive === false || Math.hypot(lockOnTarget.x - s.pos.x, lockOnTarget.z - s.pos.z) > 23) {
        clearLockOn();
      }
    }

    // Area transitions.
    const area = s.pos.z < -22.5 ? 'nave' : 'court';
    if (area !== lastArea) {
      lastArea = area;
      audio.setArea?.(area);
    }
    if (s.pos.z < -24 && !areaSeen.nave) {
      areaSeen.nave = true;
      uiRef.showAreaTitle?.('THE DROWNED CATHEDRAL', 'Where the Warden Keeps Its Vigil');
    }

    // Tension.
    let tension = 0;
    if (combat) {
      if (lockOnTarget) tension = 0.9;
      const ms = combat.getMarkers?.() || [];
      for (const m of ms) {
        if (!m.alive) continue;
        const d = Math.hypot(m.x - s.pos.x, m.z - s.pos.z);
        if (m.aggro || m.isBoss) {
          tension = Math.max(tension, clamp(1 - d / 20, 0.25, 1));
        }
      }
    }
    tensionSmoothed += (tension - tensionSmoothed) * Math.min(1, dt * 1.6);
    audio.setTension?.(tensionSmoothed);

    // Interaction prompt.
    const prompt = gameplay.getPrompt(s.pos);
    if (prompt && !photoMode) uiRef.setPrompt?.(prompt.text, prompt.key || 'E');
    else uiRef.setPrompt?.(null);
  }

  function updateTitleCamera(dt) {
    titleTime += dt;
    const t = titleTime;
    const a = t * 0.062;
    // Slow orbit inside the broken gate, framing the cathedral right of the
    // title lockup and the knight lower-centre.
    titlePose.pos.set(-0.4 + Math.sin(a) * 1.55, 2.98 + Math.sin(t * 0.13) * 0.26, 44.0 + Math.cos(a) * 0.5);
    titlePose.target.set(-7.0 + Math.sin(a * 0.7 + 0.3) * 1.5, 9.35 + Math.sin(t * 0.09) * 0.4, -22);
    camera.position.copy(titlePose.pos);
    camera.lookAt(titlePose.target);
    if (camera.fov !== 64) { camera.fov = 64; camera.updateProjectionMatrix(); }
  }

  function updateEndingCamera(dt) {
    endingT += dt;
    const a = endingT * 0.14;
    const cx = 0 + Math.sin(a) * 4.6;
    const cz = -68.8 + Math.cos(a) * 3.2;
    camera.position.set(cx, 4.6 + Math.sin(endingT * 0.2) * 0.3, cz + 4.5);
    camera.lookAt(0, 5.3, -73.0);
    if (camera.fov !== 58) { camera.fov = 58; camera.updateProjectionMatrix(); }
  }

  // ── Main loop ─────────────────────────────────────────────────────────
  const clock = new THREE.Clock();
  let lastTime = performance.now();
  let firstFrame = true;

  function frame() {
    requestAnimationFrame(frame);
    const now = performance.now();
    const rawDt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    const dt = Math.min(0.045, rawDt);
    elapsed += dt;

    // Update title camera or intro blending.
    if (mode === 'title') {
      controller.update(dt, elapsed);
      updateTitleCamera(dt);
    } else if (mode === 'intro') {
      controller.update(dt, elapsed);
      introT += dt / INTRO_DUR;
      const k = smoothstep(0, 1, clamp(introT, 0, 1));
      // Smooth ease.
      const e = k * k * (3 - 2 * k);
      const rigPos = controller.rig.pos;
      const rigTarget = controller.rig.target;
      camera.position.lerpVectors(introFromPos, rigPos, e);
      _tmpVec.lerpVectors(introFromTarget, rigTarget, e);
      camera.lookAt(_tmpVec);
      if (camera.fov !== 64) { camera.fov = 64; camera.updateProjectionMatrix(); }
      if (introT >= 1) finishIntro();
    } else if (mode === 'playing') {
      controller.update(dt, elapsed);
      updatePlaying(dt);
    } else if (mode === 'paused') {
      // Keep the scene breathing, but freeze actor logic.
      controller.update(0, elapsed);
    } else if (mode === 'dead') {
      deadTimer += dt;
      controller.update(dt, elapsed);
      if (deadTimer > 0.7 && respawnPhase === 0 && !deathCounted) {
        deathCounted = true;
        stats.deaths += 1;
        uiRef.showDeath?.({ deaths: stats.deaths, message: 'Rise, pilgrim.' });
        postfx.fadeTo(0.55, 1.2);
      }
      // Auto-respawn after a respectful pause (or press E / click Rise).
      if (deadTimer > 8.0) {
        respawnPhase = 1;
        postfx.fadeTo(1, 2.6);
      }
      if (respawnPhase === 1 && deadTimer > 8.7) {
        respawnNow();
      }
    } else if (mode === 'ending') {
      controller.update(0, elapsed);
      updateEndingCamera(dt);
      if (!endingShown && endingT > 1.7) {
        showEndingNow();
      }
    }

    // World systems.
    if (gameplay) gameplay.update(dt, elapsed, controller.state.pos, camera);
    if (world.cathedral?.update) world.cathedral.update(dt, elapsed);
    if (world.statues?.update) world.statues.update(dt, elapsed);
    if (world.props?.update) world.props.update(dt, elapsed);
    if (world.terrain?.update) world.terrain.update(dt, elapsed);
    if (world.vegetation?.update) world.vegetation.update(dt, elapsed);
    if (combat && mode !== 'paused' && mode !== 'title') combat.update(dt, elapsed);
    if (controller) {
      // Interior transition: lighting & fog adapt.
      const inside = controller.state.insideFactor;
      lights.update(dt, elapsed, inside);
      postfx.setInside(inside);
      scene.fog.density = lerp(0.0066, 0.0135, inside);
      scene.fog.color.setRGB(lerp(0.078, 0.11, inside), lerp(0.098, 0.085, inside), lerp(0.12, 0.062, inside));
    } else {
      lights.update(dt, elapsed, 0);
    }
    atmosphere.update(dt, elapsed, camera);
    sky.update(dt, elapsed, camera);

    // HUD & prompts.
    if (mode === 'playing' && !photoMode) {
      const hs = computeHUDState();
      uiRef.updateHUD?.(hs);
    } else if (mode === 'playing' && photoMode) {
      uiRef.updateHUD?.(computeHUDState());
      uiRef.setPrompt?.(null);
    }

    // Audio update.
    audio.update?.(dt);

    // Water reflection + shadows + post.
    if (water?.update) {
      renderer.shadowMap.needsUpdate = true;
      try {
        water.update(dt, elapsed, camera, renderer, scene);
      } catch (e) {
        if (!frame._waterErr) { frame._waterErr = true; console.error('[water]', e); }
      }
    } else {
      renderer.shadowMap.needsUpdate = true;
    }
    postfx.setLightSources(atmosphere.fogLights);
    postfx.update(dt, elapsed);
    renderer.info.reset();
    postfx.render(dt);

    // Adaptive resolution: keep the pilgrimage smooth on modest GPUs.
    if (!fixedPerf && mode === 'playing' && !document.hidden && elapsed > 5.0 && perf.cooldown <= 0) {
      perf.frames++;
      perf.time += rawDt;
      if (perf.time >= 2.6) {
        const avg = perf.frames / perf.time;
        perf.frames = 0;
        perf.time = 0;
        if (avg < 41 && perf.scale > 0.64) {
          perf.scale = Math.max(0.64, perf.scale - 0.12);
          postfx.setRenderScale(perf.scale);
          perf.scaleWarm = 0;
          perf.cooldown = 1.2;
        } else if (avg > 56 && perf.scale < 0.999) {
          perf.scaleWarm++;
          if (perf.scaleWarm >= 3) {
            perf.scale = Math.min(1.0, perf.scale + 0.08);
            postfx.setRenderScale(perf.scale);
            perf.scaleWarm = 0;
            perf.cooldown = 1.2;
          }
        } else {
          perf.scaleWarm = 0;
        }
      }
    }
    if (perf.cooldown > 0) perf.cooldown -= rawDt;

    // FPS / debug.
    fpsFrames++;
    fpsTime += rawDt;
    if (fpsTime >= 0.5) {
      fpsValue = fpsFrames / fpsTime;
      fpsFrames = 0;
      fpsTime = 0;
      if (debugEl.style.display !== 'none') {
        const inf = renderer.info.render;
        debugEl.textContent = `${fpsValue.toFixed(0)} fps · ${inf.calls} calls · ${(inf.triangles / 1000).toFixed(0)}k tris\nmode ${mode} · pos ${controller.state.pos.x.toFixed(1)}, ${controller.state.pos.z.toFixed(1)} · q ${qualityName}`;
      }
    }

    if (firstFrame) {
      firstFrame = false;
      window.__READY = true;
    }
  }

  // ── Finish loading & enter title ──────────────────────────────────────
  uiRef.setLoading?.(0.94, 'Kindling the fires');
  await nextFrame();
  if (world.props?.update) world.props.update(0, 0);
  // Prime shadow maps once.
  renderer.shadowMap.needsUpdate = true;
  // Frame the title.
  updateTitleCamera(0);
  sky.update(0, 0, camera);
  if (gameplay) gameplay.update(0, 0, controller.state.pos, camera);
  atmosphere.update(0, 0, camera);
  lights.update(0, 0, 0);
  postfx.setLightSources(atmosphere.fogLights);
  postfx.update(0, 0);

  uiRef.setLoading?.(1, 'The vigil awaits');
  await nextFrame();
  uiRef.hideLoading?.();
  uiRef.showTitle?.();

  // Set UI initial mute state + quality.
  uiRef.setMuted?.(false);
  uiRef.setQuality?.(qualityName);

  if (autoPlay && !forceTitle) {
    // Skip title: small fade in.
    postfx.setFadeImmediate(1);
    postfx.fadeTo(0, 1.5);
    uiRef.hideTitle?.();
    startGame(true);
  } else {
    uiRef.showTitle?.();
  }

  // Debug / automation hooks.
  window.__ASHEN = {
    get mode() { return mode; },
    get started() { return started; },
    ready: true,
    scene, camera, renderer, sky, lights, postfx, atmosphere, controller, knight, gameplay, combat, world,
    stats,
    ui: () => uiRef,
    audio,
    timings,
    start: () => startGame(true),
    pause: () => pauseGame(),
    resume: () => resumeGame(),
    teleport: (x, z, yaw) => {
      controller.teleport(x, z, yaw ?? Math.PI);
      if (yaw !== undefined) controller.state.targetYaw = yaw;
    },
    setCamera: (yaw, pitch, dist) => {
      if (yaw !== undefined) controller.state.cameraYaw = yaw;
      if (pitch !== undefined) controller.state.cameraPitch = pitch;
      if (dist !== undefined) { controller.state.cameraDist = dist; controller.state.cameraDistTarget = dist; }
    },
    setYaw: (yaw) => { controller.state.yaw = yaw; controller.state.targetYaw = yaw; },
    kindle: (id) => gameplay.ignite(id),
    kindleAll: () => { gameplay.setBossDead(true); for (const b of gameplay.beacons) if (!b.lit) gameplay.ignite(b.id); },
    killBoss: () => { if (combat?.boss) { combat.boss.hp = 0; } },
    damagePlayer: (n) => damagePlayer(n, { heavy: true }),
    startEnding: () => { if (gameplay.allLit() || true) { gameplay.setBossDead(true); for (const b of gameplay.beacons) if (!b.lit) gameplay.ignite(b.id); gameplay.claimCrown(); } },
    showEnding: () => { startEnding(); },
    togglePhoto,
    hideHUD: () => uiRef.hideHUD?.(),
    showHUD: () => uiRef.showHUD?.(),
    setUI: (u) => { uiRef = u; },
    getFps: () => fpsValue,
    postfx,
    frameStats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, fps: fpsValue }),
  };

  // Handle direct calls to start from the title in case UI module missing.
  if (!uiReady && !autoPlay) startGame(true);

  requestAnimationFrame(frame);
}

boot().catch((e) => {
  console.error('[Ashen Vigil] fatal boot error', e);
  const root = document.getElementById('ui-root');
  if (root) {
    root.innerHTML = `<div style="position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#06080b;color:#d8b06a;font-family:Georgia,serif;text-align:center;padding:24px;z-index:50">
      <div style="font-size:28px;letter-spacing:.3em">ASHEN VIGIL</div>
      <div style="margin-top:16px;font-size:13px;color:#b9ad98;max-width:520px;line-height:1.7">The vigil could not be raised — ${String(e.message || e).replace(/</g, '&lt;')}<br/>Please try reloading. A WebGL2-capable browser is required.</div>
    </div>`;
  }
});
