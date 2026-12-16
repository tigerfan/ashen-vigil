// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — interface artwork
//  All art is original, generated inline as SVG/CSS. No external assets.
//  The sigil: "The Eclipse Crown" — a thorned crown rising from a black eclipse,
//  an oath-blade descending through it, twin thorn branches and the drowned waves
//  of the courtyard.
// ─────────────────────────────────────────────────────────────────────────────

const rad = (deg) => (deg * Math.PI) / 180;
const P = (cx, cy, r, deg) => [cx + r * Math.cos(rad(deg)), cy + r * Math.sin(rad(deg))];
const n = (v) => (Math.round(v * 100) / 100).toString();
const pathFrom = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'} ${n(p[0])} ${n(p[1])}`).join(' ');

// Cubic bezier helpers for the thorn branches.
const bez = (p0, p1, p2, p3, t) => {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ];
};
const bezD = (p0, p1, p2, p3, t) => {
  const u = 1 - t;
  return [
    3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]),
    3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]),
  ];
};

/** A thorned branch (bezier stem + outward thorns), optionally mirrored. */
function thornBranch(p0, p1, p2, p3, mirror = false) {
  const mx = (p) => (mirror ? [240 - p[0], p[1]] : p);
  const P0 = mx(p0), P1 = mx(p1), P2 = mx(p2), P3 = mx(p3);
  let stem = `M ${n(P0[0])} ${n(P0[1])} C ${n(P1[0])} ${n(P1[1])}, ${n(P2[0])} ${n(P2[1])}, ${n(P3[0])} ${n(P3[1])}`;
  let thorns = '';
  const ts = [0.16, 0.29, 0.42, 0.54, 0.66, 0.77, 0.87, 0.95];
  ts.forEach((t, i) => {
    const p = bez(P0, P1, P2, P3, t);
    const d = bezD(P0, P1, P2, P3, t);
    const len = Math.hypot(d[0], d[1]) || 1;
    const tx = d[0] / len, ty = d[1] / len;
    // outward normal: for the left branch (mirror=false) it points left/up;
    // for the mirrored branch it points right/up.
    let nx = ty, ny = -tx;
    if (mirror) { nx = -ty; ny = tx; }
    // ensure the normal points away from the eclipse centre (120, 118)
    if ((p[0] - 120) * nx + (p[1] - 118) * ny < 0) { nx = -nx; ny = -ny; }
    const size = 9.5 - i * 0.65;
    const base = 2.3;
    const b1 = [p[0] + tx * base, p[1] + ty * base];
    const b2 = [p[0] - tx * base, p[1] - ty * base];
    const tip = [p[0] + nx * size + tx * size * 0.42, p[1] + ny * size + ty * size * 0.42];
    thorns += `<path d="M ${n(b1[0])} ${n(b1[1])} L ${n(tip[0])} ${n(tip[1])} L ${n(b2[0])} ${n(b2[1])} Z" fill="url(#__ID__-gold-soft)" stroke="url(#__ID__-gold)" stroke-width="0.5"/>`;
  });
  return `<path d="${stem}" fill="none" stroke="url(#__ID__-gold)" stroke-width="2.1" stroke-linecap="round"/>${thorns}`;
}

/**
 * The Eclipse Crown sigil.
 * @param {{ id?: string, className?: string, label?: string }} opts
 */
