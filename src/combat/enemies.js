// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Combat: Hollow Penitents + The Drowned Warden
//
//  Integration API (consumed by src/main.js):
//    createEnemies({ scene, quality, colliders, player, handlers }) →
//      { group, enemies, boss, update(dt, elapsed),
//        playerAttackHit({ origin, forward, index }), setPlayerDead(bool),
//        reset(), getLockTarget(playerPos, cameraHeading), getMarkers(), dispose() }
//
//  The module NEVER mutates player HP: enemy strikes call
//  handlers.onPlayerDamage({ amount, heavy, x, z, source }); the lead applies
//  damage, i-frames, flash and audio.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { WORLD, getGroundHeight, LAYERS, clamp, lerp, smoothstep } from '../config.js';
import { createPenitentRig, animatePenitent } from './penitent.js';
import { createWardenRig, animateWarden } from './warden.js';
import { createFx } from './fx.js';
import { disposeSurfaces } from './materials.js';

// ── Tuning (exported for docs / tests) ───────────────────────────────────────
export const PENITENT = {
  hp: 90, radius: 0.58, height: 2.05,
  walkSpeed: 1.7, chaseSpeed: 3.3, turnRate: 3.4,
  wakeRadius: 9.0, runes: 220, poise: 55,
  wakeDuration: 1.36, staggerDuration: 0.56, deathDuration: 1.95,
};

export const WARDEN = {
  name: 'The Drowned Warden',
  subtitle: 'Keeper of the Drowned Oath',
  hp: 420, radius: 1.15, height: 3.2,
  chaseSpeed: 2.05, phase2ChaseSpeed: 2.55, turnRate: 1.9, phase2TurnRate: 2.35,
  runes: 1800, poise: 80,
  triggerZ: -46.0, triggerDist: 13.5,
  introDuration: 3.4, phaseShiftDuration: 2.1, staggerDuration: 0.86, deathDuration: 3.35,
  phase2At: 0.5, phase2AttackRate: 1.18,
};

export const PLAYER_ATTACK = {
  damage: [26, 32, 48], // light 1 / light 2 / heavy (index 0/1/2)
  bossMul: 0.9,
  range: 3.0,       // + enemy radius
  bossRange: 3.6,   // + boss radius
  halfAngle: 1.07,  // ~61°
  dedupeWindow: 0.34,
};

export const PENITENT_DEFS = [
  { id: 'penitent-court-west', zone: 'court', home: { x: -9.5, z: 13.0 }, yaw: 0.72, weapon: 'sword' },
  { id: 'penitent-court-east', zone: 'court', home: { x: 9.5, z: 10.5 }, yaw: -0.66, weapon: 'halberd' },
  { id: 'penitent-nave-west', zone: 'nave', home: { x: 3.5, z: -35.5 }, yaw: 0.12, weapon: 'sword' },
  { id: 'penitent-nave-east', zone: 'nave', home: { x: -4.0, z: -45.5 }, yaw: -0.1, weapon: 'halberd' },
];

// Attack timelines are authored in "attack seconds" (phase 1 rate = 1.0).
const BOSS_MOVES = {
  slam: {
    semantic: 'slam', hitAt: 1.09, dur: 2.45, stepStart: 0.52, step: 0.55, impactDist: 2.7,
    radius: 3.25, damage: 32, heavy: true, trailAt: 0.99, trailDur: 0.44,
    trailGeo: { halfArc: 0.55, r0: 0.8, r1: 4.4, yStart: 4.6, yEnd: 0.45, tilt: 0.3 }, trailDir: 1,
  },
  slamFast: {
    semantic: 'doubleSlam', hitAt: 0.77, dur: 1.9, stepStart: 0.36, step: 0.45, impactDist: 2.5,
    radius: 2.95, damage: 28, heavy: true, trailAt: 0.67, trailDur: 0.38,
    trailGeo: { halfArc: 0.55, r0: 0.8, r1: 4.3, yStart: 4.6, yEnd: 0.45, tilt: 0.3 }, trailDir: 1,
  },
  sweep: {
    semantic: 'sweep', hitAt: 0.94, dur: 2.05, stepStart: 0.56, step: 0.4,
    range: 4.1, halfAngle: 1.38, damage: 24, heavy: true, trailAt: 0.84, trailDur: 0.44,
    trailGeo: { halfArc: 1.4, r0: 0.9, r1: 4.6, yStart: 1.55, yEnd: 1.45, tilt: 0.5 }, trailDir: 1,
  },
  sweepBack: {
    semantic: 'sweep', hitAt: 0.55, dur: 1.65, stepStart: 0.24, step: 0.3,
    range: 4.1, halfAngle: 1.38, damage: 22, heavy: true, trailAt: 0.46, trailDur: 0.4,
    trailGeo: { halfArc: 1.4, r0: 0.9, r1: 4.6, yStart: 1.5, yEnd: 1.55, tilt: 0.5 }, trailDir: -1,
  },
  lunge: {
    semantic: 'lunge', hitAt: 0.68, dashEnd: 1.04, dur: 2.0, damage: 28, heavy: true,
    trailAt: 0.62, trailDur: 0.42,
    trailGeo: { halfArc: 0.3, r0: 0.7, r1: 4.8, yStart: 2.1, yEnd: 1.85, tilt: 0.5 }, trailDir: 1,
  },
  wave: {
    semantic: 'wave', hitAt: 1.02, dur: 2.35, damage: 22, heavy: false,
    trailAt: 0.92, trailDur: 0.46,
    trailGeo: { halfArc: 1.3, r0: 0.9, r1: 4.6, yStart: 2.2, yEnd: 1.6, tilt: 0.55 }, trailDir: 1,
  },
};

const PEN_MOVES = {
  cleave: {
    hitAt: 0.74, dur: 1.55, trackUntil: 0.46, stepStart: 0.52, step: 0.62,
    damage: 16, heavy: false, range: 2.8, halfAngle: 1.0, teleRadius: 2.95, teleHalf: 1.02,
    trailAt: 0.66, trailDur: 0.34,
    trailGeo: { halfArc: 1.08, r0: 0.7, r1: 3.05, yStart: 1.42, yEnd: 1.15, tilt: 0.26 }, trailDir: 1,
    chainAt: 0.98, chainChance: 0.52,
  },
  backhand: {
    hitAt: 0.48, dur: 1.15, trackUntil: 0.14, stepStart: 0.3, step: 0.38,
    damage: 14, heavy: false, range: 2.65, halfAngle: 1.08, teleRadius: 2.8, teleHalf: 1.1,
    trailAt: 0.4, trailDur: 0.32,
    trailGeo: { halfArc: 1.1, r0: 0.7, r1: 2.9, yStart: 1.2, yEnd: 1.42, tilt: 0.26 }, trailDir: -1,
  },
  chop: {
    hitAt: 1.0, dur: 2.05, trackUntil: 0.62, stepStart: 0.8, step: 0.92,
    damage: 20, heavy: true, range: 3.05, halfAngle: 0.62, teleRadius: 3.2, teleHalf: 0.64,
    trailAt: 0.9, trailDur: 0.4,
    trailGeo: { halfArc: 0.52, r0: 0.7, r1: 3.25, yStart: 2.9, yEnd: 0.45, tilt: 0.24 }, trailDir: 1,
  },
};

const COL_GOLD = [1.9, 0.98, 0.38];
const COL_GOLD_HOT = [2.15, 1.08, 0.4];
const COL_TEAL = [0.82, 1.85, 1.6];
const COL_TEAL_SOFT = [0.62, 1.5, 1.35];
const EMBER_PEN = [2.8, 1.15, 0.38];
const EMBER_PEN_HOT = [3.4, 1.65, 0.55];
const EMBER_BOSS = [3.0, 1.75, 0.65];
const EMBER_BOSS_TEAL = [1.35, 2.5, 2.2];

