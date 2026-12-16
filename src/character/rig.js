// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — knight rig, pose channels & analytic IK
//  Hierarchy: group → motion → tumble → rigRoot → hips/spine/chest/head/limbs.
//  Animation is authored as a fixed Float32Array of channels (see CH).
//  Legs and both arms are solved with analytic two-bone IK so feet stay planted
//  and the greatsword follows authored grip/blade vectors exactly.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';

export const RIG_PIVOT = 0.62;

export const CH_LIST = [
  // root motion node (translation + rotation about feet origin)
  'mx', 'my', 'mz', 'mRx', 'mRy', 'mRz',
  // tumble node (pivot height + rotation about pivot, for dodge roll / falls)
  'pY', 'tRx', 'tRy', 'tRz',
  // hips offset + rotation
  'hx', 'hy', 'hz', 'hRx', 'hRy', 'hRz',
  // spine / chest / neck / head
  'sRx', 'sRy', 'sRz', 'cRx', 'cRy', 'cRz', 'nRx', 'nRy', 'nRz', 'hdRx', 'hdRy', 'hdRz',
  // feet IK targets in rigRoot space (ankle position) + foot euler (YXZ)
  'lfx', 'lfy', 'lfz', 'lfRx', 'lfRy', 'lfRz',
  'rfx', 'rfy', 'rfz', 'rfRx', 'rfRy', 'rfRz',
  // left arm FK (upper, fore, hand local euler)
  'laUx', 'laUy', 'laUz', 'laFx', 'laFy', 'laFz', 'laHx', 'laHy', 'laHz',
  // sword pose in rigRoot space: grip centre, blade dir, edge dir, two-hand weight
  'gx', 'gy', 'gz', 'dx', 'dy', 'dz', 'ex', 'ey', 'ez', 'two',
  // extra rune glow (0..1)
  'rune',
];
export const NCH = CH_LIST.length;
export const CH = {};
CH_LIST.forEach((n, i) => { CH[n] = i; });

/** Rest channel values (heroic ready stance, sword carried on the right shoulder). */
export const BASE_POSE = {
  mx: 0, my: 0, mz: 0, mRx: 0, mRy: 0, mRz: 0,
  pY: RIG_PIVOT, tRx: 0, tRy: 0, tRz: 0,
  hx: 0, hy: -0.045, hz: 0, hRx: 0, hRy: 0, hRz: 0,
  sRx: 0.045, sRy: -0.06, sRz: 0.015,
  cRx: 0.03, cRy: -0.1, cRz: -0.02,
  nRx: -0.02, nRy: 0.08, nRz: 0.015,
  hdRx: -0.02, hdRy: 0.12, hdRz: 0.02,
  lfx: 0.155, lfy: 0.11, lfz: 0.055, lfRx: 0, lfRy: 0.2, lfRz: 0,
  rfx: -0.165, rfy: 0.11, rfz: -0.055, rfRx: 0, rfRy: -0.24, rfRz: 0,
  laUx: -0.1, laUy: 0.0, laUz: 0.14, laFx: -0.32, laFy: 0, laFz: 0.0, laHx: 0.05, laHy: 0, laHz: -0.08,
  // sword resting on the right shoulder, blade rising back-right
  gx: -0.315, gy: 1.245, gz: 0.075,
  dx: -0.32, dy: 0.62, dz: -0.72,
  ex: 0.35, ey: 0.78, ez: 0.52,
  two: 0,
  rune: 0,
};

export function makePose(overrides = null, base = BASE_POSE) {
  const p = new Float32Array(NCH);
  if (overrides) {
    for (let i = 0; i < NCH; i++) {
      const n = CH_LIST[i];
      p[i] = n in overrides ? overrides[n] : (base[n] ?? 0);
    }
  } else {
    for (let i = 0; i < NCH; i++) p[i] = base[CH_LIST[i]] ?? 0;
  }
  return p;
}

export function copyPose(src, dst) {
  dst.set(src);
  return dst;
}
export function lerpPose(a, b, t, out) {
  for (let i = 0; i < NCH; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

// temp math objects (module-level, no per-frame allocations)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _q4 = new THREE.Quaternion();
const _q5 = new THREE.Quaternion();
const _q6 = new THREE.Quaternion();
const _e1 = new THREE.Euler();
const _m1 = new THREE.Matrix4();
const DOWN = new THREE.Vector3(0, -1, 0);
const _invRx90 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const _swordInHand = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));