export function sigilSVG({ id = 'av', className = 'av-sigil', label = 'The Eclipse Crown' } = {}) {
  const cx = 120, cy = 118;

  // Crown spikes around the upper arc of the eclipse.
  const spikes = [
    [-90, 37, 3.1],
    [-67.5, 33, 2.6],
    [-112.5, 33, 2.6],
    [-45, 28, 2.2],
    [-135, 28, 2.2],
    [-22.5, 21, 1.9],
    [-157.5, 21, 1.9],
    [0, 14, 1.6],
    [-180, 14, 1.6],
  ];
  let crown = '';
  for (const [a, len, orb] of spikes) {
    const half = 7.4;
    const baseR = 46;
    const b1 = P(cx, cy, baseR, a - half);
    const b2 = P(cx, cy, baseR, a + half);
    const tip = P(cx, cy, baseR + len, a);
    const c1 = P(cx, cy, baseR + len * 0.46, a - half * 0.56);
    const c2 = P(cx, cy, baseR + len * 0.46, a + half * 0.56);
    crown += `<path d="M ${n(b1[0])} ${n(b1[1])} Q ${n(c1[0])} ${n(c1[1])} ${n(tip[0])} ${n(tip[1])} Q ${n(c2[0])} ${n(c2[1])} ${n(b2[0])} ${n(b2[1])} Z" fill="url(#${id}-gold-deep)" stroke="url(#${id}-gold)" stroke-width="1.15" stroke-linejoin="round"/>`;
    crown += `<path d="M ${n(P(cx, cy, baseR + 4, a)[0])} ${n(P(cx, cy, baseR + 4, a)[1])} L ${n(tip[0])} ${n(tip[1])}" stroke="url(#${id}-gold-bright)" stroke-width="0.7" opacity="0.65"/>`;
    crown += `<circle cx="${n(tip[0])}" cy="${n(tip[1])}" r="${orb}" fill="url(#${id}-gold-bright)" stroke="#fff3d0" stroke-width="0.5"/>`;
  }

  // Eclipse crescent highlight arc (upper-left rim).
  const arcA = P(cx, cy, 42.6, 196);
  const arcB = P(cx, cy, 42.6, 286);
  const crescent = `M ${n(arcA[0])} ${n(arcA[1])} A 42.6 42.6 0 0 1 ${n(arcB[0])} ${n(arcB[1])}`;

  // Ember flame at the heart of the eclipse.
  const flame = `M 120 100 C 126.5 108.5 130.5 116.5 129.5 124.5 C 128.4 133.6 121.2 139 113.8 137.2 C 106.4 135.4 102.6 128.4 104.6 121.4 C 105.9 116.5 110.2 113.4 112.3 107.4 C 114.5 111.4 116.6 114.2 119.1 116.2 C 118.1 110.8 118.5 105.2 120 100 Z`;
  const flameCore = `M 120 115.5 C 124 121 125.4 126.6 122.8 131.1 C 120.3 135.4 114.3 135.6 111.6 131.8 C 108.9 128 110.6 123.2 114 119.8 C 114.5 121.4 115.3 122.6 116.5 123.5 C 116.8 120.8 118 118.1 120 115.5 Z`;

  // Oath blade descending from the eclipse through the wreath.
  const blade = `M 115.4 163 L 124.6 163 L 123.2 214 L 120 238 L 116.8 214 Z`;
  const bladeGuard = `M 99 172.5 C 104 166.5 112 166 120 170.6 C 128 166 136 166.5 141 172.5`;

  // Waves at the base.
  const waves = [
    ['M 62 246 Q 76 237 90 246 T 118 246 T 146 246 T 174 246', 1.7, 0.82],
    ['M 78 254.5 Q 90 247.5 102 254.5 T 126 254.5 T 150 254.5 T 162 254.5', 1.25, 0.55],
    ['M 98 262 Q 108 256.5 118 262 T 138 262 T 142 262', 1.0, 0.34],
  ];
  let wavePaths = '';
  for (const [d, w, o] of waves) {
    wavePaths += `<path d="${d}" fill="none" stroke="url(#${id}-gold)" stroke-width="${w}" stroke-linecap="round" opacity="${o}"/>`;
  }

  // Floating embers / stars around the crown.
  const stars = [
    [44, 66, 2.2], [196, 66, 2.2], [32, 118, 1.6], [208, 118, 1.6],
    [62, 42, 1.4], [178, 42, 1.4],
  ];
  let starDots = '';
  for (const [x, y, r] of stars) {
    starDots += `<path d="M ${x} ${y - r * 2.4} L ${x + r * 0.62} ${y - r * 0.62} L ${x + r * 2.4} ${y} L ${x + r * 0.62} ${y + r * 0.62} L ${x} ${y + r * 2.4} L ${x - r * 0.62} ${y + r * 0.62} L ${x - r * 2.4} ${y} L ${x - r * 0.62} ${y - r * 0.62} Z" fill="#f4d79c" opacity="0.7"/>`;
  }

  return `<svg class="${className}" viewBox="0 0 240 272" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label}">
  <defs>
    <linearGradient id="${id}-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f9e7c0"/>
      <stop offset="0.38" stop-color="#e2bd7c"/>
      <stop offset="0.72" stop-color="#bf9552"/>
      <stop offset="1" stop-color="#8b682f"/>
    </linearGradient>
    <linearGradient id="${id}-gold-soft" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e7c78d"/>
      <stop offset="1" stop-color="#8a6a35"/>
    </linearGradient>
    <linearGradient id="${id}-gold-deep" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#b28c52" stop-opacity="0.92"/>
      <stop offset="0.55" stop-color="#5e4a28" stop-opacity="0.9"/>
      <stop offset="1" stop-color="#1b1710" stop-opacity="0.95"/>
    </linearGradient>
    <linearGradient id="${id}-gold-bright" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff7e2"/>
      <stop offset="0.5" stop-color="#f6dc9f"/>
      <stop offset="1" stop-color="#c79f5b"/>
    </linearGradient>
    <radialGradient id="${id}-disc" cx="0.42" cy="0.38" r="0.72">
      <stop offset="0" stop-color="#10161d"/>
      <stop offset="0.55" stop-color="#070a0e"/>
      <stop offset="1" stop-color="#020304"/>
    </radialGradient>
    <radialGradient id="${id}-ember" cx="0.5" cy="0.58" r="0.6">
      <stop offset="0" stop-color="#fff3cf"/>
      <stop offset="0.35" stop-color="#ffc36e"/>
      <stop offset="0.72" stop-color="#ff7c2e"/>
      <stop offset="1" stop-color="#a5321a"/>
    </radialGradient>
    <filter id="${id}-glow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="3.2" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="${id}-softglow" x="-80%" y="-80%" width="260%" height="260%">
      <feGaussianBlur stdDeviation="7" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <!-- outer halo & tick ring -->
  <g opacity="0.85">
    <circle cx="${cx}" cy="${cy}" r="103" fill="none" stroke="url(#${id}-gold)" stroke-width="0.8" opacity="0.4"/>
    <circle cx="${cx}" cy="${cy}" r="98" fill="none" stroke="url(#${id}-gold)" stroke-width="1.4" stroke-dasharray="0.6 7.4" stroke-linecap="round" opacity="0.62"/>
    <circle cx="${cx}" cy="${cy}" r="86" fill="none" stroke="url(#${id}-gold)" stroke-width="0.7" opacity="0.3"/>
  </g>
  ${starDots}

  <!-- thorned wreath branches -->
  ${thornBranch([126, 198], [164, 204], [188, 176], [184, 136], false)}
  ${thornBranch([126, 198], [164, 204], [188, 176], [184, 136], true)}

  <!-- crown of thorns -->
  <g filter="url(#${id}-glow)">${crown}</g>

  <!-- eclipse disc -->
  <circle cx="${cx}" cy="${cy}" r="46.5" fill="#05070a" stroke="url(#${id}-gold)" stroke-width="1.3" opacity="0.95"/>
  <circle cx="${cx}" cy="${cy}" r="42" fill="url(#${id}-disc)" stroke="url(#${id}-gold)" stroke-width="2.2"/>
  <circle cx="${cx}" cy="${cy}" r="34.5" fill="none" stroke="url(#${id}-gold)" stroke-width="0.7" opacity="0.35"/>
  <path d="${crescent}" fill="none" stroke="#fff6dd" stroke-width="3.4" stroke-linecap="round" filter="url(#${id}-glow)"/>
  <path d="M ${n(P(cx, cy, 42.4, 300)[0])} ${n(P(cx, cy, 42.4, 300)[1])} A 42.4 42.4 0 0 1 ${n(P(cx, cy, 42.4, 350)[0])} ${n(P(cx, cy, 42.4, 350)[1])}" fill="none" stroke="url(#${id}-gold)" stroke-width="1.5" opacity="0.7" stroke-linecap="round"/>
  <!-- eclipse heart ember -->
  <g filter="url(#${id}-softglow)" opacity="0.95">
    <path d="${flame}" fill="url(#${id}-ember)"/>
    <path d="${flameCore}" fill="#fff1c6" opacity="0.95"/>
  </g>
  <!-- diamond ring at the zenith of the eclipse -->
  <g filter="url(#${id}-glow)">
    <path d="M 120 61 L 126.2 72.4 L 120 83.8 L 113.8 72.4 Z" fill="url(#${id}-gold-bright)" stroke="#fff7e2" stroke-width="0.7"/>
    <path d="M 120 53.5 L 122 68 L 120 72.4 L 118 68 Z M 120 77 L 122 81.4 L 120 96 L 118 81.4 Z" fill="#fff3d0" opacity="0.9"/>
  </g>

  <!-- oath blade & guard -->
  <g filter="url(#${id}-glow)">
    <path d="${blade}" fill="url(#${id}-gold)" stroke="url(#${id}-gold-bright)" stroke-width="0.7"/>
    <path d="M 120 166 L 120 232" stroke="#fff6dd" stroke-width="0.9" opacity="0.7"/>
    <path d="${bladeGuard}" fill="none" stroke="url(#${id}-gold-bright)" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M 120 165.5 L 125.2 172 L 120 178.5 L 114.8 172 Z" fill="url(#${id}-gold-bright)" stroke="#fff7e2" stroke-width="0.6"/>
  </g>

  <!-- drowned waves -->
  ${wavePaths}
</svg>`;
}

