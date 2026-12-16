// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — cloth simulation for the knight
//  Position-based Verlet cloth (14–15 × 22–24 grid) with:
//   • world-space inertia (drag against air → trails naturally when running,
//     billows in wind, lags on turns, whips in dodge / attacks),
//   • structural / shear / bend distance constraints + pinning to shoulder
//     anchors driven by the chest bone,
//   • capsule-ish sphere collisions against the animated body + ground plane,
//   • tattered hem via per-column rest lengths, two-sided material groups
//     (oxblood exterior with embroidered sigil / dark lining),
//   • fixed-step substepping (1/90 s) so it is stable from 30 to 144 fps and
//     under dt spikes; auto-resets on teleport / NaN.
//  Also used for the tabard tails in front of the legs.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';

const GRAVITY = -9.8;
const FIXED_H = 1 / 90;
const MAX_SUBSTEPS = 4;

const _va = new THREE.Vector3();
const _vb = new THREE.Vector3();
const _vc = new THREE.Vector3();
const _q = new THREE.Quaternion();

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {object} opts
 * @param {number} opts.cols, opts.rows
 * @param {(c:number,r:number)=>[number,number,number]} opts.pattern  rest pattern in local metres (x across, y up, z away from body)
 * @param {THREE.Object3D[]} opts.anchors  anchor objects along top row, ordered from pattern -x to +x
 * @param {THREE.Material[]} opts.materials  [outer, inner]
 * @param {() => ({origin:THREE.Vector3, xAxis:THREE.Vector3, up:THREE.Vector3, away:THREE.Vector3})} opts.frame  character frame for initial layout
 * @param {(c:number,r:number)=>boolean} [opts.skipQuad]
 * @param {(c1:number,r1:number,c2:number,r2:number)=>boolean} [opts.skipConstraint]
 * @param {boolean} [opts.collide=true]
 * @param {number} [opts.drag=3.2]
 * @param {number} [opts.bend=0.5]
 * @param {number} [opts.groundOffset=0.016]
 * @param {number} [opts.uvScaleU=1] [opts.uvScaleV=1]
 */
