// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — the player knight
//  Public API (docs/CONTRACTS.md):
//    createKnight(options) -> {
//      group, update(dt, elapsed, motion), setMotion(motion),
//      attack(), dodge(), hurt(), die(), revive(), getState(),
//      height, radius, dispose()
//    }
//  options callbacks: onFootstep({foot,inWater,speed}), onAttackSwing({index}),
//    onAttackHit({index, origin, forward}), onDodge(), onHurt(), onDeath()
//  Model faces local +Z, feet at origin (y = 0), ~1.9 m tall.
//  Extra (non-contract) members: resetCape(), debug, cape, tabard.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { createKnightMaterials, disposeKnightTextures } from './materials.js';
import {
  createRig, CH, NCH, makePose, lerpPose, applyPose, getSwordWorld,
} from './rig.js';
import { buildKnightModel } from './model.js';
import {
  evalTrack, evalLocomotion, gaitParams, stepIndex, ATTACKS, ACTIONS,
} from './anim.js';
import { createCape, createTabard } from './cape.js';

export { disposeKnightTextures };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ── timing constants ─────────────────────────────────────────────────────────
const ACTION_META = {
  attack: { blendIn: 0.06, blendOut: 0.15 },
  dodge: { blendIn: 0.06, blendOut: 0.13 },
  hurt: { blendIn: 0.05, blendOut: 0.15 },
  death: { blendIn: 0.07, blendOut: 0 },
  revive: { blendIn: 0.08, blendOut: 0.12 },
};
const COMBO_GRACE = 0.32; // seconds after a combo hit ends during which attack() continues the chain
const DEFAULT_WIND = [0.38, 0.06, 2.35];