/** Crimson flask — bottom-left vitals. */
export const ICON_FLASK = `<svg class="av-icon av-icon--flask" viewBox="0 0 32 40" fill="none" aria-hidden="true">
  <defs>
    <linearGradient id="av-flask-liquid" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ff7352"/>
      <stop offset="0.45" stop-color="#d3322f"/>
      <stop offset="1" stop-color="#671018"/>
    </linearGradient>
  </defs>
  <path d="M11.4 8.2h9.2v5.2c4.8 2 8.1 6.6 8.1 11.7 0 6.6-5.6 11-12.7 11S3.3 31.7 3.3 25.1c0-5.1 3.3-9.7 8.1-11.7V8.2Z" fill="rgba(6,8,11,.82)" stroke="#d8b06a" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M5.4 24.5c1.2-3.6 4.9-5.4 10.6-5.4s9.4 1.8 10.6 5.4c0 5.6-4.6 9.1-10.6 9.1S5.4 30.1 5.4 24.5Z" fill="url(#av-flask-liquid)"/>
  <path d="M8.6 24.1c1.2-2.3 3.9-3.5 7.4-3.6" stroke="rgba(255,225,200,.55)" stroke-width="1.2" stroke-linecap="round"/>
  <rect x="10.6" y="3.2" width="10.8" height="4" rx="1.4" fill="#c9a05a" stroke="#f4d79c" stroke-width="0.6"/>
  <path d="M11.6 7.9h8.8" stroke="#f4d79c" stroke-width="1.1" stroke-linecap="round" opacity="0.8"/>
  <circle cx="16" cy="27.6" r="1.5" fill="#ffd9a0" opacity="0.75"/>
</svg>`;