// rest offsets
const REST = {
  hips: [0, 0.99, 0],
  spine: [0, 0.11, 0],
  chest: [0, 0.15, 0],
  neck: [0, 0.27, 0.005],
  head: [0, 0.09, 0.01],
  upperArmL: [0.238, 0.225, 0.0],
  upperArmR: [-0.238, 0.225, 0.0],
  foreArmY: -0.30,
  handY: -0.265,
  thighL: [0.105, -0.055, 0],
  thighR: [-0.105, -0.055, 0],
  shinY: -0.42,
  footY: -0.405,
};
export const ARM_L1 = 0.30, ARM_L2 = 0.265;
export const LEG_L1 = 0.42, LEG_L2 = 0.405;
export const HAND_OFFSET = 0.07;      // right hand sits this far up-grip from sword origin
export const LHAND_OFFSET = 0.072;    // left hand sits this far down-grip
export const SWORD_ORIGIN_IN_HAND = -HAND_OFFSET;

// cape anchor rest offsets from chest origin
export const CAPE_ANCHORS_LOCAL = [
  [-0.246, 0.188, -0.142],
  [-0.128, 0.222, -0.176],
  [0.0, 0.236, -0.19],
  [0.128, 0.222, -0.176],
  [0.246, 0.188, -0.142],
];

export function createRig() {
  const group = new THREE.Group();
  group.name = 'KnightRoot';

  const motion = new THREE.Group(); motion.name = 'motion';
  const tumble = new THREE.Group(); tumble.name = 'tumble';
  const rigRoot = new THREE.Group(); rigRoot.name = 'rigRoot';
  group.add(motion); motion.add(tumble); tumble.add(rigRoot);
  tumble.position.set(0, RIG_PIVOT, 0);
  rigRoot.position.set(0, -RIG_PIVOT, 0);

  const node = (name, parent, x = 0, y = 0, z = 0) => {
    const n = new THREE.Group();
    n.name = name;
    n.position.set(x, y, z);
    parent.add(n);
    return n;
  };

  const hips = node('hips', rigRoot, ...REST.hips);
  const spine = node('spine', hips, ...REST.spine);
  const chest = node('chest', spine, ...REST.chest);
  const neck = node('neck', chest, ...REST.neck);
  const head = node('head', neck, ...REST.head);

  const upperArmL = node('upperArmL', chest, ...REST.upperArmL);
  const foreArmL = node('foreArmL', upperArmL, 0, REST.foreArmY, 0);
  const handL = node('handL', foreArmL, 0, REST.handY, 0);
  const upperArmR = node('upperArmR', chest, ...REST.upperArmR);
  const foreArmR = node('foreArmR', upperArmR, 0, REST.foreArmY, 0);
  const handR = node('handR', foreArmR, 0, REST.handY, 0);

  const thighL = node('thighL', hips, ...REST.thighL);
  const shinL = node('shinL', thighL, 0, REST.shinY, 0);
  const footL = node('footL', shinL, 0, REST.footY, 0);
  const thighR = node('thighR', hips, ...REST.thighR);
  const shinR = node('shinR', thighR, 0, REST.shinY, 0);
  const footR = node('footR', shinR, 0, REST.footY, 0);

  // weapon mount (sword group is attached here; origin at grip centre)
  const weapon = node('weapon', handR, 0, 0, SWORD_ORIGIN_IN_HAND);
  weapon.quaternion.copy(_swordInHand);

  // plume mount at the back of the crown
  const plumeMount = node('plumeMount', head, 0, 0.25, -0.09);

  // cape anchors on the upper back
  const capeAnchors = CAPE_ANCHORS_LOCAL.map((p, i) => {
    const a = new THREE.Object3D();
    a.name = `capeAnchor${i}`;
    a.position.set(p[0], p[1], p[2]);
    chest.add(a);
    return a;
  });

  // non-animated sash / tabard attachment points (hips & chest)
  const tabardTopL = new THREE.Object3D(); tabardTopL.position.set(0.07, 0.02, 0.155); chest.add(tabardTopL);
  const tabardTopR = new THREE.Object3D(); tabardTopR.position.set(-0.07, 0.02, 0.155); chest.add(tabardTopR);
  const tabardTopC = new THREE.Object3D(); tabardTopC.position.set(0, -0.03, 0.165); spine.add(tabardTopC);

  const rig = {
    group, motion, tumble, rigRoot,
    hips, spine, chest, neck, head,
    upperArmL, foreArmL, handL, upperArmR, foreArmR, handR,
    thighL, shinL, footL, thighR, shinR, footR,
    weapon, plumeMount, capeAnchors, tabardTopL, tabardTopR, tabardTopC,
    debugReach: 0,
  };
  return rig;
}

