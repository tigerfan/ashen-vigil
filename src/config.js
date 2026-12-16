// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Shared world layout & contracts
//  Every module builds against these exact coordinates so the world lines up.
//  Units are metres. Y is up. The player walks toward -Z, toward the cathedral.
// ─────────────────────────────────────────────────────────────────────────────

export const WORLD = {
  waterY: 0.0,
  bedY: -0.42,
  wadeY: -0.24,
  floorY: 1.9,

  // Where the pilgrim wakes on the broken causeway.
  playerStart: { x: 0, z: 38.0, yaw: Math.PI },

  // The flooded courtyard the player may roam (plus stairs, landing and nave).
  bounds: { minX: -27.5, maxX: 27.5, minZ: -6.0, maxZ: 44.5 },

  // Broken stone causeway running from the start to the grand stair.
  causeway: { halfWidth: 2.7, minZ: -6.0, maxZ: 40.5, topY: 0.14 },

  // Grand stair rising to the cathedral landing.
  stairs: { halfWidth: 7.2, bottomZ: -6.0, topZ: -16.0, bottomY: 0.14, topY: 1.9, steps: 16 },

  // Landing in front of the portal (parapets at |x| = 8.2).
  landing: { halfWidth: 8.2, minZ: -22.0, maxZ: -16.0, y: 1.9 },

  // Cathedral facade. Front face is the plane z = facadeZ; wall thickness ~1.2m.
  facadeZ: -22.0,
  facade: {
    halfWidth: 20.0,
    towerX: 15.2,
    towerHalfWidth: 4.6,
    towerTopY: 42.0,
    spireTopY: 58.0,
    gableTopY: 37.0,
    rose: { x: 0, y: 25.5, z: -21.2, radius: 5.4 },
    portalApexY: 11.2,
  },

  // Open central portal: |x| <= portalHalfWidth, from y = 1.9 up to apex.
  portal: { halfWidth: 3.2, apexY: 11.2 },

  // Nave interior (floor at floorY = 1.9). Side aisle walls at |x| ~ 11.4.
  nave: {
    halfWidth: 11.2,
    minZ: -76.5,
    maxZ: -22.0,
    floorY: 1.9,
    columnX: 7.2,
    columnZs: [-29.0, -36.5, -44.0, -51.5, -59.0, -66.5],
    wallX: 11.4,
    arcadeTopY: 12.0,
    vaultY: 24.5,
    apseZ: -82.0,
    altarZ: -73.6,
    altarHalfWidth: 3.0,
  },

  // The three Eclipse beacons. `baseY` is where the pedestal meets the ground.
  beacons: [
    {
      id: 'pilgrim',
      name: "The Pilgrim's Pyre",
      x: -16.0,
      z: 9.2,
      baseY: -0.42,
      anchorY: 0.9,
      radius: 3.1,
      lore: 'Here the first pilgrims burned their names, that the road might remember them.',
    },
    {
      id: 'mourner',
      name: "The Mourner's Pyre",
      x: 16.2,
      z: 4.2,
      baseY: -0.42,
      anchorY: 0.9,
      radius: 3.1,
      lore: 'She carried a pyre for every soul the tide took. The tide never took her.',
    },
    {
      id: 'altar',
      name: 'The Altar Pyre',
      x: 0.0,
      z: -68.4,
      baseY: 1.9,
      anchorY: 2.9,
      radius: 3.2,
      lore: 'The last flame does not ask to be lit. It asks to be worthy of it.',
    },
  ],

  // Monumental statues (statues.js owns these footprints — keep clear of them).
  statues: {
    guardianLeft: { x: -12.6, z: -11.8, height: 9.8, plinth: 2.8, collider: 2.9 },
    guardianRight: { x: 12.6, z: -11.8, height: 9.8, plinth: 2.8, collider: 2.9 },
    weepingSaint: { x: -20.2, z: 11.6, height: 14.5, collider: 4.1 },
    brokenColossus: { x: 20.6, z: 16.8, height: 6.4, collider: 3.5 },
  },

  // Practical fire anchors the props module exposes (lead adds flames/lights).
  // A few fixed hero braziers are guaranteed here:
  fireAnchors: [
    { x: -5.4, y: 3.05, z: -20.2, scale: 1.15, color: 0xff9a4a, intensity: 1.0 }, // portal left
    { x: 5.4, y: 3.05, z: -20.2, scale: 1.15, color: 0xff9a4a, intensity: 1.0 }, // portal right
    { x: -8.9, y: 3.05, z: -16.9, scale: 1.0, color: 0xffa050, intensity: 0.9 }, // landing left
    { x: 8.9, y: 3.05, z: -16.9, scale: 1.0, color: 0xffa050, intensity: 0.9 }, // landing right
  ],

  // Reserved prop / nature zones (approximate, for coordination).
  ruins: {
    leftArcade: { x: -26.8, zMin: 0.0, zMax: 27.0, height: 8.5 },
    rightWall: { x: 27.2, zMin: -4.0, zMax: 19.0, height: 7.0 },
    graveyard: { xMin: 17.5, xMax: 26.5, zMin: -4.5, zMax: 12.0 },
  },
  trees: [
    { x: -25.4, z: 26.0, scale: 1.15, kind: 'gnarled' },
    { x: 23.4, z: 9.4, scale: 1.0, kind: 'dead' },
    { x: -33.5, z: 39.0, scale: 1.5, kind: 'giant' },
    { x: 34.0, z: 31.0, scale: 1.35, kind: 'dead' },
    { x: -35.0, z: -2.0, scale: 1.25, kind: 'gnarled' },
    { x: 36.0, z: 1.0, scale: 1.2, kind: 'dead' },
  ],

  // Key light: the Eclipse burns low behind the cathedral (towARD -Z, slightly -X).
  keyLightDir: { x: -0.34, y: 0.30, z: -0.89 }, // from world toward the eclipse
  fillLightDir: { x: 0.52, y: 0.52, z: 0.68 }, // cool sky fill from the front-right

  // Interior light shafts / god-ray anchors used by atmosphere.js.
  shafts: [
    { x: 0, y: 21.0, z: -80.5, target: { x: 0, y: 3.5, z: -58 }, width: 6.5, length: 46, intensity: 0.9, color: 0xffc47a },
    { x: 10.8, y: 19.0, z: -52.0, target: { x: 2.5, y: 3.0, z: -46 }, width: 3.0, length: 24, intensity: 0.55, color: 0xffb36a },
    { x: -10.8, y: 19.0, z: -59.5, target: { x: -2.5, y: 3.0, z: -53 }, width: 3.0, length: 24, intensity: 0.55, color: 0xffb36a },
  ],
};