/** Rune — bottom-right currency. */
export const ICON_RUNE = `<svg class="av-icon av-icon--rune" viewBox="0 0 28 28" fill="none" aria-hidden="true">
  <path d="M14 1.6 26.4 14 14 26.4 1.6 14Z" fill="rgba(6,8,11,.55)" stroke="currentColor" stroke-width="1.1"/>
  <path d="M14 6.8v14.4M14 11.3 9.1 6.8M14 11.3l4.9-4.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="14" cy="14" r="1.5" fill="currentColor"/>
  <path d="M14 1.6 12.4 3.2M14 1.6l1.6 1.6M14 26.4l-1.6-1.6M14 26.4l1.6-1.6" stroke="currentColor" stroke-width="0.9" opacity="0.8"/>
</svg>`;

/** Ember / beacon flame. Colour follows currentColor. */
export const ICON_FLAME = `<svg class="av-icon av-icon--flame" viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <path d="M16.4 2.2c1.6 5 7 7.8 7.1 13.9.1 4.4-2.1 7.8-4.1 10.9-1.4 2.2-4.2 2.9-6.6 2.1-3.4-1.1-5.4-4-5.6-7.2-.2-3.3 1.5-5.8 3.1-7.6.3 2.1 1.1 3.5 2.5 4.4C12.9 12.6 14 7 16.4 2.2Z" fill="currentColor"/>
  <path d="M15.9 16.2c.9 2.6 2.9 4 2.8 6.5-.1 2.6-2 4.6-4.6 4.6-2.4 0-4.2-1.7-4.3-4-.1-2.4 1.6-3.9 2.5-5.7.5 1.1 1.2 1.8 2.1 2.1-.1-1.2.5-2.4 1.5-3.5Z" fill="rgba(6,8,11,.72)"/>
</svg>`;

