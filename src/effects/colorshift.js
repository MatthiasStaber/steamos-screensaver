// Port of tarang effects/colorshift.go (github.com/vyrx-dev/tarang, MIT), itself a port of
// terminaltexteffects' ColorShift. Defaults only: radial travel, TTE rainbow, 3 cycles + final fade.
// One change: tarang only reports "done" when a duration is set; here the finite run reports
// done when its last tick is reached (after holding the final stripes 3 s), so the screensaver
// moves on to the next effect.
(function () {
  "use strict";
  const C = () => globalThis.TarangCore;
  const TICK_RATE = 60, SECOND = 1e9;
  const GRADIENT_STEPS = 12, GRADIENT_FRAMES = 2, CYCLES = 3, FINAL_STEPS = 8;
  const HOLD_TICKS = 3 * TICK_RATE; // changed: keep the final stripes on screen 3 s longer

  function rte(x) {
    const r = Math.round(x);
    if (r - x === 0.5 && r % 2 !== 0) return r - 1;
    return r;
  }
  function rgb(r, g, b) { return { r, g, b, set: true }; }
  function hex(h) { return rgb(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)); }
  const STOPS = ["#e81416", "#ffa500", "#faeb36", "#79c314", "#487de7", "#4b369d", "#70369d"].map(hex);

  function lerpCh(a, b, f) { const v = rte(a + (b - a) * f); return v < 0 ? 0 : v > 255 ? 255 : v; }
  function lerp(a, b, f) { return rgb(lerpCh(a.r, b.r, f), lerpCh(a.g, b.g, f), lerpCh(a.b, b.b, f)); }
  function buildSpectrum(stops, steps) {
    if (stops.length === 0) return [];
    if (stops.length === 1) return [stops[0]];
    const dst = [stops[0]];
    for (let pair = 0; pair < stops.length - 1; pair++) {
      const n = Math.max(1, steps);
      for (let i = 1; i < n; i++) dst.push(lerp(stops[pair], stops[pair + 1], i / n));
      dst.push(stops[pair + 1]);
    }
    return dst;
  }
  function buildLoopSpectrum(stops, steps) {
    if (stops.length === 0) return [];
    if (stops.length === 1) return [stops[0]];
    const dst = [stops[0]];
    for (let pair = 0; pair < stops.length; pair++) {
      const a = stops[pair], b = stops[(pair + 1) % stops.length], n = Math.max(1, steps);
      for (let i = 1; i < n; i++) dst.push(lerp(a, b, i / n));
      dst.push(b);
    }
    return dst;
  }
  function spectrumAt(sp, frac) {
    if (sp.length === 0) return { r: 0, g: 0, b: 0, set: false };
    if (frac <= 0) return sp[0];
    if (frac >= 1) return sp[sp.length - 1];
    let idx = rte(frac * (sp.length - 1));
    if (idx < 0) idx = 0; else if (idx >= sp.length) idx = sp.length - 1;
    return sp[idx];
  }
  function hypot(p, q) {
    p = Math.abs(p); q = Math.abs(q);
    if (p < q) { const t = p; p = q; q = t; }
    if (p === 0) return 0;
    q = q / p;
    return p * Math.sqrt(1 + q * q);
  }
  function mod(v, n) { if (n <= 0) return 0; v %= n; return v < 0 ? v + n : v; }
  function boundaryIndex(offset, length) {
    if (length <= 0 || offset <= 0) return 0;
    return Math.min(Math.trunc((offset - 1) / GRADIENT_FRAMES), length - 1);
  }
  function radialShift(g, minX, maxX, minY, maxY, paletteLen) {
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    // Go: float64((maxY-minY)/2) is integer division
    const maxD = hypot((maxX - minX) / 2, Math.trunc((maxY - minY) / 2) * 2);
    if (maxD === 0) return 0;
    const d = hypot(g.x - cx, (g.y - cy) * 2);
    return Math.trunc(paletteLen * (d / maxD));
  }

  function colorshift() {
    const c = { target: null, palettes: [], finals: [], paletteLen: 0, finalLen: 0, cycleTicks: 0, totalTick: 0,
      tick: 0, elapsed: 0, drawnInitial: false, done: false, endTick: 0 };

    function reset() { c.tick = 0; c.elapsed = 0; c.drawnInitial = false; c.done = c.target.glyphs.length === 0; }

    function init(target) {
      c.target = target; c.endTick = 0; c.palettes = []; c.finals = []; c.paletteLen = 0; c.finalLen = 0; c.cycleTicks = 0; c.totalTick = 0;
      const gl = target.glyphs, n = gl.length;
      if (n === 0 || target.width <= 0 || target.height <= 0) { reset(); return; }
      const spectrum = buildLoopSpectrum(STOPS, GRADIENT_STEPS);
      c.paletteLen = spectrum.length;
      c.finalLen = FINAL_STEPS + 1;
      c.cycleTicks = c.paletteLen * GRADIENT_FRAMES;
      c.totalTick = CYCLES * c.cycleTicks + c.finalLen * GRADIENT_FRAMES;
      const finalSpectrum = buildSpectrum(STOPS, GRADIENT_STEPS);
      let minX = gl[0].x, maxX = gl[0].x + gl[0].width - 1, minY = gl[0].y, maxY = gl[0].y;
      for (const g of gl.slice(1)) {
        if (g.x < minX) minX = g.x;
        if (g.x + g.width - 1 > maxX) maxX = g.x + g.width - 1;
        if (g.y < minY) minY = g.y;
        if (g.y > maxY) maxY = g.y;
      }
      gl.forEach((g, i) => {
        const shift = radialShift(g, minX, maxX, minY, maxY, c.paletteLen);
        const pal = new Array(c.paletteLen);
        for (let j = 0; j < c.paletteLen; j++) pal[j] = spectrum[mod(j + shift, c.paletteLen)];
        c.palettes[i] = pal;
        const frac = maxY > minY ? (maxY - g.y) / (maxY - minY) : 0;
        c.finals[i] = buildSpectrum([pal[c.paletteLen - 1], spectrumAt(finalSpectrum, frac)], FINAL_STEPS);
      });
      reset();
      if (c.totalTick > 0) { while (!c.done) advanceTick(); c.totalTick = c.tick; }
      c.endTick = c.totalTick + HOLD_TICKS;
      reset();
    }

    function advanceTick() { c.tick++; if (c.tick >= (c.endTick || c.totalTick)) c.done = true; }

    function targetTick() { return Math.trunc(((c.elapsed + Math.trunc(SECOND / (2 * TICK_RATE))) * TICK_RATE) / SECOND) + 1; }

    function frameAt(t) {
      const firstEnd = c.cycleTicks - 1;
      if (t < firstEnd) return [Math.min(Math.trunc(t / GRADIENT_FRAMES), c.paletteLen - 1), false];
      t -= firstEnd;
      if (t < c.cycleTicks) return [boundaryIndex(t, c.paletteLen), false];
      t -= c.cycleTicks;
      if (t < c.cycleTicks) return [boundaryIndex(t, c.paletteLen), false];
      t -= c.cycleTicks;
      return [boundaryIndex(t, c.finalLen), true];
    }

    function render(dst) {
      const t = Math.min(c.tick, c.totalTick); // during the hold: stay on the last frame
      const [index, final] = frameAt(Math.max(t - 1, 0));
      dst.clear(C().EMPTY_STYLE);
      c.target.glyphs.forEach((g, i) => {
        const fg = final ? c.finals[i][Math.min(index, c.finalLen - 1)] : c.palettes[i][Math.min(index, c.paletteLen - 1)];
        dst.setGlyph(g.x, g.y, g, C().style(fg));
      });
    }

    function step(dt, dst) {
      if (c.target.glyphs.length === 0) {
        if (c.drawnInitial) return [false, true];
        dst.clear(C().EMPTY_STYLE); c.drawnInitial = true; c.done = true; return [true, true];
      }
      if (c.done && c.drawnInitial) return [false, true];
      if (dt > 0) c.elapsed += dt;
      const tt = targetTick();
      if (!c.drawnInitial) {
        advanceTick(); c.drawnInitial = true;
        while (c.tick < tt && !c.done) advanceTick();
        render(dst); return [true, c.done];
      }
      if (tt <= c.tick) return [false, false];
      while (c.tick < tt && !c.done) advanceTick();
      render(dst);
      return [true, c.done];
    }

    return { init, step, reset };
  }

  globalThis.TARANG_EFFECTS = globalThis.TARANG_EFFECTS || {};
  globalThis.TARANG_EFFECTS.colorshift = colorshift;
})();
