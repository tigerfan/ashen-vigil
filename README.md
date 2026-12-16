# ASHEN VIGIL — Cathedral of the Drowned Oath

A fully procedural, third-person dark-fantasy RPG built with **Three.js** — an Elden Ring–inspired pilgrimage through a drowned Gothic cathedral at the end of the world. Every stone, statue, ripple, spark, note and sigil is generated at runtime: there are **no external art, model, audio, font or CDN assets**.

## ▶ Play now — no install required

### **[https://tigerfan.github.io/ashen-vigil/](https://tigerfan.github.io/ashen-vigil/)**

Public playable build hosted on **GitHub Pages** · Source code: **[github.com/tigerfan/ashen-vigil](https://github.com/tigerfan/ashen-vigil)**  
Desktop browser with WebGL 2 recommended (Chrome, Edge, Safari, Firefox). Click **“Enter the Vigil”** to start and capture the mouse.

<sub>Prefer running locally? `npm install && npm run build && npm run preview` → http://127.0.0.1:4180 · or `npm run dev` → http://127.0.0.1:5174.</sub>

![Ashen Vigil — start view](screenshots/00-wallpaper.jpg)

---

## The Pilgrimage

The Eclipse has not set in a thousand years. Three Eclipse pyres have gone dark, and the Drowned Crown waits on the altar of a cathedral swallowed by the tide.

1. **Explore the flooded court** — wade through the shallow water, cross the broken causeway, pass the weeping saint, the fallen colossus and the drowned tomb-gardens.
2. **Survive the Hollow** — four antlered Penitents stand waiting in the court and nave. Their eyes answer when you come near.
3. **Kindle the three Eclipse pyres** — the *Pilgrim's Pyre* (west court), the *Mourner's Pyre* (east graveyard) and the *Altar Pyre* (in the nave, behind the Warden).
4. **Face the Drowned Warden** — the two-phase boss who keeps the altar. Read the ground rings and weapon glows, roll through its slams, sweeping halberd and spectral waves, and break its poise.
5. **Claim the Drowned Crown** — with all three pyres burning and the Warden fallen, approach the altar and take the crown. *The Eclipse awakens.*

Death is not the end: click **“Rise, pilgrim.”** (or press `E` / `Enter`) to rise at your last kindled pyre. Flasks refill, and the world remembers the flames you lit.

### Controls

| Input | Action |
|---|---|
| `W` `A` `S` `D` | Move |
| Mouse | Orbit camera (click the scene to capture the mouse; drag also works) |
| `Shift` | Sprint (drains stamina) |
| `Space` | Dodge roll (i-frames, costs stamina) |
| `LMB` / `J` | Attack — chain 3-hit greatsword combo |
| `E` | Interact / kindle / claim / rise |
| `R` (or `Q`) | Drink a Crimson Flask |
| `Tab` | Lock on / release the nearest enemy |
| `P` | Photo mode (hide HUD) |
| `M` | Mute procedural score & SFX |
| `Esc` | Pause / resume |
| Arrow keys | Orbit camera without a mouse |
| Mouse wheel | Zoom camera |

RPG systems: health, stamina, three Crimson Flasks, runes, kill/death stats, pyre progress, checkpoints at kindled pyres, boss health bar, compass markers, lore toasts, area reveals, ending stats.

---

## Gallery — captured from the production build at 1600×900 (JPEG, quality 91)

| | |
|---|---|
| **Title screen over the live world** ![Title](screenshots/01-title.jpg) | **The pilgrimage begins** ![Gameplay start](screenshots/02-gameplay-start.jpg) |
| **The Hollow Penitent wakes** ![Penitent](screenshots/05-penitent.jpg) | **The Drowned Warden rises** ![Boss intro](screenshots/06-boss-intro.jpg) |
| **Warden's overhead slam** ![Boss slam](screenshots/07-boss-slam.jpg) | **The Warden falls** ![Boss death](screenshots/09-boss-death.jpg) |
| **Kindling the Pilgrim's Pyre** ![Pilgrim's Pyre](screenshots/11-pyre-lit.jpg) | **The Mourner's Pyre** ![Mourner's Pyre](screenshots/13-mourner-lit.jpg) |
| **The Altar Pyre** ![Altar Pyre](screenshots/14-altar-pyre.jpg) | **The Drowned Crown awakens** ![Crown](screenshots/16-crown.jpg) |
| **The Eclipse Awakens** ![Ending](screenshots/17-ending.jpg) | **The Vigil Claims You** ![Death](screenshots/03-death.jpg) |
| **Pause / pilgrim's record** ![Pause](screenshots/18-pause.jpg) | **Controls** ![Controls](screenshots/19-controls.jpg) |

