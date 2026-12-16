# ASHEN VIGIL — Build Contracts

A fully procedural, third-person dark-fantasy RPG in Three.js (no external art/audio/font assets).
Read `src/config.js` first — all world coordinates live there. The lead owns `src/main.js`, `src/config.js`,
`src/core/*`, `src/engine/*`, `src/controls/*`, `src/gameplay.js`, `index.html`, `src/styles.css`.
**Do not edit files outside your assigned scope.** No external assets or CDN imports: only `three`
(and `three/addons/...` from the installed package), generated canvas textures, procedural geometry and WebAudio.

## Visual direction
- Dusk at the end of the world. The **Eclipse** burns low behind the cathedral (toward -Z, slightly -X),
  so the gothic silhouette, colossal statues and the knight are rim-lit in antique gold. A cool blue-grey
  sky fill rakes the facade from the front-right. The flooded courtyard mirrors the whole scene.
- Palette: storm teal / indigo sky, antique gold and ember orange, wet charcoal-blue stone, mossy green,
  tarnished steel, deep blood-crimson cloth, bone/parchment UI accents.
- Everything weathered, wet, mossy and ancient. Dense detail in silhouette and material, not flat boxes.

## Coordinate & layer rules
- Units = metres, +Y up, player starts at `(0, 0.14, 38)` facing **-Z**; cathedral front face at `z = -22`.
- Ground height for the player is `getGroundHeight(x, z)` in `src/config.js`. Stairs ramp from z=-6 (y=0.14)
  to z=-16 (y=1.9). Landing and nave floor are at y=1.9. Water surface is y=0.0; the walkable riverbed is
  `wadeY=-0.24`; leave the terrain mesh itself below that (bedY=-0.42).
- **Layers:** Main camera renders layers `0` and `1`; the water's planar reflection camera renders only
  layer `0`. Default layer 0 for all world geometry (architecture, statues, props, terrain, vegetation,
  knight, sky). Put particles, fire, glows, mist cards, water surface and other main-camera-only FX on
  layer `1` (`obj.layers.set(LAYERS.FX)` / traverse children). Anything on layer 0 will show up in water,
  so keep it cheap enough to render twice.
- Player-facing direction: the knight model faces local **+Z**; the lead rotates `knight.group`.
- Main key light comes from the Eclipse (behind the cathedral, low). Materials should be authored to look
  good under backlight + cool sky fill + local fire/window light. `scene.environment` (procedural PMREM)
  will be set by the lead, so PBR metals will have reflections.
- Performance budget: aim for ≤ 250 draw calls and ≤ 1.2M triangles total for all non-character world
  geometry on high. Merge static geometry by material. Use InstancedMesh for repeats (leaves, grass,
  gravestones, ivy, bricks, tracery). Keep per-frame allocations near zero. Shadow casting: big hero
  architecture, statues, knight, trees; disable for tiny props/leaf cards/reeds.
- Every module must dispose cleanly only if easy; not critical.

## Module APIs (exact expectations)

### `src/world/stone.js` — architect-owned procedural materials
Free internal API. Suggested exports: `createStoneMaterial(kind)`, `createStainedGlassMaterial(palette)`,
`createBronzeMaterial()`, texture caches. All textures generated with canvas/DataTexture.

### `src/world/cathedral.js` — architect
```js
export function createCathedral({ quality } = {}) // quality: 'high'|'medium'|'low'
// returns { group, colliders, lights, update(dt, t), anchors }
```
- `group` is added to the scene by lead. Front facade plane `z=-22`, portal opening centred at x=0
  (`|x| <= 3.2`, apex y≈11.2) leading into a walkable nave (floor y=1.9) from z=-22 to z=-76.5.
  Nave interior: side walls at |x|≈11.4, columns at x=±7.2 at the `columnZs` in config, altar dais at
  z≈-73.6, apse/back wall around z=-82. The player must be able to walk from z=-22 to z=-70 in the
  central aisle and side aisles; no blocking geometry below 2.5m in the central aisle.
- Include: grand Gothic west facade (deep portal archivolts, carved tympanum, doors open, rose window
  with glowing stained glass and stone tracery, gable, pinnacles), twin towers (one partly ruined/jagged,
  one with tall spire & cross), flying buttresses along the nave, side aisles, clerestory + lancet stained
  glass (some broken), partially collapsed roof letting sky light in, ribbed vault interior, nave arcade
  with clustered columns, triforium, apse with tall glowing windows, stone altar with giant eclipse
  reliquary / veiled figure & candles, hanging chains/censers, broken masonry, rubble, weathered/mossy
  stone via procedural textures + vertex colour/AO. Include the grand stairs (`config.stairs`), landing
  and podium/stair parapets so geometry matches `getGroundHeight` exactly at the walk path (stairs
  rise from z=-6 y=0.14 to z=-16 y=1.9; landing spans z=-22..-16, |x|<=8.2; side blocks/parapets at
  |x| > 8.2 are solid).