export function createCloth(opts) {
  const {
    cols, rows, pattern, anchors, materials, frame,
    skipQuad = () => false,
    skipConstraint = () => false,
    collide = true,
    drag = 3.2,
    bend = 0.5,
    groundOffset = 0.016,
    uvFlipU = false,
    name = 'cloth',
    castShadow = true,
  } = opts;
  const n = cols * rows;
  const pos = new Float32Array(n * 3);
  const prev = new Float32Array(n * 3);
  const rest = new Float32Array(n * 3); // pattern coords
  const vel = new Float32Array(n * 3);

  // Pattern points
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = pattern(c, r);
      const i = (r * cols + c) * 3;
      rest[i] = p[0]; rest[i + 1] = p[1]; rest[i + 2] = p[2];
    }
  }

  // Constraints
  const consA = [], consB = [], consL = [], consK = [];
  const addCon = (c1, r1, c2, r2, stiffness) => {
    if (c1 < 0 || c1 >= cols || c2 < 0 || c2 >= cols || r1 < 0 || r1 >= rows || r2 < 0 || r2 >= rows) return;
    if (skipConstraint(c1, r1, c2, r2)) return;
    const a = r1 * cols + c1, b = r2 * cols + c2;
    const dx = rest[a * 3] - rest[b * 3];
    const dy = rest[a * 3 + 1] - rest[b * 3 + 1];
    const dz = rest[a * 3 + 2] - rest[b * 3 + 2];
    const l = Math.hypot(dx, dy, dz);
    consA.push(a); consB.push(b); consL.push(l); consK.push(stiffness);
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // structural
      if (c + 1 < cols) addCon(c, r, c + 1, r, 1.0);
      if (r + 1 < rows) addCon(c, r, c, r + 1, 1.0);
      // shear
      if (c + 1 < cols && r + 1 < rows) {
        addCon(c, r, c + 1, r + 1, 0.62);
        addCon(c + 1, r, c, r + 1, 0.62);
      }
      // bend (skip-one)
      if (c + 2 < cols) addCon(c, r, c + 2, r, bend * 0.75);
      if (r + 2 < rows) addCon(c, r, c, r + 2, bend);
    }
  }
  const nCon = consA.length;
  const cA = Int32Array.from(consA), cB = Int32Array.from(consB);
  const cL = Float32Array.from(consL), cK = Float32Array.from(consK);

  // Anchor per column
  const anchorWorld = new Float32Array(anchors.length * 3);
  const colAnchor = new Int32Array(cols); // segment index
  const colAnchorF = new Float32Array(cols);
  for (let c = 0; c < cols; c++) {
    const t = cols > 1 ? c / (cols - 1) : 0;
    const a = t * (anchors.length - 1);
    const i0 = Math.min(anchors.length - 2, Math.floor(a));
    colAnchor[c] = i0;
    colAnchorF[c] = a - i0;
  }
  const prevAnchorCenter = new Float32Array(3);
  let hasPrevAnchors = false;

  // ── geometry buffers (double-sided, two material groups) ──────────────────
  const geo = new THREE.BufferGeometry();
  const quads = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      if (skipQuad(c, r)) continue;
      quads.push(c, r);
    }
  }
  const nQuads = quads.length / 2;
  const sideVerts = nQuads * 6;
  const totalVerts = sideVerts * 2;
  const gPos = new Float32Array(totalVerts * 3);
  const gNor = new Float32Array(totalVerts * 3);
  const gUv = new Float32Array(totalVerts * 2);
  // UV layout (same for both sides)
  for (let s = 0; s < 2; s++) {
    let o = s * sideVerts;
    for (let q = 0; q < nQuads; q++) {
      const c = quads[q * 2], r = quads[q * 2 + 1];
      const corner = [
        [c, r], [c + 1, r], [c, r + 1],
        [c + 1, r], [c + 1, r + 1], [c, r + 1],
      ];
      if (s === 1) { // inner: reverse winding
        const t = corner[1]; corner[1] = corner[2]; corner[2] = t;
        const t2 = corner[4]; corner[4] = corner[5]; corner[5] = t2;
      }
      for (let k = 0; k < 6; k++) {
        let u = corner[k][0] / (cols - 1);
        const v = corner[k][1] / (rows - 1);
        if (uvFlipU) u = 1 - u;
        gUv[(o + k) * 2] = u;
        gUv[(o + k) * 2 + 1] = v; // v=0 at shoulders, v=1 at hem
      }
      o += 6;
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(gPos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(gNor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(gUv, 2));
  geo.addGroup(0, sideVerts, 0);
  geo.addGroup(sideVerts, sideVerts, 1);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3.5);
  const mesh = new THREE.Mesh(geo, materials);
  mesh.name = `knight:${name}`;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  // per-vertex normals cache (grid normals)
  const gridNor = new Float32Array(n * 3);

  function resolveAnchors() {
    for (let k = 0; k < anchors.length; k++) {
      anchors[k].getWorldPosition(_va);
      anchorWorld[k * 3] = _va.x; anchorWorld[k * 3 + 1] = _va.y; anchorWorld[k * 3 + 2] = _va.z;
    }
  }

  function anchorCenter(out) {
    out.set(0, 0, 0);
    for (let k = 0; k < anchors.length; k++) {
      out.x += anchorWorld[k * 3]; out.y += anchorWorld[k * 3 + 1]; out.z += anchorWorld[k * 3 + 2];
    }
    out.multiplyScalar(1 / anchors.length);
    return out;
  }

  function columnAnchor(c, out) {
    const i0 = colAnchor[c], f = colAnchorF[c];
    const a = i0 * 3, b = a + 3;
    out.x = anchorWorld[a] + (anchorWorld[b] - anchorWorld[a]) * f;
    out.y = anchorWorld[a + 1] + (anchorWorld[b + 1] - anchorWorld[a + 1]) * f;
    out.z = anchorWorld[a + 2] + (anchorWorld[b + 2] - anchorWorld[a + 2]) * f;
    return out;
  }

  /** Lay the cloth out in its rest shape at the current character frame. */
  function reset() {
    resolveAnchors();
    const fr = frame();
    const o = fr.origin;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 3;
        const px = rest[i], py = rest[i + 1], pz = rest[i + 2];
        const x = o.x + fr.xAxis.x * px + fr.up.x * py + fr.away.x * pz;
        const y = o.y + fr.xAxis.y * px + fr.up.y * py + fr.away.y * pz;
        const z = o.z + fr.xAxis.z * px + fr.up.z * py + fr.away.z * pz;
        pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
        prev[i] = x; prev[i + 1] = y; prev[i + 2] = z;
      }
    }
    // pin top row to actual anchors immediately
    for (let c = 0; c < cols; c++) {
      columnAnchor(c, _va);
      const i = c * 3;
      pos[i] = _va.x; pos[i + 1] = _va.y; pos[i + 2] = _va.z;
      prev[i] = _va.x; prev[i + 1] = _va.y; prev[i + 2] = _va.z;
    }
    anchorCenter(_va);
    prevAnchorCenter[0] = _va.x; prevAnchorCenter[1] = _va.y; prevAnchorCenter[2] = _va.z;
    hasPrevAnchors = true;
    acc = 0;
    writeMesh();
  }

  let acc = 0;
  let simTime = 0;
  let lastWind = new THREE.Vector3();
  let stats = { maxStretch: 0, minY: 0, maxSpeed: 0, nan: false, resets: 0 };

  function integrate(h, elapsed, wind, colliders, groundY) {
    const dragH = Math.max(0, 1 - drag * h);
    const windX = wind.x, windY = wind.y, windZ = wind.z;
    // turbulence field (cheap trig pseudo-noise)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (r === 0) continue; // pinned top row
        const i = idx * 3;
        let x = pos[i], y = pos[i + 1], z = pos[i + 2];
        let vx = (x - prev[i]) / h, vy = (y - prev[i + 1]) / h, vz = (z - prev[i + 2]) / h;
        // turbulence — stronger toward the hem, spatial variation across the cloth
        const hem = r / (rows - 1);
        const tu = elapsed * 2.1 + r * 0.55 + c * 0.31;
        const turb = 0.55 + 1.15 * hem;
        const tx = Math.sin(tu * 0.9 + z * 2.1) * turb + Math.sin(tu * 2.3 + x * 3.3) * turb * 0.45;
        const ty = Math.sin(tu * 1.3 + x * 2.7 + 1.7) * turb * 0.55 + Math.sin(tu * 2.9 + z * 1.9) * turb * 0.3;
        const tz = Math.cos(tu * 1.1 + y * 2.3) * turb + Math.cos(tu * 2.5 + x * 2.9) * turb * 0.4;
        // drag toward air velocity + turbulence + gravity
        // (velocity damping is folded into dragH below; ax only carries the wind driving term)
        let ax = drag * windX + tx;
        let ay = GRAVITY + drag * windY + ty;
        let az = drag * windZ + tz;
        // slightly lighter gravity near the bottom so the cloth floats a little
        if (r > rows * 0.65) ay += 1.0 * hem;
        let nx = x + (x - prev[i]) * dragH + ax * h * h;
        let ny = y + (y - prev[i + 1]) * dragH + ay * h * h;
        let nz = z + (z - prev[i + 2]) * dragH + az * h * h;
        prev[i] = x; prev[i + 1] = y; prev[i + 2] = z;
        pos[i] = nx; pos[i + 1] = ny; pos[i + 2] = nz;
      }
    }
    // pin top row
    for (let c = 0; c < cols; c++) {
      columnAnchor(c, _va);
      const i = c * 3;
      pos[i] = _va.x; pos[i + 1] = _va.y; pos[i + 2] = _va.z;
      prev[i] = _va.x; prev[i + 1] = _va.y; prev[i + 2] = _va.z;
    }
    // constraints (Gauss-Seidel)
    for (let it = 0; it < 6; it++) {
      for (let k = 0; k < nCon; k++) {
        const a = cA[k], b = cB[k];
        const ar = Math.floor(a / cols);
        const br = Math.floor(b / cols);
        const ia = a * 3, ib = b * 3;
        let dx = pos[ib] - pos[ia], dy = pos[ib + 1] - pos[ia + 1], dz = pos[ib + 2] - pos[ia + 2];
        let d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1e-6) continue;
        const diff = (d - cL[k]) / d;
        const stiff = cK[k];
        let wa = 0.5, wb = 0.5;
        if (ar === 0) { wa = 0; wb = 1; }
        if (br === 0) { wa = 1; wb = 0; }
        if (ar === 0 && br === 0) continue;
        const ka = diff * stiff * wa, kb = diff * stiff * wb;
        pos[ia] += dx * ka; pos[ia + 1] += dy * ka; pos[ia + 2] += dz * ka;
        pos[ib] -= dx * kb; pos[ib + 1] -= dy * kb; pos[ib + 2] -= dz * kb;
      }
      // collisions
      if (collide) {
        const nc = colliders.length;
        for (let r = 1; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const i = (r * cols + c) * 3;
            let x = pos[i], y = pos[i + 1], z = pos[i + 2];
            for (let s = 0; s < nc; s++) {
              const o = s * 4;
              const cx = colliders[o], cy = colliders[o + 1], cz = colliders[o + 2], cr = colliders[o + 3];
              const dx = x - cx, dy = y - cy, dz = z - cz;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 < cr * cr && d2 > 1e-8) {
                const d = Math.sqrt(d2);
                const push = cr / d;
                x = cx + dx * push; y = cy + dy * push; z = cz + dz * push;
              }
            }
            // ground plane
            const gy = groundY + groundOffset;
            if (y < gy) {
              y = gy;
              // ground friction: damp horizontal velocity
              prev[i] = prev[i] + (x - prev[i]) * 0.22;
              prev[i + 2] = prev[i + 2] + (z - prev[i + 2]) * 0.22;
            }
            pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
          }
        }
      } else {
        const gy = groundY + groundOffset;
        for (let i = 3; i < n * 3; i += 3) if (pos[i + 1] < gy) pos[i + 1] = gy;
      }
    }
  }

  const _nb = new THREE.Vector3();
  const _na = new THREE.Vector3();
  const _c0 = new THREE.Vector3();

  function computeNormals() {
    // grid normals via central differences: du × dv  (outward)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 3;
        const cl = Math.max(0, c - 1), cr = Math.min(cols - 1, c + 1);
        const ru = Math.max(0, r - 1), rd = Math.min(rows - 1, r + 1);
        const il = (r * cols + cl) * 3, ir = (r * cols + cr) * 3;
        const iu = (ru * cols + c) * 3, id = (rd * cols + c) * 3;
        // du: from left(→+x? u increases with c) to right
        const dux = pos[ir] - pos[il], duy = pos[ir + 1] - pos[il + 1], duz = pos[ir + 2] - pos[il + 2];
        // dv: from up (r-1) to down (r+1) → points down
        const dvx = pos[id] - pos[iu], dvy = pos[id + 1] - pos[iu + 1], dvz = pos[id + 2] - pos[iu + 2];
        // normal = du × dv → at rest: (+X) × (-Y) = -Z = away from body (outward)
        let nx = duy * dvz - duz * dvy;
        let ny = duz * dvx - dux * dvz;
        let nz = dux * dvy - duy * dvx;
        let l = Math.hypot(nx, ny, nz);
        if (l < 1e-8) { nx = 0; ny = 0; nz = 1; l = 1; }
        l = 1 / l;
        gridNor[i] = nx * l; gridNor[i + 1] = ny * l; gridNor[i + 2] = nz * l;
      }
    }
  }

  function writeMesh() {
    computeNormals();
    // fill positions / normals for both sides
    for (let s = 0; s < 2; s++) {
      let o = s * sideVerts;
      const flip = s === 0 ? 1 : -1;
      for (let q = 0; q < nQuads; q++) {
        const c = quads[q * 2], r = quads[q * 2 + 1];
        let corner = [
          [c, r], [c + 1, r], [c, r + 1],
          [c + 1, r], [c + 1, r + 1], [c, r + 1],
        ];
        if (s === 1) {
          const t = corner[1]; corner[1] = corner[2]; corner[2] = t;
          const t2 = corner[4]; corner[4] = corner[5]; corner[5] = t2;
        }
        for (let k = 0; k < 6; k++) {
          const cc = corner[k][0], rr = corner[k][1];
          const pi = (rr * cols + cc) * 3;
          const oo = (o + k) * 3;
          gPos[oo] = pos[pi]; gPos[oo + 1] = pos[pi + 1]; gPos[oo + 2] = pos[pi + 2];
          gNor[oo] = gridNor[pi] * flip; gNor[oo + 1] = gridNor[pi + 1] * flip; gNor[oo + 2] = gridNor[pi + 2] * flip;
        }
        o += 6;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
  }

  /**
   * Advance the simulation.
   * @param {number} dt
   * @param {number} elapsed
   * @param {{wind: THREE.Vector3, colliders: number[], groundY: number}} ctx
   */
  function update(dt, elapsed, ctx) {
    dt = Math.min(Math.max(dt, 0), 0.12);
    resolveAnchors();
    // teleport detection: shift the whole cloth with the anchors
    _va.set(0, 0, 0);
    anchorCenter(_va);
    if (hasPrevAnchors) {
      const dx = _va.x - prevAnchorCenter[0], dy = _va.y - prevAnchorCenter[1], dz = _va.z - prevAnchorCenter[2];
      const jump = Math.hypot(dx, dy, dz);
      if (jump > 1.2) {
        // teleport / respawn: re-lay the cloth out in the new frame
        reset();
        return;
      }
    }
    prevAnchorCenter[0] = _va.x; prevAnchorCenter[1] = _va.y; prevAnchorCenter[2] = _va.z;
    lastWind.copy(ctx.wind);
    const colliders = ctx.colliders || EMPTY_COLLIDERS;
    const groundY = ctx.groundY ?? 0;

    // fixed substepping
    acc += dt;
    if (acc > FIXED_H * MAX_SUBSTEPS) acc = FIXED_H * MAX_SUBSTEPS;
    let steps = 0;
    while (acc >= FIXED_H && steps < MAX_SUBSTEPS) {
      simTime += FIXED_H;
      integrate(FIXED_H, elapsed, ctx.wind, colliders, groundY);
      acc -= FIXED_H;
      steps++;
    }
    // At very high fps (e.g. 144 Hz) some frames simply fall below the fixed
    // step; the accumulator carries over and cloth steps at a steady 90 Hz.
    // NaN / explosion guard
    let bad = false;
    let minY = 1e9, maxSpeed = 0;
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      if (!Number.isFinite(x + y + z) || Math.abs(x) > 60 || Math.abs(y) > 60 || Math.abs(z) > 60) { bad = true; break; }
      if (y < minY) minY = y;
      const sp = Math.hypot(pos[i * 3] - prev[i * 3], pos[i * 3 + 1] - prev[i * 3 + 1], pos[i * 3 + 2] - prev[i * 3 + 2]) / FIXED_H;
      if (sp > maxSpeed) maxSpeed = sp;
    }
    if (bad) {
      stats.resets++;
      reset();
      return;
    }
    // max stretch diagnostic
    let maxStretch = 0;
    for (let k = 0; k < nCon; k++) {
      const ia = cA[k] * 3, ib = cB[k] * 3;
      if (cK[k] < 0.9) continue;
      const d = Math.hypot(pos[ia] - pos[ib], pos[ia + 1] - pos[ib + 1], pos[ia + 2] - pos[ib + 2]);
      const s = d / cL[k];
      if (s > maxStretch) maxStretch = s;
    }
    stats.maxStretch = maxStretch;
    stats.minY = minY - groundY;
    stats.maxSpeed = maxSpeed;
    stats.nan = false;
    writeMesh();
  }

  /** Displacement impulse applied to a region of the cloth (world-space direction). */
  function impulse(dirX, dirY, dirZ, strength, region = 'all') {
    let r0 = 0, r1 = rows;
    if (region === 'lower') { r0 = Math.floor(rows * 0.35); }
    else if (region === 'mid') { r0 = Math.floor(rows * 0.2); r1 = Math.floor(rows * 0.8); }
    else if (region === 'hem') { r0 = Math.floor(rows * 0.6); }
    for (let r = r0; r < r1; r++) {
      const w = region === 'all' ? 0.4 + 0.9 * (r / (rows - 1)) : 0.5 + 0.7 * ((r - r0) / Math.max(1, r1 - r0 - 1));
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 3;
        pos[i] += dirX * strength * w;
        pos[i + 1] += dirY * strength * w;
        pos[i + 2] += dirZ * strength * w;
      }
    }
  }

  function dispose() {
    geo.dispose();
  }

  function getStats() {
    return stats;
  }

  function debugInfo() {
    let minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9, minX = 1e9, maxX = -1e9;
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
    }
    return {
      minX, maxX, minY, maxY, minZ, maxZ,
      anchors: Array.from(anchorWorld).map((v) => +v.toFixed(3)),
      conDebug: {
        nCon, minL: Math.min(...Array.from(cL)), maxL: Math.max(...Array.from(cL)),
        badL: Array.from(cL).filter((v) => !(v > 1e-5)).length,
        first: Array.from({ length: 8 }, (_, k) => {
          const ia = cA[k] * 3, ib = cB[k] * 3;
          return { k, a: [cA[k], Math.floor(cA[k] / cols), cA[k] % cols], b: [cB[k], Math.floor(cB[k] / cols), cB[k] % cols], L: +cL[k].toFixed(4), d: +Math.hypot(pos[ia] - pos[ib], pos[ia + 1] - pos[ib + 1], pos[ia + 2] - pos[ib + 2]).toFixed(4) };
        }),
        rest0: Array.from(rest.slice(0, 9)).map((v) => +v.toFixed(3)),
        colRest: [0, 1, 2].map((r) => { const i = (r * cols) * 3; return [rest[i], rest[i + 1], rest[i + 2]].map((v) => +v.toFixed(3)); }),
      },
      sample: [
        [0, 0], [Math.floor(cols / 2), 0], [cols - 1, 0],
        [0, Math.floor(rows / 2)], [Math.floor(cols / 2), Math.floor(rows / 2)], [cols - 1, Math.floor(rows / 2)],
        [0, rows - 1], [Math.floor(cols / 2), rows - 1], [cols - 1, rows - 1],
      ].map(([c, r]) => { const i = (r * cols + c) * 3; return [+pos[i].toFixed(2), +pos[i + 1].toFixed(2), +pos[i + 2].toFixed(2)]; }),
      stats,
    };
  }

  reset();
  return { mesh, update, impulse, reset, dispose, getStats, debugInfo, cols, rows, particles: n, constraints: nCon, tris: nQuads * 4 };
}