More frames in [`screenshots/`](screenshots/): `04-respawn`, `08-boss-phase2`, `10-pyre-prompt`, `12-mourner-prompt`, `15-altar-lit`.

---

## What is in the world

Everything below is **procedurally generated in code** — geometry, canvas/DataTextures, GLSL shaders and WebAudio synthesis.

### Environment & architecture
- **Colossal ruined Gothic cathedral** (west facade plane at `z = -22`): layered pointed portal with five receding archivolts and open iron-bound doors, carved tympanum, gallery of kings, a 10.8 m stained-glass rose window with stone tracery, gable and cross, twin towers — the left ascending to a 58.8 m octagonal crocketed spire, the right shattered with exposed timbers and rubble — pale openwork flying buttresses, aisle lean-to roofs, steep nave roof with two collapsed bays and a flèche, clerestory lancets (some broken), and a complete walkable interior: 12 clustered piers, pointed arcades, triforium, ribbed nave vault, side-aisle vaults, apse with glowing lancets and semi-dome, altar dais, gilded eclipse reredos and veiled queen, hanging censers, candles, carpet, rubble.
- **Monumental weathered statues**: the twin **Guardian Knights** (≈9.7 m hooded, crowned, greatswords point-down on drowned plinths; the right one shattered and armless), the **Weeping Saint** (14.35 m veiled crowned queen with broken golden halo and a lantern cradled in her arms), and the **Fallen Colossus** (a 4.5 m crowned head and 4 m reaching hand breaking the water).
- **Ruins & props**: ruined pointed arcade on the west flank, broken battlemented wall and graveyard with 27 tilted headstones, tombs and a mausoleum on the east, broken gate arch behind the start, causeway bollards, iron lamp posts, shrines, chains, rubble, candle banks, 5 swaying banners and ornate braziers.
- **Flooded courtyard**: 76 × 62 m water plane with **true planar reflections** (mirror camera, layer-0 scene pass, clipping plane, half-float target), Fresnel-weighted reflection, animated procedural ripple normals, 5-tap roughness blur, eclipse glints, shoreline foam, algae/contact darkening, rain rings and a 12-slot interactive ripple buffer (wading, dodging, footsteps), plus a broken wet-stone causeway, riverbed, mud banks, boulders and roots.
- **Overgrowth**: ivy climbing the facade, portal arch, gallery, towers, buttresses, arcade and broken wall; hanging vines, reeds, lily pads, ferns, shrubs and six gnarled golden/dead trees with roots in the water, all wind-animated and instanced.

### Atmosphere & rendering
- **Procedural eclipse sky**: storm-cloud fbm layers, a burning black-sun eclipse with coronal streamers, Baily's beads, horizon glow, stars and dithering — authored in GLSL and also baked into a PMREM environment map for PBR reflections.
- **Cinematic lighting**: antique-gold Eclipse key light from behind the cathedral with 2048² PCF soft shadows, cool storm-sky fill from the front-right, low warm bounce, hemisphere fill, emissive stained glass, practical braziers/lanterns/candles and an animated boss core. The light count is kept **constant** (hero lights only, intensity 0 when dormant) so Three.js never recompiles materials mid-play.
- **Post-processing pipeline**: HDR half-float scene → **half-resolution volumetric fog / god-ray raymarch** (height + ground mist + drifting noise + phase-weighted eclipse scatter + 6 dynamic fire lights, depth-aware occlusion, composited at full res) → half-res Unreal bloom → ACES tone mapping → cinematic grade (lens chromatic aberration, teal/gold split-tone, contrast, saturation, vignette, luminance-weighted film grain, damage vignette, flash/fade) → FXAA.
- **Particles & FX**: layered procedural flames + halo sprites + embers, drifting ash, golden spores, interior dust, mist banks, interior god-ray shafts, fire bursts on ignition, combat hit sparks/shockwaves/ground telegraph decals/dissolve embers.
- **Adaptive performance**: automatic render-scale reduction if the frame rate dips below ~41 fps, with a `low / medium / high` quality selector (persisted locally), DPR cap, reduced reflection/fog steps on lower tiers, and a boot path of ~3 s on an M4.