/** Analytic two-bone IK in world space. Returns joint world position in outJoint. */
function twoBoneIK(rootPos, targetPos, l1, l2, poleDir, outJoint) {
  _v1.subVectors(targetPos, rootPos);
  let d = _v1.length();
  if (d < 1e-5) { _v1.set(0, -1, 0); d = 1e-5; }
  _v1.multiplyScalar(1 / d); // u
  const dc = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.02), l1 + l2 - 0.006);
  const cosA = (l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc);
  const a = Math.acos(Math.min(1, Math.max(-1, cosA)));
  // perpendicular pole component
  _v2.copy(poleDir).addScaledVector(_v1, -poleDir.dot(_v1));
  if (_v2.lengthSq() < 1e-6) {
    _v2.set(0, 0, 1).addScaledVector(_v1, -_v1.z);
    if (_v2.lengthSq() < 1e-6) _v2.set(1, 0, 0);
  }
  _v2.normalize();
  outJoint.copy(rootPos).addScaledVector(_v1, l1 * Math.cos(a)).addScaledVector(_v2, l1 * Math.sin(a));
  // actual reachable end (clamped target)
  _v3.copy(rootPos).addScaledVector(_v1, dc);
  return { reach: d - dc, end: _v3 };
}

/** Build the sword quaternion (rigRoot-local space) from blade + edge vectors. */
function swordQuat(dir, edge, out) {
  _v4.copy(dir).normalize();
  _v5.copy(edge).addScaledVector(_v4, -edge.dot(_v4));
  if (_v5.lengthSq() < 1e-6) {
    _v5.set(1, 0, 0).addScaledVector(_v4, -_v4.x);
    if (_v5.lengthSq() < 1e-6) _v5.set(0, 0, 1);
  }
  _v5.normalize();
  const zx = _v5.y * _v4.z - _v5.z * _v4.y;
  const zy = _v5.z * _v4.x - _v5.x * _v4.z;
  const zz = _v5.x * _v4.y - _v5.y * _v4.x;
  _v1.set(_v5.x, _v5.y, _v5.z);       // X
  _v2.copy(_v4);                      // Y
  _v3.set(zx, zy, zz);                // Z = X × Y
  _m1.makeBasis(_v1, _v2, _v3);
  out.setFromRotationMatrix(_m1);
  return out;
}

const _hipW = new THREE.Vector3();
const _tgtW = new THREE.Vector3();
const _jointW = new THREE.Vector3();
const _poleW = new THREE.Vector3();
const _rootW = new THREE.Vector3();
const _qR = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _qSwordL = new THREE.Quaternion();
const _qSwordW = new THREE.Quaternion();
const _qHandW = new THREE.Quaternion();
const _qU = new THREE.Quaternion();
const _qF = new THREE.Quaternion();
const _qH = new THREE.Quaternion();
const _qUf = new THREE.Quaternion();
const _qFf = new THREE.Quaternion();
const _qHf = new THREE.Quaternion();
const _poleLocal = new THREE.Vector3();
const _footQ = new THREE.Quaternion();
const _gripW = new THREE.Vector3();
const _bladeW = new THREE.Vector3();

/**
 * Apply a pose buffer to the rig, solving IK for legs & arms.
 * Requires group's world matrix to be current (or updates it itself).
 */