// ── trail constants ──────────────────────────────────────────────────────────
const TRAIL_MAX = 24;
const TRAIL_LIFE = 0.075;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createKnight(options = {}) {
  const cb = {
    onFootstep: options.onFootstep || null,
    onAttackSwing: options.onAttackSwing || null,
    onAttackHit: options.onAttackHit || null,
    onDodge: options.onDodge || null,
    onHurt: options.onHurt || null,
    onDeath: options.onDeath || null,
  };

  // ── materials, rig, model ────────────────────────────────────────────────
  const materialSet = createKnightMaterials({ envIntensity: options.envIntensity ?? 1.0 });
  const materials = materialSet.materials;
  const rig = createRig();
  const group = rig.group;
  group.name = 'Knight';
  const model = buildKnightModel({ materials, rig });

  // world-space FX meshes (cape, tabard, trail): kept at identity world matrix
  // so cloth can be simulated in world space while still being children of group.
  const addWorldMesh = (mesh) => {
    mesh.matrixAutoUpdate = false;
    mesh.matrixWorldAutoUpdate = false;
    mesh.matrix.identity();
    mesh.matrixWorld.identity();
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };

  // ── wind & cloth ─────────────────────────────────────────────────────────
  const baseWind = new THREE.Vector3(
    ...(Array.isArray(options.wind) ? options.wind : (options.wind && typeof options.wind === 'object')
      ? [options.wind.x ?? 0.55, options.wind.y ?? 0.08, options.wind.z ?? 3.0]
      : DEFAULT_WIND),
  );
  const windStrength = options.windStrength ?? 1;
  const windVec = new THREE.Vector3();
  const cape = createCape({ rig, materials, windStrength });
  addWorldMesh(cape.mesh);
  const tabard = createTabard({ rig, materials });
  addWorldMesh(tabard.mesh);

  // ── sword trail ──────────────────────────────────────────────────────────
  const trailGeo = new THREE.BufferGeometry();
  const trailPos = new Float32Array(TRAIL_MAX * 6 * 3);
  const trailCol = new Float32Array(TRAIL_MAX * 6 * 3);
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setDrawRange(0, 0);
  trailGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10);
  const trailMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
    fog: false,
  });
  trailMat.name = 'knight-trail';
  const trailMesh = new THREE.Mesh(trailGeo, trailMat);
  trailMesh.name = 'knight:trail';
  trailMesh.renderOrder = 12;
  trailMesh.castShadow = false;
  trailMesh.receiveShadow = false;
  addWorldMesh(trailMesh);
  trailMesh.visible = false;
  const tsBase = new Float32Array(TRAIL_MAX * 3);
  const tsTip = new Float32Array(TRAIL_MAX * 3);
  const tsTime = new Float32Array(TRAIL_MAX);
  let tsHead = 0, tsCount = 0;

  // ── state ────────────────────────────────────────────────────────────────
  const state = {
    action: null,
    queued: false,
    comboResume: -1,
    comboTimer: 0,
    dead: false,
    phase: 0,
    stepIdx: 0,
    time: 0,
  };
  const lastMotion = { speed: 0, sprinting: false, inWater: false };

  // pose buffers
  const locoPose = makePose(null);
  const actPose = makePose(null);
  const snapPose = makePose(null);
  const finalPose = makePose(null);
  const poseOut = makePose(null);
  const hitPose = makePose(null);
  const tmpPose = makePose(null);
  const _pendingSteps = [];

  // temp objects
  const _swBase = new THREE.Vector3();
  const _swTip = new THREE.Vector3();
  const _v1 = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _v3 = new THREE.Vector3();
  const _v4 = new THREE.Vector3();
  const _q1 = new THREE.Quaternion();
  const _q2 = new THREE.Quaternion();
  const _colliders = new Float32Array(18 * 4); // 18 spheres max
  const _groundPos = new THREE.Vector3();
  const _windLocal = new THREE.Vector3();

  const HEIGHT = 1.94;
  const RADIUS = 0.44;

  // ── action helpers ───────────────────────────────────────────────────────
  function startAction(type, index = -1) {
    const track = type === 'attack' ? ATTACKS[index] : ACTIONS[type];
    const meta = ACTION_META[type];
    const a = {
      type,
      index,
      track,
      t: 0,
      dur: track.dur,
      cancelAt: track.cancelAt,
      blendIn: meta.blendIn,
      blendOut: meta.blendOut,
      done: false,
      firedSwing: false,
      firedHit: false,
      hitPending: false,
      trailArmed: false,
    };
    state.action = a;
    state.queued = false;
    snapPose.set(finalPose);
    // cape reaction to the incoming motion
    if (type === 'attack') {
      if (index === 0) capeImpulseLocal(0.6, 0.15, 0.25, 0.035, 'mid');
      else if (index === 1) capeImpulseLocal(-0.6, 0.25, 0.2, 0.035, 'mid');
      else if (index === 2) capeImpulseLocal(0.0, 0.45, -0.5, 0.045, 'mid');
    }
    return a;
  }

  function capeImpulseLocal(x, y, z, strength, region = 'all') {
    group.getWorldQuaternion(_q1);
    _v1.set(x, y, z).applyQuaternion(_q1).normalize();
    cape.impulse(_v1.x, _v1.y, _v1.z, strength, region);
  }

  // ── public action API ────────────────────────────────────────────────────
  function attack() {
    if (state.dead) return false;
    const a = state.action;
    if (a && a.type === 'dodge' && !a.done) return false;
    if (a && a.type === 'revive' && !a.done) return false;
    if (a && a.type === 'hurt' && !a.done && a.t < a.cancelAt) return false;
    if (a && a.type === 'attack' && !a.done) {
      if (a.t >= a.cancelAt) {
        // chain immediately (recovery cancel)
        startAction('attack', (a.index + 1) % 3);
        return true;
      }
      state.queued = true;
      return true;
    }
    let idx = 0;
    if (state.comboTimer > 0 && state.comboResume >= 0) idx = state.comboResume;
    startAction('attack', idx);
    return true;
  }

  function dodge() {
    if (state.dead) return false;
    const a = state.action;
    if (a && a.type === 'dodge' && !a.done) return false;
    if (a && a.type === 'revive' && !a.done) return false;
    if (a && a.type === 'attack' && !a.done && a.t < a.cancelAt) return false;
    if (a && a.type === 'hurt' && !a.done && a.t < a.cancelAt) return false;
    state.queued = false;
    startAction('dodge');
    capeImpulseLocal(0, 0.55, -0.65, 0.075, 'lower');
    if (cb.onDodge) cb.onDodge();
    return true;
  }

  function hurt() {
    if (state.dead) return false;
    const a = state.action;
    if (a && a.type === 'dodge' && !a.done) return false;
    if (a && a.type === 'revive' && !a.done) return false;
    state.queued = false;
    startAction('hurt');
    capeImpulseLocal(-0.15, 0.3, 0.55, 0.05, 'mid');
    if (cb.onHurt) cb.onHurt();
    return true;
  }

  function die() {
    if (state.dead) return false;
    state.dead = true;
    state.queued = false;
    startAction('death');
    if (cb.onDeath) cb.onDeath();
    return true;
  }

  function revive() {
    if (!state.dead) return false;
    state.dead = false;
    state.queued = false;
    startAction('revive');
    return true;
  }

  function getState() {
    const a = state.action;
    const attacking = !!a && a.type === 'attack' && !a.done;
    const dodging = !!a && a.type === 'dodge' && !a.done;
    const hurtNow = !!a && a.type === 'hurt' && !a.done;
    const reviving = !!a && a.type === 'revive' && !a.done;
    let canAct = false;
    if (!state.dead && !dodging && !reviving) {
      if (!a || a.done) canAct = true;
      else if (a.type === 'attack' || a.type === 'hurt') canAct = a.t >= a.cancelAt;
    }
    return {
      attacking,
      dodging,
      dead: state.dead,
      canAct,
      comboIndex: attacking ? a.index : -1,
      hurt: hurtNow,
      reviving,
    };
  }

  function setMotion(motion) {
    if (!motion) return;
    lastMotion.speed = motion.speed ?? lastMotion.speed;
    lastMotion.sprinting = motion.sprinting ?? lastMotion.sprinting;
    lastMotion.inWater = motion.inWater ?? lastMotion.inWater;
  }

  function resetCape() {
    cape.reset();
    tabard.reset();
    tsCount = 0;
    trailGeo.setDrawRange(0, 0);
    trailMesh.visible = false;
  }

  // ── collider spheres (world) ─────────────────────────────────────────────
  let colCount = 0;
  function pushCollider(x, y, z, r) {
    const o = colCount * 4;
    _colliders[o] = x; _colliders[o + 1] = y; _colliders[o + 2] = z; _colliders[o + 3] = r;
    colCount++;
  }
  function pushBone(bone, offY, r) {
    bone.getWorldPosition(_v1);
    if (offY !== 0) {
      bone.getWorldQuaternion(_q1);
      _v2.set(0, offY, 0).applyQuaternion(_q1);
      _v1.add(_v2);
    }
    pushCollider(_v1.x, _v1.y, _v1.z, r);
  }
  function buildColliders() {
    colCount = 0;
    pushBone(rig.chest, 0.06, 0.215);
    pushBone(rig.hips, 0.0, 0.205);
    pushBone(rig.hips, -0.1, 0.2);
    pushBone(rig.head, 0.13, 0.16);
    // arms
    pushBone(rig.upperArmL, -0.16, 0.095);
    pushBone(rig.upperArmR, -0.16, 0.095);
    pushBone(rig.foreArmL, -0.13, 0.078);
    pushBone(rig.foreArmR, -0.13, 0.078);
    // legs
    pushBone(rig.thighL, -0.19, 0.11);
    pushBone(rig.thighR, -0.19, 0.11);
    pushBone(rig.shinL, -0.19, 0.085);
    pushBone(rig.shinR, -0.19, 0.085);
    // shoulders (pauldrons)
    pushBone(rig.upperArmL, 0.02, 0.13);
    pushBone(rig.upperArmR, 0.02, 0.13);
    return _colliders.subarray(0, colCount * 4);
  }

  // ── trail ────────────────────────────────────────────────────────────────
  function clearTrail() {
    tsCount = 0;
    tsHead = 0;
    trailGeo.setDrawRange(0, 0);
    trailMesh.visible = false;
  }
  function pushTrailSample(now) {
    const idx = tsHead;
    const o = idx * 3;
    tsBase[o] = _swBase.x; tsBase[o + 1] = _swBase.y; tsBase[o + 2] = _swBase.z;
    tsTip[o] = _swTip.x; tsTip[o + 1] = _swTip.y; tsTip[o + 2] = _swTip.z;
    tsTime[idx] = now;
    tsHead = (tsHead + 1) % TRAIL_MAX;
    if (tsCount < TRAIL_MAX) tsCount++;
  }
  function updateTrail(now, strength) {
    // prune old samples
    let oldest = (tsHead - tsCount + TRAIL_MAX) % TRAIL_MAX;
    while (tsCount > 0 && now - tsTime[oldest] > TRAIL_LIFE) {
      tsCount--;
      oldest = (oldest + 1) % TRAIL_MAX;
    }
    if (tsCount < 2) {
      trailGeo.setDrawRange(0, 0);
      trailMesh.visible = false;
      return;
    }
    let v = 0;
    let o = 0;
    for (let i = 1; i < tsCount; i++) {
      const i0 = (oldest + i - 1) % TRAIL_MAX;
      const i1 = (oldest + i) % TRAIL_MAX;
      const age0 = clamp01((now - tsTime[i0]) / TRAIL_LIFE);
      const age1 = clamp01((now - tsTime[i1]) / TRAIL_LIFE);
      const a0 = Math.pow(1 - age0, 2.0) * strength;
      const a1 = Math.pow(1 - age1, 2.0) * strength;
      const b0 = i0 * 3, t0 = i0 * 3, b1 = i1 * 3;
      // 6 vertices per quad: (b0, t0, b1), (t0, t1, b1)
      for (let k = 0; k < 2; k++) {
        const pts = k === 0
          ? [[tsBase[b0], tsBase[b0 + 1], tsBase[b0 + 2], a0, 0], [tsTip[t0], tsTip[t0 + 1], tsTip[t0 + 2], a0, 1], [tsBase[b1], tsBase[b1 + 1], tsBase[b1 + 2], a1, 0]]
          : [[tsTip[t0], tsTip[t0 + 1], tsTip[t0 + 2], a0, 1], [tsTip[b1], tsTip[b1 + 1], tsTip[b1 + 2], a1, 1], [tsBase[b1], tsBase[b1 + 1], tsBase[b1 + 2], a1, 0]];
        for (const p of pts) {
          trailPos[o++] = p[0]; trailPos[o++] = p[1]; trailPos[o++] = p[2];
          // premultiplied additive ember (no vertex-alpha dependency)
          const fade = Math.min(1.15, p[3]) * (0.08 + 0.92 * p[4]) * 0.048;
          trailCol[v++] = 1.6 * fade; trailCol[v++] = 0.62 * fade; trailCol[v++] = 0.18 * fade;
        }
      }
    }
    const verts = (tsCount - 1) * 6;
    trailGeo.setDrawRange(0, verts);
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.color.needsUpdate = true;
    trailMesh.visible = true;
  }

  // ── main update ──────────────────────────────────────────────────────────
  let plumeX = 0, plumeVX = 0, plumeZ = 0, plumeVZ = 0;
  let prevHeadPos = new THREE.Vector3();

  function update(dt, elapsed, motion) {
    if (typeof elapsed !== 'number') elapsed = (state.time += dt);
    else state.time = elapsed;
    if (motion) setMotion(motion);
    const m = lastMotion;
    dt = Math.min(Math.max(dt || 0, 0), 0.1);

    // ── 1) timers & action events ──────────────────────────────────────────
    const a = state.action;
    let hitToFire = null;
    if (a) {
      const prevT = a.t;
      a.t += dt;
      if (a.type === 'attack' && !a.done) {
        if (!a.firedSwing && prevT < a.track.swingT && a.t >= a.track.swingT) {
          a.firedSwing = true;
          a.trailArmed = true;
          if (cb.onAttackSwing) cb.onAttackSwing({ index: a.index });
        }
        if (!a.firedHit && prevT < a.track.hitT && a.t >= a.track.hitT) {
          a.firedHit = true;
          hitToFire = a.index;
        }
        // queued combo start at cancel window
        if (state.queued && prevT < a.cancelAt && a.t >= a.cancelAt) {
          startAction('attack', (a.index + 1) % 3);
          state.queued = false;
        }
        if (a.t >= a.dur) {
          if (!a.done) {
            a.done = true;
            state.comboResume = (a.index + 1) % 3;
            state.comboTimer = COMBO_GRACE;
          }
        }
      } else if (a.type === 'dodge') {
        if (a.t >= a.dur) a.done = true;
      } else if (a.type === 'hurt') {
        if (a.t >= a.dur) a.done = true;
      } else if (a.type === 'revive') {
        if (a.t >= a.dur) a.done = true;
      } else if (a.type === 'death') {
        if (a.t >= a.dur) a.done = true;
      }
      // clear finished, fully blended actions
      if (a.done && a.type !== 'death' && a.t >= a.dur + a.blendOut) {
        if (state.action === a) state.action = null;
      }
    }
    // combo grace timer
    if (state.comboTimer > 0 && (!state.action || state.action.done)) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.comboResume = -1;
    } else if (state.action && state.action.type === 'attack' && !state.action.done) {
      state.comboTimer = COMBO_GRACE;
    }

    // ── 2) locomotion ──────────────────────────────────────────────────────
    const speed = m.speed || 0;
    const inWater = !!m.inWater;
    const gp = gaitParams(Math.max(speed, 0.2), inWater);
    if (speed > 0.12) {
      state.phase += dt / gp.T;
      while (state.phase >= 1) state.phase -= 1;
    }
    evalLocomotion(locoPose, elapsed, state.phase, speed, !!m.sprinting, inWater);

    // footsteps (distance-driven: triggered on heel strike)
    const activeAction = state.action;
    const locoBlocked = !!activeAction && !activeAction.done;
    if (speed > 0.55 && !locoBlocked) {
      const si = stepIndex(state.phase);
      if (si !== state.stepIdx) {
        state.stepIdx = si;
        const foot = ((si % 2) + 2) % 2 === 0 ? 'L' : 'R';
        _pendingSteps.push(foot);
      }
    } else {
      state.stepIdx = stepIndex(state.phase);
    }

    // ── 3) blend action pose over locomotion ───────────────────────────────
    let actionT = 0;
    let attackE = 0; // rune / trail envelope
    const act = state.action;
    if (act) {
      const tt = Math.min(act.t, act.dur);
      evalTrack(act.track, tt, actPose);
      if (act.done && act.t >= act.dur && Math.abs(actPose[CH.tRx]) > 1.5) {
        actPose[CH.tRx] -= Math.round(actPose[CH.tRx] / (Math.PI * 2)) * Math.PI * 2;
        if (act.track.rollEnd) actPose[CH.pY] = 0.62;
      }
      if (act.type === 'death') {
        if (act.t < act.blendIn) {
          lerpPose(snapPose, actPose, smoothstep(0, act.blendIn, act.t), poseOut);
        } else {
          poseOut.set(actPose);
        }
      } else if (!act.done && act.t < act.blendIn) {
        lerpPose(snapPose, actPose, smoothstep(0, act.blendIn, act.t), poseOut);
      } else if (act.done) {
        const u = clamp01((act.t - act.dur) / act.blendOut);
        lerpPose(locoPose, actPose, 1 - u, poseOut);
      } else {
        poseOut.set(actPose);
      }
      actionT = act.t;
      if (act.type === 'attack' && !act.done) {
        const sw = act.track.swingT, ht = act.track.hitT;
        const up = smoothstep(sw - 0.07, sw + 0.015, act.t);
        const down = 1 - smoothstep(ht + 0.05, ht + 0.2, act.t);
        attackE = Math.max(0, up * down);
      }
    } else {
      poseOut.set(locoPose);
    }

    // ── 4) fire deferred hit callback at the exact impact pose ─────────────
    if (hitToFire !== null && cb.onAttackHit) {
      const track = ATTACKS[hitToFire];
      evalTrack(track, track.hitT, hitPose);
      applyPose(rig, hitPose, group);
      _v1.set(0, 1.12, 0).applyMatrix4(rig.weapon.matrixWorld); // blade ~65% to tip
      group.getWorldQuaternion(_q1);
      _v2.set(0, 0, 1).applyQuaternion(_q1);
      _v2.y = 0;
      if (_v2.lengthSq() < 1e-6) _v2.set(0, 0, 1); else _v2.normalize();
      cb.onAttackHit({
        index: hitToFire,
        origin: new THREE.Vector3(_v1.x, _v1.y, _v1.z),
        forward: new THREE.Vector3(_v2.x, _v2.y, _v2.z),
      });
      // impact cape reaction
      const imp = [
        [0.55, -0.25, 0.5, 0.075],
        [-0.55, -0.2, 0.5, 0.07],
        [0.0, -0.55, 0.35, 0.1],
      ][hitToFire];
      capeImpulseLocal(imp[0], imp[1], imp[2], imp[3], 'lower');
    }

    // ── 5) apply pose & refresh matrices ───────────────────────────────────
    applyPose(rig, poseOut, group);
    finalPose.set(poseOut);
    getSwordWorld(rig, _swBase, _swTip);

    // ── 6) footsteps ───────────────────────────────────────────────────────
    if (_pendingSteps.length) {
      if (cb.onFootstep) {
        for (const foot of _pendingSteps) cb.onFootstep({ foot, inWater, speed });
      }
      _pendingSteps.length = 0;
    }

    // ── 7) blade runes & trail ─────────────────────────────────────────────
    const runeBase = 0.58 + 0.12 * Math.sin(elapsed * 2.2 + 0.6) + 0.06 * Math.sin(elapsed * 5.3);
    materials.blade.emissiveIntensity = runeBase + poseOut[CH.rune] * 0.35 + attackE * 3.0;
    materials.gem.emissiveIntensity = 0.8 + 0.22 * Math.sin(elapsed * 2.6 + 1.1) + attackE * 1.6;

    let trailStrength = 0;
    if (act && act.type === 'attack' && !act.done) {
      const sw = act.track.swingT, ht = act.track.hitT;
      if (act.t >= sw + 0.035 && act.t <= ht + 0.02) {
        pushTrailSample(elapsed);
        trailStrength = 0.8 + attackE * 0.3;
      }
    }
    if (act && act.type === 'attack' && !act.done) {
      updateTrail(elapsed, trailStrength || 0.001);
    } else {
      if (tsCount > 0) {
        updateTrail(elapsed, 0.001);
        if (elapsed - tsTime[(tsHead - 1 + TRAIL_MAX) % TRAIL_MAX] > TRAIL_LIFE) clearTrail();
      } else {
        clearTrail();
      }
    }

    // ── 8) plume lag / sway ────────────────────────────────────────────────
    {
      rig.head.getWorldPosition(_v1);
      // simple spring driven by head velocity + wind
      const hx = _v1.x - prevHeadPos.x, hy = _v1.y - prevHeadPos.y, hz = _v1.z - prevHeadPos.z;
      prevHeadPos.copy(_v1);
      const v = dt > 1e-4 ? 1 / dt : 0;
      const ax = hx * v, ay = hy * v, az = hz * v;
      const sp = speed / 7;
      const windAmt = 0.5 + 0.5 * Math.sin(elapsed * 1.6) + 0.3 * Math.sin(elapsed * 2.9 + 1.2);
      const targetX = -0.16 * sp - clamp((-az * 0.035 + ay * 0.012), -0.5, 0.5) + windAmt * 0.06;
      const targetZ = clamp(ax * 0.028, -0.4, 0.4) + Math.sin(elapsed * 1.25 + 0.4) * 0.07;
      plumeVX += ((targetX - plumeX) * 42 - plumeVX * 7.5) * dt;
      plumeX += plumeVX * dt;
      plumeVZ += ((targetZ - plumeZ) * 38 - plumeVZ * 7.0) * dt;
      plumeZ += plumeVZ * dt;
      rig.plumeMount.rotation.set(clamp(plumeX, -0.55, 0.55), 0, clamp(plumeZ, -0.5, 0.5), 'YXZ');
    }

    // ── 9) cloth simulation ────────────────────────────────────────────────
    {
      group.getWorldPosition(_groundPos);
      const groundY = _groundPos.y;
      const gust = 0.78 + 0.26 * Math.sin(elapsed * 0.63 + 0.5) + 0.12 * Math.sin(elapsed * 1.73 + 1.1) + 0.05 * Math.sin(elapsed * 3.4);
      // add drag from locomotion quickly? handled by world-space inertia + wind
      windVec.copy(baseWind).multiplyScalar(gust * windStrength);
      const colliders = buildColliders();
      const ctx = { wind: windVec, colliders, groundY };
      cape.update(dt, elapsed, ctx);
      tabard.update(dt, elapsed, ctx);
    }

    // extra: gentle harness hooks / custom impulses from options
    if (options.onUpdate) options.onUpdate(api);
  }

  // ── api object ───────────────────────────────────────────────────────────
  const api = {
    group,
    update,
    setMotion,
    attack,
    dodge,
    hurt,
    die,
    revive,
    getState,
    resetCape,
    height: HEIGHT,
    radius: RADIUS,
    dispose,
    // extras (non-contract)
    rig,
    materials,
    model,
    cape,
    tabard,
    debug: { state, getPose: () => finalPose, trailMesh, baseWind, windVec },
  };

  function dispose() {
    group.traverse((o) => {
      if (o.isMesh) {
        if (o.geometry) o.geometry.dispose();
      }
    });
    cape.dispose();
    tabard.dispose();
    trailGeo.dispose();
    trailMat.dispose();
    materialSet.dispose();
    for (const m of model.meshes) {
      if (m.parent) m.parent.remove(m);
    }
    if (group.parent) group.parent.remove(group);
  }

  // initialise: settle cloth in the initial pose
  evalLocomotion(poseOut, 0, 0, 0, false, false);
  applyPose(rig, poseOut, group);
  finalPose.set(poseOut);
  group.updateMatrixWorld(true);
  prevHeadPos.set(0, 1.75, 0);
  rig.head.getWorldPosition(prevHeadPos);
  // warm-start the cape so it hangs naturally on the very first frame
  {
    group.getWorldPosition(_groundPos);
    windVec.copy(baseWind);
    const colliders = buildColliders();
    const ctx = { wind: windVec, colliders, groundY: _groundPos.y };
    for (let i = 0; i < 24; i++) {
      cape.update(1 / 60, i / 60, ctx);
      tabard.update(1 / 60, i / 60, ctx);
    }
  }

  return api;
}

export default createKnight;
