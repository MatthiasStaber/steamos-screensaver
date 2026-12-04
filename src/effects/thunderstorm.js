// Thunderstorm effect: line-by-line JS port of tarang effects/thunderstorm.go
// (github.com/vyrx-dev/tarang, MIT), itself a port of terminaltexteffects.
// Classic script; registers globalThis.TARANG_EFFECTS.thunderstorm(opts).
(function () {
  "use strict";
  const TC = () => globalThis.TarangCore;

  // ---- helpers (tte_helpers.go, errorcorrect.go, bouncyballs.go, smoke.go) ----
  const TICK_RATE = 60;
  function rgb(r, g, b) { return { r: r & 255, g: g & 255, b: b & 255, set: true }; }
  function hex(h) { h = h.replace(/^#/, ""); return rgb(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)); }
  const UNSET = { r: 0, g: 0, b: 0, set: false };
  function roundEven(x) {
    let r = Math.round(x);
    if (Math.abs(x % 1) === 0.5 && r % 2 !== 0) r -= 1;
    return r;
  }
  function lerpChannel(a, b, f) {
    const v = roundEven(a + (b - a) * f);
    return v < 0 ? 0 : v > 255 ? 255 : v;
  }
  function buildSpectrum(stops, steps) {
    const dst = [];
    if (stops.length === 0) return dst;
    if (stops.length === 1) { dst.push(stops[0]); return dst; }
    dst.push(stops[0]);
    for (let pair = 0; pair < stops.length - 1; pair++) {
      let sc = 1;
      if (steps.length > 0) sc = pair < steps.length ? steps[pair] : steps[steps.length - 1];
      if (sc < 1) sc = 1;
      const a = stops[pair], b = stops[pair + 1];
      for (let i = 1; i < sc; i++) {
        const f = i / sc;
        dst.push(rgb(lerpChannel(a.r, b.r, f), lerpChannel(a.g, b.g, f), lerpChannel(a.b, b.b, f)));
      }
      dst.push(b);
    }
    return dst;
  }
  function spectrumAt(sp, frac) {
    if (sp.length === 0) return UNSET;
    if (frac <= 0) return sp[0];
    if (frac >= 1) return sp[sp.length - 1];
    let idx = roundEven(frac * (sp.length - 1));
    if (idx < 0) idx = 0; else if (idx >= sp.length) idx = sp.length - 1;
    return sp[idx];
  }
  function hueToRGB(p, q, t) {
    if (t < 0) t += 1.0;
    if (t > 1) t -= 1.0;
    if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
    if (t < 0.5) return q;
    if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
    return p;
  }
  function roundByte(v) { const r = roundEven(v); return r < 0 ? 0 : r > 255 ? 255 : r; }
  function adjustBrightness(c, brightness) {
    const r = c.r / 255.0, g = c.g / 255.0, b = c.b / 255.0;
    const maxVal = Math.max(r, Math.max(g, b)), minVal = Math.min(r, Math.min(g, b));
    let lightness = (maxVal + minVal) / 2.0;
    let hue = 0, sat = 0;
    if (maxVal !== minVal) {
      const diff = maxVal - minVal;
      sat = lightness > 0.5 ? diff / (2.0 - maxVal - minVal) : diff / (maxVal + minVal);
      if (maxVal === r) { hue = (g - b) / diff; if (g < b) hue += 6.0; }
      else if (maxVal === g) hue = (b - r) / diff + 2.0;
      else hue = (r - g) / diff + 4.0;
      hue /= 6.0;
    }
    lightness *= brightness;
    if (lightness < 0) lightness = 0; else if (lightness > 1) lightness = 1;
    let oR, oG, oB;
    if (sat === 0) { oR = oG = oB = lightness; }
    else {
      const intensity = lightness < 0.5 ? lightness * (1.0 + sat) : lightness + sat - lightness * sat;
      const scaled = 2.0 * lightness - intensity;
      oR = hueToRGB(scaled, intensity, hue + 1.0 / 3.0);
      oG = hueToRGB(scaled, intensity, hue);
      oB = hueToRGB(scaled, intensity, hue - 1.0 / 3.0);
    }
    return rgb(roundByte(oR * 255.0), roundByte(oG * 255.0), roundByte(oB * 255.0));
  }
  function scaleTargetTick(elapsed, duration, totalTicks) {
    if (duration > 0 && totalTicks > 0) {
      const lastTick = totalTicks - 1;
      if (elapsed >= duration) return lastTick;
      let target = Math.floor((elapsed / duration) * lastTick);
      if (target >= lastTick) target = lastTick - 1;
      if (target < 0) target = 0;
      return target;
    }
    return Math.trunc((elapsed * TICK_RATE) / 1e9);
  }
  function hypot(x, y) { return Math.sqrt(x * x + y * y); }

  // CPython Mersenne Twister (ttePythonRand)
  class PyRand {
    constructor(seed) {
      this.mt = new Uint32Array(624); this.idx = 624;
      if (seed === undefined) return;
      seed = BigInt.asUintN(64, BigInt(seed));
      const key = [];
      for (let v = seed; v !== 0n; v >>= 32n) key.push(Number(v & 0xffffffffn));
      if (key.length === 0) key.push(0);
      this.initByArray(key);
    }
    clone() { const r = new PyRand(); r.mt.set(this.mt); r.idx = this.idx; return r; }
    initGenrand(s) {
      const mt = this.mt; mt[0] = s >>> 0;
      for (let i = 1; i < 624; i++) mt[i] = (Math.imul(1812433253, (mt[i - 1] ^ (mt[i - 1] >>> 30)) >>> 0) + i) >>> 0;
      this.idx = 624;
    }
    initByArray(key) {
      const mt = this.mt;
      this.initGenrand(19650218);
      let i = 1, j = 0;
      for (let k = Math.max(624, key.length); k > 0; k--) {
        mt[i] = ((mt[i] ^ Math.imul((mt[i - 1] ^ (mt[i - 1] >>> 30)) >>> 0, 1664525)) + key[j] + j) >>> 0;
        i++; j++;
        if (i >= 624) { mt[0] = mt[623]; i = 1; }
        if (j >= key.length) j = 0;
      }
      for (let k = 623; k > 0; k--) {
        mt[i] = ((mt[i] ^ Math.imul((mt[i - 1] ^ (mt[i - 1] >>> 30)) >>> 0, 1566083941)) - i) >>> 0;
        i++;
        if (i >= 624) { mt[0] = mt[623]; i = 1; }
      }
      mt[0] = 0x80000000;
      this.idx = 624;
    }
    uint32() {
      const mt = this.mt;
      if (this.idx >= 624) {
        for (let i = 0; i < 624; i++) {
          const y = ((mt[i] & 0x80000000) | (mt[(i + 1) % 624] & 0x7fffffff)) >>> 0;
          mt[i] = (mt[(i + 397) % 624] ^ (y >>> 1)) >>> 0;
          if (y & 1) mt[i] = (mt[i] ^ 0x9908b0df) >>> 0;
        }
        this.idx = 0;
      }
      let y = mt[this.idx++];
      y = (y ^ (y >>> 11)) >>> 0;
      y = (y ^ ((y << 7) & 0x9d2c5680)) >>> 0;
      y = (y ^ ((y << 15) & 0xefc60000)) >>> 0;
      y = (y ^ (y >>> 18)) >>> 0;
      return y;
    }
    getrandbits(k) { const u = this.uint32(); return k === 0 ? 0 : k >= 32 ? u : (u >>> (32 - k)); }
    below(n) {
      let k = 0;
      for (let v = n; v > 0; v >>= 1) k++;
      for (;;) { const v = this.getrandbits(k); if (v < n) return v; }
    }
    float64() {
      const a = this.uint32() >>> 5, b = this.uint32() >>> 6;
      return (a * 67108864.0 + b) / 9007199254740992.0;
    }
  }

  // ---- constants ----
  const GRADIENT_STEPS = 12, STORM_FRAMES = 12 * TICK_RATE, RAIN_INITIAL = 50, SPARK_INITIAL = 200,
    SPARK_MAX = 2000, STRIKE_INITIAL = 200, STRIKE_BATCH = 20, TEXT_FADE_FRAMES = 8, TEXT_FADE_DUR = 12,
    TEXT_GLOW_FRAMES = 8, TEXT_GLOW_DUR = 6, FLASH_FRAMES = 15, FLASH_DUR = 6, STRIKE_FADE_NUM = 7,
    STRIKE_FADE_DUR = 2, SPARK_FRAMES = 8, SPARK_DUR = 18, RAIN_DELAY_MIN = 1, RAIN_DELAY_MAX = 7,
    RAIN_SPAWN_MIN = 1, RAIN_SPAWN_MAX = 6, STRIKE_BASE = 0.008, BRANCH_CHANCE = 0.05, BRANCH_STEP = 0.01,
    STRIKE_BATCH_MIN = 1, STRIKE_BATCH_MAX = 3, SPARK_BURST_MIN = 12, SPARK_BURST_MAX = 18,
    SPARK_SPEED_MIN = 0.1, SPARK_SPEED_MAX = 0.25, SPARK_TARGET_MIN = 4, SPARK_TARGET_MAX = 20,
    RAIN_SPEED_MIN = 0.5, RAIN_SPEED_MAX = 1.5;
  const DEFAULT_STOPS = [hex("#8a008a"), hex("#00d1ff"), hex("#ffffff")];
  const DEFAULT_BOLT = hex("#68a3e8"), DEFAULT_RAIN = hex("#aaaaff"), DEFAULT_GLOW = hex("#ef5411"),
    DEFAULT_SPARK = hex("#ff4d00"), BACKGROUND = hex("#000000");
  const RAIN_SYMBOLS = ["\\", ".", ","], SPARK_SYMBOLS = ["*", ".", "'"], STRIKE_SYMBOLS = ["\\", "/", "|"];
  const PH_PRE = 0, PH_WAIT = 1, PH_STORM = 2, PH_DONE = 3;
  const T_NONE = 0, T_FADE = 1, T_GLOW = 2, T_FLASH = 3, T_UNFADE = 4;
  const S_HIDDEN = 0, S_STATIC = 1, S_FLASH = 2, S_FADE = 3;
  const ADD_RAIN = 0, ADD_SPARK = 1, ADD_STRIKE = 2;

  // ---- geometry / easing ----
  function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  function dist(a, b) { return hypot(b.x - a.x, b.y - a.y); }
  function curveLength(a, b, c) {
    function rec(a, b, c, depth) {
      const chord = dist(a, c), polygon = dist(a, b) + dist(b, c);
      if (depth >= 12 || polygon - chord <= 1e-4) return (polygon + chord) / 2;
      const ab = mid(a, b), bc = mid(b, c), abc = mid(ab, bc);
      return rec(a, ab, abc, depth + 1) + rec(abc, bc, c, depth + 1);
    }
    return rec(a, b, c, 0);
  }
  function floorDiv(a, b) { let q = Math.trunc(a / b); if (a % b !== 0 && (a < 0) !== (b < 0)) q--; return q; }
  function curveX(t) { const u = 1 - t; return 3 * u * (t * t) + t * t * t; }
  function curveY(t, y2) { const u = 1 - t; return 3 * 1.6 * u * u * t + 3 * y2 * u * t * t + t * t * t; }
  function bezierEase(progress, y2) {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    let lower = 0.0, upper = 1.0, t = progress;
    for (let it = 0; it < 50; it++) {
      const xEst = curveX(t);
      if (xEst === progress) break;
      if (xEst < progress) lower = t; else upper = t;
      const derivative = 6 * (1 - t) * t;
      let cand = -1.0;
      if (derivative > 0) cand = t - (xEst - progress) / derivative;
      if (!(lower < cand && cand < upper)) cand = (lower + upper) / 2;
      if (Math.abs(cand - t) <= 1e-12) { t = cand; break; }
      t = cand;
    }
    return curveY(t, y2);
  }
  // One clean flash instead of tarang's overshooting ease (which pulsed 3-4 times):
  // rise to the peak in FLASH_RISE ticks, then fade smoothly back to the storm colour.
  const FLASH_RISE = 4;
  function flashFrame(u) {
    const peak = Math.trunc(FLASH_FRAMES / 2), total = FLASH_FRAMES * FLASH_DUR, step = Math.max(u - 1, 0);
    if (step < FLASH_RISE) return Math.round(peak * (step + 1) / FLASH_RISE);
    const t = Math.min((step - FLASH_RISE) / (total - FLASH_RISE - 1), 1);
    return Math.min(FLASH_FRAMES - 1, peak + Math.round((FLASH_FRAMES - 1 - peak) * (1 - (1 - t) ** 2)));
  }
  function easedFrame(u, frames, duration, y2, circular) {
    let step = Math.max(u - 1, 0);
    const total = frames * duration;
    if (step >= total) step = total - 1;
    const progress = step / (total - 1);
    const factor = circular ? 1 - Math.sqrt(1 - progress * progress) : bezierEase(progress, y2);
    let index = Math.trunc(roundEven(factor * (total - 1)));
    if (index < 0) index = 0; else if (index >= total) index = total - 1;
    let position = 0;
    while (position < frames && index >= (position + 1) * duration) position++;
    return Math.min(position, frames - 1);
  }

  // ---- CPython set emulation ----
  class PySet {
    init() {
      this.table = new Array(8);
      for (let i = 0; i < 8; i++) this.table[i] = { key: 0, hash: 0 };
      this.fill = 0; this.used = 0; this.small = true;
    }
    add(id) {
      const key = id + 1;
      if (this.contains(id)) return;
      const hash = id;
      const mask = this.table.length - 1;
      let i = (hash >>> 0) & mask, freeslot = -1, perturb = hash >>> 0;
      for (;;) {
        const count = i + 9 <= mask ? 10 : 1;
        for (let j = 0; j < count; j++) {
          const e = this.table[i + j];
          if (e.hash === 0 && e.key === 0) {
            if (freeslot >= 0) { this.table[freeslot] = { key, hash }; this.used++; return; }
            e.key = key; e.hash = hash; this.fill++; this.used++;
            if (this.fill * 5 >= mask * 3) this.resize(this.used * 4);
            return;
          }
          if (e.hash === hash && e.key === key) return;
          if (e.hash === -1) freeslot = i + j;
        }
        perturb >>>= 5;
        i = (i * 5 + 1 + perturb) & mask;
      }
    }
    contains(id) { return this.lookup(id) >= 0; }
    lookup(id) {
      const key = id + 1, hash = id, mask = this.table.length - 1;
      let i = (hash >>> 0) & mask, perturb = hash >>> 0;
      for (;;) {
        const count = i + 9 <= mask ? 10 : 1;
        for (let j = 0; j < count; j++) {
          const e = this.table[i + j];
          if (e.hash === 0 && e.key === 0) return -1;
          if (e.hash === hash && e.key === key) return i + j;
        }
        perturb >>>= 5;
        i = (i * 5 + 1 + perturb) & mask;
      }
    }
    discard(id) {
      const pos = this.lookup(id);
      if (pos < 0) return;
      this.table[pos] = { key: 0, hash: -1 };
      this.used--;
    }
    reconcile() {
      if (this.fill - this.used <= Math.trunc((this.table.length - 1) / 4)) return;
      this.resize(this.used * 4);
    }
    resize(minused) {
      let newsize = 8;
      while (newsize <= minused) newsize <<= 1;
      if (newsize === 8 && this.small && this.fill === this.used) return;
      const next = new Array(newsize);
      for (let i = 0; i < newsize; i++) next[i] = { key: 0, hash: 0 };
      const mask = newsize - 1;
      for (const e of this.table) {
        if (e.key === 0) continue;
        let pos = (e.hash >>> 0) & mask, perturb = e.hash >>> 0;
        for (;;) {
          const count = pos + 9 <= mask ? 10 : 1;
          let placed = false;
          for (let j = 0; j < count; j++) {
            if (next[pos + j].key === 0) { next[pos + j] = { key: e.key, hash: e.hash }; placed = true; break; }
          }
          if (placed) break;
          perturb >>>= 5;
          pos = (pos * 5 + 1 + perturb) & mask;
        }
      }
      this.table = next;
      this.fill = this.used;
      this.small = newsize === 8;
    }
  }

  // ---- effect ----
  function Thunderstorm(opts) {
    opts = opts || {};
    const custom = opts.gradient !== undefined;
    const gradient = custom ? opts.gradient : DEFAULT_STOPS.slice(); // array of stop colours
    const s = {
      duration: opts.durationNs > 0 ? opts.durationNs : 0,
      custom, unstyled: custom && gradient.length === 0,
      bolt: opts.boltColor || DEFAULT_BOLT, rain: opts.rainColor || DEFAULT_RAIN,
      active: new PySet(), dead: new PySet(),
      n: 0, totalTick: 0, elapsed: 0, drawnInitial: false, done: false, tick: 0,
    };

    function init(target, seed) {
      s.target = target; s.width = target.width; s.height = target.height;
      s.n = target.glyphs.length; s.totalTick = 0;
      if (s.n === 0 || s.width <= 0 || s.height <= 0) { reset(); return; }
      const stops = s.custom ? gradient : DEFAULT_STOPS;
      s.textSpectrum = stops.length > 0 ? buildSpectrum(stops, [GRADIENT_STEPS]) : [];
      buildText(stops);
      buildPalettes();
      buildPools(seed);
      resetRun();
      while (!s.done) advanceTick();
      s.totalTick = s.tick;
      resetRun();
    }

    function buildText(stops) {
      const n = s.n;
      s.col = new Int32Array(n); s.row = new Int32Array(n);
      s.cell = new Int32Array(s.width * s.height).fill(-1);
      let textBottom = s.height, textTop = 1;
      s.target.glyphs.forEach((g, i) => {
        s.col[i] = g.x + 1; s.row[i] = s.height - g.y;
        textBottom = Math.min(textBottom, s.height - g.y);
        textTop = Math.max(textTop, s.height - g.y);
        const row0 = s.height - 1 - g.y, idx = row0 * s.width + g.x;
        if (idx >= 0 && idx < s.cell.length) {
          s.cell[idx] = i;
          for (let k = 1; k < g.width && idx + k < (row0 + 1) * s.width; k++) s.cell[idx + k] = i;
        }
      });
      const span = textTop - textBottom;
      buildIDs(textTop - textBottom + 1);
      s.vis = new Array(n);
      for (let i = 0; i < n; i++) {
        if (stops.length === 0) { s.vis[i] = UNSET; continue; }
        let frac = 0.0;
        if (span > 0) frac = (s.row[i] - textBottom) / span;
        s.vis[i] = spectrumAt(s.textSpectrum, frac);
      }
    }

    function buildPalettes() {
      const n = s.n;
      s.storm = new Array(n); s.rest = new Array(n);
      s.fade = new Array(n * TEXT_FADE_FRAMES); s.glow = new Array(n * TEXT_GLOW_FRAMES);
      s.unfade = new Array(n * TEXT_FADE_FRAMES); s.flash = new Array(n * FLASH_FRAMES);
      s.tScene = new Int8Array(n); s.tStart = new Int32Array(n); s.tY2 = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const visible = s.vis[i];
        if (s.unstyled) {
          s.storm[i] = UNSET; s.rest[i] = UNSET;
          for (let k = 0; k < TEXT_FADE_FRAMES; k++) { s.fade[i * TEXT_FADE_FRAMES + k] = UNSET; s.unfade[i * TEXT_FADE_FRAMES + k] = UNSET; }
          for (let k = 0; k < TEXT_GLOW_FRAMES; k++) s.glow[i * TEXT_GLOW_FRAMES + k] = UNSET;
          for (let k = 0; k < FLASH_FRAMES; k++) s.flash[i * FLASH_FRAMES + k] = UNSET;
          continue;
        }
        const storm = adjustBrightness(visible, 0.5);
        s.storm[i] = storm; s.rest[i] = visible;
        const fade = buildSpectrum([visible, storm], [TEXT_FADE_FRAMES - 1]);
        for (let k = 0; k < TEXT_FADE_FRAMES; k++) {
          s.fade[i * TEXT_FADE_FRAMES + k] = fade[k];
          s.unfade[i * TEXT_FADE_FRAMES + k] = fade[TEXT_FADE_FRAMES - 1 - k];
        }
        const glow = buildSpectrum([DEFAULT_GLOW, storm], [TEXT_GLOW_FRAMES - 1]);
        for (let k = 0; k < TEXT_GLOW_FRAMES; k++) s.glow[i * TEXT_GLOW_FRAMES + k] = glow[k];
        const flash = buildSpectrum([storm, adjustBrightness(visible, 1.7), storm], [Math.trunc(FLASH_FRAMES / 2)]);
        for (let k = 0; k < FLASH_FRAMES; k++) s.flash[i * FLASH_FRAMES + k] = flash[k];
      }
      s.strikeFlash = buildSpectrum([s.bolt, adjustBrightness(s.bolt, 1.7), s.bolt], [Math.trunc(FLASH_FRAMES / 2)]);
      s.strikeFade = buildSpectrum([s.bolt, BACKGROUND], [STRIKE_FADE_NUM - 1]);
      s.sparkGlow = buildSpectrum([DEFAULT_SPARK, BACKGROUND], [SPARK_FRAMES - 1]);
    }

    function buildPools(seed) {
      s.rng = new PyRand(seed);
      s.rainOwned = 0; s.sparkOwned = 0; s.strikeOwned = 0;
      s.rainDrops = []; s.rainAvail = [];
      for (let k = 0; k < RAIN_INITIAL; k++) s.rainAvail.push(createRain());
      s.sparks = []; s.sparkAvail = [];
      for (let k = 0; k < SPARK_INITIAL; k++) s.sparkAvail.push(createSpark());
      s.strikes = []; s.strikeAvail = [];
      for (let k = 0; k < STRIKE_INITIAL; k++) createStrike();
      s.rngStart = s.rng.clone();
    }

    function newDrop(symbol) {
      return { symbol, startCol: 0, startRow: 0, endCol: 0, endRow: 0, total: 0, maxSteps: 0, step: 0, col: 0, row: 0, startFrame: 0, active: false, visible: false };
    }
    function newSpark(symbol) {
      return { symbol, originCol: 0, originRow: 0, ctrlCol: 0, ctrlRow: 0, endCol: 0, endRow: 0, total: 0, maxSteps: 0, step: 0, col: 0, row: 0, startFrame: 0, active: false, visible: false };
    }
    function newStrike() { return { symbol: "\0", col: 0, row: 0, phase: S_HIDDEN, flashStart: 0, fadeStart: 0, y2: 0, visible: false }; }

    function createRain() {
      const idx = s.rainOwned;
      const symbol = RAIN_SYMBOLS[s.rng.below(RAIN_SYMBOLS.length)];
      s.rainDrops[idx] = newDrop(symbol);
      s.rainOwned++;
      s.rainID.push(s.addBase + s.addKind.length);
      logAdd(ADD_RAIN, idx);
      return idx;
    }
    function createSpark() {
      const idx = s.sparkOwned;
      const symbol = SPARK_SYMBOLS[s.rng.below(SPARK_SYMBOLS.length)];
      s.sparks[idx] = newSpark(symbol);
      s.sparkOwned++;
      s.sparkID.push(s.addBase + s.addKind.length);
      logAdd(ADD_SPARK, idx);
      return idx;
    }
    function createStrike() {
      const idx = s.strikeOwned;
      s.strikes[idx] = newStrike();
      s.strikeAvail.push(idx);
      s.strikeOwned++;
      s.strikeID.push(s.addBase + s.addKind.length);
      logAdd(ADD_STRIKE, idx);
    }
    function acquireRain() {
      if (s.rainAvail.length > 0) return s.rainAvail.pop();
      return createRain();
    }
    function acquireSpark() {
      if (s.sparkAvail.length > 0) return s.sparkAvail.pop();
      if (s.sparkOwned >= SPARK_MAX) return -1;
      return createSpark();
    }
    function acquireStrike() {
      if (s.strikeAvail.length === 0) for (let k = 0; k < STRIKE_BATCH; k++) createStrike();
      return s.strikeAvail.pop();
    }

    function resetRun() {
      if (s.rngStart) s.rng = s.rngStart.clone();
      s.tick = 0; s.phase = PH_PRE; s.done = false;
      s.rainDelay = 0; s.strikeDelay = 0; s.fadeComplete = 0;
      s.strikeEnd = -1; s.strikeInProgress = false; s.branchChance = BRANCH_CHANCE;
      s.stPending = []; s.stPendingAt = 0; s.stActivated = [];
      if (s.tScene) for (let i = 0; i < s.tScene.length; i++) {
        s.tScene[i] = T_NONE; s.tStart[i] = 0; s.tY2[i] = 0; s.rest[i] = s.vis[i];
      }
      s.rainAvail = [];
      if (s.rainDrops) for (let i = 0; i < RAIN_INITIAL && i < s.rainDrops.length; i++) {
        s.rainAvail.push(i); s.rainDrops[i].active = false; s.rainDrops[i].visible = false;
      }
      s.sparkAvail = [];
      if (s.sparks) for (let i = 0; i < SPARK_INITIAL && i < s.sparks.length; i++) {
        s.sparkAvail.push(i); s.sparks[i].active = false; s.sparks[i].visible = false;
      }
      if (s.addKind) {
        const initialAdds = Math.min(s.addKind.length, RAIN_INITIAL + SPARK_INITIAL + STRIKE_INITIAL);
        s.addKind.length = initialAdds; s.addIndex.length = initialAdds;
        s.rainID.length = Math.min(s.rainID.length, RAIN_INITIAL);
        s.sparkID.length = Math.min(s.sparkID.length, SPARK_INITIAL);
        s.strikeID.length = Math.min(s.strikeID.length, STRIKE_INITIAL);
      }
      s.active.init(); s.dead.init();
      s.pendingGlow = [];
      s.strikeAvail = [];
      if (s.strikes) for (let i = 0; i < STRIKE_INITIAL && i < s.strikes.length; i++) {
        s.strikeAvail.push(i); s.strikes[i].phase = S_HIDDEN; s.strikes[i].visible = false;
      }
      // Go keeps slice backing arrays; shrink the JS pools to the same logical length.
      if (s.rainDrops) s.rainDrops.length = Math.min(s.rainDrops.length, RAIN_INITIAL);
      if (s.sparks) s.sparks.length = Math.min(s.sparks.length, SPARK_INITIAL);
      if (s.strikes) s.strikes.length = Math.min(s.strikes.length, STRIKE_INITIAL);
      s.rainOwned = RAIN_INITIAL; s.sparkOwned = SPARK_INITIAL; s.strikeOwned = STRIKE_INITIAL;
    }

    function activateTextScene(scene, frame) {
      for (const i of s.glyphOrder) {
        s.tScene[i] = scene; s.tStart[i] = frame;
        if (s.glyphID[i] >= 0) s.active.add(s.glyphID[i]);
      }
    }

    function reset() {
      resetRun();
      s.elapsed = 0; s.drawnInitial = false; s.done = s.n === 0; s.tick = 0;
    }

    function step(dt, dst) {
      if (s.n === 0) {
        if (s.drawnInitial) return [false, true];
        dst.clear(); s.drawnInitial = true; s.done = true; return [true, true];
      }
      if (s.done && s.drawnInitial) return [false, true];
      if (dt > 0) s.elapsed += dt;
      if (s.duration > 0 && s.totalTick <= 1) {
        if (!s.drawnInitial) {
          s.drawnInitial = true; s.tick = 1; render(dst);
          s.done = s.elapsed >= s.duration; return [true, s.done];
        }
        if (s.elapsed < s.duration) return [false, false];
        s.done = true; render(dst); return [true, true];
      }
      let target = Math.min(targetTick(), s.totalTick);
      target = Math.max(target, 1);
      if (s.drawnInitial && target <= s.tick) return [false, false];
      s.drawnInitial = true;
      while (s.tick < target) advanceTick();
      s.done = s.tick >= s.totalTick;
      render(dst);
      return [true, s.done];
    }

    function targetTick() {
      if (s.duration > 0) return scaleTargetTick(s.elapsed, s.duration, s.totalTick) + 1;
      return scaleTargetTick(s.elapsed + Math.trunc(1e9 / (2 * TICK_RATE)), 0, 0) + 1;
    }

    function advanceTick() {
      if (s.done) return;
      s.tick++;
      const t = s.tick;
      switch (s.phase) {
        case PH_PRE:
          activateTextScene(T_FADE, t);
          s.phase = PH_WAIT;
          break;
        case PH_STORM:
          rainTick(t);
          if (!s.strikeInProgress && s.rng.float64() < STRIKE_BASE) {
            s.strikeInProgress = true;
            lightningStrike();
          }
          if (s.strikeInProgress) stepStrike(t);
          for (const gi of s.pendingGlow) { const id = s.glyphID[gi]; if (id >= 0) s.active.add(id); }
          s.pendingGlow = [];
          if (t >= s.fadeComplete + STORM_FRAMES && !s.strikeInProgress) {
            activateTextScene(T_UNFADE, t);
            s.phase = PH_DONE;
          }
          break;
      }
      update(t);
      if (s.phase === PH_DONE && !anyActive()) s.done = true;
    }

    function rainTick(frame) {
      if (s.rainDelay > 0) { s.rainDelay--; return; }
      const count = RAIN_SPAWN_MIN + s.rng.below(RAIN_SPAWN_MAX - RAIN_SPAWN_MIN + 1);
      const top = s.height;
      for (let k = 0; k < count; k++) {
        const spawn = 1 - top + s.rng.below(top + s.width);
        emitRain(spawn - 1, top + 1, frame);
      }
      s.rainDelay = RAIN_DELAY_MIN + s.rng.below(RAIN_DELAY_MAX - RAIN_DELAY_MIN + 1);
    }

    function emitRain(col, row, frame) {
      const idx = acquireRain();
      const d = s.rainDrops[idx];
      d.active = true; d.visible = true; d.startFrame = frame;
      d.startCol = col; d.startRow = row;
      d.endCol = col + s.height + 1; d.endRow = 0;
      const dx = d.endCol - d.startCol, dy = (d.endRow - d.startRow) * 2;
      d.total = hypot(dx, dy);
      const speed = RAIN_SPEED_MIN + (RAIN_SPEED_MAX - RAIN_SPEED_MIN) * s.rng.float64();
      d.maxSteps = roundEven(d.total / speed);
      d.step = 0;
      d.col = roundEven(d.startCol); d.row = roundEven(d.startRow);
      if (idx < s.rainID.length) s.active.add(s.rainID[idx]);
    }

    function lightningStrike() {
      s.stPending = []; s.stPendingAt = 0; s.stActivated = [];
      s.strikeEnd = -1; s.branchChance = BRANCH_CHANCE;
      setupStrike(0, 0, false);
      s.strikeY2 = -0.6 + 1.0 * s.rng.float64();
    }

    // Changed from tarang/TTE (on a full screen TTE's branches braid into one clump):
    // TTE's main walk unchanged; branches keep a one-cell gap and lean away a little; max 2.
    function setupStrike(col, row, branch) {
      let path = null, pi = 0;
      if (!branch) {
        col = 1 + s.rng.below(s.width); row = s.height; s.taken = new Set(); path = []; s.branchCount = 0;
        for (let r = row, c = col; r >= 1; r--) { // main bolt walked first, cells reserved
          const sym = STRIKE_SYMBOLS[s.rng.below(STRIKE_SYMBOLS.length)];
          path.push(sym); s.taken.add(r * 4096 + c);
          if (sym === "\\") c++; else if (sym === "/") c--;
        }
      }
      let branchPending = branch, dir = 0, away = "|", back = "|";
      while (row >= 1) {
        let symbol;
        if (branchPending) {
          if (s.rng.below(2) === 1) { col++; symbol = "\\"; } else { col--; symbol = "/"; }
          dir = symbol === "\\" ? 1 : -1; away = symbol; back = dir > 0 ? "/" : "\\";
        } else {
          symbol = path ? path[pi++] : STRIKE_SYMBOLS[s.rng.below(STRIKE_SYMBOLS.length)];
        }
        const GAP = 2;
        // a branch keeps GAP free cells to every other bolt piece (no thick double bolt):
        // if the step comes too close it bends away, if that is too close too it ends
        if (branch && !branchPending) {
          const near = (r, c) => { for (let k = -GAP; k <= GAP; k++) if (s.taken.has(r * 4096 + c + k)) return true; return false; };
          const r = s.rng.float64(); // TTE's free choice, with a light push away from the bolt
          symbol = r < 0.45 ? away : r < 0.8 ? "|" : back;
          if (near(row, col)) {
            const alt = col + dir;
            if (!near(row, alt)) { col = alt; symbol = away; } else break;
          }
        }
        if (branch) s.taken.add(row * 4096 + col);
        const idx = acquireStrike();
        const st = s.strikes[idx];
        st.symbol = symbol; st.col = col; st.row = row; st.phase = S_HIDDEN; st.visible = false;
        const parentCol = col, parentRow = row;
        row--;
        if (symbol === "\\") col++; else if (symbol === "/") col--;
        s.stPending.push(idx);
        if (s.rng.float64() < s.branchChance && !branchPending && s.branchCount < 2) { // TTE: up to 5
          s.branchChance -= BRANCH_STEP; s.branchCount++;
          setupStrike(parentCol, parentRow, true);
        }
        branchPending = false;
      }
      s.branchChance = BRANCH_CHANCE;
    }

    function stepStrike(frame) {
      if (s.strikeDelay > 0) { s.strikeDelay--; return; }
      if (s.stPendingAt >= s.stPending.length) return;
      const batches = STRIKE_BATCH_MIN + s.rng.below(STRIKE_BATCH_MAX - STRIKE_BATCH_MIN + 1);
      for (let b = 0; b < batches; b++) {
        if (s.stPendingAt >= s.stPending.length) break;
        const idx = s.stPending[s.stPendingAt++];
        const st = s.strikes[idx];
        st.phase = S_STATIC; st.visible = true;
        s.stActivated.push(idx);
        s.strikeDelay = 1;
        if (s.stPendingAt >= s.stPending.length) {
          const burst = SPARK_BURST_MIN + s.rng.below(SPARK_BURST_MAX - SPARK_BURST_MIN + 1);
          for (let k = 0; k < burst; k++) emitSpark(st.col, st.row, frame);
          for (const a of s.stActivated) {
            const as = s.strikes[a];
            as.phase = S_FLASH; as.flashStart = frame; as.y2 = s.strikeY2;
            if (a < s.strikeID.length) s.active.add(s.strikeID[a]);
          }
          s.stActivated = [];
          s.strikeEnd = idx;
          for (const i of s.glyphOrder) {
            s.tScene[i] = T_FLASH; s.tStart[i] = frame; s.tY2[i] = s.strikeY2;
            if (s.glyphID[i] >= 0) s.active.add(s.glyphID[i]);
          }
        }
      }
    }

    function sign() { return s.rng.below(2) === 1 ? -1 : 1; }

    function emitSpark(col, row, frame) {
      const idx = acquireSpark();
      if (idx < 0) return;
      const sp = s.sparks[idx];
      sp.active = true; sp.visible = true; sp.startFrame = frame;
      sp.originCol = col; sp.originRow = row;
      const speed = SPARK_SPEED_MIN + (SPARK_SPEED_MAX - SPARK_SPEED_MIN) * s.rng.float64();
      const targetCol = col + (SPARK_TARGET_MIN + s.rng.below(SPARK_TARGET_MAX - SPARK_TARGET_MIN + 1)) * sign();
      const bezierCol = col - floorDiv(col - targetCol, 2);
      const controlRow = 1 + s.rng.below(s.height);
      sp.endCol = targetCol; sp.endRow = 1;
      sp.ctrlCol = bezierCol; sp.ctrlRow = controlRow;
      sp.total = curveLength(
        { x: sp.originCol, y: sp.originRow * 2 },
        { x: sp.ctrlCol, y: sp.ctrlRow * 2 },
        { x: sp.endCol, y: sp.endRow * 2 });
      sp.maxSteps = roundEven(sp.total / speed);
      sp.step = 0;
      sp.col = roundEven(sp.originCol); sp.row = roundEven(sp.originRow);
      if (idx < s.sparkID.length) s.active.add(s.sparkID[idx]);
    }

    function update(frame) {
      const snapshot = [];
      for (const e of s.active.table) if (e.key !== 0) snapshot.push(e.key - 1);
      for (const id of snapshot) {
        if (id < s.fillStart) {
          const gi = s.idGlyph[id];
          if (gi >= 0) tickText(gi, frame);
          continue;
        }
        const pos = id - s.addBase;
        if (pos < 0 || pos >= s.addKind.length) continue;
        switch (s.addKind[pos]) {
          case ADD_RAIN: {
            const d = s.rainDrops[s.addIndex[pos]];
            if (d.active && moveRain(d)) { s.rainAvail.push(s.addIndex[pos]); s.active.discard(id); }
            break;
          }
          case ADD_SPARK: {
            const sp = s.sparks[s.addIndex[pos]];
            if (!sp.active) continue;
            moveSpark(sp);
            if (frame - sp.startFrame >= SPARK_FRAMES * SPARK_DUR - 1) {
              sp.active = false; sp.visible = false;
              s.sparkAvail.push(s.addIndex[pos]);
              s.active.discard(id);
            }
            break;
          }
          case ADD_STRIKE: {
            const st = s.strikes[s.addIndex[pos]];
            if (st.phase === S_FLASH) {
              if (frame === st.flashStart + FLASH_FRAMES * FLASH_DUR - 1) { st.phase = S_FADE; st.fadeStart = frame + 1; }
            } else if (st.phase === S_FADE) {
              if (frame >= st.fadeStart + STRIKE_FADE_NUM * STRIKE_FADE_DUR - 1) {
                st.visible = false; st.phase = S_HIDDEN;
                makeCharGlow(st.col, st.row);
                s.strikeAvail.push(s.addIndex[pos]);
                if (s.addIndex[pos] === s.strikeEnd) { s.strikeInProgress = false; s.strikeEnd = -1; }
              }
            }
            break;
          }
        }
      }
      s.dead.init();
      for (const e of s.active.table) if (e.key !== 0 && !charActive(e.key - 1)) s.dead.add(e.key - 1);
      for (const e of s.dead.table) if (e.key !== 0) s.active.discard(e.key - 1);
      s.active.reconcile();
    }

    function charActive(id) {
      if (id < s.fillStart) { const gi = s.idGlyph[id]; return gi >= 0 && s.tScene[gi] !== T_NONE; }
      const pos = id - s.addBase;
      if (pos < 0 || pos >= s.addKind.length) return false;
      switch (s.addKind[pos]) {
        case ADD_RAIN: return s.rainDrops[s.addIndex[pos]].active;
        case ADD_SPARK: return s.sparks[s.addIndex[pos]].active;
        case ADD_STRIKE: { const p = s.strikes[s.addIndex[pos]].phase; return p === S_FLASH || p === S_FADE; }
        default: return false;
      }
    }

    function tickText(i, frame) {
      const scene = s.tScene[i];
      if (scene === T_NONE) return;
      if (frame < s.tStart[i]) return;
      const u = frame - s.tStart[i] + 1;
      if (u < textTicks(scene)) return;
      if (scene === T_UNFADE) s.rest[i] = s.vis[i];
      else if (scene === T_FADE) {
        s.rest[i] = s.storm[i];
        if (s.fadeComplete === 0) { s.fadeComplete = frame; s.phase = PH_STORM; }
      } else s.rest[i] = s.storm[i];
      s.tScene[i] = T_NONE;
    }

    function textTicks(scene) {
      switch (scene) {
        case T_FADE: case T_UNFADE: return TEXT_FADE_FRAMES * TEXT_FADE_DUR;
        case T_GLOW: return TEXT_GLOW_FRAMES * TEXT_GLOW_DUR;
        case T_FLASH: return FLASH_FRAMES * FLASH_DUR;
        default: return 0;
      }
    }

    function moveRain(d) {
      if (d.maxSteps === 0 || d.step >= d.maxSteps || d.total === 0) {
        d.col = roundEven(d.endCol); d.row = roundEven(d.endRow);
        d.active = false; d.visible = false; return true;
      }
      d.step++;
      const factor = d.step / d.maxSteps;
      const dd = factor * d.total;
      let t = dd / d.total;
      if (t > 1) t = 1;
      const u = 1 - t;
      d.col = roundEven(u * d.startCol + t * d.endCol);
      d.row = roundEven(u * d.startRow + t * d.endRow);
      if (d.step >= d.maxSteps) { d.active = false; d.visible = false; return true; }
      return false;
    }

    function moveSpark(sp) {
      if (sp.step < sp.maxSteps && sp.total > 0) {
        sp.step++;
        const r = sp.step / sp.maxSteps;
        const inv = 1 - r;
        const factor = 1 - inv * inv * inv * inv * inv;
        const dd = factor * sp.total;
        const t = dd / sp.total;
        const u = 1 - t;
        sp.col = roundEven(u * u * sp.originCol + 2 * u * t * sp.ctrlCol + t * t * sp.endCol);
        sp.row = roundEven(u * u * sp.originRow + 2 * u * t * sp.ctrlRow + t * t * sp.endRow);
      }
    }

    function makeCharGlow(col, row) {
      if (col < 1 || col > s.width || row < 1 || row > s.height) return;
      const idx = s.cell[(row - 1) * s.width + (col - 1)];
      if (idx < 0) return;
      s.tScene[idx] = T_GLOW;
      s.tStart[idx] = s.tick + 1;
      s.pendingGlow.push(idx);
    }

    function anyActive() {
      for (const e of s.active.table) if (e.key !== 0) return true;
      return false;
    }

    function render(dst) {
      const style = TC().style;
      dst.clear();
      for (let i = 0; i < s.n; i++) {
        dst.setGlyph(s.col[i] - 1, s.height - s.row[i], s.target.glyphs[i], style(textColor(i)));
      }
      const rainStyle = style(s.rain);
      for (let pos = 0; pos < s.addKind.length; pos++) {
        if (s.addKind[pos] === ADD_RAIN) {
          const d = s.rainDrops[s.addIndex[pos]];
          if (d.visible) dst.setRune(d.col - 1, s.height - d.row, d.symbol, rainStyle);
        } else if (s.addKind[pos] === ADD_STRIKE) {
          const st = s.strikes[s.addIndex[pos]];
          if (st.visible) dst.setRune(st.col - 1, s.height - st.row, st.symbol, style(strikeColor(st)));
        }
      }
      for (let i = 0; i < s.sparkOwned; i++) {
        const sp = s.sparks[i];
        if (!sp.visible) continue;
        dst.setRune(sp.col - 1, s.height - sp.row, sp.symbol, style(sparkColor(sp)));
      }
    }

    function textColor(i) {
      const scene = s.tScene[i];
      if (scene === T_NONE) return s.rest[i];
      const start = s.tStart[i], frame = s.tick;
      if (frame < start - 1) return s.rest[i];
      const pal = textPalette(scene, i);
      if (frame === start - 1) return s.colAt(pal, 0);
      const u = Math.max(frame - start + 1, 1);
      switch (scene) {
        case T_FLASH: return s.colAt(pal, flashFrame(u));
        case T_GLOW: return s.colAt(pal, Math.min(Math.trunc((u - 1) / TEXT_GLOW_DUR), TEXT_GLOW_FRAMES - 1));
        default: return s.colAt(pal, Math.min(Math.trunc((u - 1) / TEXT_FADE_DUR), TEXT_FADE_FRAMES - 1));
      }
    }
    s.colAt = (pal, k) => pal[0][pal[1] + k];
    function textPalette(scene, i) {
      switch (scene) {
        case T_FADE: return [s.fade, i * TEXT_FADE_FRAMES];
        case T_GLOW: return [s.glow, i * TEXT_GLOW_FRAMES];
        case T_FLASH: return [s.flash, i * FLASH_FRAMES];
        default: return [s.unfade, i * TEXT_FADE_FRAMES];
      }
    }

    function strikeColor(st) {
      switch (st.phase) {
        case S_STATIC: return s.bolt;
        case S_FLASH: {
          const u = Math.max(s.tick - st.flashStart + 1, 1);
          return s.strikeFlash[flashFrame(u)];
        }
        case S_FADE: {
          const start = st.fadeStart;
          if (s.tick === start - 1) return s.strikeFade[0];
          const u = Math.max(s.tick - start + 1, 1);
          return s.strikeFade[Math.min(Math.trunc((u - 1) / STRIKE_FADE_DUR), STRIKE_FADE_NUM - 1)];
        }
        default: return s.bolt;
      }
    }

    function sparkColor(sp) {
      const u = Math.max(s.tick - sp.startFrame + 1, 1);
      return s.sparkGlow[easedFrame(u, SPARK_FRAMES, SPARK_DUR, 0, true)];
    }

    function buildIDs(rows) {
      const lines = s.target.text.split("\n");
      const lineEnd = new Array(lines.length).fill(0);
      for (const g of s.target.glyphs) if (g.y < lineEnd.length) lineEnd[g.y] = Math.max(lineEnd[g.y], g.x + g.width);
      let maxLine = 0;
      for (const e of lineEnd) maxLine = Math.max(maxLine, e);
      const pad = Math.max(0, s.width - maxLine);
      const origWidth = new Array(lines.length);
      let maxOrig = 1;
      lineEnd.forEach((end, i) => { origWidth[i] = Math.max(0, end - pad); maxOrig = Math.max(maxOrig, origWidth[i]); });
      let occupied = 0;
      for (const g of s.target.glyphs) occupied += g.width;
      s.fillStart = rows * maxOrig;
      s.addBase = s.fillStart + (s.width * s.height - occupied);
      s.idGlyph = new Int32Array(s.addBase).fill(-1);
      s.glyphID = new Int32Array(s.n).fill(-1);
      let offset = 0;
      for (let y = 0; y < lines.length; y++) {
        s.target.glyphs.forEach((g, i) => {
          if (g.y !== y) return;
          const id = offset + (g.x - pad);
          if (id >= 0 && id < s.idGlyph.length) { s.idGlyph[id] = i; s.glyphID[i] = id; }
        });
        offset += origWidth[y];
      }
      const order = [];
      for (let i = 0; i < s.n; i++) order.push(i);
      for (let i = 1; i < order.length; i++) {
        const v = order[i];
        let j = i - 1;
        while (j >= 0 && (s.row[order[j]] < s.row[v] || (s.row[order[j]] === s.row[v] && s.col[order[j]] > s.col[v]))) {
          order[j + 1] = order[j]; j--;
        }
        order[j + 1] = v;
      }
      s.glyphOrder = order;
      s.active.init(); s.dead.init();
      s.addKind = []; s.addIndex = []; s.rainID = []; s.sparkID = []; s.strikeID = [];
      s.pendingGlow = [];
    }

    function logAdd(kind, index) { s.addKind.push(kind); s.addIndex.push(index); }

    return { init, step, reset };
  }

  globalThis.TARANG_EFFECTS = globalThis.TARANG_EFFECTS || {};
  globalThis.TARANG_EFFECTS.thunderstorm = Thunderstorm;
})();