- `colliders`: array of `{ type:'circle', x, z, r }` and/or `{ type:'box', minX, maxX, minZ, maxZ }`
  for solid obstacles (portal wall sides, interior columns, altar, stair rails, podium side blocks).
  Keep the central aisle and stair path clear.
- `lights`: optional array of `{ type:'point', x,y,z, color, intensity, distance, flicker? }` the lead
  can add (e.g. apse glow, candle clusters). Emissive windows should glow strongly enough for bloom.
- `update(dt, t)`: animate candle flames / subtle light flicker if applicable (cheap).
- `anchors`: optional extra data (rose window world position, altar position, etc.).
- Facade details: central portal centred, rose window at config.facade.rose, towers at x=±15.2. Long
  nave behind (roof ridge ~30m, can see spires from courtyard). Ruined, overgrown feel.

### `src/world/statues.js` — architect
```js
export function createStatues({ quality } = {})
// returns { group, colliders, update(dt, t) }
```
- Four monumental weathered stone statues in the flooded court (footprints in `config.statues`), all
  facing roughly the player/court:
  - Two colossal hooded/crowned guardian knights on drowned plinths flanking the grand stair
    (`guardianLeft/Right`, ~9.8m tall on ~2.8m plinths, greatswords point-down; one could be cracked/headless
    or missing an arm for ruin, but keep the pair iconic and readable from the start camera).
  - A towering veiled weeping saint/queen on the left (`weepingSaint`, ~14.5m, halo/crown, clasped
    hands or cradling a lantern, draped robes, leaning with a broken arm, ivy/moss).
  - A fallen colossal head + reaching hand at right (`brokenColossus`, half-drowned, ~6m).
- Procedural sculpted forms: layered robes, drapery folds, armour, veils, crowns/halos, swords, fingers,
  faces (weathered classical/hooded, readable at distance), cracks, chipped edges, moss & waterline
  staining. Use stone materials from `stone.js` (or shared material factories). Strong silhouettes matter.
- `colliders` matching `config.statues.*.collider` radii.
- Plinths extend down below y=0 to the riverbed (-0.42) so they emerge from the water.

### `src/world/props.js` — architect
```js
export function createProps({ quality } = {})
// returns { group, colliders, fireAnchors, update(dt, t) }
```
- Graveyard of tilted headstones/sarcophagi on the right; ruined pointed-arch arcade on the left
  (`config.ruins.leftArcade`) and broken wall on the right (`rightWall`); rubble, fallen corbels,
  toppled columns, stone coffins, iron fences/lamp posts, banners, chains, prayer candles, offering bowls,
  small shrines, a broken gate arch behind the start perhaps. Include ornate stone braziers at the
  `config.fireAnchors` positions (bowl top near given y; the lead adds flame, light and embers).
- Keep clear of beacons (r≈2.4m), statues, stair path and causeway centre; do not block the route to any
  beacon. Add colliders for solid pieces (headstones optionally passable? keep large props solid).
- `fireAnchors`: array extending config.fireAnchors with any extra candle/brazier points
  `{x,y,z,scale,color,intensity}` (lead turns these into flames + flickering lights). Static candle
  clusters can have their own emissive meshes and 1–2 tiny point lights in `lights`.
- `update(dt,t)` for any prop animation (banners swaying, chains swinging).

### `src/world/terrain.js` — nature
```js
export function createTerrain({ quality } = {})
// returns { group, update(dt, t), colliders, waterLevel }
```
- Flooded basin/courtyard floor: muddy rocky riverbed at y≈-0.42 under water, sloping banks at the
  outer edges (past |x|≈29 and z>46), shore/rubble where the player starts to walk; extensions out to
  |x|≈55, z∈[-100, 68] so fog hides the world edge. The terrain must NOT rise through the causeway
  (top y≈0.14), stairs/landing (y=1.9), or cathedral floor (y=1.9) — keep it below those footprints
  (e.g. under podium/cathedral drop to -1 or omit; the water plane covers x∈[-38,38], z∈[-8,54]).
- Broken causeway geometry matching `config.causeway` (irregular wet stone slabs, cracks, missing
  chunks near edges, moss, just proud of the water at y≈0.14 on the centre path; player walks at 0.14
  for |x|<=2.7, z∈[-6,40.5] so keep top surfaces around y≈0.12–0.16 there). Approach to stairs.
- Rocks, boulders, fallen masonry, mud, puddles, roots; add colliders for big rocks only.
- Include `update` for subtle animated lore (e.g. drifting water plants) if desired.

