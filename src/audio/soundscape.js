// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Procedural Soundscape
//  Fully synthesized WebAudio: no sample files. Wind, flooded court, embers,
//  low drone, string pad, airy formant choir, distant bells, sparse cello
//  plucks, braams, adaptive combat percussion, synthesized footsteps, steel,
//  fire ignition swells, UI ticks and a generated convolution reverb.
//
//  API (see docs/CONTRACTS.md):
//    new Soundscape(); await start(); update(dt); setMuted(bool); get muted;
//    toggleMute(); setVolume(v); setArea('courtyard'|'nave'|'court'); setTension(0..1);
//    footstep({inWater,sprint,surface}); swing(i); hit(heavy); hurt(); dodge(); block();
//    beacon(); allBeacons(); enemyDeath(); bossRoar(); pickup(); uiClick(); uiMove();
//    bell(); death(); victory();            (+ extras: growl(), dispose())
//
//  Everything is defensive: start() only builds on a user gesture; if WebAudio
//  is unavailable or the context is suspended every method becomes a safe no-op.
// ─────────────────────────────────────────────────────────────────────────────

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Arrangement: D minor modal cycle (Dm – Bb – Gm – A – Dm – F – Bb – A).
const CHORDS = [
  { pad: [50, 57, 62, 65, 69], choir: [62, 69, 74], vowel: 'ah' }, // Dm
  { pad: [46, 53, 58, 62, 65], choir: [58, 65, 70], vowel: 'oh' }, // Bb
  { pad: [43, 50, 55, 58, 62], choir: [55, 62, 67], vowel: 'ah' }, // Gm
  { pad: [45, 52, 57, 61, 64], choir: [57, 64, 69], vowel: 'oh' }, // A
  { pad: [50, 57, 62, 65, 72], choir: [62, 69, 76], vowel: 'ah' }, // Dm(add9)
  { pad: [41, 53, 57, 60, 65], choir: [53, 60, 65], vowel: 'oh' }, // F
  { pad: [46, 53, 58, 62, 65], choir: [58, 65, 70], vowel: 'ah' }, // Bb
  { pad: [45, 52, 57, 61, 64], choir: [57, 64, 69], vowel: 'ee' }, // A
];
const VOWELS = {
  ah: [700, 1220, 2600],
  oh: [450, 800, 2830],
  ee: [380, 2000, 2900],
};
const BELL_RATIOS = [
  // [ratio to fundamental, amplitude, decay factor]
  [0.5, 0.5, 1.0],
  [1.0, 1.0, 0.92],
  [1.19, 0.5, 0.6],
  [1.5, 0.42, 0.48],
  [2.0, 0.34, 0.42],
  [2.52, 0.24, 0.3],
  [3.01, 0.2, 0.24],
  [4.1, 0.1, 0.16],
];

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.ready = false;
    this.available = true;
    this._muted = false;
    this.volume = 0.8;
    this.area = 'courtyard';
    this._tension = 0;
    this._tensionTarget = 0;
    this._lastTensionParam = -1;
    this._time = 0;
    this._lastUpdateWall = 0;
    this._ticker = null;
    this._gesture = null;
    this._oscs = [];
    this._lfos = [];
    this._buf = {};
    this.beds = {};
    this.buses = {};
    this.voices = { pad: [], choir: [] };
    this._next = { chord: 0, pluck: 0, bell: 0, crackle: 0, lap: 0, beat: 0 };
    this._chordIdx = 0;
    this._beatCount = 0;
    this._pluckStep = 0;
    this._tanh = null;
    this.reverb = null;
    this._suspendedOnce = false;
  }

  get muted() {
    return this._muted;
  }

  // ── lifecycle ──────────────────────────────────────────────────────────────
  async start() {
    if (this.started) {
      // A second call is harmless; make sure a suspended context is nudged.
      if (this.ctx && this.ctx.state === 'suspended') {
        try { await this.ctx.resume(); } catch { /* ignore */ }
      }
      return;
    }
    this.started = true;
    this._lastUpdateWall = typeof performance !== 'undefined' ? performance.now() : 0;
    const g = typeof window !== 'undefined' ? window : globalThis;
    const AC = g.AudioContext || g.webkitAudioContext;
    if (!AC) {
      this.available = false;
      return;
    }
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.ready = true;
      this._build();
      // Browsers may hand back a suspended context if the gesture was indirect.
      if (this.ctx.state === 'suspended') {
        try { await this.ctx.resume(); } catch { /* ignore */ }
      }
      this._gesture = () => {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      };
      g.addEventListener('pointerdown', this._gesture, { passive: true });
      g.addEventListener('keydown', this._gesture, { passive: true });
      // Self-sufficient scheduler if update(dt) isn't being called by the host.
      this._ticker = setInterval(() => {
        if (!this.ctx || !this.ready || this.ctx.state === 'closed') return;
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (now - this._lastUpdateWall > 420) {
          const dt = Math.min(0.25, (now - this._lastUpdateWall) / 1000);
          this._lastUpdateWall = now;
          this._update(dt);
        }
      }, 130);
    } catch (e) {
      // Audio is a garnish — never let it break the game.
      this.ready = false;
      this.available = false;
      this.ctx = null;
      try { console.warn('[soundscape] unavailable:', e && e.message); } catch { /* ignore */ }
    }
  }

  dispose() {
    try {
      if (this._ticker) clearInterval(this._ticker);
      this._ticker = null;
      const g = typeof window !== 'undefined' ? window : globalThis;
      if (this._gesture) {
        g.removeEventListener('pointerdown', this._gesture);
        g.removeEventListener('keydown', this._gesture);
      }
      for (const o of this._oscs) {
        try { o.stop(); } catch { /* already stopped */ }
      }
      this._oscs = [];
      if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(() => {});
    } catch { /* ignore */ }
    this.ready = false;
    this.ctx = null;
  }

  // ── public controls ────────────────────────────────────────────────────────
  setMuted(v) {
    this._muted = !!v;
    if (this.ctx && this.ready) {
      try {
        const target = this._muted ? 0.0001 : Math.max(0.0001, this.volume);
        this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.09);
      } catch { /* ignore */ }
    }
  }

  toggleMute() {
    this.setMuted(!this._muted);
    return this._muted;
  }

  setVolume(v) {
    const nv = clamp(Number(v) || 0, 0, 1);
    this.volume = nv;
    if (this.ctx && this.ready && !this._muted) {
      try {
        this.master.gain.setTargetAtTime(Math.max(0.0001, nv), this.ctx.currentTime, 0.12);
      } catch { /* ignore */ }
    }
  }

  setArea(area) {
    const a = String(area || '').toLowerCase();
    this.area = a.startsWith('nav') ? 'nave' : 'courtyard';
    if (!this.ctx || !this.ready || !this.beds.windGain) return;
    const now = this.ctx.currentTime;
    const nav = this.area === 'nave';
    const b = this.beds;
    const set = (param, v, tc = 1.6) => {
      if (!param) return;
      try { param.setTargetAtTime(v, now, tc); } catch { /* ignore */ }
    };
    set(b.windGain.gain, nav ? 0.045 : 0.14);
    set(b.windFilter.frequency, nav ? 250 : 430);
    set(b.whistle.gain, nav ? 0.006 : 0.018);
    set(b.waterGain.gain, nav ? 0.012 : 0.075);
    set(b.waterFilter.frequency, nav ? 300 : 520);
    set(b.rumbleGain.gain, nav ? 0.045 : 0.065);
    set(b.roomGain.gain, nav ? 0.09 : 0.0001);
    set(b.airGain.gain, nav ? 0.004 : 0.008);
    set(b.droneGain.gain, nav ? 0.15 : 0.11);
    set(b.padGain.gain, nav ? 0.62 : 0.52);
    set(b.choirGain.gain, nav ? 0.115 : 0.052);
    set(this.reverbReturn.gain, nav ? 1.18 : 0.85, 1.2);
    this.areaTarget = nav ? 1 : 0;
  }

  setTension(v) {
    const t = clamp(Number(v) || 0, 0, 1);
    this._tensionTarget = t;
    if (!this.ctx || !this.ready || !this.beds.tensionGain) return;
    // Called every frame by the host; only touch the AudioParam on real change.
    if (Math.abs(t - this._lastTensionParam) < 0.015) return;
    this._lastTensionParam = t;
    try {
      this.beds.tensionGain.gain.setTargetAtTime(Math.max(0.0001, t * 0.5), this.ctx.currentTime, 0.5);
    } catch { /* ignore */ }
  }

  update(dt) {
    const nowWall = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._lastUpdateWall = nowWall;
    this._update(dt);
  }

  _update(dt) {
    if (!this.ctx || !this.ready) return;
    const safeDt = clamp(Number(dt) || 0, 0, 0.25);
    this._time += safeDt;
    this._tension += (this._tensionTarget - this._tension) * Math.min(1, safeDt * 2.4);
    if (this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const n = this._next;

    // guard against scheduling bursts after long pauses
    if (n.chord < now - 0.4) n.chord = now + 0.4;
    if (n.pluck < now - 0.5) n.pluck = now + 1.2;
    if (n.bell < now - 0.5) n.bell = now + 4.0;
    if (n.crackle < now - 0.3) n.crackle = now + 0.15;
    if (n.lap < now - 0.3) n.lap = now + 0.8;
    if (n.beat < now - 0.5) n.beat = now + 0.25;

    // chord changes
    let guard = 0;
    while (n.chord < now + 0.4 && guard++ < 3) {
      this._changeChord(Math.max(now, n.chord));
      n.chord += this._chordDur || 11.5;
    }

    // sparse cello plucks
    guard = 0;
    while (n.pluck < now + 0.25 && guard++ < 4) {
      const at = Math.max(now, n.pluck);
      this._schedulePluck(at);
      n.pluck += this._pluckGap || 3.6;
    }

    // distant bells
    guard = 0;
    while (n.bell < now + 0.3 && guard++ < 2) {
      const at = Math.max(now, n.bell);
      this._bellAt(at, pick([38, 45, 41, 50]), {
        gain: rand(0.09, 0.15),
        dur: rand(5.0, 6.8),
        pan: rand(-0.3, 0.3),
        rev: 0.9,
        bus: 'music',
      });
      n.bell += rand(17, 32) * (this.area === 'nave' ? 1.15 : 1);
    }

    // embers / crackles
    guard = 0;
    while (n.crackle < now + 0.2 && guard++ < 6) {
      const at = Math.max(now, n.crackle);
      this._crackle(at);
      n.crackle += this.area === 'nave' ? rand(0.09, 0.42) : rand(0.055, 0.3);
    }

    // water lapping (courtyard)
    guard = 0;
    while (n.lap < now + 0.25 && guard++ < 3) {
      const at = Math.max(now, n.lap);
      if (this.area === 'courtyard') {
        this._noise(at, rand(0.5, 1.0), {
          gain: rand(0.012, 0.032),
          type: 'lowpass',
          freq: rand(380, 700),
          q: 0.8,
          attack: 0.2,
          pan: rand(-0.7, 0.7),
          rev: 0.35,
          bus: 'amb',
        });
      }
      n.lap += rand(1.1, 3.2);
    }

    // combat tension pulse
    guard = 0;
    while (n.beat < now + 0.12 && guard++ < 4) {
      const at = Math.max(now, n.beat);
      if (this._tension > 0.12) {
        this._beat(at, this._tension);
        this._beatCount++;
      }
      const interval = 0.64 - this._tension * 0.3;
      n.beat += Math.max(0.28, interval);
    }
  }

  // ── graph construction ─────────────────────────────────────────────────────
  _build() {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Master chain: buses → masterIn → compressor → master volume → out.
    this.masterIn = ctx.createGain();
    this.masterIn.gain.value = 0.9;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -15;
    this.comp.knee.value = 24;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.006;
    this.comp.release.value = 0.22;
    this.master = ctx.createGain();
    this.master.gain.setValueAtTime(0.0001, now);
    this.masterIn.connect(this.comp);
    this.comp.connect(this.master);
    this.master.connect(ctx.destination);
    // Gentle fade in on start (or stay silent when already muted).
    this.master.gain.linearRampToValueAtTime(this._muted ? 0.0001 : Math.max(0.0001, this.volume), now + 1.8);

    // Generated stereo impulse response for the cathedral reverb.
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = this._makeImpulse(3.4, 2.3);
    this.reverb = this.convolver;
    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 1;
    this.reverbReturn = ctx.createGain();
    this.reverbReturn.gain.value = 0.85;
    this.reverbIn.connect(this.convolver);
    this.convolver.connect(this.reverbReturn);
    this.reverbReturn.connect(this.masterIn);

    // Noise beds.
    this._buf = {
      noise: this._makeNoise(3, 'white'),
      wind: this._makeNoise(5, 'wind'),
      brown: this._makeNoise(4, 'brown'),
    };
    this._tanh = this._makeTanh(2.2);

    // Buses.
    for (const name of ['sfx', 'music', 'amb', 'ui']) {
      const g = ctx.createGain();
      g.gain.value = name === 'music' ? 0.92 : name === 'amb' ? 0.9 : 1;
      g.connect(this.masterIn);
      this.buses[name] = g;
    }

    this._buildAmbience();
    this._buildMusic();

    const t0 = now + 0.05;
    this._next = {
      chord: t0 + 0.6,
      pluck: t0 + 4.2,
      bell: t0 + 22,
      crackle: t0 + 0.3,
      lap: t0 + 1.4,
      beat: t0 + 0.8,
    };
    this._chordDur = 11.5;
    this._pluckGap = 3.6;
    this._chordIdx = -1;
    this._changeChord(t0 + 0.6);
    // The opening chord is already scheduled; advance the next change past it.
    this._next.chord = t0 + 0.6 + this._chordDur;

    // Opening: a distant toll and a low braam as the title resolves.
    this._bellAt(t0 + 1.1, 38, { gain: 0.15, dur: 6.2, pan: -0.15, rev: 0.9, bus: 'music' });
    this._braamAt(t0 + 0.15, { root: 38, gain: 0.14, dur: 6.8, bright: 0.65 });

    this.setArea(this.area);
    this._lastTensionParam = -1;
  }

  _makeNoise(seconds, kind = 'white') {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.max(1, Math.floor(rate * seconds));
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      if (kind === 'brown') {
        let last = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.1;
        }
      } else if (kind === 'wind') {
        let lp = 0, lp2 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          lp += (w - lp) * 0.045;
          lp2 += (lp - lp2) * 0.2;
          d[i] = lp2 * 2.6 + w * 0.07;
        }
      } else {
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      // tiny fade at the loop seam for the low-frequency beds
      const seam = Math.min(2000, Math.floor(len * 0.02));
      for (let i = 0; i < seam; i++) {
        const k = i / seam;
        d[i] *= k;
        d[len - 1 - i] *= k;
      }
    }
    return buf;
  }

  _makeImpulse(seconds = 3.4, decay = 2.3) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      let lp2 = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // Early part is brighter; later reflections are darker (stone absorption).
        const damp = lerp(0.42, 0.1, t);
        const w = Math.random() * 2 - 1;
        lp += (w - lp) * damp;
        lp2 += (lp - lp2) * 0.55;
        const env = Math.pow(1 - t, decay) * Math.exp(-t * 1.4);
        d[i] = lp2 * env * 0.9;
      }
      // sparse early reflections off the facade & towers
      const taps = 9;
      for (let k = 0; k < taps; k++) {
        const pos = Math.floor(rate * (0.011 + Math.random() * 0.13));
        if (pos < len) d[pos] += (Math.random() * 2 - 1) * 0.55 * (1 - k / (taps + 2));
      }
      // fade out tail
      const tail = Math.floor(len * 0.08);
      for (let i = 0; i < tail; i++) d[len - 1 - i] *= i / tail;
    }
    return buf;
  }

  _makeTanh(k = 2) {
    const n = 1025;
    const curve = new Float32Array(n);
    const tk = Math.tanh(k);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(k * x) / tk;
    }
    return curve;
  }

  _lfo(freq, depth, param) {
    try {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.value = depth;
      o.connect(g);
      g.connect(param);
      o.start(0);
      this._oscs.push(o);
      this._lfos.push(o);
      return o;
    } catch {
      return null;
    }
  }

  _send(node, amount) {
    if (!node || amount <= 0) return;
    const g = this.ctx.createGain();
    g.gain.value = amount;
    node.connect(g);
    g.connect(this.reverbIn);
  }

  _route(node, pan = 0, rev = 0.15, bus = 'sfx') {
    const ctx = this.ctx;
    let last = node;
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      last.connect(p);
      last = p;
    }
    const b = this.buses[bus] || this.buses.sfx;
    last.connect(b);
    if (rev > 0) this._send(last, rev);
  }

  // ── ambience beds ──────────────────────────────────────────────────────────
  _buildAmbience() {
    const ctx = this.ctx;
    const b = this.beds;
    const amb = this.buses.amb;
    const send = (node, amt) => this._send(node, amt);

    // Wind through the drowned court.
    {
      const src = ctx.createBufferSource();
      src.buffer = this._buf.wind;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 430;
      lp.Q.value = 0.6;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 55;
      const g = ctx.createGain();
      g.gain.value = 0.14;
      src.connect(lp); lp.connect(hp); hp.connect(g); g.connect(amb);
      send(g, 0.25);
      src.start(0, 0.4);
      this._lfo(0.055, 150, lp.frequency);
      this._lfo(0.083, 0.045, g.gain);
      this._lfo(0.031, 0.025, g.gain);
      b.windFilter = lp;
      b.windGain = g;
    }
    // Thin whistling draft.
    {
      const src = ctx.createBufferSource();
      src.buffer = this._buf.wind;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1350;
      bp.Q.value = 6;
      const g = ctx.createGain();
      g.gain.value = 0.018;
      src.connect(bp); bp.connect(g); g.connect(amb);
      src.start(0, 1.7);
      this._lfo(0.07, 360, bp.frequency);
      this._lfo(0.11, 0.011, g.gain);
      b.whistle = g;
      b.whistleFilter = bp;
    }
    // Flooded court water.
    {
      const src = ctx.createBufferSource();
      src.buffer = this._buf.noise;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      lp.Q.value = 0.7;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 110;
      const g = ctx.createGain();
      g.gain.value = 0.075;
      src.connect(lp); lp.connect(hp); hp.connect(g); g.connect(amb);
      send(g, 0.2);
      src.start(0, 2.1);
      this._lfo(0.085, 0.028, g.gain);
      this._lfo(0.05, 100, lp.frequency);
      b.waterGain = g;
      b.waterFilter = lp;
    }
    // Ember bed / fire rumble.
    {
      const src = ctx.createBufferSource();
      src.buffer = this._buf.brown;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 130;
      const g = ctx.createGain();
      g.gain.value = 0.065;
      src.connect(lp); lp.connect(g); g.connect(amb);
      src.start(0, 0.9);
      this._lfo(0.13, 0.02, g.gain);
      b.rumbleGain = g;
    }
    // Nave interior room tone (fades up inside the cathedral).
    {
      const src = ctx.createBufferSource();
      src.buffer = this._buf.brown;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 95;
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      src.connect(lp); lp.connect(g); g.connect(amb);
      send(g, 0.45);
      src.start(0, 2.6);
      b.roomGain = g;
    }
    // Airy high haze.
    {
      const src = ctx.createBufferSource();
      src.buffer = this._buf.noise;
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4200;
      const g = ctx.createGain();
      g.gain.value = 0.008;
      src.connect(hp); hp.connect(g); g.connect(amb);
      src.start(0, 0.2);
      this._lfo(0.04, 0.004, g.gain);
      b.airGain = g;
    }
  }

  // ── adaptive score ─────────────────────────────────────────────────────────
  _buildMusic() {
    const ctx = this.ctx;
    const b = this.beds;
    const m = this.buses.music;
    const send = (node, amt) => this._send(node, amt);

    // Low D drone (pedal).
    {
      const g = ctx.createGain();
      g.gain.value = 0.11;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 175;
      lp.Q.value = 0.9;
      lp.connect(g); g.connect(m); send(g, 0.3);
      const spec = [
        ['sine', 36.71, 0.55],
        ['sawtooth', 73.42, 0.22],
        ['sawtooth', 73.9, 0.18],
        ['triangle', 110.0, 0.2],
        ['sine', 146.83, 0.12],
      ];
      for (const [type, f, amp] of spec) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = amp;
        o.connect(og); og.connect(lp);
        o.start(0);
        this._oscs.push(o);
      }
      this._lfo(0.03, 28, lp.frequency);
      this._lfo(0.047, 0.018, g.gain);
      b.droneGain = g;
      b.droneFilter = lp;
    }

    // String pad — five detuned voices, gliding between chords.
    {
      const padGain = ctx.createGain();
      padGain.gain.value = 0.52;
      padGain.connect(m);
      send(padGain, 0.62);
      b.padGain = padGain;
      for (let i = 0; i < 5; i++) {
        const midi = CHORDS[0].pad[i];
        const o1 = ctx.createOscillator();
        o1.type = 'sawtooth';
        o1.frequency.value = mtof(midi);
        const o2 = ctx.createOscillator();
        o2.type = 'triangle';
        o2.frequency.value = mtof(midi) * 1.004;
        const og = ctx.createGain();
        og.gain.value = 0.3;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 820;
        lp.Q.value = 0.7;
        const vg = ctx.createGain();
        vg.gain.value = 0.16;
        o1.connect(og); o2.connect(og);
        og.connect(lp); lp.connect(vg);
        if (typeof ctx.createStereoPanner === 'function') {
          const p = ctx.createStereoPanner();
          p.pan.value = -0.55 + i * 0.28;
          vg.connect(p); p.connect(padGain);
        } else {
          vg.connect(padGain);
        }
        o1.start(0); o2.start(0);
        this._lfo(0.05 + i * 0.017, 0.05, vg.gain);
        this._lfo(0.02 + i * 0.011, 110, lp.frequency);
        this.voices.pad.push({ o1, o2, lp, vg });
        this._oscs.push(o1, o2);
      }
    }

    // Airy formant choir — three voices through three vowel formants each.
    {
      const choirGain = ctx.createGain();
      choirGain.gain.value = 0.052;
      choirGain.connect(m);
      send(choirGain, 0.98);
      b.choirGain = choirGain;
      const notes = [62, 69, 74];
      for (let i = 0; i < 3; i++) {
        const midi = notes[i];
        const o1 = ctx.createOscillator();
        o1.type = 'triangle';
        o1.frequency.value = mtof(midi);
        const o2 = ctx.createOscillator();
        o2.type = 'sawtooth';
        o2.frequency.value = mtof(midi) * 1.002;
        const og = ctx.createGain();
        og.gain.value = 0.5;
        o1.connect(og); o2.connect(og);
        const vg = ctx.createGain();
        vg.gain.value = 0.22;
        const formants = [];
        const mix = [1.0, 0.55, 0.32];
        for (let k = 0; k < 3; k++) {
          const f = ctx.createBiquadFilter();
          f.type = 'bandpass';
          f.frequency.value = VOWELS.ah[k];
          f.Q.value = 7 + k * 2.2;
          const fg = ctx.createGain();
          fg.gain.value = mix[k];
          og.connect(f); f.connect(fg); fg.connect(vg);
          formants.push(f);
        }
        if (typeof ctx.createStereoPanner === 'function') {
          const p = ctx.createStereoPanner();
          p.pan.value = -0.45 + i * 0.45;
          vg.connect(p); p.connect(choirGain);
        } else {
          vg.connect(choirGain);
        }
        o1.start(0); o2.start(0);
        this._lfo(0.06 + i * 0.02, 0.07, vg.gain);
        this._lfo(4.6 + i * 0.33, 5, o1.detune);
        this._lfo(4.6 + i * 0.33, 5, o2.detune);
        this.voices.choir.push({ o1, o2, vg, formants });
        this._oscs.push(o1, o2);
      }
    }

    // Tension layer: dissonant tremolo strings + pulsing sub (gain driven by setTension).
    {
      const tg = ctx.createGain();
      tg.gain.value = 0.0001;
      tg.connect(m);
      send(tg, 0.35);
      b.tensionGain = tg;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 950;
      bp.Q.value = 1.1;
      const stringsGain = ctx.createGain();
      stringsGain.gain.value = 0.12;
      bp.connect(stringsGain);
      stringsGain.connect(tg);
      for (const f of [293.66, 311.13, 440.0]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = 0.4;
        o.connect(og); og.connect(bp);
        o.start(0);
        this._oscs.push(o);
      }
      this._lfo(7.2, 0.09, stringsGain.gain);
      this._lfo(0.31, 170, bp.frequency);

      const pulse = ctx.createOscillator();
      pulse.type = 'sine';
      pulse.frequency.value = 55;
      const pg = ctx.createGain();
      pg.gain.value = 0.6;
      pulse.connect(pg); pg.connect(tg);
      pulse.start(0);
      this._oscs.push(pulse);
      this._lfo(2.1, 0.55, pg.gain);
    }
  }

  _changeChord(when) {
    const idx = (this._chordIdx + 1) % CHORDS.length;
    this._chordIdx = idx;
    const chord = CHORDS[idx];
    const now = this.ctx.currentTime;
    const t = Math.max(when, now);
    const glide = 1.9;
    for (let i = 0; i < this.voices.pad.length; i++) {
      const v = this.voices.pad[i];
      const f = mtof(chord.pad[i]);
      try {
        v.o1.frequency.setTargetAtTime(f, t, glide);
        v.o2.frequency.setTargetAtTime(f * 1.004, t, glide);
        v.lp.frequency.setTargetAtTime(760 + (i % 2) * 140 + (idx % 3) * 60, t, 2.4);
      } catch { /* ignore */ }
    }
    const vowel = VOWELS[chord.vowel] || VOWELS.ah;
    for (let i = 0; i < this.voices.choir.length; i++) {
      const v = this.voices.choir[i];
      const f = mtof(chord.choir[i]);
      try {
        v.o1.frequency.setTargetAtTime(f, t, glide);
        v.o2.frequency.setTargetAtTime(f * 1.002, t, glide);
        for (let k = 0; k < v.formants.length; k++) v.formants[k].frequency.setTargetAtTime(vowel[k], t, 1.5);
      } catch { /* ignore */ }
    }
    this._chordDur = this.area === 'nave' ? rand(9.5, 12.5) : rand(10.5, 14);
  }

  _schedulePluck(when) {
    const chord = CHORDS[Math.max(0, this._chordIdx) % CHORDS.length];
    // An evolving cello motif drawn from the current chord (always consonant).
    const scale = chord.pad.slice(0, 5);
    this._pluckStep = (this._pluckStep + pick([1, 1, 2, 2, 3, 4])) % scale.length;
    let midi = scale[this._pluckStep];
    if (Math.random() < 0.22) midi += 12;
    this._pluckAt(when, midi, {
      gain: rand(0.055, 0.085),
      dur: rand(2.0, 3.2),
      pan: rand(-0.35, 0.35),
      rev: 0.6,
    });
    if (Math.random() < 0.28) {
      this._pluckAt(when + rand(0.4, 0.85), scale[(this._pluckStep + 2) % scale.length], {
        gain: rand(0.04, 0.065),
        dur: rand(1.8, 2.6),
        pan: rand(-0.3, 0.3),
        rev: 0.65,
      });
    }
    this._pluckGap = this._tension > 0.5 ? rand(5, 9) : rand(2.4, 5.4);
  }

  _crackle(when) {
    const r = Math.random();
    if (r < 0.55) {
      this._noise(when, rand(0.015, 0.045), {
        gain: rand(0.012, 0.032),
        type: 'bandpass',
        freq: rand(1500, 4200),
        q: rand(1.4, 3.2),
        attack: 0.002,
        pan: rand(-0.65, 0.65),
        rev: 0.12,
        bus: 'amb',
      });
    } else if (r < 0.85) {
      this._noise(when, rand(0.008, 0.02), {
        gain: rand(0.008, 0.02),
        type: 'highpass',
        freq: rand(3400, 6800),
        q: 0.7,
        attack: 0.001,
        pan: rand(-0.75, 0.75),
        rev: 0.08,
        bus: 'amb',
      });
    } else {
      this._noise(when, rand(0.05, 0.1), {
        gain: rand(0.016, 0.032),
        type: 'bandpass',
        freq: rand(480, 900),
        q: 1.1,
        attack: 0.006,
        pan: rand(-0.5, 0.5),
        rev: 0.16,
        bus: 'amb',
      });
    }
  }

  _beat(when, tension) {
    const t = clamp(tension, 0, 1);
    // heartbeat kick
    this._toneAt(when, {
      type: 'sine',
      freq: 86,
      freqEnd: 42,
      dur: 0.26,
      gain: 0.09 * (0.35 + t * 0.65),
      attack: 0.004,
      rev: 0.08,
      bus: 'music',
    });
    this._noise(when, 0.15, {
      gain: 0.03 * t,
      type: 'lowpass',
      freq: 180,
      q: 0.8,
      attack: 0.003,
      rev: 0.1,
      bus: 'music',
    });
    if (this._beatCount % 2 === 1) {
      this._noise(when, 0.065, {
        gain: 0.018 * t,
        type: 'bandpass',
        freq: 2600,
        q: 1.6,
        attack: 0.004,
        pan: 0.25,
        rev: 0.22,
        bus: 'music',
      });
    }
    if (this._beatCount % 4 === 2) {
      this._noise(when + 0.001, 0.12, {
        gain: 0.042 * t,
        type: 'bandpass',
        freq: 1150,
        freqEnd: 550,
        q: 0.8,
        attack: 0.004,
        pan: -0.2,
        rev: 0.26,
        bus: 'music',
      });
    }
  }

  // ── low-level synth helpers ────────────────────────────────────────────────
  _noise(when, dur, opts = {}) {
    const ctx = this.ctx;
    const {
      gain = 0.1, type = 'bandpass', freq = 1000, q = 1, freqEnd = null,
      pan = 0, attack = 0.005, rev = 0.15, bus = 'sfx', buf = null,
    } = opts;
    const t = Math.max(0, when);
    const d = Math.max(0.008, dur);
    const a = Math.min(attack, d * 0.8);
    const src = ctx.createBufferSource();
    src.buffer = buf || this._buf.noise || this._buf.wind;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(Math.max(20, freq), t);
    if (freqEnd != null) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + d);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(f); f.connect(g);
    this._route(g, pan, rev, bus);
    src.start(t, Math.random() * 2.2);
    src.stop(t + d + 0.06);
  }

  _toneAt(when, opts = {}) {
    const ctx = this.ctx;
    const {
      type = 'sine', freq = 440, freqEnd = null, dur = 0.25, gain = 0.1,
      attack = 0.006, pan = 0, rev = 0.15, bus = 'sfx',
      filterType = null, filterFreq = 900, q = 1,
    } = opts;
    const t = Math.max(0, when);
    const d = Math.max(0.015, dur);
    const a = Math.min(attack, d * 0.8);
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(10, freq), t);
    if (freqEnd != null) o.frequency.exponentialRampToValueAtTime(Math.max(10, freqEnd), t + d);
    let node = o;
    if (filterType) {
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.value = filterFreq;
      f.Q.value = q;
      o.connect(f);
      node = f;
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    node.connect(g);
    this._route(g, pan, rev, bus);
    o.start(t);
    o.stop(t + a + d + 0.06);
  }

  _bellAt(when, midi, opts = {}) {
    const ctx = this.ctx;
    const { gain = 0.16, dur = 4.5, pan = 0, rev = 0.8, bus = 'music' } = opts;
    const t = Math.max(0, when);
    const f0 = mtof(midi);
    for (const [ratio, amp, dec] of BELL_RATIOS) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f0 * ratio;
      o.detune.value = rand(-5, 5);
      const g = ctx.createGain();
      const peak = Math.max(0.0003, gain * amp);
      const a = 0.006;
      const d = Math.max(0.12, dur * dec);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
      o.connect(g);
      this._route(g, pan, rev, bus);
      o.start(t);
      o.stop(t + a + d + 0.08);
    }
    this._noise(t, 0.05, {
      gain: gain * 0.32,
      type: 'bandpass',
      freq: Math.min(9000, f0 * 7),
      q: 1.2,
      attack: 0.002,
      pan,
      rev,
      bus,
    });
  }

  _pluckAt(when, midi, opts = {}) {
    const ctx = this.ctx;
    const { gain = 0.08, dur = 2.4, pan = 0, rev = 0.55, bus = 'music' } = opts;
    const t = Math.max(0, when);
    const f = mtof(midi);
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = f * 1.003;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.85;
    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.3;
    lp.frequency.setValueAtTime(Math.min(4200, f * 8 + 900), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(220, f * 2.2), t + dur * 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0003, gain * 0.35), t + Math.min(0.4, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(mix); o2.connect(o2g); o2g.connect(mix); mix.connect(lp); lp.connect(g);
    this._route(g, pan, rev, bus);
    o1.start(t); o2.start(t);
    o1.stop(t + dur + 0.08); o2.stop(t + dur + 0.08);
    this._noise(t, 0.035, {
      gain: gain * 0.3,
      type: 'bandpass',
      freq: 2400,
      q: 0.8,
      attack: 0.002,
      pan,
      rev: rev * 0.6,
      bus,
    });
  }

  _braamAt(when, opts = {}) {
    const ctx = this.ctx;
    const { root = 38, gain = 0.3, dur = 4.4, bright = 1 } = opts;
    const t = Math.max(0, when);
    const f = mtof(root);
    const sum = ctx.createGain();
    sum.gain.value = 1;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.4;
    lp.frequency.setValueAtTime(110, t);
    lp.frequency.exponentialRampToValueAtTime(340 * bright, t + 0.55);
    lp.frequency.exponentialRampToValueAtTime(100, t + dur);
    const shaper = ctx.createWaveShaper();
    shaper.curve = this._tanh || this._makeTanh(2.2);
    shaper.oversample = '2x';
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.3);
    env.gain.setValueAtTime(gain, t + Math.min(0.95, dur * 0.35));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const ratios = [1, 1.5, 2, 2.997, 4.0, 6.02];
    const amps = [1, 0.55, 0.5, 0.3, 0.16, 0.08];
    for (let i = 0; i < ratios.length; i++) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * ratios[i] * (i % 2 ? 1.004 : 0.997);
      const og = ctx.createGain();
      og.gain.value = amps[i];
      o.connect(og); og.connect(sum);
      o.start(t); o.stop(t + dur + 0.12);
    }
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = f * 0.5;
    const sg = ctx.createGain();
    sg.gain.value = 0.9;
    sub.connect(sg); sg.connect(sum);
    sub.start(t); sub.stop(t + dur + 0.12);
    sum.connect(lp); lp.connect(shaper); shaper.connect(env);
    this._route(env, 0, 0.62, 'music');
  }

  _choirSwell(when, midi, dur, gain, pan = 0) {
    const ctx = this.ctx;
    const t = Math.max(0, when);
    const f = mtof(midi);
    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = f * 1.003;
    const og = ctx.createGain();
    og.gain.value = 0.5;
    o1.connect(og); o2.connect(og);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(Math.max(0.0003, gain), t + dur * 0.35);
    env.gain.setValueAtTime(Math.max(0.0003, gain), t + dur * 0.55);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const mix = [1.0, 0.55, 0.32];
    for (let k = 0; k < 3; k++) {
      const bf = ctx.createBiquadFilter();
      bf.type = 'bandpass';
      bf.frequency.value = VOWELS.ah[k];
      bf.Q.value = 7 + k * 2;
      const fg = ctx.createGain();
      fg.gain.value = mix[k];
      og.connect(bf); bf.connect(fg); fg.connect(env);
    }
    this._route(env, pan, 0.95, 'music');
    o1.start(t); o2.start(t);
    o1.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
  }

  _guard(fn) {
    if (!this.ctx || !this.ready || this.ctx.state === 'closed') return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
      return;
    }
    try {
      fn(this.ctx.currentTime + 0.006);
    } catch { /* audio must never break gameplay */ }
  }

  // ── footsteps & movement ───────────────────────────────────────────────────
  footstep(opts = {}) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const inWater = !!o.inWater || o.surface === 'water';
    const sprint = !!o.sprint;
    this._guard((t) => this._footstepAt(t, inWater, sprint));
  }

  _footstepAt(t, inWater, sprint) {
    const r = Math.random;
    if (inWater) {
      const dur = sprint ? 0.42 : 0.3;
      // splash body
      this._noise(t, dur, {
        gain: sprint ? 0.2 : 0.14,
        type: 'bandpass',
        freq: 420 + r() * 220,
        freqEnd: 1500 + r() * 750,
        q: 0.7,
        attack: 0.012,
        pan: (r() - 0.5) * 0.25,
        rev: 0.28,
        bus: 'sfx',
      });
      this._noise(t + 0.012, dur * 0.72, {
        gain: sprint ? 0.09 : 0.06,
        type: 'lowpass',
        freq: 680,
        freqEnd: 240,
        q: 0.8,
        attack: 0.02,
        pan: (r() - 0.5) * 0.2,
        rev: 0.2,
        bus: 'sfx',
      });
      // droplets
      const drops = sprint ? 4 : 2 + Math.floor(r() * 2);
      for (let i = 0; i < drops; i++) {
        const dt = 0.03 + r() * (sprint ? 0.26 : 0.16);
        this._toneAt(t + dt, {
          type: 'sine',
          freq: 480 + r() * 950,
          freqEnd: 260 + r() * 520,
          dur: 0.07 + r() * 0.08,
          gain: 0.012 + r() * 0.016,
          attack: 0.004,
          pan: (r() - 0.5) * 0.45,
          rev: 0.3,
          bus: 'sfx',
        });
      }
      // wet cloth / armour
      this._noise(t + 0.02, 0.18, {
        gain: 0.022,
        type: 'highpass',
        freq: 2400,
        q: 0.7,
        attack: 0.04,
        pan: 0.1,
        rev: 0.12,
        bus: 'sfx',
      });
      return;
    }
    const g = sprint ? 1.22 : 1;
    // boot thump on wet stone
    this._toneAt(t, {
      type: 'sine',
      freq: 105 + r() * 26,
      freqEnd: 46 + r() * 10,
      dur: 0.11,
      gain: 0.1 * g,
      attack: 0.004,
      rev: 0.07,
      bus: 'sfx',
    });
    this._noise(t, sprint ? 0.085 : 0.07, {
      gain: 0.055 * g,
      type: 'bandpass',
      freq: 720 + r() * 480,
      freqEnd: 300 + r() * 180,
      q: 1.1,
      attack: 0.005,
      pan: (r() - 0.5) * 0.2,
      rev: 0.2,
      bus: 'sfx',
    });
    this._noise(t, 0.045, {
      gain: 0.022 * g,
      type: 'highpass',
      freq: 3200 + r() * 1200,
      q: 0.7,
      attack: 0.004,
      pan: (r() - 0.5) * 0.3,
      rev: 0.1,
      bus: 'sfx',
    });
    // plate & leather rattle
    this._noise(t + 0.02, 0.12, {
      gain: 0.014 * g,
      type: 'bandpass',
      freq: 1900 + r() * 700,
      q: 1.4,
      attack: 0.03,
      pan: (r() - 0.5) * 0.4,
      rev: 0.14,
      bus: 'sfx',
    });
    if (sprint) {
      this._noise(t + 0.03, 0.2, {
        gain: 0.026,
        type: 'bandpass',
        freq: 500,
        freqEnd: 1300,
        q: 0.7,
        attack: 0.06,
        pan: 0,
        rev: 0.16,
        bus: 'sfx',
      });
    }
  }

  dodge() {
    this._guard((t) => {
      this._noise(t, 0.38, {
        gain: 0.11,
        type: 'bandpass',
        freq: 280,
        freqEnd: 950,
        q: 0.75,
        attack: 0.07,
        pan: -0.15,
        rev: 0.2,
        bus: 'sfx',
      });
      this._noise(t + 0.02, 0.32, {
        gain: 0.07,
        type: 'bandpass',
        freq: 850,
        freqEnd: 240,
        q: 0.8,
        attack: 0.09,
        pan: 0.2,
        rev: 0.2,
        bus: 'sfx',
      });
      // armour plates knocking
      for (let i = 0; i < 3; i++) {
        this._noise(t + 0.05 + i * 0.065 + Math.random() * 0.02, 0.055, {
          gain: 0.02,
          type: 'bandpass',
          freq: 1700 + Math.random() * 1600,
          q: 1.8,
          attack: 0.004,
          pan: rand(-0.3, 0.3),
          rev: 0.16,
          bus: 'sfx',
        });
      }
      // landing thud
      this._toneAt(t + 0.27, {
        type: 'sine', freq: 96, freqEnd: 48, dur: 0.12, gain: 0.075, attack: 0.004, rev: 0.08, bus: 'sfx',
      });
    });
  }

  // ── steel ──────────────────────────────────────────────────────────────────
  swing(index = 0) {
    this._guard((t) => {
      const i = clamp(Number(index) | 0, 0, 2);
      const dur = [0.3, 0.32, 0.46][i];
      this._noise(t, dur, {
        gain: [0.17, 0.18, 0.26][i],
        type: 'bandpass',
        freq: 320 + i * 40,
        freqEnd: 1500 + i * 350,
        q: 1.3,
        attack: 0.05,
        pan: -0.25 + i * 0.2,
        rev: 0.24,
        bus: 'sfx',
      });
      this._noise(t + 0.03, dur * 0.9, {
        gain: [0.08, 0.09, 0.14][i],
        type: 'bandpass',
        freq: 900,
        freqEnd: 300,
        q: 0.8,
        attack: 0.08,
        pan: 0.2 - i * 0.15,
        rev: 0.26,
        bus: 'sfx',
      });
      this._toneAt(t + dur * 0.55, {
        type: 'sine',
        freq: 1900 + i * 250,
        dur: 0.22,
        gain: 0.018,
        attack: 0.02,
        pan: 0.15,
        rev: 0.35,
        bus: 'sfx',
      });
    });
  }

  hit(heavy = false) {
    this._guard((t) => {
      const h = !!heavy;
      this._noise(t, h ? 0.1 : 0.07, {
        gain: h ? 0.24 : 0.17,
        type: 'highpass',
        freq: 1800,
        q: 0.8,
        attack: 0.002,
        pan: 0.05,
        rev: 0.24,
        bus: 'sfx',
      });
      const base = h ? 235 : 330;
      const ratios = [1, 1.47, 2.09, 2.83, 3.61, 4.9, 6.2];
      for (let i = 0; i < ratios.length; i++) {
        this._toneAt(t + i * 0.002, {
          type: 'sine',
          freq: base * ratios[i] * rand(0.97, 1.04),
          dur: (h ? 0.78 : 0.42) * (1 - i * 0.075),
          gain: (h ? 0.075 : 0.055) * (1 - i * 0.09),
          attack: 0.0015,
          pan: rand(-0.35, 0.35),
          rev: 0.36,
          bus: 'sfx',
        });
      }
      this._toneAt(t, {
        type: 'sine',
        freq: h ? 120 : 150,
        freqEnd: h ? 38 : 55,
        dur: h ? 0.28 : 0.16,
        gain: h ? 0.28 : 0.17,
        attack: 0.003,
        rev: 0.1,
        bus: 'sfx',
      });
      this._noise(t + 0.005, h ? 0.22 : 0.12, {
        gain: h ? 0.13 : 0.08,
        type: 'bandpass',
        freq: 950,
        freqEnd: 320,
        q: 0.9,
        attack: 0.004,
        pan: 0,
        rev: 0.24,
        bus: 'sfx',
      });
    });
  }

  block() {
    this._guard((t) => {
      this._noise(t, 0.06, {
        gain: 0.2,
        type: 'highpass',
        freq: 2100,
        q: 0.8,
        attack: 0.002,
        rev: 0.28,
        bus: 'sfx',
      });
      const base = 520;
      const ratios = [1, 1.62, 2.33, 3.1, 4.05, 5.2, 6.7];
      for (let i = 0; i < ratios.length; i++) {
        this._toneAt(t + i * 0.0015, {
          type: 'sine',
          freq: base * ratios[i] * rand(0.98, 1.03),
          dur: 0.68 * (1 - i * 0.07),
          gain: 0.06 * (1 - i * 0.09),
          attack: 0.0015,
          pan: rand(-0.3, 0.3),
          rev: 0.42,
          bus: 'sfx',
        });
      }
      this._toneAt(t, { type: 'sine', freq: 160, freqEnd: 70, dur: 0.14, gain: 0.16, attack: 0.003, rev: 0.1, bus: 'sfx' });
    });
  }

  hurt() {
    this._guard((t) => {
      this._toneAt(t, { type: 'sine', freq: 122, freqEnd: 42, dur: 0.24, gain: 0.28, attack: 0.004, rev: 0.12, bus: 'sfx' });
      this._noise(t, 0.2, {
        gain: 0.16,
        type: 'lowpass',
        freq: 900,
        freqEnd: 180,
        q: 1.1,
        attack: 0.004,
        pan: -0.05,
        rev: 0.2,
        bus: 'sfx',
      });
      this._noise(t + 0.01, 0.09, {
        gain: 0.06,
        type: 'bandpass',
        freq: 1450,
        q: 2.2,
        attack: 0.004,
        pan: 0.15,
        rev: 0.3,
        bus: 'sfx',
      });
    });
  }

  // ── enemies & boss ─────────────────────────────────────────────────────────
  growl() {
    this._guard((t) => {
      this._toneAt(t, {
        type: 'sawtooth', freq: 68, freqEnd: 48, dur: 0.6, gain: 0.11,
        attack: 0.08, filterType: 'lowpass', filterFreq: 420, q: 1.2, pan: rand(-0.4, 0.4), rev: 0.35, bus: 'sfx',
      });
      this._noise(t, 0.55, {
        gain: 0.05, type: 'bandpass', freq: 240, freqEnd: 170, q: 1.2, attack: 0.12, pan: rand(-0.4, 0.4), rev: 0.35, bus: 'sfx',
      });
    });
  }

  enemyDeath() {
    this._guard((t) => {
      this._toneAt(t, {
        type: 'sawtooth', freq: 190, freqEnd: 60, dur: 0.72, gain: 0.13,
        attack: 0.02, filterType: 'lowpass', filterFreq: 700, q: 1.1, pan: 0, rev: 0.4, bus: 'sfx',
      });
      this._toneAt(t + 0.04, { type: 'sine', freq: 110, freqEnd: 38, dur: 0.4, gain: 0.16, attack: 0.006, rev: 0.2, bus: 'sfx' });
      this._noise(t, 0.5, {
        gain: 0.12, type: 'lowpass', freq: 900, freqEnd: 160, q: 0.8, attack: 0.01, pan: 0.1, rev: 0.3, bus: 'sfx',
      });
      // dissolving embers
      for (let i = 0; i < 5; i++) {
        this._noise(t + 0.12 + Math.random() * 0.5, 0.07 + Math.random() * 0.06, {
          gain: 0.02 + Math.random() * 0.02,
          type: 'bandpass',
          freq: rand(1400, 4200),
          q: rand(1.5, 3),
          attack: 0.006,
          pan: rand(-0.6, 0.6),
          rev: 0.45,
          bus: 'sfx',
        });
      }
    });
  }

  bossRoar() {
    this._guard((t) => {
      const ctx = this.ctx;
      const shaper = ctx.createWaveShaper();
      shaper.curve = this._tanh || this._makeTanh(2.2);
      shaper.oversample = '2x';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.4;
      lp.frequency.setValueAtTime(300, t);
      lp.frequency.linearRampToValueAtTime(1100, t + 0.45);
      lp.frequency.exponentialRampToValueAtTime(260, t + 1.9);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.34, t + 0.18);
      g.gain.setValueAtTime(0.34, t + 1.0);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.15);
      const og = ctx.createGain();
      og.gain.value = 0.42;
      // rough amplitude modulation (throat rattle)
      const am = ctx.createOscillator();
      am.type = 'sine';
      am.frequency.value = 26;
      const amg = ctx.createGain();
      amg.gain.value = 0.28;
      am.connect(amg); amg.connect(og.gain);
      am.start(t); am.stop(t + 2.25);
      const f0 = 62;
      const oscs = [];
      const mk = (type, f1, f2, amp) => {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(f1, t);
        o.frequency.exponentialRampToValueAtTime(f2, t + 1.7);
        const a = ctx.createGain();
        a.gain.value = amp;
        o.connect(a); a.connect(og);
        o.start(t); o.stop(t + 2.25);
        oscs.push(o);
      };
      mk('sawtooth', f0 * 1.55, f0 * 0.82, 0.55);
      mk('sawtooth', f0 * 1.52, f0 * 0.79, 0.5);
      mk('square', f0 * 0.5, f0 * 0.42, 0.35);
      og.connect(lp); lp.connect(shaper); shaper.connect(g);
      this._route(g, 0, 0.55, 'sfx');
      // breath & sub
      this._noise(t, 1.9, { gain: 0.14, type: 'bandpass', freq: 240, freqEnd: 140, q: 1.1, attack: 0.15, pan: 0, rev: 0.55, bus: 'sfx' });
      this._noise(t, 1.5, { gain: 0.07, type: 'bandpass', freq: 800, freqEnd: 320, q: 1.6, attack: 0.12, pan: 0.1, rev: 0.5, bus: 'sfx' });
      this._toneAt(t, { type: 'sine', freq: 58, freqEnd: 34, dur: 2.0, gain: 0.26, attack: 0.12, rev: 0.3, bus: 'sfx' });
      // distant rumble
      this._noise(t + 0.1, 2.4, { gain: 0.07, type: 'lowpass', freq: 160, q: 0.7, attack: 0.3, rev: 0.5, bus: 'amb' });
    });
  }

  // ── pyres, pickups, UI ─────────────────────────────────────────────────────
  pickup() {
    this._guard((t) => {
      this._bellAt(t, 86, { gain: 0.07, dur: 1.1, pan: -0.12, rev: 0.7, bus: 'sfx' });
      this._bellAt(t + 0.075, 93, { gain: 0.05, dur: 1.3, pan: 0.16, rev: 0.7, bus: 'sfx' });
      this._toneAt(t, { type: 'sine', freq: 220, freqEnd: 330, dur: 0.18, gain: 0.04, attack: 0.01, rev: 0.35, bus: 'sfx' });
      this._noise(t + 0.02, 0.35, { gain: 0.018, type: 'highpass', freq: 5200, q: 0.7, attack: 0.02, rev: 0.6, bus: 'sfx' });
    });
  }

  beacon() {
    this._guard((t) => {
      // Rising ignition roar.
      this._noise(t, 1.5, { gain: 0.22, type: 'bandpass', freq: 180, freqEnd: 3200, q: 0.9, attack: 0.5, pan: -0.15, rev: 0.5, bus: 'sfx' });
      this._noise(t + 0.5, 2.2, { gain: 0.1, type: 'highpass', freq: 2600, q: 0.7, attack: 0.4, pan: 0.2, rev: 0.6, bus: 'sfx' });
      this._noise(t + 0.15, 1.8, { gain: 0.12, type: 'lowpass', freq: 700, freqEnd: 250, q: 0.7, attack: 0.3, pan: 0, rev: 0.35, bus: 'sfx' });
      // Low braam + warm arpeggio of bells.
      this._braamAt(t + 0.28, { root: 38, gain: 0.32, dur: 4.8, bright: 1.1 });
      const notes = [50, 57, 62, 65, 69, 74]; // D A D F A D
      notes.forEach((n, i) => {
        this._bellAt(t + 0.36 + i * 0.11, n, {
          gain: 0.08 - i * 0.006,
          dur: 4.8,
          pan: -0.3 + i * 0.12,
          rev: 0.78,
          bus: 'music',
        });
      });
      this._choirSwell(t + 0.35, 62, 3.8, 0.055, -0.15);
      this._choirSwell(t + 0.4, 69, 3.8, 0.045, 0.2);
      this._bellAt(t + 0.95, 38, { gain: 0.14, dur: 6.0, pan: 0.1, rev: 0.9, bus: 'music' });
      // Sparkling embers.
      for (let i = 0; i < 7; i++) {
        this._toneAt(t + 0.9 + Math.random() * 1.9, {
          type: 'sine',
          freq: rand(1500, 4200),
          dur: rand(0.4, 0.9),
          gain: rand(0.01, 0.024),
          attack: 0.012,
          pan: rand(-0.7, 0.7),
          rev: 0.8,
          bus: 'music',
        });
      }
    });
  }

  allBeacons() {
    this._guard((t) => {
      this._braamAt(t, { root: 38, gain: 0.34, dur: 6.2, bright: 1.3 });
      // Radiant D major chord across three octaves.
      const chord = [38, 45, 50, 54, 57, 62, 66, 69, 74];
      chord.forEach((n, i) => {
        this._bellAt(t + 0.06 + i * 0.085, n, {
          gain: Math.max(0.03, 0.1 - i * 0.007),
          dur: 6.6,
          pan: -0.4 + i * 0.1,
          rev: 0.88,
          bus: 'music',
        });
      });
      [62, 66, 69, 74].forEach((n, i) => this._choirSwell(t + 0.2, n, 5.2, 0.06, -0.3 + i * 0.2));
      this._toneAt(t + 0.02, { type: 'sine', freq: 74, freqEnd: 37, dur: 0.95, gain: 0.32, attack: 0.01, rev: 0.42, bus: 'music' });
      this._bellAt(t + 1.4, 50, { gain: 0.16, dur: 6.6, pan: 0.15, rev: 0.92, bus: 'music' });
      this._bellAt(t + 2.5, 57, { gain: 0.12, dur: 6.2, pan: -0.2, rev: 0.92, bus: 'music' });
      this._noise(t, 3.0, { gain: 0.09, type: 'highpass', freq: 2400, q: 0.6, attack: 1.0, rev: 0.8, bus: 'music' });
    });
  }

  uiClick() {
    this._guard((t) => {
      this._toneAt(t, { type: 'triangle', freq: 1180, freqEnd: 880, dur: 0.05, gain: 0.05, attack: 0.002, rev: 0.12, bus: 'ui' });
      this._toneAt(t, { type: 'sine', freq: 590, dur: 0.07, gain: 0.035, attack: 0.002, rev: 0.1, bus: 'ui' });
      this._noise(t, 0.018, { gain: 0.018, type: 'highpass', freq: 4200, q: 0.7, attack: 0.001, rev: 0.06, bus: 'ui' });
    });
  }

  uiMove() {
    this._guard((t) => {
      this._toneAt(t, { type: 'sine', freq: 740, freqEnd: 660, dur: 0.035, gain: 0.022, attack: 0.002, rev: 0.08, bus: 'ui' });
    });
  }

  bell() {
    this._guard((t) => {
      this._bellAt(t, 45, { gain: 0.19, dur: 6.4, pan: -0.1, rev: 0.92, bus: 'music' });
      this._bellAt(t + 0.015, 57, { gain: 0.06, dur: 4.6, pan: 0.2, rev: 0.9, bus: 'music' });
      this._noise(t, 1.2, { gain: 0.025, type: 'lowpass', freq: 300, q: 0.7, attack: 0.1, rev: 0.8, bus: 'music' });
    });
  }

  death() {
    this._guard((t) => {
      this._braamAt(t, { root: 31, gain: 0.3, dur: 5.6, bright: 0.6 });
      this._bellAt(t + 0.25, 38, { gain: 0.18, dur: 7.0, pan: 0, rev: 0.95, bus: 'music' });
      [50, 53, 57].forEach((n, i) => this._choirSwell(t + 0.1, n, 4.6, 0.055, -0.25 + i * 0.25));
      this._toneAt(t + 0.1, {
        type: 'sawtooth', freq: 220, freqEnd: 98, dur: 3.2, gain: 0.07, attack: 0.4,
        filterType: 'lowpass', filterFreq: 700, q: 0.8, rev: 0.7, bus: 'music',
      });
      this._noise(t, 3.5, { gain: 0.07, type: 'lowpass', freq: 500, freqEnd: 90, q: 0.7, attack: 0.4, rev: 0.6, bus: 'amb' });
    });
  }

  victory() {
    this._guard((t) => {
      this._braamAt(t, { root: 38, gain: 0.26, dur: 6.8, bright: 1.1 });
      const chord = [38, 45, 50, 54, 57, 62, 66, 69, 74];
      chord.forEach((n, i) => {
        this._bellAt(t + 0.1 + i * 0.13, n, {
          gain: Math.max(0.03, 0.085 - i * 0.005),
          dur: 7.0,
          pan: -0.35 + i * 0.09,
          rev: 0.86,
          bus: 'music',
        });
      });
      [62, 66, 69, 74].forEach((n, i) => this._choirSwell(t + 0.2, n, 6.0, 0.07, -0.3 + i * 0.2));
      [50, 57, 62, 66, 69].forEach((n, i) => {
        this._pluckAt(t + 0.55 + i * 0.28, n + 12, { gain: 0.05, dur: 2.6, pan: -0.3 + i * 0.15, rev: 0.7 });
      });
      this._toneAt(t, { type: 'sine', freq: 73, freqEnd: 37, dur: 1.0, gain: 0.3, attack: 0.008, rev: 0.4, bus: 'music' });
      this._bellAt(t + 1.8, 50, { gain: 0.14, dur: 6.6, pan: 0.15, rev: 0.9, bus: 'music' });
      this._bellAt(t + 2.9, 57, { gain: 0.11, dur: 6.2, pan: -0.2, rev: 0.9, bus: 'music' });
      this._bellAt(t + 4.0, 62, { gain: 0.09, dur: 6.0, pan: 0.1, rev: 0.9, bus: 'music' });
    });
  }
}

export default Soundscape;
