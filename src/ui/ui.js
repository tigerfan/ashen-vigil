// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Interface
//  createUI(handlers) mounts the complete title screen, HUD, overlays and menus
//  inside #ui-root. All artwork is inline SVG/CSS; no external assets or fonts.
//
//  handlers: { onStart, onResume, onRestart, onQuit, onToggleMute, onQuality, onPhoto? }
//  Optional extras: onUiClick, onUiMove (or listen for window "av:ui" CustomEvent).
// ─────────────────────────────────────────────────────────────────────────────
import './ui.css';
import {
  sigilSVG,
  ICON_FLASK,
  ICON_RUNE,
  ICON_FLAME,
  markerSVG,
  ORNAMENT_RULE,
} from './art.js';

const TAU = Math.PI * 2;
const HALF_FOV = Math.PI / 2; // compass half field of view (90° each side → E/W visible at edges facing N)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = (v) => clamp(v, 0, 1);
const num = (v, fallback = 0) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : fallback;
};
const fmtInt = (v) => Math.round(num(v, 0)).toLocaleString('en-US');
const pad2 = (v) => String(Math.floor(v)).padStart(2, '0');
function ordinal(n) {
  const v = Math.max(1, Math.round(num(n, 1)));
  const mod100 = v % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${v}th`;
  const mod10 = v % 10;
  return `${v}${mod10 === 1 ? 'st' : mod10 === 2 ? 'nd' : mod10 === 3 ? 'rd' : 'th'}`;
}
function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(num(seconds, 0)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(sec)}` : `${m}:${pad2(sec)}`;
}

const CONTROLS_ROAD = [
  ['Move', ['W', 'A', 'S', 'D']],
  ['Look', ['Mouse']],
  ['Sprint', ['Shift']],
  ['Dodge', ['Space']],
  ['Attack', ['LMB']],
  ['Interact', ['E']],
  ['Crimson Flask', ['R']],
  ['Lock On', ['Tab']],
];
const CONTROLS_RITES = [
  ['Pause', ['Esc']],
  ['Photo Mode', ['P']],
  ['Mute', ['M']],
  ['Confirm', ['Enter']],
  ['Navigate', ['↑', '↓']],
  ['Close Panel', ['Esc']],
];

const TITLE_EMBERS = [
  ['59%', '-6%', 2.2, 16, -3, 70],
  ['66%', '-8%', 1.6, 21, -11, 110],
  ['72%', '-5%', 2.8, 14, -7, 60],
  ['80%', '-9%', 1.8, 19, -15, 90],
  ['87%', '-6%', 2.4, 17, -9, 130],
  ['93%', '-8%', 1.5, 23, -5, 50],
  ['47%', '-7%', 1.8, 22, -17, -70],
  ['52%', '-5%', 2.0, 18, -12, 40],
  ['76%', '-4%', 1.2, 25, -2, 80],
];
const LOADING_EMBERS = [
  ['12%', 2.4, 15, -2, 50], ['22%', 1.6, 19, -8, 70], ['31%', 2.0, 17, -4, -40],
  ['42%', 1.4, 22, -13, 30], ['55%', 2.2, 16, -6, 80], ['64%', 1.5, 20, -11, -60],
  ['73%', 2.5, 14, -3, 45], ['82%', 1.7, 21, -9, 65], ['90%', 2.0, 18, -5, -50],
  ['37%', 1.2, 24, -15, 20], ['69%', 1.3, 23, -17, 55],
];

function embersHTML(list, className) {
  return list
    .map(
      ([x, y, s, d, dl, dr]) =>
        `<i class="${className}" style="--x:${x};--y:${typeof y === 'number' ? `${y}px` : y};--s:${s}px;--d:${d}s;--dl:${dl}s;--dr:${dr}px"></i>`,
    )
    .join('');
}

function kbdHTML(keys) {
  return keys
    .map((k) => `<kbd class="av-kbd${k.length > 2 || k === '↑' || k === '↓' ? ' av-kbd--wide' : ''}">${k}</kbd>`)
    .join('');
}

function controlRowsHTML(rows) {
  return rows
    .map(
      ([label, keys]) =>
        `<div class="av-ctrl-row"><span class="av-ctrl-row__label">${label}</span><span class="av-ctrl-row__keys">${kbdHTML(keys)}</span></div>`,
    )
    .join('');
}

function segHTML(context) {
  return `<div class="av-seg" role="group" aria-label="Quality">
    ${['low', 'medium', 'high']
      .map(
        (q) =>
          `<button type="button" class="av-seg__btn" data-quality="${q}" aria-pressed="false" tabindex="-1">${q[0].toUpperCase() + q.slice(1)}</button>`,
      )
      .join('')}
  </div>`;
}