### `src/world/water.js` — nature
```js
export function createWater({ quality, renderer } = {})
// returns { group, mesh, update(dt, elapsed, camera, renderer, scene), addRipple(x, z, strength) }
```
- Real planar-reflection water covering the courtyard (x∈[-38,38], z∈[-8,54], y=0). The lead calls
  `water.update(...)` once per frame **before** the main composer render. Implement the mirror camera +
  render target inside (render scene to a HalfFloat target; use the layer rules: reflection camera only
  layer 0; hide/ignore layer 1 FX and the water itself). Use a clipping plane at y=0 during the reflection
  pass so underwater geometry is not reflected; restore renderer state after. `scene.fog` and the sky
  dome must be included in the reflection.
- Shader: fresnel-weighted reflection, animated procedural ripple normals, gentle distortion, deep
  teal-black body colour, sun/eclipse specular glints, shoreline foam/contact darkening, fog fade,
  rain-drop rings, and interactive ripples via `addRipple(x,z,strength)` (player wading, footsteps,
  splash; ring buffer of ~12 uniform ripples). Realistic, moody, mirror-like but disturbed. Should not
  look like flat glass or chrome. `mesh.layers.set(LAYERS.FX)`.
- Reflection resolution from `QUALITY[quality].reflection` (support 512–1024+). Must handle resize.
- Water surface should be bounded organically (fade/foam at banks); a large plane slightly below odd
  edges is fine since terrain banks rise above it.

### `src/world/vegetation.js` — nature
```js
export function createVegetation({ quality } = {})
// returns { group, colliders, update(dt, t) }
```
- Overgrowth: ivy/creeper mats climbing the cathedral facade, towers, portal, columns and ruins (leaf
  cards with alpha-tested procedural textures, real 3D leaf clusters, hanging vines at the arch and
  balconies); moss patches; reeds & grasses in shallow water and at banks; water lilies; ferns; shrubs;
  roots; 4–6 gnarled dead/golden trees at `config.trees` (recursive branch tubes merged, bark material,
  sparse autumn-gold or dark leaves, roots into water; colliders for trunks r≈0.6–0.9); background
  tree silhouettes. Wind animation via vertex shader or cheap top-level sway; keep it procedural and
  performant (use InstancedMesh for blades/leaves). High visual density in the foreground around the
  causeway, banks, statue plinths, graveyard and facade.
- Plants on layer 0 are reflected. Avoid placing large vegetation on the causeway centre path, stair
  path, or within r≈2.2 of beacons. Do not block the player route; trunk colliders only.
- `group` added to scene by lead. `update(dt,t)` drives wind/shader time uniform.

### `src/character/knight.js` — knight
```js
export function createKnight(options = {}) // { onFootstep, onAttackSwing, onAttackHit, onDodge, onHurt, onDeath }
// returns knight object:
//   group            THREE.Group, feet at origin, model faces local +Z
//   update(dt, elapsed, motion)   motion = { speed, sprinting, inWater } (planar m/s, actual)
//   setMotion(motion)             optional, update() arg is enough
//   attack() -> boolean           starts/queues next combo hit; returns true if started
//   dodge() -> boolean            starts dodge-roll animation; returns true if started
//   hurt()                        flinch
//   die() / revive()
//   getState() -> { attacking, dodging, dead, canAct, comboIndex }
//   height, radius
//   dispose()
```
- AAA-looking procedural armoured knight, ~1.9m tall: dark tarnished steel plate with worn gold/brass
  trim and engraving, layered pauldrons, gorget, helm with visor/crown crest & dark plume, articulated
  arms/gauntlets, cuirass with tabard/emblem, tassets/skirt, greaves & sabatons, chainmail, belts,
  scabbard; ~1.9m greatsword with ornate crossguard, fuller, runes that catch light; optional shield on
  back or left arm. Rich procedural PBR textures (metal normal/roughness, scratches, cloth weave).
  Must hold up in close third-person camera (camera ~4.5–6m behind).
- Flowing cape: Verlet/position-based cloth simulation, attached at the shoulders, ~1.4–1.6m long,
  tattered hem, deep crimson/oxblood exterior + dark lining, reacts to wind, movement, sprint, turning,
  dodge and attacks. Also secondary cloth strips (tabard tails, waist sash) if feasible. Fix any cloth
  tearing; keep stable at 30–144 fps (substep/clamp).
- Procedural animation: grounded idle (breathing, weight shift, cape breeze, head scan), walk (heavy,
  deliberate), run/sprint (leaning, arm drive, longer stride), dodge roll/evade, 3-hit greatsword combo
  (diagonal slash → rising backhand → overhead slam) with windup/impact/recovery, flinch, death/revive
  (or kneel). Footstep callbacks on foot plants (`onFootstep({ foot, inWater, speed })`); attack callbacks
  `onAttackSwing({ index })`, `onAttackHit({ index, origin: Vector3, forward: Vector3 })`; `onDodge()`,
  `onHurt()`, `onDeath()`.