export function applyPose(rig, pose, group) {
  const p = pose;
  // 1) root & torso FK
  rig.motion.position.set(p[CH.mx], p[CH.my], p[CH.mz]);
  rig.motion.rotation.set(p[CH.mRx], p[CH.mRy], p[CH.mRz], 'YXZ');
  rig.tumble.position.set(0, p[CH.pY], 0);
  rig.tumble.rotation.set(p[CH.tRx], p[CH.tRy], p[CH.tRz], 'YXZ');
  rig.hips.position.set(REST.hips[0] + p[CH.hx], REST.hips[1] + p[CH.hy], REST.hips[2] + p[CH.hz]);
  rig.hips.rotation.set(p[CH.hRx], p[CH.hRy], p[CH.hRz], 'YXZ');
  rig.spine.rotation.set(p[CH.sRx], p[CH.sRy], p[CH.sRz], 'YXZ');
  rig.chest.rotation.set(p[CH.cRx], p[CH.cRy], p[CH.cRz], 'YXZ');
  rig.neck.rotation.set(p[CH.nRx], p[CH.nRy], p[CH.nRz], 'YXZ');
  rig.head.rotation.set(p[CH.hdRx], p[CH.hdRy], p[CH.hdRz], 'YXZ');

  // left arm FK baseline
  rig.upperArmL.rotation.set(p[CH.laUx], p[CH.laUy], p[CH.laUz], 'YXZ');
  rig.foreArmL.rotation.set(p[CH.laFx], p[CH.laFy], p[CH.laFz], 'YXZ');
  rig.handL.rotation.set(p[CH.laHx], p[CH.laHy], p[CH.laHz], 'YXZ');

  // reset IK-driven limbs to rest so their world positions are sane before first update
  rig.upperArmR.rotation.set(0, 0, 0);
  rig.foreArmR.rotation.set(0, 0, 0);
  rig.handR.rotation.set(0, 0, 0);
  rig.thighL.rotation.set(0, 0, 0); rig.shinL.rotation.set(0, 0, 0); rig.footL.rotation.set(0, 0, 0);
  rig.thighR.rotation.set(0, 0, 0); rig.shinR.rotation.set(0, 0, 0); rig.footR.rotation.set(0, 0, 0);

  group.updateMatrixWorld(true);

  rig.rigRoot.getWorldQuaternion(_qR);
  rig.rigRoot.getWorldPosition(_rootW);

  // 2) legs
  const solveLeg = (thigh, shin, foot, side, tx, ty, tz, frx, fry, frz) => {
    thigh.getWorldPosition(_hipW);
    _tgtW.set(tx, ty, tz);
    rig.rigRoot.localToWorld(_tgtW);
    // knee pole: forward (+Z), slightly outward
    _poleLocal.set(side * 0.28, 0.05, 1.0).applyQuaternion(_qR);
    const res = twoBoneIK(_hipW, _tgtW, LEG_L1, LEG_L2, _poleLocal, _jointW);
    // thigh world quat
    _v4.subVectors(_jointW, _hipW).normalize();
    _qU.setFromUnitVectors(DOWN, _v4);
    // shin world quat
    _v5.subVectors(res.end, _jointW).normalize();
    _qF.setFromUnitVectors(DOWN, _v5);
    // foot world quat
    _e1.set(frx, fry, frz, 'YXZ');
    _footQ.setFromEuler(_e1);
    _qH.copy(_qR).multiply(_footQ);
    // convert to local
    thigh.parent.getWorldQuaternion(_qParent);
    thigh.quaternion.copy(_qParent.invert()).multiply(_qU);
    shin.quaternion.copy(_qU.invert()).multiply(_qF);
    foot.quaternion.copy(_qF.invert()).multiply(_qH);
  };
  solveLeg(rig.thighL, rig.shinL, rig.footL, 1, p[CH.lfx], p[CH.lfy], p[CH.lfz], p[CH.lfRx], p[CH.lfRy], p[CH.lfRz]);
  solveLeg(rig.thighR, rig.shinR, rig.footR, -1, p[CH.rfx], p[CH.rfy], p[CH.rfz], p[CH.rfRx], p[CH.rfRy], p[CH.rfRz]);

  // 3) sword pose → right hand target & orientation
  _gripW.set(p[CH.gx], p[CH.gy], p[CH.gz]);
  _v1.set(p[CH.dx], p[CH.dy], p[CH.dz]).normalize();
  _bladeW.copy(_v1);
  _v2.set(p[CH.ex], p[CH.ey], p[CH.ez]);
  swordQuat(_v1, _v2, _qSwordL);
  _qSwordW.copy(_qR).multiply(_qSwordL);
  // right hand: upper grip
  _v3.copy(_gripW).addScaledVector(_bladeW, HAND_OFFSET);
  _tgtW.copy(_v3);
  rig.rigRoot.localToWorld(_tgtW);
  // target orientation: hand local Z = blade, X = edge
  _qHandW.copy(_qSwordW).multiply(_invRx90);

  const solveArm = (upper, fore, hand, side, targetW, handQW, elbowDown = 0.55) => {
    upper.getWorldPosition(_v4);
    // elbow pole: back, out, down
    _poleLocal.set(side * 0.72, -elbowDown, -0.68).applyQuaternion(_qR);
    const res = twoBoneIK(_v4, targetW, ARM_L1, ARM_L2, _poleLocal, _jointW);
    _v5.subVectors(_jointW, _v4).normalize();
    _qU.setFromUnitVectors(DOWN, _v5);
    _v5.subVectors(res.end, _jointW).normalize();
    _qF.setFromUnitVectors(DOWN, _v5);
    upper.parent.getWorldQuaternion(_qParent);
    upper.quaternion.copy(_qParent.invert()).multiply(_qU);
    fore.quaternion.copy(_qU.invert()).multiply(_qF);
    hand.quaternion.copy(_qF.invert()).multiply(handQW);
    return res.reach;
  };
  const rReach = solveArm(rig.upperArmR, rig.foreArmR, rig.handR, -1, _tgtW, _qHandW);
  rig.debugReach = Math.max(rReach > 0 ? rReach : 0, rig.debugReach * 0.9);

  // 4) left arm: blend FK with two-handed IK
  const two = Math.min(1, Math.max(0, p[CH.two]));
  rig.upperArmL.getWorldQuaternion(_qUf);
  rig.foreArmL.getWorldQuaternion(_qFf);
  rig.handL.getWorldQuaternion(_qHf);
  if (two > 0.001) {
    // left hand target: lower grip
    _v3.copy(_gripW).addScaledVector(_bladeW, -LHAND_OFFSET);
    _tgtW.copy(_v3);
    rig.rigRoot.localToWorld(_tgtW);
    const lReach = solveArm(rig.upperArmL, rig.foreArmL, rig.handL, 1, _tgtW, _qHandW, 0.65);
    rig.debugReach = Math.max(lReach > 0 ? lReach : 0, rig.debugReach * 0.9);
    // read IK world quats
    _qU.copy(rig.upperArmL.quaternion); // local — instead re-derive from world
    rig.upperArmL.getWorldQuaternion(_qU);
    rig.foreArmL.getWorldQuaternion(_qF);
    rig.handL.getWorldQuaternion(_qH);
    // slerp FK ↔ IK in world space
    _qUf.slerp(_qU, two);
    _qFf.slerp(_qF, two);
    _qHf.slerp(_qH, two);
    rig.chest.getWorldQuaternion(_qParent);
    rig.upperArmL.quaternion.copy(_qParent.invert()).multiply(_qUf);
    rig.foreArmL.quaternion.copy(_qUf.invert()).multiply(_qFf);
    rig.handL.quaternion.copy(_qFf.invert()).multiply(_qHf);
  }

  group.updateMatrixWorld(true);
}

/** World-space blade endpoints (for trail, hit origin). Call after applyPose. */
export function getSwordWorld(rig, outBase, outTip) {
  const w = rig.weapon;
  outBase.set(0, 1.32, 0).applyMatrix4(w.matrixWorld);
  outTip.set(0, 1.68, 0).applyMatrix4(w.matrixWorld);
  return { base: outBase, tip: outTip };
}

export { _q1 as _tmpQ, _v1 as _tmpV1, _v2 as _tmpV2, _v3 as _tmpV3 };