function buildHTML(uiId) {
  const sigilTitle = sigilSVG({ id: `${uiId}-sig-title`, className: 'av-sigil av-sigil--title' });
  const sigilLoad = sigilSVG({ id: `${uiId}-sig-load`, className: 'av-sigil av-sigil--load' });
  const sigilCrest = sigilSVG({ id: `${uiId}-sig-crest`, className: 'av-sigil av-sigil--crest' });
  const sigilPause = sigilSVG({ id: `${uiId}-sig-pause`, className: 'av-sigil av-sigil--pause' });
  const sigilDeath = sigilSVG({ id: `${uiId}-sig-death`, className: 'av-sigil av-sigil--death' });
  const sigilEnd = sigilSVG({ id: `${uiId}-sig-end`, className: 'av-sigil av-sigil--end' });

  return `
  <div class="av-grain" aria-hidden="true"></div>

  <!-- ─────────────── LOADING ─────────────── -->
  <section class="av-layer av-loading" id="av-loading" aria-hidden="true" aria-label="Loading">
    <div class="av-loading__bg"></div>
    <div class="av-loading__halo"></div>
    <div class="av-loading__embers" aria-hidden="true">${embersHTML(LOADING_EMBERS, 'av-particle')}</div>
    <div class="av-loading__inner">
      <div class="av-loading__sigil">${sigilLoad}</div>
      <div class="av-loading__eyebrow"><span class="av-hairline"></span><span>The Drowned Oath</span><span class="av-hairline"></span></div>
      <div class="av-loading__title">Ashen Vigil</div>
      <div class="av-loading__sub"><em>Cathedral of the Drowned Oath</em></div>
      <div class="av-loading__progress">
        <div class="av-loading__labelrow">
          <span class="av-loading__label" id="av-loading-label">Gathering the drowned light</span>
          <span class="av-loading__pct" id="av-loading-pct">0%</span>
        </div>
        <div class="av-loading__bar"><div class="av-loading__fill" id="av-loading-fill"></div><span class="av-loading__spark"></span></div>
      </div>
      <div class="av-loading__lore">“The bells of the Drowned Oath have long since fallen silent.”</div>
    </div>
    <div class="av-loading__foot"><span class="av-rule av-rule--short"></span><span>A Fully Procedural Dark Fantasy</span><span class="av-rule av-rule--short"></span></div>
  </section>

  <!-- ─────────────── HUD ─────────────── -->
  <div class="av-hud" id="av-hud" aria-hidden="true">

    <div class="av-objective">
      <div class="av-objective__area"><span class="av-diamond"></span><span id="av-area">The Drowned Courtyard</span></div>
      <div class="av-objective__rule"></div>
      <div class="av-objective__obj">
        <span class="av-objective__label">Oath</span>
        <span class="av-objective__text" id="av-objective-text">Kindle the three pyres of the Eclipse</span>
      </div>
    </div>

    <div class="av-compass" id="av-compass" aria-hidden="true">
      <div class="av-compass__frame">
        <div class="av-compass__strip" id="av-compass-strip"></div>
        <div class="av-compass__markers" id="av-compass-markers"></div>
        <div class="av-compass__needle"></div>
      </div>
    </div>

    <div class="av-vitals">
      <div class="av-vitals__medallion">${sigilCrest}</div>
      <div class="av-vitals__bars">
        <div class="av-bar av-bar--hp">
          <div class="av-bar__back"></div>
          <div class="av-bar__lag" id="av-hp-lag"></div>
          <div class="av-bar__fill" id="av-hp-fill"></div>
          <div class="av-bar__gloss"></div>
          <span class="av-bar__cap av-bar__cap--l"></span><span class="av-bar__cap av-bar__cap--r"></span>
        </div>
        <div class="av-bar av-bar--stamina" id="av-stamina-bar">
          <div class="av-bar__back"></div>
          <div class="av-bar__fill" id="av-stamina-fill"></div>
          <div class="av-bar__gloss"></div>
          <span class="av-bar__cap av-bar__cap--l"></span><span class="av-bar__cap av-bar__cap--r"></span>
        </div>
      </div>
      <div class="av-vitals__flask" id="av-flask">
        ${ICON_FLASK}
        <div class="av-vitals__flaskcol">
          <div class="av-vitals__flaskcount"><span class="av-x">×</span><span id="av-flasks">3</span></div>
          <div class="av-vitals__flasklabel">Crimson Flask</div>
        </div>
      </div>
    </div>

    <div class="av-wealth">
      <div class="av-beacons">
        <span class="av-beacons__label">Pyres</span>
        <span class="av-ember" data-ember="0">${ICON_FLAME}</span>
        <span class="av-ember" data-ember="1">${ICON_FLAME}</span>
        <span class="av-ember" data-ember="2">${ICON_FLAME}</span>
        <span class="av-beacons__count" id="av-beacons-count">0 / 3</span>
      </div>
      <div class="av-wealth__rule"></div>
      <div class="av-runes">
        <span class="av-runes__icon">${ICON_RUNE}</span>
        <div class="av-runes__col">
          <div class="av-runes__val" id="av-runes-value">0</div>
          <div class="av-runes__label">Runes</div>
        </div>
      </div>
    </div>

    <div class="av-prompt" id="av-prompt" aria-hidden="true">
      <span class="av-prompt__wing av-prompt__wing--l"></span>
      <span class="av-prompt__key" id="av-prompt-key">E</span>
      <span class="av-prompt__text" id="av-prompt-text"></span>
      <span class="av-prompt__wing av-prompt__wing--r"></span>
    </div>

    <div class="av-area-title" id="av-area-title" aria-hidden="true">
      <div class="av-area-title__kicker">The Pilgrim Enters</div>
      <h2 class="av-area-title__name" id="av-area-title-name"></h2>
      <div class="av-area-title__rule"><span></span><i></i><span></span></div>
      <div class="av-area-title__sub" id="av-area-title-sub"></div>
    </div>

    <div class="av-boss" id="av-boss" aria-hidden="true">
      <div class="av-boss__name" id="av-boss-name"></div>
      <div class="av-boss__bar">
        <div class="av-boss__back"></div>
        <div class="av-boss__lag" id="av-boss-lag"></div>
        <div class="av-boss__fill" id="av-boss-fill"></div>
        <div class="av-boss__gloss"></div>
        <span class="av-boss__cap av-boss__cap--l"></span>
        <span class="av-boss__cap av-boss__cap--r"></span>
      </div>
    </div>

    <div class="av-boss-intro" id="av-boss-intro" aria-hidden="true">
      <div class="av-boss-intro__kicker"><span class="av-hairline"></span><span>The Warden Stirs</span><span class="av-hairline"></span></div>
      <div class="av-boss-intro__name" id="av-boss-intro-name"></div>
      <div class="av-boss-intro__rule"><span></span><i></i><span></span></div>
      <div class="av-boss-intro__sub" id="av-boss-intro-sub"></div>
    </div>

    <div class="av-toast" id="av-toast" aria-hidden="true" role="status" aria-live="polite">
      <div class="av-toast__kicker" id="av-toast-kicker"></div>
      <div class="av-toast__title" id="av-toast-title"></div>
      <div class="av-toast__body" id="av-toast-body"></div>
      <div class="av-toast__mark">${ICON_FLAME}</div>
    </div>
  </div>

  <!-- ─────────────── DAMAGE / LOW-VITALITY FX ─────────────── -->
  <div class="av-hurt" id="av-hurt" aria-hidden="true">
    <div class="av-hurt__low" id="av-hurt-low"></div>
    <div class="av-hurt__flash" id="av-hurt-flash"></div>
  </div>

  <!-- ─────────────── TITLE ─────────────── -->
  <section class="av-layer av-title" id="av-title" aria-hidden="true" aria-label="Ashen Vigil main menu">
    <div class="av-title__grad"></div>
    <div class="av-title__vignette"></div>
    <div class="av-title__embers" aria-hidden="true">${embersHTML(TITLE_EMBERS, 'av-particle av-particle--title')}</div>
    <div class="av-title__frame">
      <header class="av-title__top">
        <div class="av-title__brand"><span class="av-title__brandmark"></span> The Drowned Oath</div>
        <div class="av-title__chapter"><span>Chapter I</span><i></i><span>The Last Dusk</span></div>
      </header>

      <div class="av-title__main">
        <div class="av-title__lockup">
          <div class="av-title__sigil">${sigilTitle}</div>
          <div class="av-title__eyebrow"><span class="av-hairline av-hairline--eyebrow"></span><span>The Eclipse Remembers</span></div>
          <h1 class="av-title__name" aria-label="Ashen Vigil">
            <span class="av-title__line"><span class="av-title__word">Ashen</span></span>
            <span class="av-title__line"><span class="av-title__word">Vigil</span></span>
          </h1>
          <div class="av-title__sub">
            <span class="av-hairline av-hairline--sub"></span>
            <em>Cathedral of the Drowned Oath</em>
          </div>

          <nav class="av-title__menu" aria-label="Main menu">
            <button type="button" class="av-menu-btn av-menu-btn--primary" data-nav data-action="start" id="av-btn-start" aria-label="Enter the Vigil">
              <span class="av-menu-btn__gem"></span>
              <span class="av-menu-btn__label">Enter the Vigil</span>
              <span class="av-menu-btn__enter" aria-hidden="true">↵</span>
              <span class="av-menu-btn__sweep" aria-hidden="true"></span>
            </button>
            <div class="av-menu-rows">
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="controls">
                <span class="av-menu-btn__gem"></span>
                <span class="av-menu-btn__label">Controls</span>
                <span class="av-menu-btn__value">View</span>
              </button>
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="sound" id="av-title-sound" aria-pressed="false">
                <span class="av-menu-btn__gem"></span>
                <span class="av-menu-btn__label">Sound</span>
                <span class="av-menu-btn__value" id="av-title-sound-val">On</span>
              </button>
              <div class="av-menu-row av-menu-row--quality">
                <span class="av-menu-row__label"><span class="av-menu-btn__gem"></span>Quality</span>
                ${segHTML('title')}
              </div>
            </div>
          </nav>
        </div>
        <div class="av-title__beacon" aria-hidden="true"></div>
      </div>

      <footer class="av-title__foot">
        <div class="av-title__hints">
          <span class="av-hint"><kbd class="av-kbd av-kbd--mini">↑</kbd><kbd class="av-kbd av-kbd--mini">↓</kbd> Navigate</span>
          <i class="av-dot"></i>
          <span class="av-hint"><kbd class="av-kbd av-kbd--mini av-kbd--wide">Enter</kbd> Select</span>
          <i class="av-dot"></i>
          <span class="av-hint"><kbd class="av-kbd av-kbd--mini av-kbd--wide">Esc</kbd> Back</span>
        </div>
        <div class="av-title__credit"><span>A Fully Procedural Dark Fantasy</span><i class="av-dot"></i><span>MMXXVI</span></div>
      </footer>
    </div>
  </section>

  <!-- ─────────────── PAUSE ─────────────── -->
  <section class="av-layer av-pause" id="av-pause" aria-hidden="true" aria-label="Paused">
    <div class="av-pause__scrim"></div>
    <div class="av-pause__panel">
      <span class="av-corner av-corner--tl"></span><span class="av-corner av-corner--tr"></span>
      <span class="av-corner av-corner--bl"></span><span class="av-corner av-corner--br"></span>
      <div class="av-pause__cols">
        <aside class="av-pause__record">
          <div class="av-pause__crest">${sigilPause}</div>
          <div class="av-kicker">The Pilgrim's Record</div>
          <div class="av-pause__area" id="av-pause-area">The Drowned Courtyard</div>
          <div class="av-pause__objective" id="av-pause-objective">Kindle the three pyres of the Eclipse</div>
          <div class="av-pause__rule"></div>
          <dl class="av-pause__stats">
            <div><dt>Pyres Kindled</dt><dd id="av-pause-pyres">0 / 3</dd></div>
            <div><dt>Vitality</dt><dd id="av-pause-hp">100 / 100</dd></div>
            <div><dt>Runes Held</dt><dd id="av-pause-runes">0</dd></div>
          </dl>
          <div class="av-pause__quote"><em>“The long dusk does not end. It only waits to be outlasted.”</em></div>
        </aside>
        <div class="av-pause__menu">
          <div class="av-kicker">The Vigil Waits</div>
          <h2 class="av-pause__title">Paused</h2>
          <div class="av-pause__rule av-pause__rule--short"></div>
          <nav class="av-pause__nav" aria-label="Pause menu">
            <button type="button" class="av-menu-btn av-menu-btn--primary av-menu-btn--pause" data-nav data-action="resume" id="av-btn-resume">
              <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Resume</span><span class="av-menu-btn__enter" aria-hidden="true">↵</span>
            </button>
            <div class="av-menu-rows">
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="controls">
                <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Controls</span><span class="av-menu-btn__value">View</span>
              </button>
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="sound" id="av-pause-sound" aria-pressed="false">
                <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Sound</span><span class="av-menu-btn__value" id="av-pause-sound-val">On</span>
              </button>
              <div class="av-menu-row av-menu-row--quality">
                <span class="av-menu-row__label"><span class="av-menu-btn__gem"></span>Quality</span>
                ${segHTML('pause')}
              </div>
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="photo" id="av-pause-photo">
                <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Photo Mode</span><span class="av-menu-btn__value">P</span>
              </button>
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="restart">
                <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Restart Pilgrimage</span><span class="av-menu-btn__value">↺</span>
              </button>
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="quit">
                <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Return to Title</span><span class="av-menu-btn__value">Leave</span>
              </button>
            </div>
          </nav>
        </div>
      </div>
      <footer class="av-pause__foot">
        <span class="av-hint"><kbd class="av-kbd av-kbd--mini av-kbd--wide">Esc</kbd> Resume</span>
        <i class="av-dot"></i>
        <span class="av-hint"><kbd class="av-kbd av-kbd--mini">↑</kbd><kbd class="av-kbd av-kbd--mini">↓</kbd> Navigate</span>
        <i class="av-dot"></i>
        <span class="av-hint"><kbd class="av-kbd av-kbd--mini av-kbd--wide">Enter</kbd> Select</span>
      </footer>
    </div>
  </section>

  <!-- ─────────────── CONTROLS ─────────────── -->
  <section class="av-layer av-controls" id="av-controls" aria-hidden="true" aria-label="Controls">
    <div class="av-controls__scrim"></div>
    <div class="av-controls__panel" role="dialog" aria-modal="true" aria-labelledby="av-controls-title">
      <span class="av-corner av-corner--tl"></span><span class="av-corner av-corner--tr"></span>
      <span class="av-corner av-corner--bl"></span><span class="av-corner av-corner--br"></span>
      <header class="av-controls__head">
        <div>
          <div class="av-kicker">The Pilgrim's Arts</div>
          <h2 class="av-controls__title" id="av-controls-title">Controls</h2>
        </div>
        <button type="button" class="av-controls__close" data-action="controls-close" aria-label="Close controls">Close <kbd class="av-kbd av-kbd--mini av-kbd--wide">Esc</kbd></button>
      </header>
      <div class="av-controls__rule"></div>
      <div class="av-controls__grid">
        <div class="av-controls__col">
          <h3 class="av-controls__group"><span class="av-diamond"></span>The Road</h3>
          <div class="av-ctrl-list">${controlRowsHTML(CONTROLS_ROAD)}</div>
        </div>
        <div class="av-controls__col">
          <h3 class="av-controls__group"><span class="av-diamond"></span>The Rites</h3>
          <div class="av-ctrl-list">${controlRowsHTML(CONTROLS_RITES)}</div>
          <p class="av-controls__lore">Kindle the three pyres of the Eclipse. When the Warden bars the nave, break its guard and strike true — the drowned court remembers every step.</p>
        </div>
      </div>
      <footer class="av-controls__foot">
        <span class="av-controls__note">Mouse look engages on entering the Vigil.</span>
        <button type="button" class="av-btn av-btn--ghost" data-action="controls-close"><span class="av-menu-btn__gem"></span>Return</button>
      </footer>
    </div>
  </section>

  <!-- ─────────────── DEATH ─────────────── -->
  <section class="av-layer av-death" id="av-death" aria-hidden="true" role="alert">
    <div class="av-death__scrim"></div>
    <div class="av-death__sigil">${sigilDeath}</div>
    <div class="av-death__inner">
      <div class="av-death__kicker"><span class="av-hairline"></span><span>The Oath Is Broken</span><span class="av-hairline"></span></div>
      <h2 class="av-death__title">The Vigil Claims You</h2>
      <div class="av-death__rule"><span></span><i></i><span></span></div>
      <button type="button" class="av-death__sub" id="av-death-rise" data-action="respawn"><em id="av-death-message">Rise, pilgrim.</em></button>
      <div class="av-death__hint" id="av-death-hint">The pyres still burn for the faithful</div>
    </div>
    <div class="av-death__foot"><span class="av-rule av-rule--short"></span><span>The Drowned Oath endures</span><span class="av-rule av-rule--short"></span></div>
  </section>

  <!-- ─────────────── ENDING ─────────────── -->
  <section class="av-layer av-ending" id="av-ending" aria-hidden="true" aria-label="Ending">
    <div class="av-ending__scrim"></div>
    <div class="av-ending__embers" aria-hidden="true">${embersHTML(TITLE_EMBERS, 'av-particle av-particle--ending')}</div>
    <div class="av-ending__inner">
      <div class="av-ending__sigil">${sigilEnd}</div>
      <div class="av-ending__kicker" id="av-ending-kicker"><span class="av-hairline"></span><span>The Oath Is Kept</span><span class="av-hairline"></span></div>
      <h2 class="av-ending__title" id="av-ending-title">The Eclipse Awakens</h2>
      <div class="av-ending__rule">${ORNAMENT_RULE}</div>
      <p class="av-ending__sub" id="av-ending-sub">The long dusk breaks, and the drowned bells fall silent at last.</p>
      <div class="av-ending__stats" id="av-ending-stats"></div>
      <div class="av-ending__actions">
        <button type="button" class="av-btn av-btn--primary" data-nav data-action="ending-restart" id="av-btn-anew">
          <span class="av-menu-btn__gem"></span><span>Begin Anew</span><span class="av-menu-btn__enter" aria-hidden="true">↵</span>
        </button>
        <button type="button" class="av-btn av-btn--ghost" data-nav data-action="ending-quit">Leave the Vigil</button>
      </div>
    </div>
    <footer class="av-ending__foot">
      <span class="av-hint"><kbd class="av-kbd av-kbd--mini av-kbd--wide">Enter</kbd> Begin Anew</span>
      <i class="av-dot"></i>
      <span class="av-ending__thanks">Thank you for keeping the vigil.</span>
    </footer>
  </section>
  `;
}

