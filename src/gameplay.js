// World interactions and objectives: the three Eclipse beacons, the altar and
// the Drowned Crown. Player vitals live in main.js; this module owns the ritual
// props, state, prompts, markers and objective text.
import * as THREE from 'three';
import { WORLD, clamp, smoothstep } from './config.js';
import { rng } from './core/utils.js';

// ── Small procedural helpers ────────────────────────────────────────────────
function makeStoneTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const rand = rng(771);
  const base = Array.from({ length: 16 }, () => rand());
  const sm = (t) => t * t * (3 - 2 * t);
  const vn = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = sm(x - xi), fy = sm(y - yi);
    const v = (ix, iy) => base[((iy & 3) * 4 + (ix & 3))];
    return (v(xi, yi) * (1 - fx) + v(xi + 1, yi) * fx) * (1 - fy) + (v(xi, yi + 1) * (1 - fx) + v(xi + 1, yi + 1) * fx) * fy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let n = 0, amp = 0.55, fx = (x / size) * 6, fy = (y / size) * 6;
      for (let o = 0; o < 4; o++) { n += amp * vn(fx, fy); fx *= 2.07; fy *= 2.07; amp *= 0.5; }
      const crack = Math.abs(vn((x / size) * 9 + 3, (y / size) * 9)) < 0.035 ? -0.12 : 0;
      const v = clamp(0.32 + n * 0.42 + crack, 0.06, 0.9);
      const i = (y * size + x) * 4;
      img.data[i] = Math.floor(v * 255 * 0.94);
      img.data[i + 1] = Math.floor(v * 255 * 0.9);
      img.data[i + 2] = Math.floor(v * 255 * 0.82);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(2, 2);
  return t;
}