export const LAYERS = {
  // Main camera renders layers 0 & 1. The planar reflection camera renders only
  // layer 0. Keep everything that should appear in the water on layer 0; put
  // particles, fire, glows, water itself and other main-camera-only FX on layer 1.
  FX: 1,
};

export const QUALITY = {
  low: { pixelRatio: 0.85, shadow: 1024, reflection: 384, bloom: false, fogSteps: 5 },
  medium: { pixelRatio: 1.0, shadow: 2048, reflection: 512, bloom: true, fogSteps: 8 },
  high: { pixelRatio: 1.2, shadow: 2048, reflection: 768, bloom: true, fogSteps: 10 },
};

// ── Shared helpers ──────────────────────────────────────────────────────────
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Height of the walkable surface under the player at (x, z), in world metres.
 * Water areas return wadeY (the knight wades ankle-deep); the causeway is just
 * proud of the water; the stairs ramp smoothly up to the landing (1.9 m).
 */
export function getGroundHeight(x, z) {
  if (z <= WORLD.landing.minZ) return WORLD.floorY;
  if (z <= WORLD.landing.maxZ) return WORLD.floorY;
  if (z <= WORLD.stairs.bottomZ) {
    if (Math.abs(x) <= WORLD.stairs.halfWidth) {
      const t = clamp(
        (WORLD.stairs.bottomZ - z) / (WORLD.stairs.bottomZ - WORLD.stairs.topZ),
        0,
        1,
      );
      return lerp(WORLD.stairs.bottomY, WORLD.floorY, t);
    }
    return WORLD.wadeY;
  }
  if (z <= WORLD.causeway.maxZ && Math.abs(x) <= WORLD.causeway.halfWidth) {
    return WORLD.causeway.topY;
  }
  return WORLD.wadeY;
}

/** True while the player is wading in the flooded court. */
export function isInWater(x, z, y) {
  return (
    z > WORLD.stairs.bottomZ &&
    y < 0.02 &&
    !(z <= WORLD.causeway.maxZ && Math.abs(x) <= WORLD.causeway.halfWidth)
  );
}

export const BEACON_IDS = WORLD.beacons.map((b) => b.id);