- Materials should use `scene.environment` (PBR metalness/roughness), cast shadows, receive shadows.
  Keep draw calls modest (merge rigid parts per material where possible; cape is its own dynamic mesh).
  No external assets. Character on layer 0 (reflected in water).
- The lead handles movement/collision/camera and calls `attack()/dodge()` on input; attacks lock movement
  or slow it via `getState()` (lead handles), so animation root stays at origin (visual-only root offsets).

### `src/ui/ui.js` + `src/ui/ui.css` — interface
```js
export function createUI(handlers) // handlers: { onStart, onResume, onRestart, onQuit, onToggleMute, onQuality, onPhoto? }
// returns ui:
//   setLoading(progress: 0..1, label?: string), hideLoading()
//   showTitle(), hideTitle()
//   showHUD(), hideHUD(), setHUDVisible(bool)
//   updateHUD(state)  // per frame; cheap DOM updates only when values change
//   setPrompt(text | null, keyLabel = 'E')
//   showAreaTitle(title, subtitle) // big location reveal
//   showToast({ title, body, kicker?, duration? })  // lore / events
//   showBoss(name, hp, maxHp), updateBoss(hp, maxHp), hideBoss()
//   flashDamage(strength), showDeath(), hideDeath(), showEnding(data), hideEnding()
//   setPaused(bool), showPause()
//   setMuted(bool)
```
- `updateHUD(state)` fields: `{ hp, maxHp, stamina, maxStamina, flasks, maxFlasks, runes, beacons, beaconsTotal,
  objective, areaName, heading, player:{x,z}, markers:[{bearing, kind}], boss? }` (`bearing` = radians
  relative to camera view, 0 = straight ahead, positive = right; `kind` = 'beacon'|'altar'|'enemy').
  Lead computes bearing; UI draws an elegant compass ribbon (N/E/S/W + markers + objective text).
- Title screen: the live 3D scene renders behind it (transparent overlay, cinematic gradient vignettes).
  Big original title lockup (e.g. "ASHEN VIGIL" with subtitle "Cathedral of the Drowned Oath"), eclipse/crown
  SVG sigil, menu: "Enter the Vigil", "Controls", "Sound on/off", quality selector. Include controls panel.
  Aesthetic: fromsoft-meets-AAA — restrained, elegant serif system fonts (Baskerville/Palatino/Didot/
  Copperplate/Avenir Next), hairline gold rules, letter-spaced small caps, dark smoke, subtle animation.
  No external fonts/images/CDNs. Everything CSS/SVG/inline.
- HUD: bottom-left vitals (health, stamina, crimson flask count), bottom-right runes + beacon embers (3),
  top-left area/objective, top-centre compass with markers, centre prompt near lower-middle, boss bar
  bottom-centre, toasts left/centre, location title card, damage vignette, death overlay ("THE VIGIL
  CLAIMS YOU" → "Rise, pilgrim."), ending overlay ("THE ECLIPSE AWAKENS" + stats + "Begin Anew"),
  pause/settings overlay. Responsive down to 900px; pointer-events none on HUD, auto on overlays/menus.
  Must remain readable over a bright/dark scene (backdrop blur/gradients/text shadows).
- `src/audio/soundscape.js` — interface
```js
export class Soundscape {
  constructor()
  async start()                  // call on first user gesture; build graph
  update(dt)
  setMuted(bool), get muted, toggleMute()
  setVolume(v)
  setArea('courtyard' | 'nave')
  setTension(0..1)               // combat intensity
  footstep({ inWater, sprint, surface })
  swing(index), hit(heavy), hurt(), dodge(), block()
  beacon()                       // big igniting swell
  allBeacons()                   // chord + bell
  enemyDeath(), bossRoar(), pickup(), uiClick(), uiMove(), bell(), death(), victory()
}
```
- Fully procedural WebAudio (no sample files): wind/water/ember ambience, distant choir pads & low
  drones, sparse bell tolls, melancholic evolving score that shifts in the nave and during combat;
  synthesized footsteps (stone vs water splash), cloth/metal movement, sword whoosh, metallic impacts,
  fire crackle, UI ticks, big ignition chord. Build a generated impulse-response Convolver reverb.
  Must not error if WebAudio unavailable; muted cleanly.

## Lead integration
- Loads all modules, builds scene, sky, lights, post-processing (bloom + volumetric fog/god rays +
  grading + grain + vignette), particles (ash, embers, ground mist, fire), beacons/interactions,
  player controller/camera/input, combat/enemies, intro camera, ending/death flow, and serves the game.
- Query params for testing: `?play=1` skips title; `?photo=1` hides HUD; `?q=low|medium|high`;
  `?debug=1` shows stats. `window.__ASHEN` exposes debug hooks (ready flag, teleport, state) for
  automated screenshots.
