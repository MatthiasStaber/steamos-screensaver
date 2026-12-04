// LaserEtch — faithful JS port of tarang effects/laseretch.go (MIT, vyrx-dev/tarang),
// itself a port of terminaltexteffects' LaserEtch. Classic script; sets
// globalThis.TARANG_EFFECTS.laseretch(opts). opts: { durationNs, gradient: [Color],
// beamColor: Color }. Defaults = tarang defaults.
(function () {
  "use strict";
  const C = globalThis.TarangCore;
  const hex = C.mustHex, rgb = C.rgb, UNSET = C.UNSET;
  const TICK_RATE = 60, SECOND = 1e9;

  // ---- Python random (MT19937 + init_by_array, _randbelow, random()) ----
  class PyRand {
    constructor(seed) {
      this.mt = new Uint32Array(624); this.mti = 625;
      if (seed !== undefined) this.seed(seed);
    }
    clone() { const r = new PyRand(); r.mt.set(this.mt); r.mti = this.mti; return r; }
    initGenrand(s) {
      const mt = this.mt; mt[0] = s >>> 0;
      for (let i = 1; i < 624; i++) {
        const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
        mt[i] = (Math.imul(1812433253, p) + i) >>> 0;
      }
      this.mti = 624;
    }
    seed(seed) {
      let n = BigInt(seed); if (n < 0n) n = -n;
      const key = [];
      while (n > 0n) { key.push(Number(n & 0xffffffffn)); n >>= 32n; }
      if (key.length === 0) key.push(0);
      this.initGenrand(19650218);
      const mt = this.mt;
      let i = 1, j = 0, k = Math.max(624, key.length);
      for (; k; k--) {
        const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
        mt[i] = ((mt[i] ^ Math.imul(p, 1664525)) + key[j] + j) >>> 0;
        i++; j++;
        if (i >= 624) { mt[0] = mt[623]; i = 1; }
        if (j >= key.length) j = 0;
      }
      for (k = 623; k; k--) {
        const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
        mt[i] = ((mt[i] ^ Math.imul(p, 1566083941)) - i) >>> 0;
        i++;
        if (i >= 624) { mt[0] = mt[623]; i = 1; }
      }
      mt[0] = 0x80000000;
    }
    uint32() {
      const mt = this.mt;
      if (this.mti >= 624) {
        let kk = 0, y;
        for (; kk < 624 - 397; kk++) {
          y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff);
          mt[kk] = mt[kk + 397] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0);
        }
        for (; kk < 623; kk++) {
          y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff);
          mt[kk] = mt[kk + (397 - 624)] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0);
        }
        y = (mt[623] & 0x80000000) | (mt[0] & 0x7fffffff);
        mt[623] = mt[396] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0);
        this.mti = 0;
      }
      let y = mt[this.mti++];
      y ^= y >>> 11;
      y = (y ^ ((y << 7) & 0x9d2c5680)) >>> 0;
      y = (y ^ ((y << 15) & 0xefc60000)) >>> 0;
      y ^= y >>> 18;
      return y >>> 0;
    }
    getrandbits(k) { return this.uint32() >>> (32 - k); } // k in 1..32
    below(n) {
      if (n <= 0) return 0;
      const k = 32 - Math.clz32(n);
      let r = this.getrandbits(k);
      while (r >= n) r = this.getrandbits(k);
      return r;
    }
    float64() {
      const a = this.uint32() >>> 5, b = this.uint32() >>> 6;
      return (a * 67108864.0 + b) / 9007199254740992.0;
    }
  }

  // ---- helpers (tte_helpers.go etc.) ----
  function roundEven(v) {
    const r = Math.round(v);
    return (Math.abs(v % 1) === 0.5 && r % 2 !== 0) ? r - 1 : r;
  }
  function lerpChannel(a, b, f) {
    const v = roundEven(a + (b - a) * f);
    return v < 0 ? 0 : v > 255 ? 255 : v;
  }
  function lerpColor(a, b, f) { return rgb(lerpChannel(a.r, b.r, f), lerpChannel(a.g, b.g, f), lerpChannel(a.b, b.b, f)); }
  function buildSpectrum(stops, steps) {
    const dst = [];
    if (stops.length === 0) return dst;
    if (stops.length === 1) return [stops[0]];
    dst.push(stops[0]);
    for (let pair = 0; pair < stops.length - 1; pair++) {
      let sc = 1;
      if (steps.length > 0) sc = pair < steps.length ? steps[pair] : steps[steps.length - 1];
      if (sc < 1) sc = 1;
      const a = stops[pair], b = stops[pair + 1];
      for (let i = 1; i < sc; i++) dst.push(lerpColor(a, b, i / sc));
      dst.push(b);
    }
    return dst;
  }
  function buildLoopSpectrum(stops, steps) {
    const dst = [];
    if (stops.length === 0) return dst;
    if (stops.length === 1) return [stops[0]];
    if (steps < 1) steps = 1;
    dst.push(stops[0]);
    for (let pair = 0; pair < stops.length; pair++) {
      const a = stops[pair], b = stops[(pair + 1) % stops.length];
      for (let i = 1; i < steps; i++) dst.push(lerpColor(a, b, i / steps));
      dst.push(b);
    }
    return dst;
  }
  function spectrumAt(spec, frac) {
    if (spec.length === 0) return UNSET;
    if (frac <= 0) return spec[0];
    if (frac >= 1) return spec[spec.length - 1];
    let idx = roundEven(frac * (spec.length - 1));
    if (idx < 0) idx = 0; else if (idx >= spec.length) idx = spec.length - 1;
    return spec[idx];
  }
  // Vertical gradient: TTE rows count bottom-up, so the top row gets fraction 1.
  function verticalColor(spec, y, minY, maxY) {
    if (maxY <= minY) return spectrumAt(spec, 1);
    return spectrumAt(spec, (maxY - y) / (maxY - minY));
  }
  function scaleTargetTick(elapsed, duration, totalTicks) {
    if (duration > 0 && totalTicks > 0) {
      const last = totalTicks - 1;
      if (elapsed >= duration) return last;
      let t = Math.floor((elapsed / duration) * last);
      if (t >= last) t = last - 1;
      if (t < 0) t = 0;
      return t;
    }
    return Math.trunc((elapsed * TICK_RATE) / SECOND);
  }
  function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
  function approxLength(ax, ay, cx, cy, bx, by, depth) {
    const chord = dist(ax, ay, bx, by);
    const polygon = dist(ax, ay, cx, cy) + dist(cx, cy, bx, by);
    if (depth >= 12 || polygon - chord <= 1e-4) return (polygon + chord) / 2;
    const abx = (ax + cx) / 2, aby = (ay + cy) / 2, bcx = (cx + bx) / 2, bcy = (cy + by) / 2;
    const acx = (abx + bcx) / 2, acy = (aby + bcy) / 2;
    return approxLength(ax, ay, abx, aby, acx, acy, depth + 1) + approxLength(acx, acy, bcx, bcy, bx, by, depth + 1);
  }
  function curveLength(ax, ay, cx, cy, bx, by) { return approxLength(ax, ay * 2, cx, cy * 2, bx, by * 2, 0); }
  function bezierPoint(ax, ay, cx, cy, bx, by, t) {
    const u = 1 - t, aa = u * u, q = (2 * u) * t, rr = t * t;
    return [aa * ax + q * cx + rr * bx, aa * ay + q * cy + rr * by];
  }

  // ---- constants ----
  const FINAL_STEPS = 8, COOL_STEPS = 8, BEAM_STEPS = 6, SPARK_FRAMES = 7, SPAWN_TICKS = 3,
    SPAWN_FRAMES = 18, SPAWN_DUR = SPAWN_FRAMES * SPAWN_TICKS, SPARK_FRAMES_NO = 20,
    SPARK_DUR = SPARK_FRAMES_NO * SPARK_FRAMES, ETCH_DELAY = 1, MOUNT_ROWS_ABOVE = 4,
    PARTICLES = 2000, SPARK_SPEED = 0.3, SPARK_COL_RANGE = 20, SPARK_ROW_MIN = -10, SPARK_ROW_MAX = 20;
  const DEFAULT_STOPS = [hex("#8A008A"), hex("#00D1FF"), hex("#ffffff")];
  const DEFAULT_BEAM = [hex("#ffffff"), hex("#376cff")];
  const COOL_STOPS = [hex("#ffe680"), hex("#ff7b00")];
  const SPARK_STOPS = [hex("#ffffff"), hex("#ffe680"), hex("#ff7b00"), hex("#1a0900")];
  const SPAWN_COLOR = hex("#ffe680");
  const SPARK_RATE = 0.8; // share of etched cells that throw a spark
  const SPARK_SYMBOLS = [".", ",", "*"];

  function lineSymbol(dx, dy) {
    let angle = Math.atan2(dy * 2, dx) * 180 / Math.PI;
    angle = angle % 180;
    if (angle < 0) angle += 180;
    if (angle < 22.5 || angle >= 157.5) return "-";
    if (angle < 67.5) return "/";
    if (angle < 112.5) return "|";
    return "\\";
  }
  function rasterCanonical(dst, col, row, endCol, endRow) {
    const cd = Math.abs(endCol - col), rd = -Math.abs(endRow - row);
    const cs = col > endCol ? -1 : 1, rs = row > endRow ? -1 : 1;
    let err = cd + rd;
    for (;;) {
      dst.push({ col, row });
      if (col === endCol && row === endRow) return dst;
      const d = 2 * err;
      if (d >= rd) { err += rd; col += cs; }
      if (d <= cd) { err += cd; row += rs; }
    }
  }
  function rasterLine(sc, sr, ec, er) {
    if (sc > ec || (sc === ec && sr > er)) return rasterCanonical([], ec, er, sc, sr).reverse();
    return rasterCanonical([], sc, sr, ec, er);
  }
  function glyphBounds(glyphs) {
    let minX = glyphs[0].x, maxX = glyphs[0].x + glyphs[0].width, minY = glyphs[0].y, maxY = glyphs[0].y;
    for (let i = 1; i < glyphs.length; i++) {
      const g = glyphs[i];
      minX = Math.min(minX, g.x); maxX = Math.max(maxX, g.x + g.width);
      minY = Math.min(minY, g.y); maxY = Math.max(maxY, g.y);
    }
    return { minX, maxX, minY, maxY };
  }

  function LaserEtch(opts) {
    opts = opts || {};
    const duration = opts.durationNs > 0 ? opts.durationNs : 0;
    const custom = Array.isArray(opts.gradient);
    const gradient = custom ? opts.gradient : DEFAULT_STOPS;
    const unstyled = custom && gradient.length === 0;
    const beamStops = opts.beamColor ? [opts.beamColor] : DEFAULT_BEAM;

    const l = {
      target: { glyphs: [], width: 0, height: 0 }, width: 0, height: 0,
      spectrum: [], finalColor: [], sparkSpectrum: [], beamSpectrum: [],
      etchCells: [], etchAt: 0, charDelay: 0,
      glyphVisible: [], glyphActive: [], spawnTick: [],
      particleSymbol: [], sparks: [], avail: [],
      beamCells: [], beamVisible: false, beamFrame: 0,
      centerCol: 0, mountRow: 0, activeCount: 0,
      rng: null, rngStart: null,
      elapsed: 0, totalTick: 0, tick: 0, drawnInitial: false, done: false,
    };

    function newSpark() {
      return { active: false, visible: false, symbol: " ", startCol: 0, startRow: 0, ctrlCol: 0, ctrlRow: 0,
        endCol: 0, endRow: 0, total: 0, maxSteps: 0, step: 0, sceneTick: 0, col: 0, row: 0 };
    }

    function buildEtchOrder(rng) {
      const glyphs = l.target.glyphs, n = glyphs.length;
      const { minX, maxX, minY, maxY } = glyphBounds(glyphs);
      const left = minX + 1, right = maxX;
      const bottom = l.height - maxY, top = l.height - minY;
      const w = right - left + 1, h = top - bottom + 1;
      const cellGlyph = new Array(w * h).fill(-1);
      glyphs.forEach((g, i) => {
        for (let k = 0; k < g.width; k++) cellGlyph[(l.height - g.y - bottom) * w + g.x - minX + k] = i;
      });
      const idGlyph = (id) => id < n ? id : cellGlyph[id - n];
      const cellChar = (col, row) => {
        const cx = col - left, cy = row - bottom;
        if (cx < 0 || cx >= w || cy < 0 || cy >= h) return -1;
        const cell = cy * w + cx;
        const gi = cellGlyph[cell];
        return gi >= 0 ? gi : n + cell;
      };
      const charCoord = (id) => {
        const gi = idGlyph(id);
        if (gi >= 0) { const g = glyphs[gi]; return [g.x + 1, l.height - g.y, g.width]; }
        const cell = id - n;
        return [left + cell % w, bottom + Math.trunc(cell / w), 1];
      };
      const inText = (col, row) => col >= left && col <= right && row >= bottom && row <= top;
      const visited = new Array(n + w * h).fill(false);
      const nextNeighbor = (id) => {
        const [col, row, width] = charCoord(id);
        const nb = [cellChar(col, row + 1), cellChar(col, row - 1),
          col > left ? cellChar(col - 1, row) : -1,
          col + width - 1 < right ? cellChar(col + width, row) : -1];
        const options = [];
        for (const x of nb) {
          if (x < 0 || visited[x]) continue;
          const [nc, nr] = charCoord(x);
          if (!inText(nc, nr)) continue;
          options.push(x);
        }
        if (options.length === 0) return -1;
        return options[rng.below(options.length)];
      };
      const startCol = left + rng.below(w);
      const startRow = bottom + rng.below(h);
      const start = cellChar(startCol, startRow);
      visited[start] = true;
      const order = [start], stack = [start];
      let current = start;
      while (stack.length > 0) {
        const next = nextNeighbor(current);
        if (next >= 0) { visited[next] = true; order.push(next); stack.push(next); current = next; continue; }
        current = stack.pop();
        if (stack.length > 0) current = stack[stack.length - 1];
      }
      const cells = [];
      for (const id of order) {
        const gi = idGlyph(id);
        if (gi >= 0) { const [col, row] = charCoord(id); cells.push({ glyph: gi, col, row }); }
      }
      const last = order[order.length - 1];
      if (idGlyph(last) < 0) { const [col, row] = charCoord(last); cells.push({ glyph: -1, col, row }); }
      return cells;
    }

    const pendingRemaining = () => l.etchAt < l.etchCells.length;

    function reset() {
      l.rng = l.rngStart ? l.rngStart.clone() : null;
      l.etchAt = 0; l.charDelay = 0; l.activeCount = 0; l.tick = 0; l.elapsed = 0;
      l.drawnInitial = false; l.done = l.target.glyphs.length === 0;
      l.beamVisible = false; l.beamFrame = 0; l.beamCells = [];
      for (let i = 0; i < l.glyphVisible.length; i++) { l.glyphVisible[i] = false; l.glyphActive[i] = false; l.spawnTick[i] = 0; }
      for (let i = 0; i < l.sparks.length; i++) l.sparks[i] = newSpark();
      l.avail = [];
      if (l.sparks.length) for (let i = 0; i < PARTICLES; i++) l.avail.push(i);
    }

    function init(target, seed) {
      l.target = target; l.width = target.width; l.height = target.height; l.totalTick = 0;
      const n = target.glyphs.length;
      if (n === 0 || l.width <= 0 || l.height <= 0) { reset(); return; }
      l.spectrum = buildSpectrum(gradient, [FINAL_STEPS]);
      const { minY, maxY } = glyphBounds(target.glyphs);
      l.finalColor = target.glyphs.map(g => unstyled ? UNSET : verticalColor(l.spectrum, g.y, minY, maxY));
      l.sparkSpectrum = buildSpectrum(SPARK_STOPS, [3, 8, 8]);
      l.beamSpectrum = buildLoopSpectrum(beamStops, BEAM_STEPS);
      l.centerCol = 1 + Math.trunc((l.width - 1) / 2);
      l.mountRow = l.height + MOUNT_ROWS_ABOVE;
      const rng = new PyRand(seed);
      l.etchCells = buildEtchOrder(rng);
      l.particleSymbol = [];
      for (let i = 0; i < PARTICLES; i++) l.particleSymbol.push(SPARK_SYMBOLS[rng.below(SPARK_SYMBOLS.length)]);
      l.sparks = Array.from({ length: PARTICLES }, newSpark);
      l.glyphVisible = new Array(n).fill(false);
      l.glyphActive = new Array(n).fill(false);
      l.spawnTick = new Array(n).fill(0);
      l.rngStart = rng.clone();
      reset();
      while (pendingRemaining() || l.activeCount > 0) advanceTick();
      l.totalTick = l.tick;
      reset();
    }

    function targetTick() {
      if (duration > 0) return scaleTargetTick(l.elapsed, duration, l.totalTick) + 1;
      return scaleTargetTick(l.elapsed + Math.trunc(SECOND / (2 * TICK_RATE)), 0, 0) + 1;
    }

    function advanceTick() {
      l.tick++;
      if (l.charDelay === 0) {
        if (pendingRemaining()) etchNext();
        l.charDelay = ETCH_DELAY;
      } else l.charDelay--;
      if (pendingRemaining()) { l.beamFrame++; l.beamVisible = true; } else l.beamVisible = false;
      update();
    }

    function etchNext() {
      const cell = l.etchCells[l.etchAt++];
      if (cell.glyph >= 0) {
        l.glyphVisible[cell.glyph] = true; l.glyphActive[cell.glyph] = true;
        l.spawnTick[cell.glyph] = 0; l.activeCount++;
      }
      buildBeam(cell.col, cell.row);
      // changed from TTE (one spark per etched cell felt too busy): skip some sparks
      if (SPARK_RATE >= 1 || l.rng.float64() < SPARK_RATE) emitSpark(cell.col, cell.row);
    }

    function buildBeam(col, row) {
      const cells = rasterLine(col, row, l.centerCol, l.mountRow);
      const symbol = lineSymbol(l.centerCol - col, l.mountRow - row);
      let lit = 0;
      l.beamCells = [];
      for (const c of cells) {
        if (c.col < 1 || c.col > l.width || c.row < 1 || c.row > l.height) continue;
        l.beamCells.push({ col: c.col, row: c.row, symbol: lit === 0 ? "*" : symbol, index: lit });
        lit++;
      }
    }

    function emitSpark(col, row) {
      if (l.avail.length === 0) return;
      const id = l.avail.pop();
      const fallCol = col - SPARK_COL_RANGE + l.rng.below(2 * SPARK_COL_RANGE + 1);
      const ctrlRow = row + SPARK_ROW_MIN + l.rng.below(SPARK_ROW_MAX - SPARK_ROW_MIN + 1);
      const s = l.sparks[id];
      s.active = true; s.visible = true; s.symbol = l.particleSymbol[id];
      s.startCol = col; s.startRow = row; s.endCol = fallCol; s.endRow = 1;
      s.ctrlCol = fallCol; s.ctrlRow = ctrlRow;
      s.total = curveLength(col, row, fallCol, ctrlRow, fallCol, 1);
      s.maxSteps = roundEven(s.total / SPARK_SPEED);
      s.step = 0; s.sceneTick = 0; s.col = col; s.row = row;
      l.activeCount++;
    }

    function update() {
      for (let i = 0; i < l.sparks.length; i++) {
        const s = l.sparks[i];
        if (!s.active) continue;
        moveSpark(s);
        s.sceneTick++;
        if (s.sceneTick >= SPARK_DUR) { s.active = false; s.visible = false; l.avail.push(i); l.activeCount--; }
      }
      for (let gi = 0; gi < l.glyphActive.length; gi++) {
        if (!l.glyphActive[gi]) continue;
        l.spawnTick[gi]++;
        if (l.spawnTick[gi] >= SPAWN_DUR) { l.glyphActive[gi] = false; l.activeCount--; }
      }
    }

    function moveSpark(s) {
      if (s.maxSteps === 0) { s.col = s.endCol; s.row = s.endRow; return; }
      if (s.step < s.maxSteps) s.step++;
      const factor = Math.sin((s.step / s.maxSteps) * Math.PI / 2);
      const t = (factor * s.total) / s.total;
      const [x, y] = bezierPoint(s.startCol, s.startRow, s.ctrlCol, s.ctrlRow, s.endCol, s.endRow, t);
      s.col = roundEven(x); s.row = roundEven(y);
    }

    function coolColor(gi, index) {
      if (index <= COOL_STEPS) return lerpColor(COOL_STOPS[0], COOL_STOPS[1], index / COOL_STEPS);
      return lerpColor(COOL_STOPS[1], l.finalColor[gi], (index - COOL_STEPS) / COOL_STEPS);
    }

    function render(dst) {
      dst.clear(C.EMPTY_STYLE);
      const glyphs = l.target.glyphs;
      for (let gi = 0; gi < glyphs.length; gi++) {
        if (!l.glyphVisible[gi]) continue;
        const g = glyphs[gi];
        let fg = UNSET;
        if (l.glyphActive[gi]) {
          const step = Math.max(l.spawnTick[gi] - 1, 0);
          const index = Math.min(Math.trunc(step / SPAWN_TICKS), SPAWN_FRAMES - 1);
          if (index === 0) { dst.setRune(g.x, g.y, "^", C.style(SPAWN_COLOR)); continue; }
          if (!unstyled) fg = coolColor(gi, index - 1);
        } else if (!unstyled) fg = l.finalColor[gi];
        dst.setGlyph(g.x, g.y, g, C.style(fg));
      }
      for (const s of l.sparks) {
        if (!s.visible) continue;
        const index = Math.min(Math.trunc(Math.max(s.sceneTick - 1, 0) / SPARK_FRAMES), SPARK_FRAMES_NO - 1);
        dst.setRune(s.col - 1, l.height - s.row, s.symbol, C.style(l.sparkSpectrum[index]));
      }
      if (!l.beamVisible) return;
      const offset = Math.trunc(l.beamFrame / 3), n = l.beamSpectrum.length;
      for (const c of l.beamCells) {
        dst.setRune(c.col - 1, l.height - c.row, c.symbol, C.style(l.beamSpectrum[(c.index + offset) % n]));
      }
    }

    function step(dt, dst) {
      if (l.target.glyphs.length === 0) {
        if (l.drawnInitial) return [false, true];
        dst.clear(C.EMPTY_STYLE); l.drawnInitial = true; l.done = true; return [true, true];
      }
      if (l.done && l.drawnInitial) return [false, true];
      if (dt > 0) l.elapsed += dt;
      if (duration > 0 && l.totalTick <= 1) {
        let changed = false;
        if (!l.drawnInitial) {
          l.drawnInitial = true;
          if (l.totalTick === 1) advanceTick();
          changed = true;
        }
        if (l.elapsed >= duration) { l.done = true; render(dst); return [changed, true]; }
        if (changed) render(dst);
        return [changed, false];
      }
      const tt = targetTick();
      if (tt <= l.tick && l.drawnInitial) return [false, false];
      if (!l.drawnInitial) l.drawnInitial = true;
      while (l.tick < tt && l.tick < l.totalTick) advanceTick();
      if (l.tick >= l.totalTick) l.done = true;
      render(dst);
      return [true, l.done];
    }

    return { init, step, reset };
  }

  globalThis.TARANG_EFFECTS = globalThis.TARANG_EFFECTS || {};
  globalThis.TARANG_EFFECTS.laseretch = LaserEtch;
})();