/**
 * Create and mount the ASHEN VIGIL interface.
 * @param {{ onStart?: Function, onResume?: Function, onRestart?: Function, onQuit?: Function,
 *           onToggleMute?: Function, onQuality?: Function, onPhoto?: Function,
 *           onUiClick?: Function, onUiMove?: Function }} [handlers]
 */
export function createUI(handlers = {}) {
  const h = {
    onStart: typeof handlers.onStart === 'function' ? handlers.onStart : null,
    onResume: typeof handlers.onResume === 'function' ? handlers.onResume : null,
    onRestart: typeof handlers.onRestart === 'function' ? handlers.onRestart : null,
    onQuit: typeof handlers.onQuit === 'function' ? handlers.onQuit : null,
    onToggleMute: typeof handlers.onToggleMute === 'function' ? handlers.onToggleMute : null,
    onQuality: typeof handlers.onQuality === 'function' ? handlers.onQuality : null,
    onPhoto: typeof handlers.onPhoto === 'function' ? handlers.onPhoto : null,
    onRespawn: typeof handlers.onRespawn === 'function' ? handlers.onRespawn : null,
    onUiClick: typeof handlers.onUiClick === 'function' ? handlers.onUiClick : null,
    onUiMove: typeof handlers.onUiMove === 'function' ? handlers.onUiMove : null,
  };
  const call = (name, ...args) => {
    const fn = h[name];
    if (fn) fn(...args);
  };
  const emitUi = (type) => {
    if (type === 'click') call('onUiClick');
    else if (type === 'move') call('onUiMove');
    try {
      window.dispatchEvent(new CustomEvent('av:ui', { detail: { type } }));
    } catch {
      /* CustomEvent unavailable — ignore */
    }
  };

  // ── mount ──────────────────────────────────────────────────────────────────
  let host = document.getElementById('ui-root');
  if (!host) {
    host = document.createElement('div');
    host.id = 'ui-root';
    document.body.appendChild(host);
  }
  host.querySelectorAll(':scope > .av-ui').forEach((n) => n.remove());
  const uiId = 'av' + Math.floor(Math.random() * 1e6);
  const container = document.createElement('div');
  container.className = 'av-ui';
  container.id = 'av-ui';
  container.innerHTML = buildHTML(uiId);
  host.appendChild(container);

  const $ = (id) => container.querySelector('#' + id);
  const els = {
    root: container,
    loading: $('av-loading'),
    loadingLabel: $('av-loading-label'),
    loadingPct: $('av-loading-pct'),
    loadingFill: $('av-loading-fill'),
    hud: $('av-hud'),
    area: $('av-area'),
    objective: $('av-objective-text'),
    compass: $('av-compass'),
    compassFrame: container.querySelector('.av-compass__frame'),
    compassStrip: $('av-compass-strip'),
    compassMarkers: $('av-compass-markers'),
    hpFill: $('av-hp-fill'),
    hpLag: $('av-hp-lag'),
    staminaBar: $('av-stamina-bar'),
    staminaFill: $('av-stamina-fill'),
    flask: $('av-flask'),
    flasks: $('av-flasks'),
    runes: $('av-runes-value'),
    beacons: container.querySelector('.av-beacons'),
    beaconsCount: $('av-beacons-count'),
    embers: [...container.querySelectorAll('.av-ember')],
    prompt: $('av-prompt'),
    promptKey: $('av-prompt-key'),
    promptText: $('av-prompt-text'),
    areaTitle: $('av-area-title'),
    areaTitleName: $('av-area-title-name'),
    areaTitleSub: $('av-area-title-sub'),
    boss: $('av-boss'),
    bossName: $('av-boss-name'),
    bossFill: $('av-boss-fill'),
    bossLag: $('av-boss-lag'),
    bossIntro: $('av-boss-intro'),
    bossIntroName: $('av-boss-intro-name'),
    bossIntroSub: $('av-boss-intro-sub'),
    toast: $('av-toast'),
    toastKicker: $('av-toast-kicker'),
    toastTitle: $('av-toast-title'),
    toastBody: $('av-toast-body'),
    hurtLow: $('av-hurt-low'),
    hurtFlash: $('av-hurt-flash'),
    title: $('av-title'),
    btnStart: $('av-btn-start'),
    titleSound: $('av-title-sound'),
    titleSoundVal: $('av-title-sound-val'),
    pause: $('av-pause'),
    btnResume: $('av-btn-resume'),
    pauseArea: $('av-pause-area'),
    pauseObjective: $('av-pause-objective'),
    pausePyres: $('av-pause-pyres'),
    pauseHp: $('av-pause-hp'),
    pauseRunes: $('av-pause-runes'),
    pauseSound: $('av-pause-sound'),
    pauseSoundVal: $('av-pause-sound-val'),
    pausePhoto: $('av-pause-photo'),
    controls: $('av-controls'),
    death: $('av-death'),
    deathRise: $('av-death-rise'),
    deathMessage: $('av-death-message'),
    deathHint: $('av-death-hint'),
    ending: $('av-ending'),
    endingKicker: $('av-ending-kicker'),
    endingTitle: $('av-ending-title'),
    endingSub: $('av-ending-sub'),
    endingStats: $('av-ending-stats'),
    btnAnew: $('av-btn-anew'),
  };

  // ── state ──────────────────────────────────────────────────────────────────
  const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const initialQuality = ['low', 'medium', 'high'].includes(params.get('q')) ? params.get('q') : 'high';

  let loadingVisible = false;
  let titleVisible = false;
  let hudVisible = false;
  let pauseVisible = false;
  let controlsVisible = false;
  let controlsFrom = 'title';
  let deathVisible = false;
  let endingVisible = false;
  let quality = initialQuality;
  let muted = false;
  let promptVisible = false;
  let starting = false;
  let toastActive = false;
  let hurtActive = false;
  let hurtAlpha = 0;
  let areaTitleTimer = 0;
  let bossIntroTimer = 0;
  let toastTimer = 0;
  let toastHideTimer = 0;
  let hurtTimer = 0;
  let startTimer = 0;
  let endingFocusTimer = 0;
  let toastQueue = [];
  let compassPxPerRad = 167;
  let compassHalfW = 240;
  let markerEls = [];
  let markerPos = [];
  let compassItems = [];

  const cache = {
    hp: null, maxHp: null, stamina: null, maxStamina: null,
    flasks: null, maxFlasks: null, runes: null, beacons: null, beaconsTotal: null,
    objective: null, areaName: null, heading: null, playerX: null, playerZ: null,
    lowHp: null, runesPulse: 0, promptText: null, promptKey: null,
    loadingProgress: -1, loadingLabel: null,
    bossName: null, bossHp: null, bossMaxHp: null,
    toastTitle: null, toastBody: null, toastKicker: null,
  };

  // ── compass construction ───────────────────────────────────────────────────
  const CARDINALS = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  const INTERCARDINALS = { 45: 'NE', 135: 'SE', 225: 'SW', 315: 'NW' };
  function buildCompass() {
    let html = '';
    for (let a = -270; a <= 270; a += 15) {
      const norm = ((a % 360) + 360) % 360;
      const major = norm % 90 === 0;
      const mid = norm % 45 === 0 && !major;
      const cls = major ? 'av-compass__tick av-compass__tick--major' : mid ? 'av-compass__tick av-compass__tick--mid' : 'av-compass__tick';
      html += `<span class="${cls}" data-angle="${a}"></span>`;
      if (major) {
        const cls2 = norm === 0 ? 'av-compass__card av-compass__card--north' : 'av-compass__card';
        html += `<span class="${cls2}" data-angle="${a}">${CARDINALS[norm]}</span>`;
      } else if (mid) {
        html += `<span class="av-compass__card av-compass__card--inter" data-angle="${a}">${INTERCARDINALS[norm]}</span>`;
      }
    }
    els.compassStrip.innerHTML = html;
    compassItems = [...els.compassStrip.children].map((el) => ({ el, angle: Number(el.dataset.angle) }));
  }

  function layoutCompass() {
    const w = els.compassFrame.clientWidth || 480;
    compassHalfW = w / 2;
    compassPxPerRad = (w * 0.40) / HALF_FOV;
    for (const item of compassItems) {
      item.el.style.left = `calc(50% + ${(item.angle * Math.PI * compassPxPerRad) / 180}px)`;
    }
    if (cache.heading != null) applyHeading(cache.heading, true);
    layoutMarkers(lastMarkers);
  }

  function normalizeAngle(a) {
    let x = (a + Math.PI) % TAU;
    if (x < 0) x += TAU;
    return x - Math.PI;
  }

  function applyHeading(heading, force = false) {
    const hd = normalizeAngle(num(heading, 0));
    if (!force && cache.heading != null && Math.abs(hd - cache.heading) < 0.0006) return;
    cache.heading = hd;
    els.compassStrip.style.transform = `translate3d(${(-hd * compassPxPerRad).toFixed(2)}px,0,0)`;
  }

  // ── markers ────────────────────────────────────────────────────────────────
  let lastMarkers = [];
  function layoutMarkers(markers) {
    const list = Array.isArray(markers) ? markers : [];
    // ensure element pool
    while (markerEls.length < list.length) {
      const el = document.createElement('span');
      el.className = 'av-marker';
      el.innerHTML = '<span class="av-marker__icon"></span><span class="av-marker__stem"></span>';
      els.compassMarkers.appendChild(el);
      markerEls.push({ el, icon: el.firstElementChild, kind: null });
      markerPos.push(null);
    }
    for (let i = 0; i < markerEls.length; i++) {
      const entry = markerEls[i];
      const m = list[i];
      if (!m || typeof m !== 'object') {
        if (entry.el.style.display !== 'none') entry.el.style.display = 'none';
        continue;
      }
      const kind = String(m.kind || 'objective').toLowerCase();
      if (entry.kind !== kind) {
        entry.kind = kind;
        entry.icon.innerHTML = markerSVG(kind);
        entry.el.className = `av-marker av-marker--${kind}`;
      }
      const rawBearing = num(m.bearing, 0);
      const clamped = clamp(rawBearing, -HALF_FOV, HALF_FOV);
      const edge = Math.abs(rawBearing) > HALF_FOV + 0.001;
      const left = compassHalfW + clamped * compassPxPerRad;
      const rounded = Math.round(left * 2) / 2;
      if (markerPos[i] !== rounded) {
        markerPos[i] = rounded;
        entry.el.style.left = `${rounded}px`;
      }
      entry.el.style.display = '';
      entry.el.classList.toggle('is-edge', edge);
      entry.el.classList.toggle('is-ahead', Math.abs(rawBearing) < 0.12);
      entry.el.setAttribute('aria-hidden', 'true');
    }
  }

  function updateMarkers(markers) {
    lastMarkers = markers;
    if (markers === undefined) return;
    layoutMarkers(markers);
  }

  // ── sound / quality ────────────────────────────────────────────────────────
  function setMuted(v) {
    const m = !!v;
    muted = m;
    for (const [btn, valEl] of [[els.titleSound, els.titleSoundVal], [els.pauseSound, els.pauseSoundVal]]) {
      if (!btn || !valEl) continue;
      btn.setAttribute('aria-pressed', m ? 'true' : 'false');
      btn.classList.toggle('is-off', m);
      valEl.textContent = m ? 'Off' : 'On';
    }
  }

  function toggleSound() {
    const next = !muted;
    setMuted(next);
    call('onToggleMute');
  }

  function applyQualityUI() {
    for (const btn of container.querySelectorAll('button[data-quality]')) {
      const active = btn.dataset.quality === quality;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
    }
  }

  function setQuality(q) {
    const nq = String(q || '').toLowerCase();
    if (!['low', 'medium', 'high'].includes(nq)) return;
    quality = nq;
    applyQualityUI();
  }

  // ── visibility helpers ─────────────────────────────────────────────────────
  const isFocusInside = (el) => {
    const a = document.activeElement;
    return !!(a && el && el.contains(a));
  };
  function blurUI() {
    const a = document.activeElement;
    if (a && container.contains(a) && typeof a.blur === 'function') a.blur();
  }
  function focusSoon(el, delay = 30) {
    if (!el) return;
    clearTimeout(el._avFocusT);
    el._avFocusT = setTimeout(() => {
      if (el && el.isConnected && el.offsetParent !== null) {
        try { el.focus({ preventScroll: true }); } catch { /* older browsers */ }
      }
    }, delay);
  }
  function cancelFocus(el) {
    if (el) clearTimeout(el._avFocusT);
  }
  function replay(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  // ── loading ────────────────────────────────────────────────────────────────
  function setLoading(progress = 0, label) {
    const p = clamp01(num(progress, 0));
    if (label != null && String(label) !== cache.loadingLabel) {
      cache.loadingLabel = String(label);
      els.loadingLabel.textContent = cache.loadingLabel || 'Gathering the drowned light';
    }
    if (p !== cache.loadingProgress) {
      cache.loadingProgress = p;
      els.loadingFill.style.transform = `scaleX(${p.toFixed(4)})`;
      els.loadingPct.textContent = `${Math.round(p * 100)}%`;
    }
    if (!loadingVisible) {
      loadingVisible = true;
      els.loading.classList.add('is-visible');
      els.loading.setAttribute('aria-hidden', 'false');
    }
  }

  function hideLoading() {
    if (!loadingVisible) return;
    loadingVisible = false;
    els.loading.classList.remove('is-visible');
    els.loading.setAttribute('aria-hidden', 'true');
  }

  // ── title ──────────────────────────────────────────────────────────────────
  function resetStartLock() {
    starting = false;
    clearTimeout(startTimer);
    els.title.classList.remove('is-starting');
  }

  function showTitle() {
    if (pauseVisible) setPaused(false);
    if (endingVisible) hideEnding();
    if (deathVisible) hideDeath();
    if (controlsVisible) closeControls(false);
    if (hudVisible) hideHUD();
    resetStartLock();
    titleVisible = true;
    replay(els.title, 'is-visible');
    els.title.setAttribute('aria-hidden', 'false');
    focusSoon(els.btnStart, 420);
  }

  function hideTitle() {
    resetStartLock();
    cancelFocus(els.btnStart);
    if (controlsVisible && controlsFrom === 'title') closeControls(false);
    if (!titleVisible) return;
    titleVisible = false;
    els.title.classList.remove('is-visible');
    els.title.setAttribute('aria-hidden', 'true');
    if (isFocusInside(els.title)) blurUI();
  }

  // ── HUD ────────────────────────────────────────────────────────────────────
  function showHUD() {
    if (hudVisible) return;
    hudVisible = true;
    els.hud.classList.add('is-visible');
    els.hud.setAttribute('aria-hidden', 'false');
    layoutCompass();
  }

  function hideHUD() {
    if (!hudVisible) return;
    hudVisible = false;
    els.hud.classList.remove('is-visible');
    els.hud.setAttribute('aria-hidden', 'true');
  }

  function setHUDVisible(v) {
    if (v) showHUD();
    else hideHUD();
  }

  function setTextIfChanged(el, value, key) {
    if (cache[key] === value) return false;
    cache[key] = value;
    el.textContent = value;
    return true;
  }

  function updateHUD(state) {
    if (!state || typeof state !== 'object') return;

    // Vitals: health
    const maxHp = Math.max(1, num(state.maxHp, cache.maxHp ?? 100));
    const hp = clamp(num(state.hp, cache.hp ?? maxHp), 0, Math.max(maxHp, 1));
    if (hp !== cache.hp || maxHp !== cache.maxHp) {
      const ratio = clamp01(hp / maxHp);
      const tf = `scaleX(${ratio.toFixed(4)})`;
      els.hpFill.style.transform = tf;
      els.hpLag.style.transform = tf;
      cache.hp = hp;
      cache.maxHp = maxHp;
      const low = ratio <= 0.28 && hp > 0;
      if (low !== cache.lowHp) {
        cache.lowHp = low;
        els.hurtLow.classList.toggle('is-low', low);
      }
    }

    // Vitals: stamina
    const maxStamina = Math.max(1, num(state.maxStamina, cache.maxStamina ?? 100));
    const stamina = clamp(num(state.stamina, cache.stamina ?? maxStamina), 0, maxStamina);
    if (stamina !== cache.stamina || maxStamina !== cache.maxStamina) {
      const ratio = clamp01(stamina / maxStamina);
      els.staminaFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
      els.staminaBar.classList.toggle('is-full', ratio >= 0.999);
      cache.stamina = stamina;
      cache.maxStamina = maxStamina;
    }

    // Vitals: flasks
    if (state.flasks !== undefined) {
      const flasks = Math.max(0, Math.round(num(state.flasks, cache.flasks ?? 0)));
      if (flasks !== cache.flasks) {
        cache.flasks = flasks;
        cache.maxFlasks = Math.max(0, Math.round(num(state.maxFlasks, cache.maxFlasks ?? flasks)));
        els.flasks.textContent = String(flasks);
        els.flask.classList.toggle('is-empty', flasks <= 0);
        els.flask.classList.toggle('is-low', flasks === 1);
      }
    }

    // Runes
    if (state.runes !== undefined) {
      const runes = Math.round(num(state.runes, cache.runes ?? 0));
      if (runes !== cache.runes) {
        const gained = cache.runes != null && runes > cache.runes;
        cache.runes = runes;
        els.runes.textContent = fmtInt(runes);
        if (gained) {
          els.runes.classList.remove('is-pulse');
          void els.runes.offsetWidth;
          els.runes.classList.add('is-pulse');
        }
      }
    }

    // Beacons
    if (state.beacons !== undefined || state.beaconsTotal !== undefined) {
      const total = Math.max(0, Math.min(3, Math.round(num(state.beaconsTotal, cache.beaconsTotal ?? 3))));
      const lit = clamp(Math.round(num(state.beacons, cache.beacons ?? 0)), 0, Math.max(total, 0));
      if (lit !== cache.beacons || total !== cache.beaconsTotal) {
        cache.beacons = lit;
        cache.beaconsTotal = total;
        for (let i = 0; i < els.embers.length; i++) {
          const on = i < lit;
          els.embers[i].classList.toggle('is-lit', on);
          els.embers[i].classList.toggle('is-hidden', i >= total);
        }
        els.beaconsCount.textContent = `${lit} / ${total}`;
        els.beacons.classList.toggle('is-complete', total > 0 && lit >= total);
      }
    }

    // Area / objective
    if (typeof state.areaName === 'string' && state.areaName) {
      setTextIfChanged(els.area, state.areaName, 'areaName');
    }
    if (typeof state.objective === 'string' && state.objective) {
      setTextIfChanged(els.objective, state.objective, 'objective');
    }

    // Compass heading & markers
    if (state.heading !== undefined) applyHeading(state.heading);
    if (state.markers !== undefined) updateMarkers(state.markers);

    // Player position (cached for record/debug; no DOM work)
    if (state.player && typeof state.player === 'object') {
      cache.playerX = num(state.player.x, 0);
      cache.playerZ = num(state.player.z, 0);
    }

    // Optional boss state on the HUD object
    if (state.boss && typeof state.boss === 'object') {
      const b = state.boss;
      if (!bossVisibleNow() || (b.name && cache.bossName !== b.name)) showBoss(b.name, b.hp, b.maxHp);
      else updateBoss(b.hp, b.maxHp);
    }
  }

  // ── prompt ─────────────────────────────────────────────────────────────────
  function setPrompt(text, keyLabel = 'E') {
    const t = text == null ? '' : String(text).trim();
    if (!t) {
      if (promptVisible) {
        promptVisible = false;
        els.prompt.classList.remove('is-visible');
        els.prompt.setAttribute('aria-hidden', 'true');
      }
      return;
    }
    const key = String(keyLabel == null ? 'E' : keyLabel).trim().toUpperCase() || 'E';
    if (cache.promptText !== t) {
      cache.promptText = t;
      els.promptText.textContent = t;
    }
    if (cache.promptKey !== key) {
      cache.promptKey = key;
      els.promptKey.textContent = key;
      els.promptKey.classList.toggle('is-wide', key.length > 1);
    }
    if (!promptVisible) {
      promptVisible = true;
      els.prompt.classList.add('is-visible');
      els.prompt.setAttribute('aria-hidden', 'false');
    }
  }

  // ── area title ─────────────────────────────────────────────────────────────
  function hideAreaTitle() {
    clearTimeout(areaTitleTimer);
    els.areaTitle.classList.remove('is-visible');
    els.areaTitle.setAttribute('aria-hidden', 'true');
  }
  function showAreaTitle(title, subtitle) {
    const t = title == null ? '' : String(title);
    if (!t) return;
    els.areaTitleName.textContent = t;
    const s = subtitle == null ? '' : String(subtitle);
    els.areaTitleSub.textContent = s;
    els.areaTitleSub.style.display = s ? '' : 'none';
    clearTimeout(areaTitleTimer);
    replay(els.areaTitle, 'is-visible');
    els.areaTitle.setAttribute('aria-hidden', 'false');
    areaTitleTimer = setTimeout(() => {
      els.areaTitle.classList.remove('is-visible');
      els.areaTitle.setAttribute('aria-hidden', 'true');
    }, 4700);
  }

  // ── toasts ─────────────────────────────────────────────────────────────────
  function showToast(opts = {}) {
    if (!opts || typeof opts !== 'object') return;
    const duration = Math.max(1400, num(opts.duration, 6500));
    toastQueue.push({
      kicker: opts.kicker ? String(opts.kicker) : '',
      title: opts.title ? String(opts.title) : '',
      body: opts.body ? String(opts.body) : '',
      duration,
    });
    if (toastQueue.length > 6) toastQueue.shift();
    if (!toastActive) nextToast();
  }

  function nextToast() {
    clearTimeout(toastTimer);
    clearTimeout(toastHideTimer);
    const item = toastQueue.shift();
    if (!item) {
      toastActive = false;
      return;
    }
    toastActive = true;
    els.toastKicker.textContent = item.kicker;
    els.toastKicker.style.display = item.kicker ? '' : 'none';
    els.toastTitle.textContent = item.title;
    els.toastTitle.style.display = item.title ? '' : 'none';
    els.toastBody.textContent = item.body;
    els.toastBody.style.display = item.body ? '' : 'none';
    replay(els.toast, 'is-visible');
    els.toast.setAttribute('aria-hidden', 'false');
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('is-visible');
      els.toast.setAttribute('aria-hidden', 'true');
      toastHideTimer = setTimeout(() => nextToast(), 560);
    }, item.duration);
  }

  function clearToasts() {
    toastQueue = [];
    toastActive = false;
    clearTimeout(toastTimer);
    clearTimeout(toastHideTimer);
    els.toast.classList.remove('is-visible');
    els.toast.setAttribute('aria-hidden', 'true');
  }

  // ── boss ───────────────────────────────────────────────────────────────────
  const bossVisibleNow = () => els.boss.classList.contains('is-visible');

  function setBossBar(hp, maxHp) {
    const max = Math.max(1, num(maxHp, cache.bossMaxHp ?? 100));
    const cur = clamp(num(hp, cache.bossHp ?? max), 0, max);
    if (cur === cache.bossHp && max === cache.bossMaxHp) return;
    const ratio = clamp01(cur / max);
    const tf = `scaleX(${ratio.toFixed(4)})`;
    els.bossFill.style.transform = tf;
    els.bossLag.style.transform = tf;
    cache.bossHp = cur;
    cache.bossMaxHp = max;
    els.boss.classList.toggle('is-low', ratio <= 0.25 && ratio > 0);
    els.boss.classList.toggle('is-dead', ratio <= 0);
  }

  function showBoss(name, hp, maxHp, subtitle) {
    if (name != null && String(name) !== cache.bossName) {
      cache.bossName = String(name);
      els.bossName.textContent = cache.bossName;
    } else if (!cache.bossName) {
      cache.bossName = 'The Warden';
      els.bossName.textContent = cache.bossName;
    }
    if (subtitle != null) cache.bossSubtitle = String(subtitle);
    const wasVisible = bossVisibleNow();
    cache.bossHp = null;
    cache.bossMaxHp = null;
    const max = Math.max(1, num(maxHp, 100));
    const cur = clamp(num(hp, max), 0, max);
    setBossBar(cur, max);
    if (!wasVisible) {
      els.boss.classList.remove('is-low', 'is-dead');
      replay(els.boss, 'is-visible');
      els.boss.setAttribute('aria-hidden', 'false');
    }
    container.classList.add('has-boss');
  }

  function updateBoss(hp, maxHp) {
    if (hp === undefined || hp === null) return;
    setBossBar(hp, maxHp ?? cache.bossMaxHp ?? 100);
  }

  function hideBoss() {
    clearTimeout(bossIntroTimer);
    els.boss.classList.remove('is-visible', 'is-low', 'is-dead');
    els.boss.setAttribute('aria-hidden', 'true');
    els.bossIntro.classList.remove('is-visible');
    els.bossIntro.setAttribute('aria-hidden', 'true');
    container.classList.remove('has-boss');
    cache.bossHp = null;
    cache.bossMaxHp = null;
    cache.bossName = null;
  }

  function showBossIntro(name, subtitle) {
    const n = name == null ? '' : String(name);
    if (!n) return;
    hideAreaTitle();
    els.bossIntroName.textContent = n;
    const s = subtitle == null ? '' : String(subtitle);
    els.bossIntroSub.textContent = s;
    els.bossIntroSub.style.display = s ? '' : 'none';
    clearTimeout(bossIntroTimer);
    replay(els.bossIntro, 'is-visible');
    els.bossIntro.setAttribute('aria-hidden', 'false');
    bossIntroTimer = setTimeout(() => {
      els.bossIntro.classList.remove('is-visible');
      els.bossIntro.setAttribute('aria-hidden', 'true');
    }, 3600);
  }

  // ── damage ─────────────────────────────────────────────────────────────────
  function flashDamage(strength = 0.5) {
    const s = clamp01(num(strength, 0.5));
    const alpha = 0.32 + 0.68 * s;
    if (!hurtActive || alpha >= hurtAlpha) {
      hurtAlpha = alpha;
      els.hurtFlash.style.opacity = alpha.toFixed(3);
    }
    hurtActive = true;
    els.hurtFlash.classList.add('is-hit');
    clearTimeout(hurtTimer);
    hurtTimer = setTimeout(() => {
      hurtActive = false;
      hurtAlpha = 0;
      els.hurtFlash.classList.remove('is-hit');
      els.hurtFlash.style.opacity = '0';
    }, 100);
  }

  // ── death ──────────────────────────────────────────────────────────────────
  function showDeath(opts = {}) {
    const o = opts && typeof opts === 'object' ? opts : {};
    if (endingVisible) hideEnding();
    if (pauseVisible) setPaused(false);
    if (controlsVisible) closeControls(false);
    deathVisible = true;
    const msg = o.message ? String(o.message) : 'Rise, pilgrim.';
    if (els.deathMessage) els.deathMessage.textContent = msg;
    const interactive = !!h.onRespawn;
    els.death.classList.toggle('is-interactive', interactive);
    els.deathRise.tabIndex = interactive ? 0 : -1;
    els.deathRise.setAttribute('aria-label', interactive ? `${msg} — return to the last pyre` : msg);
    els.deathHint.textContent = interactive
      ? (o.deaths != null ? `${ordinal(o.deaths)} fall · Press E, Enter or click to rise` : 'Press E, Enter or click to rise')
      : 'The pyres still burn for the faithful';
    replay(els.death, 'is-visible');
    els.death.setAttribute('aria-hidden', 'false');
    container.classList.add('is-dead');
    clearTimeout(areaTitleTimer);
    els.areaTitle.classList.remove('is-visible');
    els.bossIntro.classList.remove('is-visible');
    blurUI();
    if (interactive) focusSoon(els.deathRise, 1100);
  }

  function hideDeath() {
    if (!deathVisible) return;
    deathVisible = false;
    clearTimeout(els.deathRise._avFocusT);
    els.death.classList.remove('is-visible', 'is-interactive');
    els.death.setAttribute('aria-hidden', 'true');
    container.classList.remove('is-dead');
    if (isFocusInside(els.death)) blurUI();
  }

  // ── ending ─────────────────────────────────────────────────────────────────
  function buildEndingStats(data) {
    const elapsed = data.elapsed ?? data.time;
    const beacons = data.beacons ?? cache.beacons ?? 0;
    const beaconsTotal = data.beaconsTotal ?? cache.beaconsTotal ?? 3;
    const kills = data.kills ?? data.enemiesSlain ?? 0;
    const deaths = data.deaths ?? 0;
    const runes = data.runes ?? cache.runes ?? 0;
    const rows = [
      ['Time in the Vigil', elapsed == null ? '—' : fmtTime(elapsed)],
      ['Pyres Kindled', `${Math.round(num(beacons, 0))} / ${Math.round(num(beaconsTotal, 3))}`],
      ['Foes Felled', fmtInt(kills)],
      ['Deaths', fmtInt(deaths)],
      ['Runes Gathered', fmtInt(runes)],
    ];
    if (Array.isArray(data.stats)) {
      for (const s of data.stats) {
        if (s && typeof s === 'object' && s.label != null) rows.push([String(s.label), String(s.value ?? '—')]);
      }
    }
    els.endingStats.innerHTML = rows
      .map(
        ([label, value], i) =>
          `<div class="av-stat" style="--i:${i}"><span class="av-stat__value">${value}</span><span class="av-stat__label">${label}</span></div>`,
      )
      .join('');
  }

  function showEnding(data = {}) {
    const d = data && typeof data === 'object' ? data : {};
    if (deathVisible) hideDeath();
    if (pauseVisible) setPaused(false);
    if (controlsVisible) closeControls(false);
    const kicker = d.kicker ? String(d.kicker) : 'The Oath Is Kept';
    els.endingKicker.innerHTML = `<span class="av-hairline"></span><span>${kicker}</span><span class="av-hairline"></span>`;
    els.endingTitle.textContent = d.title ? String(d.title) : 'The Eclipse Awakens';
    els.endingSub.textContent = d.subtitle
      ? String(d.subtitle)
      : 'The long dusk breaks, and the drowned bells fall silent at last.';
    buildEndingStats(d);
    endingVisible = true;
    replay(els.ending, 'is-visible');
    els.ending.setAttribute('aria-hidden', 'false');
    container.classList.add('is-ending');
    clearTimeout(endingFocusTimer);
    endingFocusTimer = setTimeout(() => {
      if (endingVisible && els.btnAnew) {
        try { els.btnAnew.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
    }, 500);
  }

  function hideEnding() {
    if (!endingVisible) return;
    endingVisible = false;
    clearTimeout(endingFocusTimer);
    cancelFocus(els.btnAnew);
    els.ending.classList.remove('is-visible');
    els.ending.setAttribute('aria-hidden', 'true');
    container.classList.remove('is-ending');
    if (isFocusInside(els.ending)) blurUI();
  }

  // ── pause ──────────────────────────────────────────────────────────────────
  function syncPauseRecord() {
    els.pauseArea.textContent = cache.areaName || 'The Drowned Courtyard';
    els.pauseObjective.textContent = cache.objective || 'Kindle the three pyres of the Eclipse';
    const lit = cache.beacons ?? 0;
    const total = cache.beaconsTotal ?? 3;
    els.pausePyres.textContent = `${lit} / ${total}`;
    els.pauseHp.textContent = `${Math.round(cache.hp ?? 100)} / ${Math.round(cache.maxHp ?? 100)}`;
    els.pauseRunes.textContent = fmtInt(cache.runes ?? 0);
  }

  function setPaused(paused) {
    const want = !!paused;
    if (want === pauseVisible) {
      if (want) syncPauseRecord();
      return;
    }
    if (want) {
      if (endingVisible || deathVisible) return;
      if (controlsVisible) closeControls(false);
      syncPauseRecord();
      pauseVisible = true;
      container.classList.add('is-paused');
      replay(els.pause, 'is-visible');
      els.pause.setAttribute('aria-hidden', 'false');
      focusSoon(els.btnResume, 80);
    } else {
      cancelFocus(els.btnResume);
      pauseVisible = false;
      container.classList.remove('is-paused');
      els.pause.classList.remove('is-visible');
      els.pause.setAttribute('aria-hidden', 'true');
      if (controlsVisible && controlsFrom === 'pause') closeControls(false);
      if (isFocusInside(els.pause)) blurUI();
    }
  }

  function showPause() {
    setPaused(true);
  }

  // ── controls ───────────────────────────────────────────────────────────────
  let controlsReturnFocus = null;
  function openControls(from = 'title', opener = null) {
    controlsFrom = from;
    controlsReturnFocus = opener || document.activeElement;
    controlsVisible = true;
    container.classList.add('is-controls');
    replay(els.controls, 'is-visible');
    els.controls.setAttribute('aria-hidden', 'false');
    const closeBtn = els.controls.querySelector('.av-controls__close');
    focusSoon(closeBtn, 60);
  }

  function closeControls(restoreFocus = true) {
    if (!controlsVisible) return;
    cancelFocus(els.controls.querySelector('.av-controls__close'));
    controlsVisible = false;
    container.classList.remove('is-controls');
    els.controls.classList.remove('is-visible');
    els.controls.setAttribute('aria-hidden', 'true');
    if (restoreFocus) {
      const target = controlsReturnFocus && controlsReturnFocus.isConnected ? controlsReturnFocus : (controlsFrom === 'pause' ? els.btnResume : els.btnStart);
      // if the underlying overlay has since closed, don't focus a hidden element
      const overlay = controlsFrom === 'pause' ? els.pause : els.title;
      if (overlay.classList.contains('is-visible')) {
        try { target.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
    }
    controlsReturnFocus = null;
  }

  // ── navigation / keyboard ──────────────────────────────────────────────────
  function getNavStops(containerEl) {
    return [...containerEl.querySelectorAll('button[data-nav], button[data-quality]')].filter((el) => {
      if (el.hidden || el.disabled || el.offsetParent === null) return false;
      if (el.dataset.quality) return el.classList.contains('is-active');
      return true;
    });
  }

  function moveFocus(dir, containerEl) {
    const stops = getNavStops(containerEl);
    if (!stops.length) return;
    let idx = stops.indexOf(document.activeElement);
    let next;
    if (idx === -1) next = dir > 0 ? 0 : stops.length - 1;
    else next = (idx + dir + stops.length) % stops.length;
    try { stops[next].focus({ preventScroll: true }); } catch { /* ignore */ }
  }

  function handleQualityArrow(key) {
    const a = document.activeElement;
    if (!a || !a.dataset || !a.dataset.quality || !container.contains(a)) return false;
    const group = a.closest('.av-seg');
    if (!group) return false;
    const list = [...group.querySelectorAll('button[data-quality]')];
    let i = list.indexOf(a);
    i = (i + (key === 'ArrowRight' ? 1 : -1) + list.length) % list.length;
    const next = list[i];
    if (!next) return true;
    try { next.focus({ preventScroll: true }); } catch { /* ignore */ }
    if (next.dataset.quality !== quality) {
      setQuality(next.dataset.quality);
      emitUi('click');
      call('onQuality', next.dataset.quality);
    }
    return true;
  }

  function getOverlay() {
    if (controlsVisible) return 'controls';
    if (endingVisible) return 'ending';
    if (pauseVisible) return 'pause';
    if (titleVisible) return 'title';
    return '';
  }

  function trapTab(e, containerEl) {
    const stops = [...containerEl.querySelectorAll('button:not([disabled]):not([hidden]):not([tabindex="-1"]), [href]:not([tabindex="-1"])')].filter(
      (el) => el.offsetParent !== null && !el.closest('[hidden]'),
    );
    if (!stops.length) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    const a = document.activeElement;
    if (e.shiftKey) {
      if (a === first || !containerEl.contains(a)) {
        e.preventDefault();
        last.focus();
      }
    } else if (a === last || !containerEl.contains(a)) {
      e.preventDefault();
      first.focus();
    }
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key;
    const isEsc = key === 'Escape' || key === 'Esc';
    const overlay = getOverlay();

    // Death overlay: clickable "Rise, pilgrim." — E / Enter / Space resurrect.
    if (!overlay && deathVisible && h.onRespawn) {
      if (key === 'Enter' || key === ' ' || key === 'e' || key === 'E') {
        const onButton = document.activeElement === els.deathRise && (key === 'Enter' || key === ' ');
        if (!onButton) {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) call('onRespawn');
        }
        return;
      }
    }
    if (!overlay) return;

    // Mute shortcut stays available inside every menu.
    if (key === 'm' || key === 'M') {
      if (!e.repeat) toggleSound();
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    if (overlay === 'controls') {
      if (isEsc || key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        closeControls(true);
        return;
      }
      if (key === 'Tab') {
        trapTab(e, els.controls);
        e.stopPropagation();
        return;
      }
      // Swallow other game keys while the panel is open.
      e.stopPropagation();
      return;
    }

    if (overlay === 'title') {
      if (isEsc) {
        e.stopPropagation();
        return;
      }
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        moveFocus(key === 'ArrowDown' ? 1 : -1, els.title);
        return;
      }
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        if (handleQualityArrow(key)) {
          e.preventDefault();
          e.stopPropagation();
        } else {
          e.preventDefault();
          e.stopPropagation();
          moveFocus(key === 'ArrowRight' ? 1 : -1, els.title);
        }
        return;
      }
      if (key === 'Tab') {
        trapTab(e, els.title);
        e.stopPropagation();
        return;
      }
      if (key === 'Enter' || key === ' ') {
        if (!isFocusInside(els.title)) {
          e.preventDefault();
          e.stopPropagation();
          handleStart();
        }
        return;
      }
      // keep game keys from leaking through the title
      e.stopPropagation();
      return;
    }

    if (overlay === 'pause') {
      if (isEsc) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) call('onResume');
        return;
      }
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        moveFocus(key === 'ArrowDown' ? 1 : -1, els.pause);
        return;
      }
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        if (handleQualityArrow(key)) {
          e.preventDefault();
          e.stopPropagation();
        } else {
          e.preventDefault();
          e.stopPropagation();
          moveFocus(key === 'ArrowRight' ? 1 : -1, els.pause);
        }
        return;
      }
      if (key === 'Tab') {
        trapTab(e, els.pause);
        e.stopPropagation();
        return;
      }
      if (key === 'Enter' || key === ' ') {
        if (!isFocusInside(els.pause)) {
          e.preventDefault();
          e.stopPropagation();
          call('onResume');
        }
        return;
      }
      e.stopPropagation();
      return;
    }

    if (overlay === 'ending') {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'ArrowLeft' || key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        moveFocus(key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1, els.ending);
        return;
      }
      if (key === 'Tab') {
        trapTab(e, els.ending);
        e.stopPropagation();
        return;
      }
      if (key === 'Enter' || key === ' ') {
        if (!isFocusInside(els.ending)) {
          e.preventDefault();
          e.stopPropagation();
          call('onRestart');
        }
        return;
      }
      e.stopPropagation();
    }
  }

  // ── actions ────────────────────────────────────────────────────────────────
  function handleStart() {
    if (!titleVisible || starting) return;
    starting = true;
    els.title.classList.add('is-starting');
    clearTimeout(startTimer);
    startTimer = setTimeout(() => {
      starting = false;
      els.title.classList.remove('is-starting');
    }, 1800);
    call('onStart');
  }

  function handleAction(action, btn) {
    switch (action) {
      case 'start':
        handleStart();
        break;
      case 'controls':
        openControls(btn && els.pause.contains(btn) ? 'pause' : 'title', btn);
        break;
      case 'controls-close':
        closeControls(true);
        break;
      case 'sound':
        toggleSound();
        break;
      case 'resume':
        call('onResume');
        break;
      case 'restart':
        call('onRestart');
        break;
      case 'quit':
        call('onQuit');
        break;
      case 'photo':
        call('onPhoto');
        break;
      case 'ending-restart':
        call('onRestart');
        break;
      case 'ending-quit':
        call('onQuit');
        break;
      case 'respawn':
        if (deathVisible) call('onRespawn');
        break;
      default:
        break;
    }
  }

  function onClick(e) {
    const target = e.target instanceof Element ? e.target.closest('[data-action], [data-quality]') : null;
    if (!target || !container.contains(target)) return;
    if (target.disabled) return;
    emitUi('click');
    if (target.dataset.quality) {
      const q = target.dataset.quality;
      if (q !== quality) {
        setQuality(q);
        call('onQuality', q);
      }
      return;
    }
    handleAction(target.dataset.action, target);
  }

  let lastHover = null;
  function onPointerOver(e) {
    const btn = e.target instanceof Element ? e.target.closest('button') : null;
    if (!btn || !container.contains(btn) || btn === lastHover) return;
    lastHover = btn;
    if (!btn.disabled) emitUi('move');
  }
  function onPointerOut(e) {
    if (lastHover && !lastHover.contains(e.relatedTarget)) lastHover = null;
  }

  function onResize() {
    layoutCompass();
  }

  // ── listeners ──────────────────────────────────────────────────────────────
  window.addEventListener('keydown', onKeyDown, true);
  container.addEventListener('click', onClick);
  container.addEventListener('pointerover', onPointerOver);
  container.addEventListener('pointerout', onPointerOut);
  window.addEventListener('resize', onResize);

  // Pause "Photo Mode" row only when the game provides the handler.
  if (els.pausePhoto && !h.onPhoto) els.pausePhoto.style.display = 'none';

  // ── init ───────────────────────────────────────────────────────────────────
  buildCompass();
  applyQualityUI();
  setMuted(false);
  layoutCompass();
  // Seed the vitals/compass at a neutral state without flashing visible.
  updateHUD({
    hp: 100, maxHp: 100, stamina: 100, maxStamina: 100, flasks: 3, maxFlasks: 3, runes: 0,
    beacons: 0, beaconsTotal: 3, objective: 'Kindle the three pyres of the Eclipse',
    areaName: 'The Drowned Courtyard', heading: 0, markers: [],
  });

  // ── public API ─────────────────────────────────────────────────────────────
  return {
    // lifecycle
    setLoading,
    hideLoading,
    showTitle,
    hideTitle,
    showHUD,
    hideHUD,
    setHUDVisible,
    updateHUD,
    setPrompt,
    showAreaTitle,
    hideAreaTitle,
    showToast,
    showBoss,
    updateBoss,
    hideBoss,
    showBossIntro,
    flashDamage,
    showDeath,
    hideDeath,
    showEnding,
    hideEnding,
    setPaused,
    showPause,
    setMuted,
    // extras
    setQuality,
    getQuality: () => quality,
    getTitleVisible: () => titleVisible,
    isHUDVisible: () => hudVisible,
    isPaused: () => pauseVisible,
    openControls,
    closeControls,
    clearToasts,
    destroy() {
      clearTimeout(areaTitleTimer);
      clearTimeout(bossIntroTimer);
      clearTimeout(toastTimer);
      clearTimeout(toastHideTimer);
      clearTimeout(hurtTimer);
      clearTimeout(startTimer);
      clearTimeout(endingFocusTimer);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      container.removeEventListener('click', onClick);
      container.removeEventListener('pointerover', onPointerOver);
      container.removeEventListener('pointerout', onPointerOut);
      container.remove();
    },
  };
}

export default createUI;