### The knight
- 41.5k-triangle procedural knight: layered tarnished steel plate with gold trim and 3D Eclipse sigils, crowned armet with ember eye slit and oxblood horsehair plume, mail, leather, tabard, scabbard, and a 1.9 m rune-etched greatsword with a subtle additive trail.
- **Verlet/PBD cape** (15×24 grid, 360 particles, 1,967 constraints) with world-space inertia, wind/turbulence, body and ground collisions, tattered hem, embroidered sigil and dark lining — plus a secondary split-cloth tabard.
- Procedural animation: grounded idle, heavy walk, athletic run/sprint, 360° dodge roll, 3-hit greatsword combo (diagonal slash → rising backhand → overhead slam) with queued chaining, hurt flinch, death kneel and revive, all with footstep/swing/hit callbacks.

### Combat & enemies
- **4 Hollow Penitents** (90 HP, antlered wraith-crusaders with sword or halberd): dormant until approached, rise, chase, telegraph cleaves/backhands/chops, stagger on heavy/poise damage, dissolve into ash and embers.
- **The Drowned Warden** (420 HP, 2 phases): crowned, antlered spectral knight with a burning core and colossal halberd; 3.4 s rise intro; moves include telegraphed AoE slam, wide sweep, gap-closing lunge, phase-2 spectral wave and double slam; poise/stagger, phase shift at 50%, and a 3.35 s ember dissolution.
- Lock-on targeting, camera-facing soft aim, attack cone/range hit detection with per-swing dedupe, i-frames, knockback, and deterministic hit frames (verified by a 48 s simulation: 92/92 checks).

### Interface & sound
- Original **Ashen Vigil** art direction: inline SVG Eclipse Crown sigil, system serif typography (Baskerville / Palatino / Didot / Avenir Next — no downloaded fonts), hairline antique-gold rules, letter-spaced caps, film grain and smoke.
- Title screen over the live 3D world, controls panel, quality/sound menu, loading screen with progress, full HUD (vitals, flasks, runes, pyre embers, compass with objective/enemy markers, objective, area, prompts, boss intro/bar), queued lore toasts, area reveals, damage vignette, death screen with “Rise, pilgrim.”, ending stats, pause/pilgrim's record, photo mode, and responsive layouts down to 900 px.
- **Fully procedural WebAudio soundscape**: layered wind/water/ember ambience, evolving dark-fantasy choir pads and low strings, bells, plucked cello figures, tension layer for combat, nave reverb shift, synthesized footsteps (stone/water), sword whooshes, metallic hits, hurt, dodge, beacon ignition swell, all-beacons chord, boss roar, enemy death, UI ticks and a generated convolution reverb. Starts on the first user gesture; `M` mutes.

---

## Architecture

```
index.html                  Page shell (canvas + UI root, data-URI favicon)
src/main.js                 Boot, loading, mode machine (title/intro/playing/paused/dead/ending),
                            camera director, combat/gameplay/UI/audio wiring, adaptive perf
src/config.js               Shared world layout, coordinates, quality presets, ground height
src/gameplay.js             Pyre monuments, crown, prompts, markers, objectives + crown VFX
src/engine/sky.js           Procedural eclipse sky + PMREM environment
src/engine/lighting.js      Key/fill/bounce/hemisphere rig
src/engine/postfx.js        Bloom, half-res volumetric fog raymarch, ACES output, grade, FXAA
src/engine/atmosphere.js    Procedural flames, embers, ash, spores, mist, shafts, practical lights
src/controls/player.js      Input, movement/collision, stamina, dodge, orbit camera + collision
src/world/stone.js          Procedural PBR material library + geometry/batching toolkit
src/world/cathedral.js      Cathedral exterior + interior, stairs/podium
src/world/statues.js        Guardian knights, Weeping Saint, Fallen Colossus
src/world/props.js          Graveyard, arcade, broken wall, gate, braziers, banners, rubble
src/world/terrain.js        Riverbed, banks, causeway, boulders, colliders
src/world/water.js          Planar-reflection water shader + reflection camera
src/world/vegetation.js     Ivy, vines, grass, reeds, lilies, ferns, trees
src/character/*             Knight materials, model, rig, animation, cape, sword trail
src/combat/*                Penitent & Warden rigs/clips, AI, hit detection, VFX, materials
src/ui/ui.js, ui.css, art.js  Full interface + SVG iconography
src/audio/soundscape.js     Procedural WebAudio engine
docs/CONTRACTS.md           Module build contracts & coordinate/layer conventions
scripts/                    Gallery, smoke QA and per-module dev harnesses
dev/                        Standalone harness pages for architecture/knight/nature/ui/combat
screenshots/                Production-build gallery (1600×900 JPEGs)
```