function makeRuneBandTexture() {
  const w = 512, h = 64;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  const rand = rng(4411);
  for (let k = 0; k < 18; k++) {
    const cx = 16 + k * 27.5;
    g.save();
    g.translate(cx, h / 2);
    g.rotate((rand() - 0.5) * 0.25);
    const strokes = 3 + Math.floor(rand() * 3);
    for (let s = 0; s < strokes; s++) {
      const x1 = (rand() - 0.5) * 15, y1 = (rand() - 0.5) * 30;
      const x2 = (rand() - 0.5) * 15, y2 = (rand() - 0.5) * 30;
      g.beginPath();
      g.moveTo(x1, y1);
      if (rand() > 0.5) g.lineTo(x1 + (rand() - 0.5) * 8, y2);
      g.lineTo(x2, y2);
      g.stroke();
    }
    g.beginPath();
    g.arc(0, 0, 11 + rand() * 3, 0, Math.PI * 1.35);
    g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeGlowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,244,214,1)');
  grad.addColorStop(0.22, 'rgba(255,208,140,0.75)');
  grad.addColorStop(0.5, 'rgba(255,158,70,0.24)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createGameplay({ scene, atmosphere, onEvent = () => {} }) {
  const group = new THREE.Group();
  group.name = 'Gameplay';
  scene.add(group);

  const stoneTex = makeStoneTexture();
  const runeTex = makeRuneBandTexture();
  const glowTex = makeGlowTexture();

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    bumpMap: stoneTex,
    bumpScale: 0.09,
    color: 0x8a8272,
    roughness: 0.86,
    metalness: 0.04,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x5a564c,
    roughness: 0.9,
    metalness: 0.02,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x6d5633,
    roughness: 0.36,
    metalness: 0.88,
    envMapIntensity: 1.1,
  });
  const coalMat = new THREE.MeshStandardMaterial({
    color: 0x1a1410,
    roughness: 0.92,
    metalness: 0.0,
    emissive: 0xff5a18,
    emissiveIntensity: 0.0,
  });
  const runeMatProto = new THREE.MeshBasicMaterial({
    map: runeTex,
    color: new THREE.Color(0x6b9bc2),
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const beacons = WORLD.beacons.map((b) => ({ ...b, lit: false, ringGroup: null, runeMats: [], coal: null, promptPulse: 0, fire: null }));
  const beaconsById = new Map(beacons.map((b) => [b.id, b]));

  // ── Build beacon monuments ────────────────────────────────────────────────
  for (const b of beacons) {
    const isAltar = b.id === 'altar';
    const H = isAltar ? 1.12 : 1.52;
    const root = new THREE.Group();
    root.position.set(b.x, b.baseY, b.z);
    group.add(root);

    // Stepped octagonal plinth.
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.22, 0.34, 8), darkStoneMat);
    base.position.y = 0.17;
    root.add(base);
    const step2 = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.96, 0.22, 8), stoneMat);
    step2.position.y = 0.45;
    root.add(step2);
    // Fluted shaft.
    const shaftH = H - 1.08;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.6, shaftH, 8, 2), stoneMat);
    shaft.position.y = 0.56 + shaftH / 2;
    root.add(shaft);
    // Carved collar.
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.06, 6, 12), darkStoneMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.56 + shaftH * 0.55;
    root.add(collar);
    // Bronze bowl via lathe.
    const bowlProfile = [
      new THREE.Vector2(0.34, 0.0), new THREE.Vector2(0.5, 0.05), new THREE.Vector2(0.67, 0.16),
      new THREE.Vector2(0.78, 0.3), new THREE.Vector2(0.73, 0.36), new THREE.Vector2(0.64, 0.31),
      new THREE.Vector2(0.58, 0.2), new THREE.Vector2(0.48, 0.13),
    ];
    const bowlH = H - 1.08 - shaftH + 0.36; // fixed visual height
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlProfile.map((p) => p.clone()), 18), bronzeMat);
    bowl.position.y = H - 0.37;
    bowl.scale.set(1, 1.0, 1);
    root.add(bowl);
    // Rim ring.
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.745, 0.045, 6, 22), bronzeMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = H - 0.015;
    root.add(rim);
    // Glowing coals.
    const coalGeo = new THREE.IcosahedronGeometry(0.14, 0);
    const coalGroup = new THREE.Group();
    const cr = rng(100 + b.x * 7);
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(coalGeo, coalMat.clone());
      const a = (i / 9) * Math.PI * 2 + cr() * 0.5;
      const rad = 0.12 + cr() * 0.38;
      m.position.set(Math.cos(a) * rad, 0.06 + cr() * 0.1, Math.sin(a) * rad);
      m.rotation.set(cr() * 3, cr() * 3, cr() * 3);
      m.scale.setScalar(0.6 + cr() * 0.8);
      coalGroup.add(m);
    }
    coalGroup.position.y = H - 0.26;
    root.add(coalGroup);
    b.coal = coalGroup;

    // Rune band around the shaft.
    const bandH = 0.34;
    const bandGeo = new THREE.CylinderGeometry(0.535, 0.575, bandH, 24, 1, true);
    const bandMat = runeMatProto.clone();
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = 0.56 + shaftH * 0.5;
    band.layers.set(0);
    root.add(band);
    b.runeMats.push(bandMat);

    // Floating rune rings above the bowl.
    const ringGroup = new THREE.Group();
    ringGroup.position.y = H + 0.62;
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x8a7346,
      roughness: 0.32,
      metalness: 0.9,
      emissive: 0x4f7fa8,
      emissiveIntensity: 0.55,
    });
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.028, 6, 40), ringMat);
    ring1.rotation.x = Math.PI / 2;
    ringGroup.add(ring1);
    const ringMat2 = ringMat.clone();
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.018, 5, 48), ringMat2);
    ring2.rotation.x = Math.PI / 2 + 0.35;
    ring2.rotation.z = 0.25;
    ringGroup.add(ring2);
    // Tiny rune notches around the first ring.
    const notchGeo = new THREE.BoxGeometry(0.035, 0.07, 0.035);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const n = new THREE.Mesh(notchGeo, ringMat);
      n.position.set(Math.cos(a) * 0.56, 0, Math.sin(a) * 0.56);
      n.rotation.y = -a;
      ringGroup.add(n);
    }
    root.add(ringGroup);
    b.ringGroup = ringGroup;
    b.ringMats = [ringMat, ringMat2];

    // Soft glow sprite above the bowl (visible when lit, subtle pulse when dormant).
    const haloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(0x7fa9cc),
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(0, H + 0.4, 0);
    halo.scale.setScalar(2.2);
    halo.layers.set(1);
    root.add(halo);
    b.halo = halo;

    // Fire (unlit until kindled).
    b.flameY = b.baseY + H + 0.04;
    b.fire = atmosphere.addFire({
      id: `beacon-${b.id}`,
      x: b.x,
      y: b.flameY,
      z: b.z,
      scale: isAltar ? 1.05 : 1.2,
      color: 0xffa24a,
      intensity: isAltar ? 68 : 62,
      distance: 24,
      lit: false,
    });

    // Mossy rubble at the foot.
    const rr = rng(300 + Math.abs(b.x) * 13);
    for (let i = 0; i < 4; i++) {
      const a = rr() * Math.PI * 2;
      const r = 1.05 + rr() * 0.45;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14 + rr() * 0.16, 0), darkStoneMat);
      rock.position.set(Math.cos(a) * r, 0.08 + rr() * 0.08, Math.sin(a) * r);
      rock.rotation.set(rr() * 3, rr() * 3, rr() * 3);
      root.add(rock);
    }

    root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    b.root = root;
  }

  // ── The Drowned Crown above the altar ─────────────────────────────────────
  const crown = new THREE.Group();
  crown.position.set(0, 5.4, -72.2);
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xc9a253,
    roughness: 0.26,
    metalness: 0.95,
    emissive: 0xff9a3a,
    emissiveIntensity: 0.0,
    envMapIntensity: 1.4,
  });
  const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.07, 8, 48), crownMat);
  crownRing.rotation.x = Math.PI / 2;
  crown.add(crownRing);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const tine = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.62 + (i % 2) * 0.22, 5), crownMat);
    tine.position.set(Math.cos(a) * 0.72, 0.34, Math.sin(a) * 0.72);
    tine.rotation.z = -Math.cos(a) * 0.22;
    tine.rotation.x = Math.sin(a) * 0.22;
    crown.add(tine);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 1.6, 0.55), toneMapped: false }));
    gem.position.set(Math.cos(a) * 0.72, 0.06, Math.sin(a) * 0.72);
    crown.add(gem);
  }
  const crownHaloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color(0xffc070),
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const crownHalo = new THREE.Sprite(crownHaloMat);
  crownHalo.scale.setScalar(4.6);
  crownHalo.layers.set(1);
  crown.add(crownHalo);
  crown.visible = false;
  crown.layers.set(0);
  crown.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.layers.set(0); } });
  crownHalo.layers.set(1);
  group.add(crown);

  let crownReveal = 0;
  let crownTarget = 0;

  // ── State ────────────────────────────────────────────────────────────────
  const state = {
    bossDead: false,
    allLit: false,
    ended: false,
    claimed: false,
    lastArea: 'court',
  };

  const _v = new THREE.Vector3();

  function fireEvent(type, payload) {
    try { onEvent(type, payload); } catch (e) { console.error('[gameplay event]', e); }
  }

  function litCount() {
    let n = 0;
    for (const b of beacons) if (b.lit) n++;
    return n;
  }

  function allLit() {
    return beacons.every((b) => b.lit);
  }

  function ignite(id) {
    const b = beaconsById.get(id);
    if (!b || b.lit) return false;
    if (id === 'altar' && !state.bossDead) {
      fireEvent('blocked', { id, reason: 'warden' });
      return false;
    }
    b.lit = true;
    b.promptPulse = 1;
    b.fire.setLit(true);
    atmosphere.burstEmbers(b.x, b.flameY + 0.15, b.z, 44, 0xffb45a, 4.0);
    const count = litCount();
    fireEvent('beacon-lit', { id, beacon: b, count, total: beacons.length });
    if (count === beacons.length) {
      state.allLit = true;
      crownTarget = 1;
      crown.visible = true;
      atmosphere.burstEmbers(0, 4.4, -72.2, 70, 0xffc978, 5.0);
      fireEvent('all-beacons', { count, total: beacons.length });
    }
    return true;
  }

  function setBossDead(v) {
    state.bossDead = !!v;
    if (state.bossDead && !state.allLit) {
      fireEvent('boss-dead', {});
    }
  }

  function claimCrown() {
    if (state.claimed) return false;
    state.claimed = true;
    state.ended = true;
    crownTarget = 2;
    fireEvent('altar-claim', {});
    return true;
  }

  // ── Prompts & interactions ────────────────────────────────────────────────
  const ALTAR_POS = { x: 0, z: WORLD.nave.altarZ + 0.6, radius: 4.1 };

  function getPrompt(playerPos) {
    if (state.ended) return null;
    // Altar takes priority when close.
    const dAltar = Math.hypot(playerPos.x - ALTAR_POS.x, playerPos.z - ALTAR_POS.z);
    let best = null;
    for (const b of beacons) {
      if (b.lit) continue;
      const d = Math.hypot(playerPos.x - b.x, playerPos.z - b.z);
      if (d <= b.radius) {
        const blocked = b.id === 'altar' && !state.bossDead;
        const cand = { kind: 'beacon', id: b.id, dist: d, text: blocked ? 'The Warden bars the flame' : 'Kindle the Pyre', key: 'E', blocked };
        if (!best || d < best.dist) best = cand;
      }
    }
    if (dAltar <= ALTAR_POS.radius) {
      let text;
      if (state.allLit) text = 'Claim the Drowned Crown';
      else text = 'Examine the Altar';
      const cand = { kind: 'altar', dist: dAltar, text, key: 'E', blocked: state.allLit && !state.bossDead };
      if (!best || dAltar < best.dist + 0.5) best = cand;
    }
    return best;
  }

  function interact(playerPos) {
    if (state.ended) return;
    const p = getPrompt(playerPos);
    if (!p) return;
    if (p.kind === 'beacon') {
      if (p.id === 'altar' && !state.bossDead) {
        fireEvent('blocked', {
          id: 'altar',
          title: 'The Warden Bars the Flame',
          body: 'The Drowned Warden still keeps its vigil before the altar. Strike it down, and the last pyre will answer.',
        });
        return;
      }
      ignite(p.id);
      return;
    }
    if (p.kind === 'altar') {
      if (state.allLit && state.bossDead) {
        claimCrown();
      } else if (!state.bossDead) {
        fireEvent('lore', {
          kicker: 'The Altar',
          title: 'A Crown Beneath the Tide',
          body: "The Warden's oath still binds the altar. No flame may crown the unworthy while it stands.",
        });
      } else {
        fireEvent('lore', {
          kicker: 'The Altar',
          title: 'Three Flames, One Crown',
          body: 'The Drowned Crown waits above the altar. Kindle the three Eclipse pyres, and the way will open.',
        });
      }
    }
  }

  function getObjective() {
    if (state.ended) return 'The Eclipse awakens';
    const n = litCount();
    if (state.allLit) return 'Claim the Drowned Crown at the Altar';
    if (n === 0) return 'Kindle the three Eclipse pyres';
    return `Kindle the Eclipse pyres · ${n} / ${beacons.length}`;
  }

  function getMarkers() {
    const out = [];
    if (state.ended) return out;
    for (const b of beacons) {
      if (!b.lit) out.push({ x: b.x, z: b.z, kind: 'beacon', id: b.id, active: true });
    }
    if (state.allLit) out.push({ x: ALTAR_POS.x, z: ALTAR_POS.z, kind: 'altar', id: 'altar', active: true });
    return out;
  }

  function update(dt, elapsed, playerPos, camera) {
    const t = elapsed;
    for (const b of beacons) {
      const lit = b.lit;
      const pulse = 0.5 + 0.5 * Math.sin(t * (lit ? 2.2 : 1.0) + b.x * 1.3);
      // Rune rings.
      if (b.ringGroup) {
        b.ringGroup.rotation.y = t * (lit ? 0.85 : 0.22) + b.x;
        b.ringGroup.position.y = (b.id === 'altar' ? 1.12 : 1.52) + 0.62 + Math.sin(t * 0.9 + b.x) * 0.05;
        const mat = b.ringMats[0];
        const mat2 = b.ringMats[1];
        const targetCol = lit ? 0xffb352 : 0x5f8fb8;
        mat.emissive.setHex(targetCol);
        mat2.emissive.setHex(targetCol);
        mat.emissiveIntensity = lit ? 3.6 + pulse * 1.6 : 0.45 + pulse * 0.35;
        mat2.emissiveIntensity = lit ? 2.4 + pulse * 1.0 : 0.3 + pulse * 0.25;
        mat.color.setHex(lit ? 0xb08844 : 0x7b8790);
        mat2.color.setHex(lit ? 0xb08844 : 0x7b8790);
      }
      // Coal glow.
      if (b.coal) {
        for (const m of b.coal.children) {
          m.material.emissiveIntensity = lit ? 3.2 + pulse * 1.4 : 0.06 + pulse * 0.08;
          m.material.emissive.setHex(lit ? 0xff7a22 : 0x4a6f8c);
        }
      }
      // Rune band.
      for (const rm of b.runeMats) {
        rm.opacity = lit ? 0.95 : 0.38 + pulse * 0.14;
        rm.color.setHex(lit ? 0xffc070 : 0x79a9cc);
      }
      // Halo.
      if (b.halo) {
        const base = lit ? 0.55 : 0.16;
        b.halo.material.opacity = base * (0.62 + pulse * 0.30);
        b.halo.material.color.setHex(lit ? 0xffb055 : 0x6f9cc4);
        b.halo.scale.setScalar((lit ? 4.2 : 2.0) + pulse * 0.4);
        b.halo.position.y = (b.id === 'altar' ? 1.12 : 1.52) + (lit ? 0.9 : 0.4);
      }
      b.promptPulse = Math.max(0, b.promptPulse - dt);
    }

    // Crown reveal.
    crownReveal += (crownTarget - crownReveal) * Math.min(1, dt * 1.6);
    if (crown.visible) {
      crown.position.y = 5.4 + Math.sin(t * 0.8) * 0.12 + (1 - crownReveal) * -0.6;
      crown.rotation.y = t * 0.35;
      crownMat.emissiveIntensity = crownReveal * (2.4 + 0.7 * Math.sin(t * 2.4));
      crownHaloMat.opacity = crownReveal * (0.42 + 0.12 * Math.sin(t * 2.0));
      const s = 1 + crownReveal * 0.15 + Math.sin(t * 1.3) * 0.04;
      crown.scale.setScalar(s);
      crownHalo.scale.setScalar(4.8 + Math.sin(t * 1.6) * 0.4);
    }
  }

  return {
    group,
    state,
    beacons,
    crown,
    ignite,
    claimCrown,
    setBossDead,
    getPrompt,
    interact,
    getObjective,
    getMarkers,
    litCount,
    allLit,
    update,
    ALTAR_POS,
  };
}