const EMPTY_COLLIDERS = [];

/**
 * Build the cape (oxblood exterior + lining) attached across the upper back.
 */
export function createCape({ rig, materials, windStrength = 1 }) {
  const cols = 15, rows = 24;
  const LENGTH = 1.44;
  const WIDTH_TOP = 0.56;
  const WIDTH_BOTTOM = 1.14;
  const rand = rng(4242);
  const baseLen = new Float32Array(cols);
  const tipExtra = new Float32Array(cols);
  for (let c = 0; c < cols; c++) {
    // ragged: short strips, long strips and pointed tips
    const n = rand();
    baseLen[c] = 0.80 + 0.14 * n + (c % 2 === 0 ? 0.05 : 0.0);
    tipExtra[c] = c % 2 === 1 ? 0.05 + 0.055 * rand() : 0.015 * rand();
  }
  const pattern = (c, r) => {
    const u = c / (cols - 1);
    const v = r / (rows - 1);
    const isLast = r === rows - 1;
    const tt = isLast ? baseLen[c] : baseLen[c] * v;
    const len = isLast ? baseLen[c] + tipExtra[c] : baseLen[c] * v;
    const width = WIDTH_TOP + (WIDTH_BOTTOM - WIDTH_TOP) * Math.pow(tt, 1.35);
    const px = (u - 0.5) * width;
    const py = -LENGTH * len;
    const pz = 0.015 + 0.085 * len;
    return [px, py, pz];
  };
  // frame from chest bone: away = character back (-Z)
  const q = new THREE.Quaternion();
  const frame = () => {
    rig.chest.getWorldQuaternion(q);
    const c = new THREE.Vector3();
    rig.chest.getWorldPosition(c);
    const away = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const origin = c.clone().addScaledVector(away, 0.17).add(new THREE.Vector3(0, 0.26, 0));
    return {
      origin,
      xAxis: new THREE.Vector3(1, 0, 0).applyQuaternion(q),
      up: new THREE.Vector3(0, 1, 0).applyQuaternion(q),
      away,
    };
  };
  const cloth = createCloth({
    name: 'cape',
    cols, rows, pattern, anchors: rig.capeAnchors, materials: [materials.capeOuter, materials.capeLining],
    frame, drag: 3.1 + windStrength * 0.35, bend: 0.55,
    collide: true,
  });
  cloth.extra = { windStrength };
  return cloth;
}