// ── Small math helpers ───────────────────────────────────────────────────────
const TAU = Math.PI * 2;
function angleDelta(from, to) {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
function turnToward(from, to, maxStep) {
  const d = angleDelta(from, to);
  if (Math.abs(d) <= maxStep) return to;
  return from + Math.sign(d) * maxStep;
}
function dampTo(cur, target, lambda, dt) {
  return cur + (target - cur) * (1 - Math.exp(-lambda * dt));
}
function randDir() {
  return Math.random() * TAU;
}

// ── Factory ──────────────────────────────────────────────────────────────────
export function createEnemies({
  scene,
  quality = 'high',
  colliders = [],
  player,
  handlers = {},
} = {}) {
  const group = new THREE.Group();
  group.name = 'CombatEnemies';

  const pl = player || {
    pos: new THREE.Vector3(WORLD.playerStart.x, 0.14, WORLD.playerStart.z),
    yaw: Math.PI, radius: 0.42, invulnerable: false, alive: true,
  };

  const qMul = quality === 'low' ? 0.5 : quality === 'medium' ? 0.8 : 1.0;
  const fx = createFx(group);

  const state = {
    elapsed: 0,
    playerDead: false,
    damageSentThisFrame: false,
    attackGap: 0,
    fx,
  };

  // ── Obstacles per zone ───────────────────────────────────────────────────
  const extraCircles = [
    // beacons: keep clear
    ...WORLD.beacons.map((b) => ({ x: b.x, z: b.z, r: 2.35 })),
    // statues: keep clear (same footprints as world)
    ...Object.values(WORLD.statues).map((s) => ({ x: s.x, z: s.z, r: s.collider + 0.15 })),
    // nave columns
    ...WORLD.nave.columnZs.flatMap((z) => [
      { x: WORLD.nave.columnX, z, r: 1.25 },
      { x: -WORLD.nave.columnX, z, r: 1.25 },
    ]),
  ];
  const extraBoxes = [
    // altar dais & reredos
    { minX: -3.8, maxX: 3.8, minZ: -76.4, maxZ: -70.7 },
  ];
  function buildObstacles(zone) {
    const circles = [];
    const boxes = [];
    const inZone = (x, z) => (zone === 'nave'
      ? (z < -20.5 && z > -84 && Math.abs(x) < 14.5)
      : (z > -9.5 && z < 47 && Math.abs(x) < 31));
    for (const c of colliders) {
      if (!c) continue;
      if (c.type === 'box' || c.minX !== undefined) {
        const cx = (c.minX + c.maxX) * 0.5, cz = (c.minZ + c.maxZ) * 0.5;
        if (inZone(cx, cz)) boxes.push({ minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ });
      } else if (c.x !== undefined) {
        if (inZone(c.x, c.z)) circles.push({ x: c.x, z: c.z, r: c.r ?? 0.85 });
      }
    }
    for (const c of extraCircles) if (inZone(c.x, c.z)) circles.push(c);
    for (const b of extraBoxes) if (inZone((b.minX + b.maxX) * 0.5, (b.minZ + b.maxZ) * 0.5)) boxes.push(b);
    return { circles, boxes };
  }
  const obstacles = { court: buildObstacles('court'), nave: buildObstacles('nave') };

  // ── Zone math ────────────────────────────────────────────────────────────
  const COURT = { minX: -26, maxX: 26, minZ: -5.5, maxZ: 43 };
  const NAVE = { minX: -9.6, maxX: 9.6, minZ: -76, maxZ: -24 };
  const BOSS_ZONE = { minX: -9.2, maxX: 9.2, minZ: -71.2, maxZ: -25.5 };

  function zoneBounds(e) {
    if (e.zone === 'court') return COURT;
    return e.isBoss ? BOSS_ZONE : NAVE;
  }
  function groundY(e) {
    if (e.zone === 'court') return getGroundHeight(e.x, e.z);
    return WORLD.floorY;
  }
  /** Height for flat ground decals/FX: stays above the courtyard water surface (y=0). */
  function decalY(e) {
    if (e.zone === 'court') return Math.max(e.y, WORLD.waterY) + 0.045;
    return e.y + 0.035;
  }
  function resolvePosition(e, x, z, radius) {
    const b = zoneBounds(e);
    x = clamp(x, b.minX, b.maxX);
    z = clamp(z, b.minZ, b.maxZ);
    const obs = e.obstacles;
    for (let it = 0; it < 2; it++) {
      if (obs) {
        const cs = obs.circles;
        for (let i = 0; i < cs.length; i++) {
          const c = cs[i];
          const dx = x - c.x, dz = z - c.z;
          const rr = c.r + radius;
          const d2 = dx * dx + dz * dz;
          if (d2 < rr * rr) {
            const d = Math.sqrt(d2);
            if (d < 1e-4) { x += rr; } else { const push = (rr - d) / d; x += dx * push; z += dz * push; }
          }
        }
        const bs = obs.boxes;
        for (let i = 0; i < bs.length; i++) {
          const bx = bs[i];
          const minX = bx.minX - radius, maxX = bx.maxX + radius;
          const minZ = bx.minZ - radius, maxZ = bx.maxZ + radius;
          if (x > minX && x < maxX && z > minZ && z < maxZ) {
            const dl = x - minX, dr = maxX - x, dn = z - minZ, df = maxZ - z;
            const mn = Math.min(dl, dr, dn, df);
            if (mn === dl) x = minX; else if (mn === dr) x = maxX; else if (mn === dn) z = minZ; else z = maxZ;
          }
        }
      }
      x = clamp(x, b.minX, b.maxX);
      z = clamp(z, b.minZ, b.maxZ);
    }
    return [x, z];
  }
  /** Move enemy by (dx,dz) with collision. Returns actual distance moved. */
  function moveBy(e, dx, dz) {
    if (dx === 0 && dz === 0) return 0;
    const [rx, rz] = resolvePosition(e, e.x + dx, e.z + dz, e.radius);
    const moved = Math.hypot(rx - e.x, rz - e.z);
    e.x = rx; e.z = rz;
    return moved;
  }
  function clampArenaPoint(x, z) {
    return [clamp(x, -9.0, 9.0), clamp(z, -70.8, -25.0)];
  }

  // ── Enemy records ────────────────────────────────────────────────────────
  const enemies = [];
  let boss = null;

  function baseView() {
    return { state: 'dormant', t: 0, move: 'cleave', moveT: 0, moveDur: 1, walkPhase: 0, moveSpeed: 0, flinch: 0, charge: 0, phase: 1, rage: 0 };
  }

  // ── Create the four Hollow Penitents ─────────────────────────────────────
  PENITENT_DEFS.forEach((def, index) => {
    const rig = createPenitentRig({ weapon: def.weapon });
    group.add(rig.root);
    const e = {
      id: def.id,
      name: 'Hollow Penitent',
      kind: 'penitent',
      isBoss: false,
      weapon: def.weapon,
      zone: def.zone,
      home: { x: def.home.x, z: def.home.z, yaw: def.yaw },
      obstacles: obstacles[def.zone],
      x: def.home.x, y: 0, z: def.home.z, yaw: def.yaw,
      radius: PENITENT.radius, height: PENITENT.height,
      hp: PENITENT.hp, maxHp: PENITENT.hp,
      alive: true, aggro: false, phase: 1, state: 'dormant',
      runes: PENITENT.runes,
      rig,
      view: baseView(),
      timer: 0, attack: null, attackCooldown: 0.55 + index * 0.22, lastMove: null,
      poise: 0, flinch: 0, flash: 0, dissolve: 0, tele: null,
      emberAcc: 0, ashAcc: 0, walkPhase: index * 1.9, moveSpeed: 0,
      strafeDir: index % 2 ? 1 : -1, strafeTimer: 1.2 + index * 0.6,
      stepPhase: 0,
      lastHitIndex: -1, lastHitTime: -10,
      seed: 3.1 + index * 2.37,
      wakeFired: false, dieBurst1: false, dieBurst2: false,
    };
    e.y = groundY(e);
    rig.root.position.set(e.x, e.y, e.z);
    rig.root.rotation.y = e.yaw;
    e.view.state = 'dormant';
    animatePenitent(rig, e.view, 3.0, 0);
    e.rig.shared.dissolve.value = 0;
    enemies.push(e);
  });

  // ── Create the Drowned Warden ────────────────────────────────────────────
  {
    const rig = createWardenRig();
    group.add(rig.root);
    const home = { x: 0, z: -58.0, yaw: 0.0 };
    const e = {
      id: 'warden',
      name: WARDEN.name,
      subtitle: WARDEN.subtitle,
      kind: 'warden',
      isBoss: true,
      zone: 'nave',
      home,
      obstacles: obstacles.nave,
      x: home.x, y: WORLD.floorY, z: home.z, yaw: home.yaw,
      radius: WARDEN.radius, height: WARDEN.height,
      hp: WARDEN.hp, maxHp: WARDEN.hp,
      alive: true, aggro: false, phase: 1, state: 'dormant',
      runes: WARDEN.runes,
      rig,
      view: baseView(),
      timer: 0, attack: null, attackCooldown: 0.6, lastMove: null,
      poise: 0, flinch: 0, flash: 0, dissolve: 0, tele: null,
      emberAcc: 0, ashAcc: 0, walkPhase: 0, moveSpeed: 0,
      strafeDir: 1, strafeTimer: 2.2, stepPhase: 0,
      lastHitIndex: -1, lastHitTime: -10,
      seed: 1.9,
      rage: 0, pendingPhase: false,
      moveCd: { lunge: 0, wave: 0, doubleSlam: 0 },
      introEvents: { plant: false, roar: false, pulse: false },
      shiftEvents: { burst: false, burst2: false, pulse: false },
      deathEvents: { burst: false, burst2: false, defeated: false, barHidden: false },
    };
    e.y = WORLD.floorY;
    rig.root.position.set(e.x, e.y, e.z);
    rig.root.rotation.y = e.yaw;
    e.view.state = 'dormant';
    animateWarden(rig, e.view, 3.0, 0);
    enemies.push(e);
    boss = e;
  }

  // ── Player helpers ───────────────────────────────────────────────────────
  function canSensePlayer() {
    return !state.playerDead && pl.alive !== false;
  }

  function damagePlayer(e, amount, heavy) {
    if (!canSensePlayer() || state.damageSentThisFrame) return false;
    if (pl.invulnerable) return false;
    state.damageSentThisFrame = true;
    handlers.onPlayerDamage?.({ amount, heavy, x: e.x, z: e.z, source: e });
    // impact feedback at the knight
    const px = pl.pos.x, py = pl.pos.y + 1.15, pz = pl.pos.z;
    let dx = e.x - px, dz = e.z - pz;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    fx.hitSparks(px, py, pz, dx, dz, { color: [3.6, 1.3, 0.55], count: heavy ? 18 : 11, speed: 5.2, heavy });
    fx.shockwave({ x: px, y: pl.pos.y, z: pz, radius: heavy ? 1.7 : 1.25, color: [2.4, 0.8, 0.35], dur: 0.3, alpha: 0.65 });
    return true;
  }

  /** Cone hit test from enemy facing at the current frame. */
  function coneHit(e, range, halfAngle) {
    if (!canSensePlayer()) return false;
    const dx = pl.pos.x - e.x, dz = pl.pos.z - e.z;
    if (Math.abs(pl.pos.y - e.y) > 2.6) return false;
    const dist = Math.hypot(dx, dz);
    if (dist > range + 0.42) return false;
    if (dist < 0.75) return true;
    const fxw = Math.sin(e.yaw), fzw = Math.cos(e.yaw);
    const cos = (dx * fxw + dz * fzw) / dist;
    const angle = Math.acos(clamp(cos, -1, 1));
    return angle <= halfAngle + 0.12;
  }
  function directionToPlayer(e) {
    const dx = pl.pos.x - e.x, dz = pl.pos.z - e.z;
    const d = Math.hypot(dx, dz) || 1;
    return { x: dx / d, z: dz / d, dist: d };
  }

  // ── Penitent logic ───────────────────────────────────────────────────────
  function wakePenitent(e) {
    if (e.state !== 'dormant') return;
    e.state = 'waking';
    e.timer = 0;
    e.aggro = true;
    e.wakeFired = false;
    e.attackCooldown = 0.55;
    e.view.state = 'waking';
    e.view.t = 0;
    handlers.onEnemyWake?.({ enemy: e });
  }

  function cancelAttack(e) {
    if (e.tele && e.tele.active) fx.telegraph.hide(e.tele);
    e.tele = null;
    if (e.attack && e.attack.teles) {
      for (const s of e.attack.teles) if (s && s.active) fx.telegraph.hide(s);
    }
    e.attack = null;
  }

  function startPenitentAttack(e, move) {
    const m = PEN_MOVES[move];
    e.state = 'attack';
    e.attack = {
      move, t: 0, hitDone: false, trailDone: false, chained: false,
      chain: move === 'cleave' && Math.random() < m.chainChance,
      stepP: 0,
    };
    e.attackCooldown = 0;
    state.attackGap = 0.42;
    const v = e.view;
    v.state = 'attack'; v.move = move; v.moveT = 0; v.moveDur = m.dur; v.charge = 0;
    const gy = decalY(e);
    e.tele = fx.telegraph.show({
      kind: 'arc', x: e.x, z: e.z, y: gy, yaw: e.yaw,
      radius: m.teleRadius, halfAngle: m.teleHalf, dur: m.hitAt,
      color: move === 'chop' ? COL_GOLD_HOT : COL_GOLD,
    });
  }

  function endPenitentAttack(e, cooldown = 0.9 + Math.random() * 0.65) {
    const a = e.attack;
    if (a) e.lastMove = a.move;
    cancelAttack(e);
    e.state = 'combat';
    e.timer = 0;
    e.attackCooldown = cooldown;
    e.view.state = 'combat';
    e.view.moveT = 0;
    e.view.charge = 0;
  }

  function staggerPenitent(e) {
    const interrupted = e.state === 'attack';
    cancelAttack(e);
    e.state = 'stagger';
    e.timer = 0;
    e.poise = 0;
    e.attackCooldown = 0.45;
    e.view.state = 'stagger';
    e.view.t = 0;
    e.view.charge = 0;
    if (interrupted) {
      fx.emberBurst(e.x, e.y + 1.2, e.z, 12, { color: EMBER_PEN_HOT, speed: 2.0, up: 2.0, life: 0.8, radius: 0.4 });
    }
  }

  function updatePenitentAttack(e, dt, elapsed) {
    const a = e.attack;
    const m = PEN_MOVES[a.move];
    const v = e.view;
    a.t += dt;
    const t = a.t;
    v.state = 'attack'; v.move = a.move; v.moveT = t; v.moveDur = m.dur;
    v.charge = t < m.hitAt ? clamp(t / m.hitAt, 0, 1) : clamp(1 - (t - m.hitAt) / 0.32, 0, 1);
    const gy = decalY(e);

    // Track the player briefly at the start of the windup.
    if (t < m.trackUntil && canSensePlayer()) {
      e.yaw = turnToward(e.yaw, Math.atan2(pl.pos.x - e.x, pl.pos.z - e.z), 5.2 * dt);
    }
    // Step into the swing.
    const p = smoothstep(m.stepStart, m.hitAt, t);
    const dp = p - a.stepP;
    a.stepP = p;
    if (dp > 0) {
      const fxw = Math.sin(e.yaw), fzw = Math.cos(e.yaw);
      moveBy(e, fxw * m.step * dp, fzw * m.step * dp);
    }
    // Telegraph arc follows the body until the hit lands.
    if (e.tele && e.tele.active && t < m.hitAt) {
      e.tele.mesh.position.set(e.x, gy, e.z);
      e.tele.mesh.rotation.y = e.yaw;
    }
    // Slash trail + swoosh
    if (!a.trailDone && t >= m.trailAt) {
      a.trailDone = true;
      fx.trail.play({
        key: `pen-${a.move}`, geo: m.trailGeo, x: e.x, y: e.y, z: e.z, yaw: e.yaw,
        dir: m.trailDir, dur: m.trailDur, color: a.move === 'chop' ? [3.0, 1.5, 0.55] : [2.7, 1.25, 0.42],
        follow: e,
      });
    }
    // Hit frame
    if (!a.hitDone && t >= m.hitAt) {
      a.hitDone = true;
      const fxw = Math.sin(e.yaw), fzw = Math.cos(e.yaw);
      if (a.move === 'chop') {
        const ix = e.x + fxw * 2.55, iz = e.z + fzw * 2.55;
        const fy = e.zone === 'court' ? Math.max(e.y, 0.02) : e.y;
        fx.groundDust(ix, fy, iz, 0.9, 9);
        fx.emberBurst(ix, fy + 0.15, iz, 12, { color: EMBER_PEN_HOT, speed: 2.2, up: 2.4, life: 0.85, radius: 0.35 });
        fx.shockwave({ x: ix, y: fy, z: iz, radius: 1.5, color: [2.0, 0.9, 0.35], dur: 0.42, alpha: 0.55 });
      } else if (a.move === 'cleave') {
        const ix = e.x + fxw * 2.0, iz = e.z + fzw * 2.0;
        fx.emberBurst(ix, e.y + 1.1, iz, 7, { color: EMBER_PEN, speed: 1.6, up: 1.0, life: 0.6, radius: 0.5 });
      }
      if (coneHit(e, m.range, m.halfAngle)) {
        damagePlayer(e, m.damage, m.heavy);
      }
    }
    // Cleave chains into a fast backhand if the player is still close.
    if (a.move === 'cleave' && a.chain && !a.chained && t >= m.chainAt && t < m.dur) {
      a.chained = true;
      if (canSensePlayer() && Math.hypot(pl.pos.x - e.x, pl.pos.z - e.z) <= 3.35 && Math.abs(pl.pos.y - e.y) < 2.6) {
        startPenitentAttack(e, 'backhand');
        return;
      }
    }
    if (t >= m.dur) endPenitentAttack(e);
  }

  function updatePenitent(e, dt, elapsed) {
    const v = e.view;
    e.flash = Math.max(0, e.flash * Math.exp(-dt * 6.5) - dt * 0.5);
    if (e.flash < 0.01) e.flash = 0;
    e.flinch = Math.max(0, e.flinch - dt * 3.6);
    e.poise = Math.max(0, e.poise - dt * 13);

    const dx = pl.pos.x - e.x, dz = pl.pos.z - e.z;
    const dist = Math.hypot(dx, dz);
    const toYaw = Math.atan2(dx, dz);
    const canSense = canSensePlayer();

    switch (e.state) {
      case 'dormant': {
        v.state = 'dormant'; v.t = 0; v.moveSpeed = 0; v.charge = 0;
        if (canSense && dist <= PENITENT.wakeRadius && Math.abs(pl.pos.y - e.y) < 3.2) wakePenitent(e);
        break;
      }
      case 'waking': {
        e.timer += dt;
        v.state = 'waking'; v.t = e.timer; v.moveSpeed = 0; v.charge = 0;
        if (!e.wakeFired && e.timer >= 0.52) {
          e.wakeFired = true;
          fx.emberBurst(e.x, e.y + 1.0, e.z, 24, { color: EMBER_PEN_HOT, speed: 2.1, up: 2.2, life: 1.25, radius: 0.55 });
          fx.ashBurst(e.x, e.y + 0.5, e.z, 8, { radius: 0.5, alpha: 0.42 });
          fx.shockwave({ x: e.x, y: e.zone === 'court' ? 0.03 : e.y, z: e.z, radius: 1.8, color: [1.9, 0.85, 0.32], dur: 0.5, alpha: 0.55 });
        }
        if (e.timer >= PENITENT.wakeDuration) {
          e.state = 'combat'; e.timer = 0;
          e.attackCooldown = Math.max(e.attackCooldown, 0.42);
          v.state = 'combat'; v.t = 0;
        }
        break;
      }
      case 'combat': {
        e.timer += dt;
        e.attackCooldown = Math.max(0, e.attackCooldown - dt);
        v.state = 'combat'; v.t = e.timer; v.charge = 0; v.moveT = 0;
        if (!canSense) {
          e.moveSpeed = dampTo(e.moveSpeed, 0, 9, dt);
          v.moveSpeed = e.moveSpeed;
          break;
        }
        e.yaw = turnToward(e.yaw, toYaw, PENITENT.turnRate * dt);
        const dirx = dist > 0.001 ? dx / dist : 0, dirz = dist > 0.001 ? dz / dist : 1;
        let mx = 0, mz = 0, targetSpeed = 0;
        if (dist > 2.8) {
          mx = dirx; mz = dirz; targetSpeed = PENITENT.chaseSpeed;
        } else if (dist < 1.65) {
          mx = -dirx; mz = -dirz; targetSpeed = 1.25;
        } else {
          e.strafeTimer -= dt;
          if (e.strafeTimer <= 0) {
            e.strafeTimer = 1.5 + Math.random() * 1.7;
            if (Math.random() < 0.4) e.strafeDir *= -1;
          }
          mx = -dirz * e.strafeDir; mz = dirx * e.strafeDir; targetSpeed = 0.85;
        }
        const moved = moveBy(e, mx * targetSpeed * dt, mz * targetSpeed * dt);
        const realSpeed = moved / Math.max(dt, 0.0001);
        e.moveSpeed = dampTo(e.moveSpeed, realSpeed, 8, dt);
        e.walkPhase += dt * (1.4 + e.moveSpeed * 2.9);
        v.walkPhase = e.walkPhase;
        v.moveSpeed = e.moveSpeed;
        // footfalls
        const sp = Math.floor(e.walkPhase / Math.PI);
        if (sp !== e.stepPhase) {
          e.stepPhase = sp;
          if (e.moveSpeed > 0.8) footfall(e);
        }
        // choose an attack
        if (e.attackCooldown <= 0 && state.attackGap <= 0 && dist <= 3.15 && Math.abs(pl.pos.y - e.y) < 2.6) {
          let move;
          if (dist > 2.55) move = Math.random() < 0.55 ? 'chop' : 'cleave';
          else move = Math.random() < 0.62 ? 'cleave' : 'chop';
          if (move === e.lastMove) move = move === 'cleave' ? 'chop' : 'cleave';
          startPenitentAttack(e, move);
        }
        break;
      }
      case 'attack': {
        updatePenitentAttack(e, dt, elapsed);
        break;
      }
      case 'stagger': {
        e.timer += dt;
        v.state = 'stagger'; v.t = e.timer; v.moveSpeed = 0; v.charge = 0;
        if (e.timer >= PENITENT.staggerDuration) {
          e.state = 'combat'; e.timer = 0;
          e.attackCooldown = Math.max(e.attackCooldown, 0.36);
          v.state = 'combat';
        }
        break;
      }
      case 'dying': {
        e.timer += dt;
        v.state = 'dying'; v.t = e.timer; v.moveSpeed = 0; v.charge = 0;
        e.dissolve = clamp((e.timer - 0.12) / 1.72, 0, 1);
        updatePenitentDying(e, dt);
        if (e.timer >= PENITENT.deathDuration) {
          e.state = 'dead'; v.state = 'dead';
          e.rig.root.visible = false;
          e.dissolve = 1;
        }
        break;
      }
      default:
        v.state = 'dead';
        break;
    }
    v.flinch = e.flinch;

    // ambient embers
    if (e.state !== 'dead') {
      let rate = 1.4, color = [1.7, 0.72, 0.26], span = 1.2;
      if (e.state === 'waking') { rate = 16; color = EMBER_PEN_HOT; span = 1.4; }
      else if (e.state === 'combat') { rate = 3.0; color = EMBER_PEN; span = 1.5; }
      else if (e.state === 'attack') { rate = 6 + (v.charge || 0) * 20; color = EMBER_PEN_HOT; span = 1.8; }
      else if (e.state === 'stagger') { rate = 8; color = EMBER_PEN_HOT; span = 1.3; }
      emitAmbient(e, dt, rate, 0.42, 0.35, span, color);
    }
    e.y = dampTo(e.y, groundY(e), 12, dt);
  }

  function footfall(e) {
    if (e.zone === 'nave') {
      fx.groundDust(e.x, e.y, e.z, 0.34, 3, [0.4, 0.38, 0.34]);
    } else {
      fx.ashBurst(e.x, 0.05, e.z, 4, { speed: 0.55, up: 0.95, life: 0.6, size: 0.07, sizeEnd: 0.15, radius: 0.2, alpha: 0.42, color: [0.55, 0.68, 0.74], gravity: 2.4 });
    }
  }

  function updatePenitentDying(e, dt) {
    e.emberAcc += dt * 44 * qMul;
    while (e.emberAcc >= 1) {
      e.emberAcc -= 1;
      const a = randDir();
      const rr = Math.sqrt(Math.random()) * 0.45;
      fx.emberOne(e.x + Math.cos(a) * rr, e.y + 0.2 + Math.random() * 1.7, e.z + Math.sin(a) * rr, {
        color: [3.2, 1.4, 0.45], up: 1.0 + Math.random() * 1.8, life: 1.2 + Math.random() * 1.1, size: 0.05 + Math.random() * 0.05, drift: 0.5, alpha: 0.95,
      });
    }
    e.ashAcc += dt * 13 * qMul;
    while (e.ashAcc >= 1) {
      e.ashAcc -= 1;
      fx.ashBurst(e.x + (Math.random() - 0.5) * 0.6, e.y + 0.3 + Math.random() * 1.4, e.z + (Math.random() - 0.5) * 0.6, 1, {
        speed: 0.3, up: 0.45, life: 1.6, size: 0.14, sizeEnd: 0.36, radius: 0.25, alpha: 0.5,
      });
    }
    if (!e.dieBurst1 && e.timer >= 0.18) {
      e.dieBurst1 = true;
      fx.emberBurst(e.x, e.y + 0.95, e.z, 36, { color: EMBER_PEN_HOT, speed: 2.2, up: 2.6, life: 1.35, radius: 0.55, size: 0.085 });
      fx.ashBurst(e.x, e.y + 0.8, e.z, 14, { radius: 0.7, alpha: 0.5 });
      fx.shockwave({ x: e.x, y: e.zone === 'court' ? 0.03 : e.y, z: e.z, radius: 1.6, color: [1.9, 0.82, 0.32], dur: 0.5, alpha: 0.5 });
    }
    if (!e.dieBurst2 && e.timer >= 0.78) {
      e.dieBurst2 = true;
      fx.emberBurst(e.x, e.y + 0.6, e.z, 22, { color: [3.4, 1.7, 0.6], speed: 1.7, up: 2.8, life: 1.5, radius: 0.45, size: 0.08 });
    }
  }

  // ── Boss logic ───────────────────────────────────────────────────────────
  function startBossIntro(e) {
    if (e.state !== 'dormant') return;
    e.state = 'intro';
    e.timer = 0;
    e.aggro = true;
    e.phase = 1;
    e.rage = 0;
    e.poise = 0;
    e.pendingPhase = false;
    e.introEvents = { plant: false, roar: false, pulse: false };
    e.view.state = 'intro'; e.view.t = 0; e.view.charge = 0; e.view.moveSpeed = 0;
    e.view.phase = 1; e.view.rage = 0;
    handlers.onBossIntro?.({ name: WARDEN.name, subtitle: WARDEN.subtitle });
    handlers.onBossHealth?.({ hp: e.hp, maxHp: e.maxHp, visible: true });
  }

  function startPhaseShift(e) {
    cancelAttack(e);
    e.pendingPhase = false;
    e.state = 'phaseShift';
    e.timer = 0;
    e.rage = 0;
    e.poise = 0;
    e.shiftEvents = { burst: false, burst2: false, pulse: false };
    e.view.state = 'phaseShift'; e.view.t = 0; e.view.charge = 0; e.view.moveSpeed = 0; e.view.rage = 0;
  }

  function staggerBoss(e) {
    cancelAttack(e);
    e.state = 'stagger';
    e.timer = 0;
    e.poise = 0;
    e.attackCooldown = 0.6;
    e.view.state = 'stagger'; e.view.t = 0; e.view.charge = 0;
    fx.emberBurst(e.x, e.y + 2.0, e.z, 20, { color: EMBER_BOSS, speed: 2.6, up: 2.2, life: 1.0, radius: 0.8, size: 0.1 });
    fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 2.4, color: COL_GOLD, dur: 0.45, alpha: 0.6 });
  }

  function canStaggerBoss(e) {
    if (e.state === 'combat') return true;
    if (e.state === 'attack') {
      if (e.attack.move === 'lunge' && e.attack.t >= BOSS_MOVES.lunge.hitAt) return false;
      return true;
    }
    return false;
  }

  function startBossAttack(e, move, opts = {}) {
    const m = BOSS_MOVES[move];
    const rate = e.phase === 2 ? WARDEN.phase2AttackRate : 1.0;
    const toYaw = Math.atan2(pl.pos.x - e.x, pl.pos.z - e.z);
    e.yaw = toYaw;
    e.state = 'attack';
    e.attack = {
      move, semantic: m.semantic, t: 0, rate, hitDone: false, trailDone: false,
      chained: false, chain: !!opts.chain, second: !!opts.second,
      stepP: 0, ix: 0, iz: 0, dirX: 0, dirZ: 0, teles: null,
    };
    e.attackCooldown = 0;
    const v = e.view;
    v.state = 'attack'; v.move = move; v.moveT = 0; v.moveDur = m.dur; v.charge = 0;
    const gy = decalY(e);
    const p2 = e.phase === 2;
    const teal = p2 && (move === 'wave' || move === 'lunge');
    const color = teal ? COL_TEAL : (move === 'wave' ? COL_TEAL : COL_GOLD);
    const fxw = Math.sin(e.yaw), fzw = Math.cos(e.yaw);
    const a = e.attack;

    switch (move) {
      case 'slam':
      case 'slamFast': {
        const idist = m.impactDist + m.step;
        let ix = e.x + fxw * idist, iz = e.z + fzw * idist;
        [ix, iz] = clampArenaPoint(ix, iz);
        a.ix = ix; a.iz = iz; a.dirX = fxw; a.dirZ = fzw;
        e.tele = fx.telegraph.show({ kind: 'ring', x: ix, z: iz, y: gy, radius: m.radius, dur: m.hitAt / rate, color: teal ? COL_TEAL : COL_GOLD });
        break;
      }
      case 'sweep':
      case 'sweepBack': {
        e.tele = fx.telegraph.show({ kind: 'arc', x: e.x, z: e.z, y: gy, yaw: e.yaw, radius: m.range + 0.2, halfAngle: m.halfAngle, dur: m.hitAt / rate, color: teal ? COL_TEAL : COL_GOLD });
        break;
      }
      case 'lunge': {
        const dist = Math.hypot(pl.pos.x - e.x, pl.pos.z - e.z);
        const dashDist = clamp(dist + 1.5, 2.8, 7.8);
        a.dashDist = dashDist;
        a.dashSpeed = dashDist / (m.dashEnd - m.hitAt);
        a.dashed = 0;
        e.tele = fx.telegraph.show({ kind: 'lane', x: e.x, z: e.z, y: gy, yaw: e.yaw, width: 2.7, length: dashDist + 1.6, dur: m.hitAt / rate, color });
        break;
      }
      case 'wave': {
        a.waveYaw = [e.yaw - 0.34, e.yaw, e.yaw + 0.34];
        a.teles = a.waveYaw.map((y) => fx.telegraph.show({ kind: 'lane', x: e.x, z: e.z, y: gy, yaw: y, width: 2.2, length: 12.2, dur: m.hitAt / rate, color: COL_TEAL }));
        e.tele = a.teles[1];
        break;
      }
      default:
        break;
    }
  }

  function endBossAttack(e) {
    const a = e.attack;
    if (!a) return;
    e.lastMove = a.semantic;
    cancelAttack(e);
    e.state = 'combat';
    e.timer = 0;
    const p2 = e.phase === 2;
    e.attackCooldown = (p2 ? 0.52 + Math.random() * 0.45 : 1.05 + Math.random() * 0.7) + (a.move === 'sweepBack' ? 0.22 : 0);
    e.view.state = 'combat';
    e.view.moveT = 0;
    e.view.charge = 0;
  }

  function moveBossAttack(e, dt, elapsed) {
    const a = e.attack;
    const m = BOSS_MOVES[a.move];
    const v = e.view;
    const prevT = a.t;
    a.t += dt * a.rate;
    const t = a.t;
    v.state = 'attack'; v.move = a.move; v.moveT = t; v.moveDur = m.dur;
    v.charge = t < m.hitAt ? clamp(t / m.hitAt, 0, 1) : clamp(1 - (t - m.hitAt) / 0.45, 0, 1);
    const p2 = e.phase === 2;
    const fwX = Math.sin(e.yaw), fwZ = Math.cos(e.yaw);
    const baseColor = p2 && (a.move === 'wave' || a.move === 'lunge') ? COL_TEAL : COL_GOLD;

    switch (a.move) {
      case 'slam':
      case 'slamFast': {
        // step into the blow
        const p = smoothstep(m.stepStart, m.hitAt, t);
        const dp = p - a.stepP;
        a.stepP = p;
        if (dp > 0) moveBy(e, fwX * m.step * dp, fwZ * m.step * dp);
        if (!a.trailDone && t >= m.trailAt) {
          a.trailDone = true;
          fx.trail.play({ key: `boss-${a.move}`, geo: m.trailGeo, x: e.x, y: e.y, z: e.z, yaw: e.yaw, dir: 1, dur: m.trailDur, color: baseColor, follow: e });
        }
        if (!a.hitDone && t >= m.hitAt) {
          a.hitDone = true;
          const ix = a.ix, iz = a.iz;
          const col = p2 ? [1.5, 2.3, 2.0] : [2.6, 1.4, 0.55];
          fx.shockwave({ x: ix, y: e.y, z: iz, radius: m.radius + 0.7, color: col, dur: 0.58, alpha: 1.0 });
          fx.shockwave({ x: ix, y: e.y, z: iz, radius: m.radius * 0.62, color: [2.8, 2.1, 1.2], dur: 0.34, alpha: 0.8 });
          fx.groundDust(ix, e.y, iz, 2.6, 26);
          fx.emberBurst(ix, e.y + 0.25, iz, 32, { color: p2 ? EMBER_BOSS_TEAL : EMBER_BOSS, speed: 3.2, up: 3.4, life: 1.35, radius: 1.1, size: 0.12 });
          fx.emberBurst(ix, e.y + 0.15, iz, 16, { color: EMBER_BOSS, speed: 2.0, up: 2.2, life: 1.0, radius: 0.8, size: 0.09 });
          const pd = Math.hypot(pl.pos.x - ix, pl.pos.z - iz);
          if (pd <= m.radius + 0.15 && Math.abs(pl.pos.y - e.y) < 2.6) {
            damagePlayer(e, m.damage, true);
          }
        }
        if (a.chain && !a.chained && t >= 1.16 && e.alive && p2) {
          a.chained = true;
          startBossAttack(e, 'slamFast', { chain: false, second: true });
          return;
        }
        break;
      }
      case 'sweep':
      case 'sweepBack': {
        const p = smoothstep(m.stepStart, m.hitAt, t);
        const dp = p - a.stepP;
        a.stepP = p;
        if (dp > 0) moveBy(e, fwX * m.step * dp, fwZ * m.step * dp);
        if (e.tele && e.tele.active && t < m.hitAt) {
          e.tele.mesh.position.set(e.x, decalY(e), e.z);
          e.tele.mesh.rotation.y = e.yaw;
        }
        if (!a.trailDone && t >= m.trailAt) {
          a.trailDone = true;
          fx.trail.play({ key: `boss-${a.move}`, geo: m.trailGeo, x: e.x, y: e.y, z: e.z, yaw: e.yaw, dir: m.trailDir, dur: m.trailDur, color: p2 ? [2.3, 1.9, 1.2] : [2.9, 1.5, 0.55], follow: e });
        }
        if (!a.hitDone && t >= m.hitAt) {
          a.hitDone = true;
          const ix = e.x + fwX * 2.3, iz = e.z + fwZ * 2.3;
          fx.groundDust(ix, e.y, iz, 1.9, 16);
          fx.emberBurst(ix, e.y + 1.3, iz, 18, { color: p2 ? EMBER_BOSS_TEAL : EMBER_BOSS, speed: 2.8, up: 1.4, life: 0.9, radius: 1.0, size: 0.1 });
          fx.shockwave({ x: ix, y: e.y, z: iz, radius: 2.6, color: baseColor, dur: 0.4, alpha: 0.5 });
          if (coneHit(e, m.range + 0.25, m.halfAngle + 0.08)) {
            damagePlayer(e, m.damage, true);
          }
        }
        if (a.move === 'sweep' && p2 && !a.chained && t >= 1.16 && e.alive) {
          a.chained = true;
          startBossAttack(e, 'sweepBack', {});
          return;
        }
        break;
      }
      case 'lunge': {
        const dashStart = Math.max(prevT, m.hitAt);
        const dashEnd = Math.min(t, m.dashEnd);
        if (t >= m.hitAt && prevT < m.hitAt) {
          fx.emberBurst(e.x + fwX * 0.7, e.y + 0.4, e.z + fwZ * 0.7, 20, { color: baseColor, speed: 2.4, up: 1.4, life: 0.8, radius: 0.8, size: 0.1 });
          fx.groundDust(e.x, e.y, e.z, 1.6, 14);
          fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 2.2, color: baseColor, dur: 0.4, alpha: 0.6 });
        }
        if (dashEnd > dashStart) {
          const dtMove = dashEnd - dashStart;
          const want = a.dashSpeed * dtMove;
          const ox = e.x, oz = e.z;
          moveBy(e, fwX * want, fwZ * want);
          const moved = Math.hypot(e.x - ox, e.z - oz);
          a.dashed += moved;
          if (moved < want * 0.42 && a.dashed > 0.7) {
            // slammed into a column / wall: stop the dash
            a.t = Math.max(a.t, m.dashEnd);
          }
          if (!a.trailDone && t >= m.trailAt) {
            a.trailDone = true;
            fx.trail.play({ key: 'boss-lunge', geo: m.trailGeo, x: e.x, y: e.y, z: e.z, yaw: e.yaw, dir: 1, dur: m.trailDur, color: p2 ? [2.2, 2.4, 1.9] : [3.0, 1.6, 0.55], follow: e });
          }
          if (!a.hitDone) {
            const pd = Math.hypot(pl.pos.x - e.x, pl.pos.z - e.z);
            if (pd <= 1.66 && Math.abs(pl.pos.y - e.y) < 2.6) {
              if (damagePlayer(e, m.damage, true)) a.hitDone = true;
            }
          }
          // trailing sparks
          if (Math.random() < dt * 50 * qMul) {
            fx.emberOne(e.x + (Math.random() - 0.5) * 0.8, e.y + 0.4 + Math.random() * 1.8, e.z + (Math.random() - 0.5) * 0.8, { color: baseColor, up: 0.5, life: 0.7, size: 0.09, drift: 0.4 });
          }
        }
        break;
      }
      case 'wave': {
        if (!a.trailDone && t >= m.trailAt) {
          a.trailDone = true;
          fx.trail.play({ key: 'boss-wave', geo: m.trailGeo, x: e.x, y: e.y, z: e.z, yaw: e.yaw, dir: 1, dur: m.trailDur, color: [1.5, 2.4, 2.1], follow: e });
        }
        if (!a.hitDone && t >= m.hitAt) {
          a.hitDone = true;
          const ox = e.x + fwX * 1.7, oz = e.z + fwZ * 1.7;
          for (let i = 0; i < 3; i++) {
            const yaw = a.waveYaw[i];
            const off = (i - 1) * 0.55;
            const w = fx.spawnWave({
              x: ox + Math.cos(yaw) * off, y: e.y, z: oz - Math.sin(yaw) * off, yaw,
              speed: 8.8, maxDist: 12.5, damage: 22, heavy: false, radius: 1.45,
              color: [2.9, 1.9, 0.62], color2: [0.55, 2.4, 2.1],
            });
            w.owner = e;
          }
          fx.shockwave({ x: ox, y: e.y, z: oz, radius: 3.4, color: COL_TEAL, dur: 0.6, alpha: 0.95 });
          fx.shockwave({ x: ox, y: e.y, z: oz, radius: 5.6, color: [2.6, 1.8, 0.7], dur: 0.8, alpha: 0.6 });
          fx.emberBurst(ox, e.y + 1.3, oz, 40, { color: EMBER_BOSS_TEAL, speed: 3.4, up: 2.6, life: 1.25, radius: 0.9, size: 0.11 });
          fx.emberBurst(ox, e.y + 0.9, oz, 18, { color: EMBER_BOSS, speed: 2.2, up: 2.0, life: 1.0, radius: 0.7, size: 0.09 });
          fx.groundDust(ox, e.y, oz, 2.0, 18);
        }
        break;
      }
      default:
        break;
    }
    if (t >= m.dur) endBossAttack(e);
  }

  function chooseBossMove(e, dist) {
    const p2 = e.phase === 2;
    let opts;
    if (p2) {
      if (dist > 5.8) opts = [['wave', 0.5], ['lunge', 0.42], ['slam', 0.08]];
      else if (dist > 3.7) opts = [['wave', 0.32], ['lunge', 0.3], ['slam', 0.18], ['doubleSlam', 0.2]];
      else opts = [['doubleSlam', 0.3], ['sweep', 0.3], ['slam', 0.22], ['wave', 0.18]];
    } else if (dist > 5.8) {
      opts = [['lunge', 0.72], ['slam', 0.28]];
    } else if (dist > 3.7) {
      opts = [['lunge', 0.48], ['slam', 0.3], ['sweep', 0.22]];
    } else {
      opts = [['slam', 0.45], ['sweep', 0.42], ['lunge', 0.13]];
    }
    const ready = opts.filter(([m]) => (e.moveCd[m] || 0) <= 0);
    let pool = ready.length ? ready : opts;
    const noRepeat = pool.filter(([m]) => m !== e.lastMove);
    if (noRepeat.length) pool = noRepeat;
    let total = 0;
    for (const [, w] of pool) total += w;
    let r = Math.random() * total;
    for (const [m, w] of pool) {
      r -= w;
      if (r <= 0) return m;
    }
    return pool[0][0];
  }

  function launchBossMove(e, choice) {
    switch (choice) {
      case 'doubleSlam':
        e.moveCd.doubleSlam = 4.2;
        startBossAttack(e, 'slamFast', { chain: true });
        break;
      case 'wave':
        e.moveCd.wave = 3.1;
        startBossAttack(e, 'wave', {});
        break;
      case 'lunge':
        e.moveCd.lunge = e.phase === 2 ? 2.1 : 2.7;
        startBossAttack(e, 'lunge', {});
        break;
      case 'sweep':
        startBossAttack(e, 'sweep', {});
        break;
      case 'slam':
      default:
        startBossAttack(e, 'slam', {});
        break;
    }
  }

  function updateBoss(e, dt, elapsed) {
    const v = e.view;
    e.flash = Math.max(0, e.flash * Math.exp(-dt * 6.5) - dt * 0.5);
    if (e.flash < 0.01) e.flash = 0;
    e.flinch = Math.max(0, e.flinch - dt * 3.2);
    e.poise = Math.max(0, e.poise - dt * 9);
    e.moveCd.lunge = Math.max(0, e.moveCd.lunge - dt);
    e.moveCd.wave = Math.max(0, e.moveCd.wave - dt);
    e.moveCd.doubleSlam = Math.max(0, e.moveCd.doubleSlam - dt);

    // external HP manipulation (e.g. debug killBoss sets boss.hp = 0)
    if (e.alive && e.hp <= 0) killEnemy(e, 0, 1);
    if (e.alive && e.phase === 1 && e.hp > 0 && e.hp <= e.maxHp * WARDEN.phase2At) e.pendingPhase = true;

    const dx = pl.pos.x - e.x, dz = pl.pos.z - e.z;
    const dist = Math.hypot(dx, dz);
    const toYaw = Math.atan2(dx, dz);
    const canSense = canSensePlayer();
    const p2 = e.phase === 2;

    switch (e.state) {
      case 'dormant': {
        v.state = 'dormant'; v.t = 0; v.charge = 0; v.moveSpeed = 0; v.rage = 0; v.phase = 1;
        if (canSense && pl.pos.z < -23 && (pl.pos.z < WARDEN.triggerZ || dist < WARDEN.triggerDist)) startBossIntro(e);
        break;
      }
      case 'intro': {
        e.timer += dt;
        v.state = 'intro'; v.t = e.timer; v.charge = 0; v.moveSpeed = 0; v.rage = 0; v.phase = 1;
        e.rage = 0;
        if (!e.introEvents.plant && e.timer >= 1.72) {
          e.introEvents.plant = true;
          fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 3.0, color: COL_GOLD, dur: 0.6, alpha: 0.85 });
          fx.groundDust(e.x, e.y, e.z, 2.0, 18);
          fx.emberBurst(e.x, e.y + 0.4, e.z, 18, { color: EMBER_BOSS, speed: 2.4, up: 2.0, life: 1.1, radius: 0.9, size: 0.1 });
        }
        if (!e.introEvents.roar && e.timer >= 2.26) {
          e.introEvents.roar = true;
          fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 6.0, color: [2.7, 1.7, 0.75], dur: 0.85, alpha: 1.0 });
          fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 4.2, color: COL_TEAL_SOFT, dur: 0.7, alpha: 0.7 });
          fx.emberBurst(e.x, e.y + 2.0, e.z, 64, { color: [3.3, 2.0, 0.8], speed: 3.6, up: 3.2, life: 1.7, radius: 1.3, size: 0.12 });
          fx.emberBurst(e.x, e.y + 1.2, e.z, 26, { color: EMBER_BOSS_TEAL, speed: 2.8, up: 2.6, life: 1.5, radius: 1.0, size: 0.1 });
          fx.ashBurst(e.x, e.y + 0.8, e.z, 18, { radius: 1.6, alpha: 0.45 });
          fx.groundDust(e.x, e.y, e.z, 3.0, 22);
        }
        if (!e.introEvents.pulse && e.timer >= 2.64) {
          e.introEvents.pulse = true;
          fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 4.6, color: [2.4, 1.9, 1.1], dur: 0.7, alpha: 0.65 });
          fx.emberBurst(e.x, e.y + 1.6, e.z, 22, { color: EMBER_BOSS_TEAL, speed: 2.4, up: 3.0, life: 1.5, radius: 1.2, size: 0.1 });
        }
        if (e.timer >= WARDEN.introDuration) {
          e.state = 'combat'; e.timer = 0;
          e.attackCooldown = 0.55;
          e.lastMove = null;
          e.poise = 0;
          v.state = 'combat'; v.t = 0;
        }
        break;
      }
      case 'phaseShift': {
        e.timer += dt;
        v.state = 'phaseShift'; v.t = e.timer; v.charge = 0; v.moveSpeed = 0;
        e.rage = smoothstep(0.32, 1.5, e.timer);
        v.rage = e.rage;
        if (!e.shiftEvents.burst && e.timer >= 0.92) {
          e.shiftEvents.burst = true;
          fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 6.2, color: [1.2, 2.5, 2.2], dur: 0.9, alpha: 1.0 });
          fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 4.4, color: [2.8, 1.9, 0.8], dur: 0.7, alpha: 0.8 });
          fx.emberBurst(e.x, e.y + 1.8, e.z, 62, { color: EMBER_BOSS_TEAL, speed: 3.8, up: 3.2, life: 1.7, radius: 1.3, size: 0.12 });
          fx.emberBurst(e.x, e.y + 1.2, e.z, 26, { color: EMBER_BOSS, speed: 2.6, up: 2.6, life: 1.4, radius: 1.0, size: 0.1 });
          fx.ashBurst(e.x, e.y + 0.8, e.z, 20, { radius: 1.8, alpha: 0.45 });
          fx.groundDust(e.x, e.y, e.z, 3.2, 24);
        }
        if (!e.shiftEvents.burst2 && e.timer >= 1.44) {
          e.shiftEvents.burst2 = true;
          fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 4.0, color: COL_TEAL, dur: 0.65, alpha: 0.7 });
          fx.emberBurst(e.x, e.y + 1.4, e.z, 26, { color: EMBER_BOSS_TEAL, speed: 2.6, up: 3.2, life: 1.5, radius: 1.2, size: 0.1 });
        }
        if (e.timer >= WARDEN.phaseShiftDuration) {
          e.phase = 2;
          e.rage = 1;
          e.state = 'combat'; e.timer = 0;
          e.attackCooldown = 0.48;
          e.lastMove = null;
          e.poise = 0;
          v.state = 'combat'; v.t = 0; v.phase = 2; v.rage = 1;
        }
        break;
      }
      case 'stagger': {
        e.timer += dt;
        v.state = 'stagger'; v.t = e.timer; v.charge = 0; v.moveSpeed = 0; v.phase = e.phase; v.rage = e.rage;
        if (e.timer >= WARDEN.staggerDuration) {
          e.state = 'combat'; e.timer = 0;
          e.attackCooldown = Math.max(e.attackCooldown, 0.55);
          v.state = 'combat';
        }
        break;
      }
      case 'attack': {
        moveBossAttack(e, dt, elapsed);
        break;
      }
      case 'combat': {
        e.timer += dt;
        e.attackCooldown = Math.max(0, e.attackCooldown - dt);
        v.state = 'combat'; v.t = e.timer; v.charge = 0; v.moveT = 0; v.phase = e.phase; v.rage = e.rage;
        if (e.pendingPhase && e.phase === 1) { startPhaseShift(e); break; }
        if (!canSense) {
          e.moveSpeed = dampTo(e.moveSpeed, 0, 8, dt);
          v.moveSpeed = e.moveSpeed;
          break;
        }
        const turnRate = p2 ? WARDEN.phase2TurnRate : WARDEN.turnRate;
        e.yaw = turnToward(e.yaw, toYaw, turnRate * dt);
        const dirx = dist > 0.001 ? dx / dist : 0, dirz = dist > 0.001 ? dz / dist : 1;
        let mx = 0, mz = 0, targetSpeed = 0;
        if (dist > 3.75) {
          mx = dirx; mz = dirz; targetSpeed = p2 ? WARDEN.phase2ChaseSpeed : WARDEN.chaseSpeed;
        } else if (dist < 2.05) {
          mx = -dirx; mz = -dirz; targetSpeed = 1.05;
        } else {
          e.strafeTimer -= dt;
          if (e.strafeTimer <= 0) { e.strafeTimer = 2.0 + Math.random() * 1.8; if (Math.random() < 0.45) e.strafeDir *= -1; }
          mx = -dirz * e.strafeDir; mz = dirx * e.strafeDir; targetSpeed = 0.72;
        }
        const moved = moveBy(e, mx * targetSpeed * dt, mz * targetSpeed * dt);
        const realSpeed = moved / Math.max(dt, 0.0001);
        e.moveSpeed = dampTo(e.moveSpeed, realSpeed, 7, dt);
        e.walkPhase += dt * (1.0 + e.moveSpeed * 2.65);
        v.walkPhase = e.walkPhase;
        v.moveSpeed = e.moveSpeed;
        const sp = Math.floor(e.walkPhase / Math.PI);
        if (sp !== e.stepPhase) {
          e.stepPhase = sp;
          if (e.moveSpeed > 0.7) footfall(e);
        }
        if (e.attackCooldown <= 0 && dist <= 8.0 && Math.abs(pl.pos.y - e.y) < 2.6) {
          const choice = chooseBossMove(e, dist);
          if (choice) launchBossMove(e, choice);
        }
        break;
      }
      case 'dying': {
        e.timer += dt;
        v.state = 'dying'; v.t = e.timer; v.moveSpeed = 0; v.charge = 0; v.phase = 2; v.rage = 1;
        e.rage = 1;
        e.dissolve = clamp((e.timer - 0.35) / 2.55, 0, 1);
        updateBossDying(e, dt);
        if (e.timer >= WARDEN.deathDuration) {
          e.state = 'dead'; v.state = 'dead';
          e.rig.root.visible = false;
          e.dissolve = 1;
        }
        break;
      }
      default:
        v.state = 'dead';
        break;
    }
    v.flinch = e.flinch;

    // ambient embers
    if (e.state !== 'dead') {
      let rate = 1.6, color = [1.8, 0.9, 0.35], span = 2.6;
      if (e.state === 'intro') { rate = 12 + (e.timer > 1.9 && e.timer < 3.0 ? 34 : 0); color = EMBER_BOSS; span = 2.8; }
      else if (e.state === 'combat') { rate = p2 ? 9 : 4.5; color = p2 ? EMBER_BOSS_TEAL : EMBER_BOSS; span = 2.6; }
      else if (e.state === 'attack') { rate = 10 + (v.charge || 0) * 26; color = p2 ? EMBER_BOSS_TEAL : EMBER_BOSS; span = 2.9; }
      else if (e.state === 'phaseShift') { rate = 44; color = EMBER_BOSS_TEAL; span = 2.6; }
      else if (e.state === 'stagger') { rate = 12; color = EMBER_BOSS; span = 2.2; }
      emitAmbient(e, dt, rate, 0.85, 0.3, span, color);
    }
  }

  function updateBossDying(e, dt) {
    e.emberAcc += dt * 88 * qMul;
    while (e.emberAcc >= 1) {
      e.emberAcc -= 1;
      const a = randDir();
      const rr = Math.sqrt(Math.random()) * 1.15;
      const teal = Math.random() < 0.55;
      fx.emberOne(e.x + Math.cos(a) * rr, e.y + 0.2 + Math.random() * 2.9, e.z + Math.sin(a) * rr, {
        color: teal ? [1.3, 2.6, 2.3] : [3.4, 2.1, 0.8],
        up: 1.0 + Math.random() * 2.4, life: 1.4 + Math.random() * 1.6, size: 0.06 + Math.random() * 0.07, drift: 0.7, alpha: 1,
      });
    }
    e.ashAcc += dt * 26 * qMul;
    while (e.ashAcc >= 1) {
      e.ashAcc -= 1;
      fx.ashBurst(e.x + (Math.random() - 0.5) * 1.6, e.y + 0.3 + Math.random() * 2.4, e.z + (Math.random() - 0.5) * 1.6, 1, {
        speed: 0.4, up: 0.6, life: 2.0, size: 0.2, sizeEnd: 0.55, radius: 0.35, alpha: 0.5,
      });
    }
    const de = e.deathEvents;
    if (!de.burst && e.timer >= 0.82) {
      de.burst = true;
      fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 5.6, color: [1.5, 2.4, 2.1], dur: 0.9, alpha: 1.0 });
      fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 3.8, color: [3.0, 2.0, 0.8], dur: 0.7, alpha: 0.9 });
      fx.emberBurst(e.x, e.y + 1.8, e.z, 80, { color: [3.5, 2.2, 0.85], speed: 4.6, up: 3.8, life: 2.2, radius: 1.5, size: 0.13 });
      fx.emberBurst(e.x, e.y + 1.4, e.z, 60, { color: EMBER_BOSS_TEAL, speed: 4.0, up: 3.4, life: 2.4, radius: 1.4, size: 0.12 });
      fx.ashBurst(e.x, e.y + 1.2, e.z, 34, { radius: 2.0, alpha: 0.5 });
      fx.groundDust(e.x, e.y, e.z, 3.2, 30);
    }
    if (!de.burst2 && e.timer >= 1.72) {
      de.burst2 = true;
      fx.shockwave({ x: e.x, y: e.y, z: e.z, radius: 3.8, color: [0.8, 2.1, 1.9], dur: 0.8, alpha: 0.75 });
      fx.emberBurst(e.x, e.y + 1.3, e.z, 54, { color: [2.5, 2.2, 1.3], speed: 3.2, up: 4.0, life: 2.4, radius: 1.3, size: 0.11 });
      fx.emberBurst(e.x, e.y + 1.0, e.z, 30, { color: EMBER_BOSS_TEAL, speed: 2.6, up: 3.4, life: 2.5, radius: 1.2, size: 0.1 });
    }
    if (!de.defeated && e.timer >= 0.9) {
      de.defeated = true;
      handlers.onBossDefeated?.();
    }
    if (!de.barHidden && e.timer >= 0.96) {
      de.barHidden = true;
      handlers.onBossHealth?.({ hp: 0, maxHp: e.maxHp, visible: false });
    }
  }

  // ── Death ────────────────────────────────────────────────────────────────
  function killEnemy(e, dirx, dirz) {
    if (!e.alive) return;
    e.alive = false;
    e.hp = 0;
    cancelAttack(e);
    e.aggro = true;
    e.poise = 0;
    e.state = 'dying';
    e.timer = 0;
    e.view.state = 'dying';
    e.view.t = 0;
    e.view.charge = 0;
    if (e.isBoss) {
      fx.clearWaves();
      e.rage = 1;
      e.deathEvents = { burst: false, burst2: false, defeated: false, barHidden: false };
      e.moveCd.lunge = e.moveCd.wave = e.moveCd.doubleSlam = 0;
    } else {
      e.dieBurst1 = false;
      e.dieBurst2 = false;
    }
    handlers.onEnemyDeath?.({ enemy: e, runes: e.runes });
  }

  // ── Ambient particles ────────────────────────────────────────────────────
  function emitAmbient(e, dt, rate, radius, y0, y1, color) {
    e.emberAcc += dt * rate * qMul;
    let guard = 0;
    while (e.emberAcc >= 1 && guard++ < 8) {
      e.emberAcc -= 1;
      const a = randDir();
      const rr = Math.sqrt(Math.random()) * radius;
      fx.emberOne(e.x + Math.cos(a) * rr, Math.max(e.y, e.zone === 'court' ? 0.0 : e.y) + y0 + Math.random() * (y1 - y0), e.z + Math.sin(a) * rr, {
        color, up: 0.55 + Math.random() * 1.1, life: 0.9 + Math.random() * 0.9, size: 0.045 + Math.random() * 0.04, drift: 0.35, alpha: 0.85,
      });
    }
  }

  // ── Per-frame player damage from spectral waves (any time) ───────────────
  function updateWaveHits() {
    if (!fx.waves.length) return;
    for (let i = 0; i < fx.waves.length; i++) {
      const w = fx.waves[i];
      if (w.dead || w.hit || w.owner !== boss || !boss.alive) continue;
      if (!canSensePlayer()) continue;
      const dx = pl.pos.x - w.x, dz = pl.pos.z - w.z;
      const fwX = Math.sin(w.yaw), fwZ = Math.cos(w.yaw);
      const along = dx * fwX + dz * fwZ;
      const lateral = dx * fwZ - dz * fwX;
      if (Math.abs(along) < 0.62 && Math.abs(lateral) < 1.58 && Math.abs(pl.pos.y - w.y) < 2.6) {
        if (pl.invulnerable) {
          w.hit = true; // dodged cleanly through the wave
        } else if (damagePlayer(boss, w.damage, w.heavy)) {
          w.hit = true;
          fx.emberBurst(pl.pos.x, pl.pos.y + 1.1, pl.pos.z, 16, { color: [1.9, 2.6, 2.1], speed: 2.6, up: 1.8, life: 0.8, radius: 0.5, size: 0.09 });
        } else {
          w.hit = true;
        }
      }
    }
  }

  // ── Enemy-vs-enemy soft separation (combat-only, never during attacks) ────
  function separateEnemies() {
    const n = enemies.length;
    for (let i = 0; i < n; i++) {
      const a = enemies[i];
      if (!a.alive || a.state !== 'combat') continue;
      for (let j = i + 1; j < n; j++) {
        const b = enemies[j];
        if (!b.alive || b.state !== 'combat') continue;
        const minD = a.radius + b.radius + 0.3 + (a.isBoss || b.isBoss ? 0.8 : 0);
        let dx = b.x - a.x, dz = b.z - a.z;
        let d = Math.hypot(dx, dz);
        if (d >= minD) continue;
        if (d < 0.001) { dx = 1; dz = 0; d = 1; }
        const push = (minD - d) * 0.5;
        const ux = dx / d, uz = dz / d;
        if (!a.isBoss) {
          const [ax, az] = resolvePosition(a, a.x - ux * push, a.z - uz * push, a.radius);
          a.x = ax; a.z = az;
        }
        if (!b.isBoss) {
          const [bx, bz] = resolvePosition(b, b.x + ux * push, b.z + uz * push, b.radius);
          b.x = bx; b.z = bz;
        } else {
          // penitent yields to the boss
          const [ax, az] = resolvePosition(a, a.x - ux * push * 2, a.z - uz * push * 2, a.radius);
          a.x = ax; a.z = az;
        }
      }
    }
  }

  // ── playerAttackHit ──────────────────────────────────────────────────────
  function playerAttackHit({ origin, forward, index } = {}) {
    const idx = clamp(Math.round(index ?? 0), 0, 2);
    const base = PLAYER_ATTACK.damage[idx];
    const heavy = idx === 2;
    const ox = origin?.x ?? pl.pos.x;
    const oz = origin?.z ?? pl.pos.z;
    const oy = origin?.y ?? pl.pos.y;
    let fxw = forward?.x ?? Math.sin(pl.yaw ?? 0);
    let fzw = forward?.z ?? Math.cos(pl.yaw ?? 0);
    const fl = Math.hypot(fxw, fzw);
    if (fl < 1e-4) { fxw = 0; fzw = 1; } else { fxw /= fl; fzw /= fl; }
    const hits = [];

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.state === 'dying' || e.state === 'dead') continue;
      if (Math.abs(e.y - oy) > 2.9) continue;
      const dx = e.x - ox, dz = e.z - oz;
      const dist = Math.hypot(dx, dz);
      const range = (e.isBoss ? PLAYER_ATTACK.bossRange : PLAYER_ATTACK.range) + e.radius;
      if (dist > range) continue;
      const dirx = dist > 0.001 ? dx / dist : fxw;
      const dirz = dist > 0.001 ? dz / dist : fzw;
      if (dist > e.radius + 0.9) {
        const cos = dirx * fxw + dirz * fzw;
        if (Math.acos(clamp(cos, -1, 1)) > PLAYER_ATTACK.halfAngle) continue;
      }
      // at most once per swing
      if (e.lastHitIndex === idx && (state.elapsed - e.lastHitTime) < PLAYER_ATTACK.dedupeWindow) continue;
      e.lastHitIndex = idx;
      e.lastHitTime = state.elapsed;

      const damage = Math.round(base * (e.isBoss ? PLAYER_ATTACK.bossMul : 1));
      const hx = e.x - dirx * e.radius * 0.55;
      const hz = e.z - dirz * e.radius * 0.55;
      const hy = e.y + (e.isBoss ? 2.05 : 1.25);

      // wake on hit
      if (e.state === 'dormant') {
        if (e.isBoss) startBossIntro(e);
        else wakePenitent(e);
      }
      e.hp = Math.max(0, e.hp - damage);
      e.flash = 1;
      e.flinch = 1;
      const killed = e.hp <= 0;

      // feedback FX
      fx.hitSparks(hx, hy, hz, dirx, dirz, {
        heavy,
        color: e.isBoss ? [3.9, 2.9, 1.6] : [3.7, 2.4, 1.05],
        count: heavy ? 18 : 12,
        speed: heavy ? 6.4 : 5.2,
      });
      fx.shockwave({ x: hx, y: e.y, z: hz, radius: heavy ? 1.35 : 0.8, color: [2.4, 1.8, 1.0], dur: 0.24, alpha: heavy ? 0.6 : 0.38 });

      handlers.onEnemyHit?.({ enemy: e, damage, heavy, x: hx, y: hy, z: hz });

      if (killed) {
        killEnemy(e, dirx, dirz);
      } else {
        // knockback + poise / stagger
        if (!e.isBoss) {
          const [rx, rz] = resolvePosition(e, e.x + dirx * 0.12, e.z + dirz * 0.12, e.radius);
          e.x = rx; e.z = rz;
          handlePenitentHit(e, idx, heavy);
        } else {
          const [rx, rz] = resolvePosition(e, e.x + dirx * 0.04, e.z + dirz * 0.04, e.radius);
          e.x = rx; e.z = rz;
          e.poise += heavy ? 60 : (idx === 1 ? 26 : 22);
          if (e.phase === 1 && e.hp <= e.maxHp * WARDEN.phase2At) e.pendingPhase = true;
          if (e.poise >= WARDEN.poise) {
            if (canStaggerBoss(e)) staggerBoss(e);
            else e.poise = WARDEN.poise - 1;
          }
          handlers.onBossHealth?.({ hp: e.hp, maxHp: e.maxHp, visible: true });
        }
      }
      hits.push({ enemy: e, damage, killed, x: hx, y: hy, z: hz });
    }
    return { hits };
  }

  function handlePenitentHit(e, idx, heavy) {
    if (e.state === 'waking' || e.state === 'dormant' || e.state === 'dying') return;
    e.poise += heavy ? 60 : (idx === 1 ? 26 : 22);
    const interrupt = heavy || e.poise >= PENITENT.poise;
    if (interrupt) {
      if (e.state === 'stagger') { e.timer = Math.min(e.timer, 0.1); return; }
      staggerPenitent(e);
    }
  }

  // ── Main update ──────────────────────────────────────────────────────────
  function update(dt, elapsed) {
    dt = Math.min(dt, 0.05);
    if (!(dt > 0)) return;
    state.elapsed = elapsed;
    state.damageSentThisFrame = false;
    state.attackGap = Math.max(0, state.attackGap - dt);

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.isBoss) updateBoss(e, dt, elapsed);
      else updatePenitent(e, dt, elapsed);
    }
    separateEnemies();
    updateWaveHits();

    // Push transforms, uniforms and animation.
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.state === 'dead') continue;
      const rig = e.rig;
      rig.root.position.set(e.x, e.y, e.z);
      rig.root.rotation.y = e.yaw;
      rig.shared.time.value = elapsed + e.seed;
      rig.shared.dissolve.value = e.dissolve;
      rig.shared.flash.value = e.flash;
      e.x = rig.root.position.x;
      e.z = rig.root.position.z;
      if (e.isBoss) animateWarden(rig, e.view, dt, elapsed);
      else animatePenitent(rig, e.view, dt, elapsed);
    }

    fx.update(dt, elapsed);
  }

  // ── Lock-on & markers ────────────────────────────────────────────────────
  function getLockTarget(playerPos, cameraHeading = 0) {
    if (!playerPos) return null;
    const hx = Math.sin(cameraHeading), hz = -Math.cos(cameraHeading);
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || !e.aggro || e.state === 'dying' || e.state === 'dead') continue;
      const dx = e.x - playerPos.x, dz = e.z - playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d > 20) continue;
      let score = d;
      if (e.isBoss) score -= 3.0;
      if (d > 0.01) {
        const cos = (dx * hx + dz * hz) / d;
        score += 2.2 * (1 - cos); // light preference for what the camera faces
      }
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  function getMarkers() {
    const out = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      out.push({
        x: e.x, z: e.z, kind: 'enemy', alive: e.alive,
        aggro: e.aggro, isBoss: e.isBoss && e.aggro, id: e.id,
      });
    }
    return out;
  }

  // ── Player death / reset ─────────────────────────────────────────────────
  function setPlayerDead(v) {
    const dead = !!v;
    if (state.playerDead === dead) return;
    state.playerDead = dead;
    if (dead) {
      for (const e of enemies) {
        if (e.state === 'attack') {
          cancelAttack(e);
          e.state = 'combat';
          e.timer = 0;
          e.view.state = 'combat';
          e.view.t = 0;
          e.attackCooldown = Math.max(e.attackCooldown, e.isBoss ? 1.0 : 0.6);
        }
      }
      fx.clearWaves();
    } else {
      for (const e of enemies) {
        e.attackCooldown = Math.max(e.attackCooldown, e.isBoss ? 1.0 : 0.55);
      }
    }
  }

  function reset() {
    state.playerDead = false;
    state.attackGap = 0;
    state.damageSentThisFrame = false;
    fx.clearAll();
    for (const e of enemies) {
      cancelAttack(e);
      e.x = e.home.x; e.z = e.home.z; e.yaw = e.home.yaw;
      e.y = e.zone === 'court' ? getGroundHeight(e.x, e.z) : WORLD.floorY;
      e.hp = e.maxHp;
      e.alive = true;
      e.aggro = false;
      e.phase = 1;
      e.state = 'dormant';
      e.timer = 0;
      e.attack = null;
      e.attackCooldown = e.isBoss ? 0.6 : 0.55;
      e.lastMove = null;
      e.poise = 0;
      e.flinch = 0;
      e.flash = 0;
      e.dissolve = 0;
      e.tele = null;
      e.emberAcc = 0; e.ashAcc = 0; e.moveSpeed = 0; e.stepPhase = 0;
      e.lastHitIndex = -1; e.lastHitTime = -10;
      const v = e.view;
      v.state = 'dormant'; v.t = 0; v.move = 'cleave'; v.moveT = 0; v.moveDur = 1;
      v.moveSpeed = 0; v.flinch = 0; v.charge = 0; v.phase = 1; v.rage = 0;
      e.rig.root.visible = true;
      e.rig.root.position.set(e.x, e.y, e.z);
      e.rig.root.rotation.y = e.yaw;
      e.rig.shared.dissolve.value = 0;
      e.rig.shared.flash.value = 0;
      e.rig.shared.rage.value = 0;
      if (e.isBoss) {
        e.rage = 0;
        e.pendingPhase = false;
        e.moveCd.lunge = e.moveCd.wave = e.moveCd.doubleSlam = 0;
        e.introEvents = { plant: false, roar: false, pulse: false };
        e.shiftEvents = { burst: false, burst2: false, pulse: false };
        e.deathEvents = { burst: false, burst2: false, defeated: false, barHidden: false };
        animateWarden(e.rig, v, 3.0, state.elapsed);
        e.rig.core.group.visible = true;
        e.rig.halo.group.visible = true;
      } else {
        e.wakeFired = false;
        e.dieBurst1 = false;
        e.dieBurst2 = false;
        e.rig.root.visible = true;
        animatePenitent(e.rig, v, 3.0, state.elapsed);
      }
      e.x = e.home.x; e.z = e.home.z;
      e.rig.root.position.set(e.x, e.y, e.z);
      e.rig.root.rotation.y = e.yaw;
    }
    if (boss) handlers.onBossHealth?.({ hp: boss.maxHp, maxHp: boss.maxHp, visible: false });
  }

  // ── Dispose ──────────────────────────────────────────────────────────────
  function dispose() {
    for (const e of enemies) {
      const rig = e.rig;
      rig.root.traverse((o) => {
        if (o.isMesh || o.isPoints) {
          if (o.geometry) o.geometry.dispose();
        }
      });
      for (const k in rig.materials) {
        const m = rig.materials[k];
        if (m && m.dispose) m.dispose();
      }
      if (e.isBoss) {
        for (const m of [rig.core.matRing, rig.core.matHalo, rig.core.matDark, rig.halo.matRing, rig.halo.matSprite, rig.halo.matDark]) m?.dispose?.();
        if (rig.eyeHalo) { rig.eyeHalo.material?.dispose?.(); rig.eyeHalo.geometry?.dispose?.(); }
      } else {
        if (rig.eyeHalo) { rig.eyeHalo.material?.dispose?.(); rig.eyeHalo.geometry?.dispose?.(); }
        if (rig.chestHalo) { rig.chestHalo.material?.dispose?.(); rig.chestHalo.geometry?.dispose?.(); }
      }
      if (rig.root.parent) rig.root.parent.remove(rig.root);
    }
    fx.group.traverse((o) => {
      if (o.isMesh || o.isPoints) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      }
    });
    if (group.parent) group.parent.remove(group);
    disposeSurfaces();
    enemies.length = 0;
    boss = null;
  }

  // ── Initial placement (snap poses, zero FX) ──────────────────────────────
  reset();

  return {
    group,
    enemies,
    boss,
    update,
    playerAttackHit,
    setPlayerDead,
    reset,
    getLockTarget,
    getMarkers,
    dispose,
    // debug / test hooks
    _state: state,
    _fx: fx,
    _debug: {
      wakePenitent: (i) => { const e = enemies[clamp(i | 0, 0, enemies.length - 1)]; if (e && !e.isBoss) wakePenitent(e); },
      forcePenitentAttack: (i, move = 'cleave') => {
        const e = enemies[clamp(i | 0, 0, enemies.length - 1)];
        if (!e || e.isBoss || !e.alive) return;
        if (e.state === 'dormant') { wakePenitent(e); e.timer = 99; }
        cancelAttack(e);
        e.state = 'combat';
        e.aggro = true;
        startPenitentAttack(e, PEN_MOVES[move] ? move : 'cleave');
      },
      startBossIntro: () => { if (boss && boss.alive) { boss.state = 'dormant'; startBossIntro(boss); } },
      forceBossMove: (move = 'slam', opts = {}) => {
        if (!boss || !boss.alive) return;
        if (boss.state === 'dormant') { boss.aggro = true; boss.aggro = true; }
        cancelAttack(boss);
        boss.aggro = true;
        boss.state = 'combat';
        boss.attackCooldown = 0;
        launchBossMove(boss, move);
      },
      forceBossPhase2: () => {
        if (!boss || !boss.alive) return;
        boss.hp = Math.min(boss.hp, Math.floor(boss.maxHp * 0.48));
        cancelAttack(boss);
        boss.state = 'combat'; boss.timer = 0; boss.attackCooldown = 0; boss.aggro = true;
        boss.view.state = 'combat'; boss.view.t = 0;
        boss.pendingPhase = true;
        handlers.onBossHealth?.({ hp: boss.hp, maxHp: boss.maxHp, visible: true });
      },
      skipBossIntro: () => {
        if (!boss || !boss.alive) return;
        boss.aggro = true;
        boss.state = 'combat'; boss.timer = 0; boss.attackCooldown = 0.4;
        boss.view.state = 'combat'; boss.view.t = 0;
        handlers.onBossIntro?.({ name: WARDEN.name, subtitle: WARDEN.subtitle });
        handlers.onBossHealth?.({ hp: boss.hp, maxHp: boss.maxHp, visible: true });
      },
      killBoss: () => { if (boss && boss.alive) killEnemy(boss, 0, 1); },
      setBossHp: (hp) => { if (boss) { boss.hp = clamp(hp, 0, boss.maxHp); } },
    },
  };
}