**Layer convention:** the main camera renders layers 0 + 1; the water's reflection camera renders only layer 0. World geometry, knight and enemies are on layer 0 (so they reflect); particles, flames, halos, mist, shafts and the water surface are on layer 1.

---

## Running, building & deployment

```bash
git clone https://github.com/tigerfan/ashen-vigil.git
cd ashen-vigil
npm install
npm run dev       # http://127.0.0.1:5174 (Vite, HMR)
npm run build     # production bundle in dist/
npm run preview   # http://127.0.0.1:4180 (production preview)
npm run smoke     # Playwright QA against the production preview (19 checks)
npm run gallery   # recapture the full 1600×900 screenshot story
```

**Public deployment:** the playable build at **[tigerfan.github.io/ashen-vigil](https://tigerfan.github.io/ashen-vigil/)** is served from the `gh-pages` branch of this repository. `vite.config.js` uses a relative `base` so the bundle works from any sub-path. To redeploy after changes:

```bash
npm run build
# publish the contents of dist/ to the gh-pages branch (include .nojekyll)
```

**Measured on Apple M4, 1600×900, High quality, production build:**
- Boot to interactive title: **~3.0 s**.
- **~58–60 fps** at the starting view and throughout the nave/boss fight (1600×900, DPR 1); ~342 draw calls, ~560k triangles including the planar reflection pass.
- First shader compilation can momentarily cost frames during the first title/intro seconds.
- Automated verification: **19/19** production smoke checks (`scripts/smoke.mjs`), **55/55** UI checks, **92/92** combat simulation checks, zero page/console errors in the tested flows.

Query parameters for testing: `?play=1` skips the title, `?title=1` forces the title, `?photo=1` hides the HUD, `?q=low|medium|high`, `?debug=1` shows an FPS/draw-call overlay. `window.__ASHEN` exposes debug hooks (`teleport`, `setCamera`, `kindle`, `kindleAll`, `killBoss`, `startEnding`, module references).

---

## License

[MIT](LICENSE) © 2026 tigerfan — the code, procedural art pipeline, UI and audio synthesis are open source. Three.js is MIT licensed.

## Assets & provenance

- Only npm packages used at runtime: [`three`](https://threejs.org/) (r180) and Vite for the dev/build toolchain. `playwright-core` is used by the offline QA scripts only.
- All textures are generated at boot on `<canvas>`/`DataTexture`; all meshes are procedural BufferGeometry; all shaders are inline GLSL; all audio is synthesized live with WebAudio. UI icons are inline SVG. Fonts are system serif/sans stacks.
- No network requests are made at runtime (verified by smoke test).

## Known limitations

- Statues and the Warden are stylized procedural sculptures; at very close range their forms are more “carved monolith” than classical anatomy.
- Single planar reflection (y = 0) — water cannot reflect the upper sky separately from the lake; no refraction/depth-based underwater volumetrics.
- No touch/gamepad controls; keyboard + mouse on desktop is assumed. No save files — a run lasts until you reload or begin anew.
- Enemy AI is intentionally readable and arena-bounded; the boss uses deterministic hit frames and root-motion-authored attacks rather than a general navmesh.
- Performance will vary on integrated/older GPUs; the adaptive render scale and quality selector mitigate this.