/** Compass marker shapes. */
export function markerSVG(kind) {
  if (kind === 'beacon') {
    return `<svg viewBox="0 0 18 22" fill="none" aria-hidden="true">
      <path d="M9 1.5c1.5 4.2 5.6 6.2 5.3 10.8-.3 4-3.2 6.2-5.3 6.2s-5-2.2-5.3-6.2C3.4 7.7 7.5 5.7 9 1.5Z" fill="currentColor"/>
      <path d="M9 9.2c1.1 1.9 2.2 3 2 4.9-.2 1.7-1.4 2.7-2 2.7s-1.8-1-2-2.7c-.2-1.9.9-3 2-4.9Z" fill="rgba(6,8,11,.65)"/>
      <path d="M3 19.6h12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity="0.75"/>
    </svg>`;
  }
  if (kind === 'altar') {
    return `<svg viewBox="0 0 18 22" fill="none" aria-hidden="true">
      <circle cx="9" cy="10" r="5.6" stroke="currentColor" stroke-width="1.6"/>
      <circle cx="9" cy="10" r="2.1" fill="currentColor"/>
      <path d="M9 1.4v2.2M9 16.4v2.2M1.4 10h2.2M14.4 10h2.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M3 19.6h12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity="0.75"/>
    </svg>`;
  }
  if (kind === 'enemy') {
    return `<svg viewBox="0 0 18 22" fill="none" aria-hidden="true">
      <path d="M9 2.4 15.8 10 9 18.8 2.2 10Z" fill="currentColor" opacity="0.92"/>
      <path d="M9 6.4 12.4 10 9 14.2 5.6 10Z" fill="rgba(6,8,11,.72)"/>
      <circle cx="9" cy="10" r="1.2" fill="currentColor"/>
    </svg>`;
  }
  // objective / unknown: a slender diamond
  return `<svg viewBox="0 0 18 22" fill="none" aria-hidden="true">
    <path d="M9 2.5 14.6 10 9 18.5 3.4 10Z" stroke="currentColor" stroke-width="1.6"/>
    <circle cx="9" cy="10" r="1.5" fill="currentColor"/>
  </svg>`;
}

/** Small decorative divider ornament: a diamond flanked by two swept thorns. */
export const ORNAMENT_RULE = `<span class="av-ornament" aria-hidden="true">
  <span class="av-ornament__wing av-ornament__wing--l"></span>
  <span class="av-ornament__gem"></span>
  <span class="av-ornament__wing av-ornament__wing--r"></span>
</span>`;

/** Tiny eye/ember mark used in corners. */
export const ICON_EYE = `<svg class="av-eye" viewBox="0 0 34 18" fill="none" aria-hidden="true">
  <path d="M1 9c5.6-6.4 10.4-8 16-8s10.4 1.6 16 8c-5.6 6.4-10.4 8-16 8S6.6 15.4 1 9Z" stroke="currentColor" stroke-width="1.1"/>
  <circle cx="17" cy="9" r="3.2" stroke="currentColor" stroke-width="1.1"/>
  <circle cx="17" cy="9" r="1.3" fill="currentColor"/>
  <path d="M17 1v2.2M17 14.8V17M7.4 3.4l1.5 1.8M26.6 3.4l-1.5 1.8" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>
</svg>`;
