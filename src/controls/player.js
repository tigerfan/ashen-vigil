// Third-person player controller: input, movement/collision, dodge, attack
// dispatch to the knight, lock-on steering, and a collision-aware orbit camera.
import * as THREE from 'three';
import { WORLD, getGroundHeight, isInWater, clamp, lerp } from '../config.js';
import { damp } from '../core/utils.js';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _wish = new THREE.Vector3();
const _tmp = new THREE.Vector3();

const KEY_ALIASES = {
  ArrowUp: 'lookUp',
  ArrowDown: 'lookDown',
  ArrowLeft: 'lookLeft',
  ArrowRight: 'lookRight',
};

export function createPlayerController({
  camera,
  canvas,
  knight,
  colliders = [],
  cameraColliders = [],
  onInteract,
  onFlask,
  onLockOn,
  onPause,
  onPhoto,
  onMute,
  onPointerLockLost,
  onMoveStart,
}) {
  // Normalized colliders.
  const circles = [];
  const boxes = [];
  for (const c of colliders) {
    if (!c) continue;
    if (c.type === 'box' || (c.minX !== undefined && c.maxX !== undefined)) {
      boxes.push({ minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, camera: c.camera !== false });
    } else if (c.x !== undefined && c.z !== undefined) {
      circles.push({ x: c.x, z: c.z, r: c.r ?? 0.85, camera: c.camera !== false });
    }
  }
  const camCircles = [];
  const camBoxes = [];
  for (const c of cameraColliders) {
    if (!c) continue;
    if (c.type === 'box' || c.minX !== undefined) camBoxes.push(c);
    else if (c.x !== undefined) camCircles.push(c);
  }

  const PLAYER_RADIUS = 0.42;
  const state = {
    pos: new THREE.Vector3(WORLD.playerStart.x, getGroundHeight(WORLD.playerStart.x, WORLD.playerStart.z), WORLD.playerStart.z),
    vel: new THREE.Vector3(),
    yaw: WORLD.playerStart.yaw, // model facing: local +Z rotated by yaw
    targetYaw: WORLD.playerStart.yaw,
    speed: 0,
    cameraYaw: 0, // 0 = looking toward -Z (north)
    cameraPitch: 0.1,
    cameraDist: 5.9,
    cameraDistTarget: 5.9,
    enabled: false,
    cameraEnabled: true,
    dead: false,
    frozen: false,
    inWater: false,
    inside: false,
    insideFactor: 0,
    sprinting: false,
    moving: false,
    dodgeTime: 0,
    dodgeDuration: 0.62,
    dodgeDir: new THREE.Vector3(0, 0, 1),
    dodgeCooldown: 0,
    attackLock: 0,
    invulnerable: 0,
    lockTarget: null,
    lockOn: false,
    trauma: 0,
    stamina: 100,
    maxStamina: 100,
    staminaDelay: 0,
    exhausted: false,
    elapsed: 0,
    wadingTimer: 0,
  };

  const keys = Object.create(null);
  let pointerLocked = false;
  let dragging = false;
  let lastDragX = 0, lastDragY = 0;
  let pointerLockWanted = false;
  let attackHeld = false;

  // Camera rig values smoothed each frame.
  const pivot = new THREE.Vector3(state.pos.x, state.pos.y + 1.72, state.pos.z);
  const rig = {
    pos: new THREE.Vector3(0, 3, 45),
    target: new THREE.Vector3(0, 3, 38),
    fov: 64,
  };
  let lookAhead = 0;

  // ── Walkability ──────────────────────────────────────────────────────────
  const { bounds, stairs, landing, portal, nave } = WORLD;

  function validPosition(prevX, prevZ, x, z) {
    // Interior nave.
    if (z <= landing.minZ) {
      if (z < -76.2) return false;
      if (Math.abs(x) > 10.85) return false;
      // Crossing the facade plane must happen through the portal.
      if (prevZ > landing.minZ && Math.abs(x) > portal.halfWidth - 0.35) return false;
      return true;
    }
    // Landing in front of the portal.
    if (z <= landing.maxZ) {
      if (Math.abs(x) > landing.halfWidth - 0.15) return false;
      if (prevZ <= landing.minZ) {
        // Coming out of the nave: portal gap only.
        if (Math.abs(x) > portal.halfWidth - 0.35) return false;
      }
      return true;
    }
    // Grand stair.
    if (z <= stairs.bottomZ) {
      if (Math.abs(x) > stairs.halfWidth - 0.12) return false;
      if (prevZ <= landing.maxZ && Math.abs(x) > stairs.halfWidth - 0.12) return false;
      return true;
    }
    // Flooded courtyard.
    if (z > bounds.maxZ) return false;
    if (Math.abs(x) > bounds.maxX) return false;
    return true;
  }

  function isBlocked(x, z) {
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      const dx = x - c.x, dz = z - c.z;
      const r = c.r + PLAYER_RADIUS;
      if (dx * dx + dz * dz < r * r) return true;
    }
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (x > b.minX - PLAYER_RADIUS && x < b.maxX + PLAYER_RADIUS && z > b.minZ - PLAYER_RADIUS && z < b.maxZ + PLAYER_RADIUS) return true;
    }
    return false;
  }

  function canStand(x, z) {
    if (!validPosition(state.pos.x, state.pos.z, x, z)) return false;
    return !isBlocked(x, z);
  }

  // ── Input ────────────────────────────────────────────────────────────────
  function onKeyDown(e) {
    if (e.code === 'Tab') e.preventDefault();
    if (e.code === 'Space') e.preventDefault();
    if (e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;

    if (!state.enabled) return;

    switch (e.code) {
      case 'Space':
        tryDodge();
        break;
      case 'KeyE':
        onInteract?.();
        break;
      case 'KeyR':
      case 'KeyQ':
        onFlask?.();
        break;
      case 'Tab':
        onLockOn?.();
        break;
      case 'KeyP':
        onPhoto?.();
        break;
      case 'KeyM':
        onMute?.();
        break;
      case 'Escape':
        onPause?.();
        break;
      case 'KeyJ':
        tryAttack();
        break;
      default:
        break;
    }
  }
  function onKeyUp(e) {
    keys[e.code] = false;
  }
  function onBlur() {
    for (const k in keys) keys[k] = false;
    attackHeld = false;
    dragging = false;
  }

  function onMouseDown(e) {
    if (!state.enabled) return;
    if (e.button === 0) {
      if (document.pointerLockElement === canvas) {
        attackHeld = true;
        tryAttack();
      } else if (!e.target.closest?.('.ui-interactive')) {
        // First click captures the mouse; fall back to drag-look if lock unavailable.
        requestPointerLock();
        dragging = true;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
      }
    }
  }
  function onMouseUp(e) {
    if (e.button === 0) {
      attackHeld = false;
      dragging = false;
    }
  }
  function onMouseMove(e) {
    if (state.enabled) {
      if (document.pointerLockElement === canvas) {
        state.cameraYaw -= e.movementX * 0.0023;
        state.cameraPitch = clamp(state.cameraPitch + e.movementY * 0.0021, -0.28, 0.92);
        return;
      }
      if (dragging) {
        const dx = e.clientX - lastDragX, dy = e.clientY - lastDragY;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        state.cameraYaw -= dx * 0.0042;
        state.cameraPitch = clamp(state.cameraPitch + dy * 0.0034, -0.28, 0.92);
      }
    }
  }
  function onWheel(e) {
    if (!state.enabled) return;
    state.cameraDistTarget = clamp(state.cameraDistTarget + Math.sign(e.deltaY) * 0.55, 3.1, 8.2);
  }
  function onPointerLockChange() {
    pointerLocked = document.pointerLockElement === canvas;
    if (!pointerLocked) {
      attackHeld = false;
      dragging = false;
      if (pointerLockWanted && state.enabled) {
        onPointerLockLost?.();
      }
    }
  }
  function onContextMenu(e) {
    if (state.enabled) e.preventDefault();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('wheel', onWheel, { passive: true });
  canvas.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onPointerLockChange);

  function requestPointerLock() {
    pointerLockWanted = true;
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try {
        const p = canvas.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      } catch { /* ignore */ }
    }
  }
  function exitPointerLock() {
    pointerLockWanted = false;
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch { /* ignore */ }
    }
  }

  // ── Actions ──────────────────────────────────────────────────────────────
  function tryAttack() {
    if (state.dead || state.frozen || !state.enabled) return false;
    if (state.dodgeTime > 0) return false;
    if (state.stamina < 12) return false;
    // Aim the swing at the lock target or straight along the camera.
    const st = knight.getState?.() || {};
    if (state.lockTarget && state.lockTarget.alive !== false) {
      const dx = state.lockTarget.x - state.pos.x;
      const dz = state.lockTarget.z - state.pos.z;
      if (dx * dx + dz * dz < 900) state.targetYaw = Math.atan2(dx, dz);
    } else {
      state.targetYaw = Math.atan2(Math.sin(state.cameraYaw), -Math.cos(state.cameraYaw));
    }
    const started = knight.attack?.();
    if (started) {
      state.stamina = Math.max(0, state.stamina - 12);
      state.staminaDelay = 0.65;
      if (state.stamina <= 0) state.exhausted = true;
      state.attackLock = 0.35;
      onMoveStart?.('attack');
    }
    return started;
  }

  function tryDodge() {
    if (state.dead || state.frozen || !state.enabled) return false;
    if (state.dodgeTime > 0 || state.dodgeCooldown > 0) return false;
    if (state.stamina < 18) return false;
    const started = knight.dodge?.();
    if (!started) return false;
    state.stamina = Math.max(0, state.stamina - 18);
    state.staminaDelay = 0.7;
    if (state.stamina <= 0) state.exhausted = true;
    // Dodge in the input direction, or backwards if standing still.
    computeWish();
    if (_wish.lengthSq() > 0.01) {
      state.dodgeDir.copy(_wish).normalize();
    } else {
      state.dodgeDir.set(-Math.sin(state.cameraYaw), 0, Math.cos(state.cameraYaw));
    }
    state.targetYaw = Math.atan2(state.dodgeDir.x, state.dodgeDir.z);
    state.dodgeTime = state.dodgeDuration;
    state.dodgeCooldown = 0.78;
    state.invulnerable = 0.44;
    state.attackLock = 0;
    onMoveStart?.('dodge');
    return true;
  }

  function computeWish() {
    _forward.set(Math.sin(state.cameraYaw), 0, -Math.cos(state.cameraYaw));
    _right.set(Math.cos(state.cameraYaw), 0, Math.sin(state.cameraYaw));
    _wish.set(0, 0, 0);
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    if (f !== 0) _wish.addScaledVector(_forward, f);
    if (r !== 0) _wish.addScaledVector(_right, r);
    if (_wish.lengthSq() > 1) _wish.normalize();
    return _wish;
  }

  // ── Movement step ────────────────────────────────────────────────────────
  function moveWithCollision(dx, dz) {
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / 0.14));
    const sx = dx / steps, sz = dz / steps;
    for (let s = 0; s < steps; s++) {
      const px = state.pos.x, pz = state.pos.z;
      // X axis
      if (sx !== 0) {
        const nx = px + sx;
        if (validPosition(px, pz, nx, pz) && !isBlocked(nx, pz)) state.pos.x = nx;
      }
      // Z axis
      if (sz !== 0) {
        const nz = pz + sz;
        if (validPosition(state.pos.x, pz, state.pos.x, nz) && !isBlocked(state.pos.x, nz)) state.pos.z = nz;
      }
    }
  }

  function update(dt, elapsed) {
    state.elapsed = elapsed;
    dt = Math.min(dt, 0.05);

    // Camera orbit keys (also works without pointer lock).
    if (state.enabled && !state.dead) {
      const lookSpeed = 1.9;
      if (keys.ArrowLeft) state.cameraYaw += lookSpeed * dt;
      if (keys.ArrowRight) state.cameraYaw -= lookSpeed * dt;
      if (keys.ArrowUp) state.cameraPitch = clamp(state.cameraPitch - 1.1 * dt, -0.28, 0.92);
      if (keys.ArrowDown) state.cameraPitch = clamp(state.cameraPitch + 1.1 * dt, -0.28, 0.92);
    }

    state.dodgeCooldown = Math.max(0, state.dodgeCooldown - dt);
    state.attackLock = Math.max(0, state.attackLock - dt);
    state.invulnerable = Math.max(0, state.invulnerable - dt);
    state.cameraDist = damp(state.cameraDist, state.cameraDistTarget, 8, dt);

    const knightState = knight.getState?.() || {};
    const busy = state.dead || state.frozen || !state.enabled;
    let motionSpeed = 0;

    if (state.dodgeTime > 0) {
      // Dodge roll: explosive start, ease-out; carry the knight in dodgeDir.
      state.dodgeTime = Math.max(0, state.dodgeTime - dt);
      const t = 1 - state.dodgeTime / state.dodgeDuration;
      const ease = 1 - Math.pow(t, 2.4);
      const dodgeSpeed = 10.2 * (0.35 + 0.65 * ease);
      const beforeX = state.pos.x, beforeZ = state.pos.z;
      moveWithCollision(state.dodgeDir.x * dodgeSpeed * dt, state.dodgeDir.z * dodgeSpeed * dt);
      motionSpeed = Math.hypot(state.pos.x - beforeX, state.pos.z - beforeZ) / Math.max(dt, 0.001);
      state.vel.set(state.dodgeDir.x * dodgeSpeed, 0, state.dodgeDir.z * dodgeSpeed);
      state.speed = motionSpeed;
      state.moving = motionSpeed > 0.3;
    } else if (busy) {
      state.vel.multiplyScalar(Math.exp(-dt * 12));
      if (!state.dead && state.enabled && !state.frozen) {
        // Frozen while remaining enabled: no input.
        state.speed = 0;
        state.moving = false;
      } else {
        state.speed = state.vel.length();
        state.moving = state.speed > 0.2;
      }
    } else {
      const wish = computeWish();
      const movingInput = wish.lengthSq() > 0.001;
      const attacking = !!knightState.attacking;
      const wantsSprint = movingInput && (keys.ShiftLeft || keys.ShiftRight) && !attacking;
      const sprinting = wantsSprint && !state.exhausted && state.stamina > 0.5;
      state.sprinting = sprinting;
      if (sprinting) {
        state.stamina = Math.max(0, state.stamina - 11.5 * dt);
        state.staminaDelay = 0.45;
        if (state.stamina <= 0.01) {
          state.stamina = 0;
          state.exhausted = true;
          state.sprinting = false;
        }
      }
      let maxSpeed = sprinting ? 6.5 : 4.15;
      if (attacking) maxSpeed *= 0.16;
      if (state.attackLock > 0) maxSpeed *= 0.5;

      if (state.lockTarget && state.lockTarget.alive !== false) {
        const dx = state.lockTarget.x - state.pos.x;
        const dz = state.lockTarget.z - state.pos.z;
        const distT = Math.hypot(dx, dz);
        if (distT > 0.1) {
          // Lock-on strafing: face the target while moving around it.
          state.targetYaw = Math.atan2(dx, dz);
          const desiredCamYaw = Math.atan2(dx, -dz);
          let diff = desiredCamYaw - state.cameraYaw;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          if (!attacking && Math.abs(diff) < 2.4) state.cameraYaw += diff * Math.min(1, dt * 2.6);
        }
      } else if (movingInput) {
        state.targetYaw = Math.atan2(wish.x, wish.z);
      }

      // Accelerate toward wish velocity (grounded, snappy but weighty).
      const targetVx = wish.x * maxSpeed;
      const targetVz = wish.z * maxSpeed;
      const accel = movingInput ? (sprinting ? 15 : 13) : 16;
      state.vel.x = damp(state.vel.x, targetVx, accel, dt);
      state.vel.z = damp(state.vel.z, targetVz, accel, dt);
      if (Math.abs(state.vel.x) < 0.02) state.vel.x = 0;
      if (Math.abs(state.vel.z) < 0.02) state.vel.z = 0;

      const beforeX = state.pos.x, beforeZ = state.pos.z;
      moveWithCollision(state.vel.x * dt, state.vel.z * dt);
      const movedX = state.pos.x - beforeX, movedZ = state.pos.z - beforeZ;
      const moved = Math.hypot(movedX, movedZ);
      const actualSpeed = moved / Math.max(dt, 0.0001);
      motionSpeed = actualSpeed;
      state.speed = actualSpeed;
      state.moving = movingInput && actualSpeed > 0.25;
      if (movingInput) onMoveStart?.('move');

      // Keep the facing bounded when strafing without lock-on (face cursor/motion).
      if (!movingInput && !attacking && !state.lockTarget) {
        // Gently settle toward camera-forward when idle? No — leave facing to the player.
      }
    }

    // Stamina recovery.
    state.staminaDelay = Math.max(0, state.staminaDelay - dt);
    if (state.staminaDelay <= 0 && !state.sprinting && state.dodgeTime <= 0) {
      state.stamina = Math.min(state.maxStamina, state.stamina + (state.exhausted ? 15 : 23) * dt);
      if (state.exhausted && state.stamina >= 22) state.exhausted = false;
    }
    if (!state.enabled || state.dead || state.frozen) state.sprinting = false;

    // Face direction smoothing.
    let yawDiff = state.targetYaw - state.yaw;
    yawDiff = Math.atan2(Math.sin(yawDiff), Math.cos(yawDiff));
    const turnRate = state.dodgeTime > 0 ? 16 : state.lockTarget ? 10 : 11;
    state.yaw += yawDiff * Math.min(1, dt * turnRate);

    // Ground height & water state.
    const gy = getGroundHeight(state.pos.x, state.pos.z);
    state.pos.y = damp(state.pos.y, gy, 18, dt);
    if (Math.abs(state.pos.y - gy) < 0.003) state.pos.y = gy;
    state.inWater = isInWater(state.pos.x, state.pos.z, state.pos.y);
    state.inside = state.pos.z < WORLD.facadeZ - 0.2;
    const insideTarget = state.pos.z < -23 ? 1 : 0;
    state.insideFactor = damp(state.insideFactor, insideTarget, 2.2, dt);

    // Wading ripples timer (main consumes via callback? handled by main using state).
    if (state.inWater && motionSpeed > 0.6) {
      state.wadingTimer += dt * (state.sprinting ? 2.2 : 1.55) * Math.min(1, motionSpeed / 3.5);
    } else if (state.inWater) {
      state.wadingTimer += dt * 0.35;
    }

    // Push transform to the knight and animate.
    if (knight.group) {
      knight.group.position.copy(state.pos);
      knight.group.rotation.y = state.yaw;
    }
    const motion = {
      speed: motionSpeed,
      sprinting: state.sprinting,
      inWater: state.inWater,
      strafing: false,
    };
    knight.update?.(dt, elapsed, motion);

    // Camera rig.
    const pivotTargetX = state.pos.x;
    const pivotTargetY = state.pos.y + 1.72 + (knightState.dodging ? -0.35 : 0);
    const pivotTargetZ = state.pos.z;
    pivot.x = damp(pivot.x, pivotTargetX, 16, dt);
    pivot.y = damp(pivot.y, pivotTargetY, 10, dt);
    pivot.z = damp(pivot.z, pivotTargetZ, 16, dt);

    const cp = Math.cos(state.cameraPitch), sp = Math.sin(state.cameraPitch);
    const backX = -Math.sin(state.cameraYaw) * cp;
    const backZ = Math.cos(state.cameraYaw) * cp;
    const camExtraY = 0.55;
    const idealX = pivot.x + backX * state.cameraDist;
    const idealY = pivot.y + sp * state.cameraDist + camExtraY;
    const idealZ = pivot.z + backZ * state.cameraDist;
    const lookUp = 1.38;
    const lookX = pivot.x + Math.sin(state.cameraYaw) * 0.55;
    const lookY = pivot.y + lookUp;
    const lookZ = pivot.z - Math.cos(state.cameraYaw) * 0.55;

    // Camera collision: march from the knight's head toward the ideal camera.
    const originX = pivot.x, originY = pivot.y + 0.55, originZ = pivot.z;
    let dx = idealX - originX, dy = idealY - originY, dz = idealZ - originZ;
    const full = Math.hypot(dx, dy, dz) || 1;
    dx /= full; dy /= full; dz /= full;
    let allowed = full;
    const STEPS = 22;
    for (let i = 1; i <= STEPS; i++) {
      const t = (i / STEPS) * full;
      const px = originX + dx * t, py = originY + dy * t, pz = originZ + dz * t;
      if (cameraPointBlocked(px, py, pz)) {
        allowed = Math.max(0.9, t - full / STEPS - 0.12);
        break;
      }
    }
    let camX = originX + dx * allowed;
    let camY = originY + dy * allowed;
    let camZ = originZ + dz * allowed;
    // Keep the lens out of the water / floor.
    const minY = state.inside ? WORLD.floorY + 0.45 : 0.42;
    if (camY < minY) camY = minY;

    // Subtle handheld sway + trauma shake.
    state.trauma = Math.max(0, state.trauma - dt * 1.6);
    const shake = state.trauma * state.trauma;
    const t = elapsed;
    const swayX = Math.sin(t * 0.52) * 0.035 + Math.sin(t * 1.31) * 0.015;
    const swayY = Math.cos(t * 0.43) * 0.028 + Math.sin(t * 1.77) * 0.012;
    const shX = (Math.sin(t * 47.0) + Math.sin(t * 31.3)) * 0.5 * shake * 0.22;
    const shY = (Math.cos(t * 41.7) + Math.sin(t * 37.1)) * 0.5 * shake * 0.18;

    // Damp the actual rig toward the solved camera position (snappy, avoids pops).
    rig.pos.x = damp(rig.pos.x, camX + swayX + shX, 24, dt);
    rig.pos.y = damp(rig.pos.y, camY + swayY + shY, 24, dt);
    rig.pos.z = damp(rig.pos.z, camZ + swayX * 0.4, 24, dt);
    rig.target.x = damp(rig.target.x, lookX + swayX * 0.5, 22, dt);
    rig.target.y = damp(rig.target.y, lookY + swayY * 0.5, 22, dt);
    rig.target.z = damp(rig.target.z, lookZ, 22, dt);

    if (state.cameraEnabled) applyCameraRig();

    // Track pointer lock fallback: if pointer lock is lost unexpectedly, refocus.
  }

  function applyCameraRig() {
    camera.position.copy(rig.pos);
    camera.lookAt(rig.target);
    if (camera.fov !== rig.fov) {
      camera.fov = rig.fov;
      camera.updateProjectionMatrix();
    }
  }

  function cameraPointBlocked(x, y, z) {
    // Facade wall plane (portal stays open).
    if (z > -23.2 && z < -21.0 && Math.abs(x) > 3.0 && y < 40) return true;
    // Interior shell.
    if (z < -22.0) {
      if (Math.abs(x) > 10.55) return true;
      if (z < -77.2) return true;
    }
    // Podium/stair side masses.
    if (z < -5.65 && z > -22.3 && y < 3.7) {
      if (z < -16.0 && Math.abs(x) > 8.0) return true;
      if (z >= -16.0 && Math.abs(x) > 7.15) return true;
    }
    for (let i = 0; i < camCircles.length; i++) {
      const c = camCircles[i];
      const dx = x - c.x, dz = z - c.z;
      const r = (c.r ?? 0.85) + 0.42;
      if (dx * dx + dz * dz < r * r && y < (c.h ?? 12)) return true;
    }
    for (let i = 0; i < camBoxes.length; i++) {
      const b = camBoxes[i];
      if (x > b.minX - 0.35 && x < b.maxX + 0.35 && z > b.minZ - 0.35 && z < b.maxZ + 0.35 && y < (b.h ?? 4)) return true;
    }
    return false;
  }

  function setEnabled(v) {
    state.enabled = !!v;
    if (!v) {
      for (const k in keys) keys[k] = false;
      dragging = false;
      attackHeld = false;
    }
    if (v) {
      // Resume from pause: clear stale state.
      state.attackLock = 0;
    }
  }

  function setDead(v) {
    state.dead = !!v;
    if (!v) {
      state.stamina = state.maxStamina;
      state.exhausted = false;
      state.staminaDelay = 0;
    }
    if (v) {
      state.dodgeTime = 0;
      state.vel.set(0, 0, 0);
    } else {
      state.invulnerable = 1.0;
    }
  }

  function setFrozen(v) {
    state.frozen = !!v;
    if (v) state.vel.set(0, 0, 0);
  }

  function teleport(x, z, yaw = state.yaw) {
    state.pos.x = x;
    state.pos.z = z;
    state.pos.y = getGroundHeight(x, z);
    state.yaw = yaw;
    state.targetYaw = yaw;
    state.vel.set(0, 0, 0);
    state.speed = 0;
    state.dodgeTime = 0;
    pivot.set(x, state.pos.y + 1.72, z);
    // Snap camera rig behind the player so transitions are clean.
    const cp = Math.cos(state.cameraPitch), sp = Math.sin(state.cameraPitch);
    rig.pos.set(x + Math.sin(state.cameraYaw) * cp * state.cameraDist, pivot.y + sp * state.cameraDist + 0.55, z + Math.cos(state.cameraYaw) * cp * state.cameraDist);
    rig.target.set(x + Math.sin(state.cameraYaw) * 0.55, pivot.y + 1.38, z - Math.cos(state.cameraYaw) * 0.55);
    if (knight.group) {
      knight.group.position.copy(state.pos);
      knight.group.rotation.y = state.yaw;
    }
  }

  function setLockTarget(target) {
    state.lockTarget = target || null;
    state.lockOn = !!target;
  }

  function faceCameraForward() {
    state.targetYaw = Math.atan2(Math.sin(state.cameraYaw), -Math.cos(state.cameraYaw));
  }

  function updateCameraImmediate() {
    applyCameraRig();
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('contextmenu', onContextMenu);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
  }

  return {
    state,
    rig,
    update,
    setEnabled,
    setDead,
    setFrozen,
    teleport,
    setLockTarget,
    faceCameraForward,
    requestPointerLock,
    exitPointerLock,
    updateCameraImmediate,
    addShake(v) { state.trauma = Math.min(1, state.trauma + v); },
    isInvulnerable() { return state.invulnerable > 0; },
    tryAttack,
    tryDodge,
    dispose,
    get pointerLocked() { return pointerLocked; },
  };
}