/**
 * Tabard tails: oxblood embroidered cloth hanging from the belt in front,
 * split into two tattered tails below mid-thigh.
 */
export function createTabard({ rig, materials }) {
  const cols = 9, rows = 9;
  const LENGTH = 0.5;
  const WIDTH_TOP = 0.25;
  const WIDTH_BOTTOM = 0.33;
  const rand = rng(9191);
  const baseLen = new Float32Array(cols);
  const tipExtra = new Float32Array(cols);
  for (let c = 0; c < cols; c++) {
    baseLen[c] = 0.84 + 0.13 * rand() + (c === 4 ? -0.12 : 0);
    tipExtra[c] = c % 2 === 1 ? 0.06 + 0.05 * rand() : 0.01;
  }
  const pattern = (c, r) => {
    const u = c / (cols - 1);
    const v = r / (rows - 1);
    const isLast = r === rows - 1;
    const tt = isLast ? baseLen[c] : baseLen[c] * v;
    const len = isLast ? baseLen[c] + tipExtra[c] : baseLen[c] * v;
    const width = WIDTH_TOP + (WIDTH_BOTTOM - WIDTH_TOP) * Math.pow(tt, 1.1);
    const px = (u - 0.5) * width;
    const py = -LENGTH * len;
    const pz = 0.018 + 0.035 * tt;
    return [px, py, pz];
  };
  // anchors: 3 children of the spine bone, tucked under the belt at the front (right → center → left)
  const anchors = [];
  for (const [ax, ay, az] of [[-0.1, 0.004, 0.132], [0, 0.004, 0.144], [0.1, 0.004, 0.132]]) {
    const o = new THREE.Object3D();
    o.position.set(ax, ay, az);
    rig.spine.add(o);
    anchors.push(o);
  }
  const q = new THREE.Quaternion();
  const frame = () => {
    rig.spine.getWorldQuaternion(q);
    const c = new THREE.Vector3();
    rig.spine.getWorldPosition(c);
    const away = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const origin = c.clone().addScaledVector(away, 0.15).add(new THREE.Vector3(0, 0.004, 0));
    return {
      origin,
      xAxis: new THREE.Vector3(1, 0, 0).applyQuaternion(q),
      up: new THREE.Vector3(0, 1, 0).applyQuaternion(q),
      away,
    };
  };
  // split the two tails below row 3
  const SKIP_C = 4;
  const skipQuad = (c, r) => c === SKIP_C && r >= 3;
  const skipConstraint = (c1, r1, c2, r2) => {
    if (r1 < 3 && r2 < 3) return false;
    if (c1 === SKIP_C && c2 === SKIP_C + 1) return true;
    if (c2 === SKIP_C && c1 === SKIP_C + 1) return true;
    return false;
  };
  const cloth = createCloth({
    name: 'tabard',
    cols, rows, pattern, anchors, materials: [materials.tabard, materials.capeLining],
    frame, drag: 2.6, bend: 0.6, collide: true, groundOffset: 0.02,
    skipQuad, skipConstraint, castShadow: false,
  });
  return cloth;
}
