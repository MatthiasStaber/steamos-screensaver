// Faithful port of tarang effects/fireworks.go (github.com/vyrx-dev/tarang, MIT).
(function () {
  "use strict";
  const M64 = (1n << 64n) - 1n;

  // ---- Go math/rand/v2 PCG + Rand ----
  function PCG(hi, lo) { this.hi = BigInt.asUintN(64, hi); this.lo = BigInt.asUintN(64, lo); }
  PCG.prototype.seed = function (a, b) { this.hi = BigInt.asUintN(64, a); this.lo = BigInt.asUintN(64, b); };
  const MUL = (2549297995355413924n << 64n) | 4865540595714422341n;
  const INC = (6364136223846793005n << 64n) | 1442695040888963407n;
  const M128 = (1n << 128n) - 1n;
  PCG.prototype.uint64 = function () {
    const s = ((((this.hi << 64n) | this.lo) * MUL) + INC) & M128;
    let hi = s >> 64n; const lo = s & M64;
    this.hi = hi; this.lo = lo;
    hi ^= hi >> 32n;
    hi = (hi * 0xda942042e4dd58b5n) & M64;
    hi ^= hi >> 48n;
    hi = (hi * (lo | 1n)) & M64;
    return hi;
  };
  function Rand(src) { this.src = src; }
  Rand.prototype.uint64n = function (n) {
    if ((n & (n - 1n)) === 0n) return this.src.uint64() & (n - 1n);
    let p = this.src.uint64() * n, hi = p >> 64n, lo = p & M64;
    if (lo < n) {
      const thresh = ((1n << 64n) - n) % n;
      while (lo < thresh) { p = this.src.uint64() * n; hi = p >> 64n; lo = p & M64; }
    }
    return hi;
  };
  Rand.prototype.intN = function (n) { return Number(this.uint64n(BigInt(n))); };
  Rand.prototype.float64 = function () { return Number(this.src.uint64() & ((1n << 53n) - 1n)) / 9007199254740992; };
  function newRNG(seed) { return new Rand(new PCG(seed, seed ^ 0x9e3779b97f4a7c15n)); }

  // ---- Go math helpers ----
  function rte(x) {
    const r = Math.round(x);
    if (r - x === 0.5 && r % 2 !== 0) return r - 1;
    return r;
  }
  function hypot(p, q) {
    p = Math.abs(p); q = Math.abs(q);
    if (p < q) { const t = p; p = q; q = t; }
    if (p === 0) return 0;
    q = q / p;
    return p * Math.sqrt(1 + q * q);
  }
  function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
  function rgb(r, g, b) { return { r, g, b, set: true }; }
  function hex(h) { return rgb(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)); }
  const UNSET = { r: 0, g: 0, b: 0, set: false };

  function lerpCh(a, b, f) { const v = rte(a + (b - a) * f); return v < 0 ? 0 : v > 255 ? 255 : v; }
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
      for (let i = 1; i < sc; i++) {
        const f = i / sc;
        dst.push(rgb(lerpCh(a.r, b.r, f), lerpCh(a.g, b.g, f), lerpCh(a.b, b.b, f)));
      }
      dst.push(b);
    }
    return dst;
  }
  function spectrumAt(sp, frac) {
    if (sp.length === 0) return UNSET;
    if (frac <= 0) return sp[0];
    if (frac >= 1) return sp[sp.length - 1];
    let idx = rte(frac * (sp.length - 1));
    if (idx < 0) idx = 0; else if (idx >= sp.length) idx = sp.length - 1;
    return sp[idx];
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
    return Math.trunc((elapsed * 60) / 1e9);
  }

  // ---- constants ----
  const VOLUME_RATIO = 0.05, LAUNCH_DELAY_BASE = 45, EXPLODE_DIST_RATIO = 0.2, EXPLODE_DIST_CAP = 15;
  const APEX_SPEED = 0.35, EXPLODE_SPEED_MIN = 0.2, EXPLODE_SPEED_MAX = 0.4, INPUT_SPEED = 0.6;
  const BLOOM_DROP_ROWS = 7, ROW_SCALE = 2.0, SYMBOL = "o", FINAL_GRAD_STEPS = 12, BLOOM_STEPS = 5;
  const BLOOM_FRAMES = BLOOM_STEPS * 2 + 1, FALL_STEPS = 15, FALL_FRAMES = FALL_STEPS + 1, FALL_FRAME_DUR = 10;
  const BEZIER_TOL = 1e-4, BEZIER_MAX_DEPTH = 12;
  const SHELL_COLORS = ["#88F7E2", "#44D492", "#F5EB67", "#FFA15C", "#FA233E"].map(hex);
  const FINAL_STOPS = ["#8A008A", "#00D1FF", "#FFFFFF"].map(hex);
  const WHITE = rgb(255, 255, 255);
  const P_APEX = 0, P_EXPLODE = 1, P_INPUT = 2, P_DONE = 3;
  const S_LAUNCH = 0, S_BLOOM = 1, S_FALL = 2, S_SETTLED = 3;

  function lineLength(ax, ay, bx, by) { return hypot(bx - ax, (by - ay) * ROW_SCALE); }
  function extrapolate(ox, oy, tx, ty, offset) {
    const dist = lineLength(ox, oy, tx, ty);
    if (dist === 0) return [tx, ty];
    const t = 1.0 + offset / dist;
    return [rte((1.0 - t) * ox + t * tx), rte((1.0 - t) * oy + t * ty)];
  }
  function bezApprox(ax, ay, bx, by, cx, cy, depth) {
    const chord = hypot(cx - ax, cy - ay);
    const poly = hypot(bx - ax, by - ay) + hypot(cx - bx, cy - by);
    if (depth >= BEZIER_MAX_DEPTH || poly - chord <= BEZIER_TOL) return (poly + chord) / 2.0;
    const abx = (ax + bx) / 2.0, aby = (ay + by) / 2.0, bcx = (bx + cx) / 2.0, bcy = (by + cy) / 2.0;
    const mx = (abx + bcx) / 2.0, my = (aby + bcy) / 2.0;
    return bezApprox(ax, ay, abx, aby, mx, my, depth + 1) + bezApprox(mx, my, bcx, bcy, cx, cy, depth + 1);
  }
  function quadLen(ax, ay, bx, by, cx, cy) {
    return bezApprox(ax, ay * ROW_SCALE, bx, by * ROW_SCALE, cx, cy * ROW_SCALE, 0);
  }
  function outExpo(t) { return t >= 1 ? 1 : 1.0 - Math.pow(2, -10.0 * t); }
  function outCirc(t) { const d = t - 1.0, v = 1.0 - d * d; return v <= 0 ? 0 : Math.sqrt(v); }
  function inOutQuart(t) {
    if (t < 0.5) { const t2 = t * t; return 8.0 * t2 * t2; }
    const u = -2.0 * t + 2.0, u2 = u * u; return 1.0 - (u2 * u2) / 2.0;
  }

  function fireworks(opts) {
    opts = opts || {};
    const duration = opts.duration > 0 ? opts.duration : 0;
    const customGradient = Array.isArray(opts.gradient);
    const gradient = customGradient ? opts.gradient : null;
    const customShells = opts.shells != null;
    const shellsOpt = customShells ? Math.max(1, opts.shells) : 0;

    const f = {
      target: null, seed: 0n, unstyled: false, totalTicks: 0, glyphs: [], shellRanges: [], active: [],
      rng: null, shellsLeft: 0, launchDelay: 0, tick: 0, elapsed: 0, drawnInitial: false, done: false,

      init(target, seed) {
        f.target = target; f.seed = BigInt.asUintN(64, BigInt(seed));
        const tg = target.glyphs, n = tg.length;
        if (n === 0 || target.width <= 0 || target.height <= 0) {
          f.glyphs = []; f.shellRanges = []; f.active = []; f.totalTicks = 0; f.reset(); return;
        }
        f.unstyled = customGradient && gradient.length === 0;
        const spectrum = buildSpectrum(customGradient ? gradient : FINAL_STOPS, [FINAL_GRAD_STEPS]);
        let minX = tg[0].x, maxX = tg[0].x + tg[0].width - 1;
        for (let i = 1; i < n; i++) {
          const g = tg[i];
          if (g.x < minX) minX = g.x;
          const ex = g.x + g.width - 1; if (ex > maxX) maxX = ex;
        }
        const spanX = maxX - minX;
        f.glyphs = new Array(n);
        f.shellRanges = [];
        if (customShells) {
          const ns = Math.max(1, Math.min(shellsOpt, n));
          for (let k = 0; k < ns; k++) {
            const s = Math.trunc(k * n / ns), e = Math.trunc((k + 1) * n / ns);
            if (e > s) f.shellRanges.push([s, e]);
          }
        } else {
          const vol = Math.max(1, rte(VOLUME_RATIO * n));
          for (let s = 0; s < n; s += vol) f.shellRanges.push([s, Math.min(s + vol, n)]);
        }
        const w = target.width, h = target.height, bottomY = h - 1;
        const explodeDist = Math.min(EXPLODE_DIST_CAP, Math.max(1, rte(w * EXPLODE_DIST_RATIO)));
        const rng = newRNG(f.seed);
        for (const [s, e] of f.shellRanges) {
          const originX = rng.intN(w);
          const firstY = tg[s].y;
          let originY = 0;
          if (firstY > 0) originY = rng.intN(firstY + 1);
          const circle = buildCircle(originX, originY, explodeDist);
          const shellColor = SHELL_COLORS[rng.intN(SHELL_COLORS.length)];
          let bloomPalette = new Array(BLOOM_FRAMES).fill(UNSET);
          if (!f.unstyled) {
            const r = buildSpectrum([shellColor, WHITE, shellColor], [BLOOM_STEPS]);
            for (let i = 0; i < BLOOM_FRAMES && i < r.length; i++) bloomPalette[i] = r[i];
          }
          const apexDist = (bottomY - originY) * ROW_SCALE;
          const apexMax = rte(apexDist / APEX_SPEED);
          for (let i = s; i < e; i++) {
            const g = tg[i];
            const ec = circle[rng.intN(circle.length)];
            const expSpeed = EXPLODE_SPEED_MIN + rng.float64() * (EXPLODE_SPEED_MAX - EXPLODE_SPEED_MIN);
            const bc = extrapolate(originX, originY, ec[0], ec[1], Math.trunc(explodeDist / 2));
            const bwx = bc[0], bwy = Math.min(bottomY, bc[1] + BLOOM_DROP_ROWS);
            const icx = bwx, icy = bottomY;
            const seg0 = lineLength(originX, originY, ec[0], ec[1]);
            const seg1 = quadLen(ec[0], ec[1], bc[0], bc[1], bwx, bwy);
            const expTotal = seg0 + seg1;
            const expMax = rte(expTotal / expSpeed);
            const inputDist = quadLen(bwx, bwy, icx, icy, g.x, g.y);
            const inputMax = rte(inputDist / INPUT_SPEED);
            const fg = {
              originX, originY, explodeX: ec[0], explodeY: ec[1], bloomCtrlX: bc[0], bloomCtrlY: bc[1],
              bloomX: bwx, bloomY: bwy, inputCtrlX: icx, inputCtrlY: icy, targetX: g.x, targetY: g.y,
              apexMaxSteps: apexMax, explodeSeg0Len: seg0, explodeSeg1Len: seg1, explodeTotalLen: expTotal,
              explodeMaxSteps: expMax, inputMaxSteps: inputMax, shellColor, finalColor: UNSET,
              bloomColors: bloomPalette, fallColors: new Array(FALL_FRAMES).fill(UNSET),
              stShell: null, stWhite: null, stFinal: null, stBloom: null, stFall: null,
            };
            if (!f.unstyled) {
              const frac = spanX > 0 ? (g.x - minX) / spanX : 0.0;
              const fc = spectrumAt(spectrum, frac);
              fg.finalColor = fc;
              const r = buildSpectrum([shellColor, fc], [FALL_STEPS]);
              for (let k = 0; k < FALL_FRAMES && k < r.length; k++) fg.fallColors[k] = r[k];
            }
            // precomputed styles (avoid per-frame allocation)
            const sty = (c) => ({ fg: f.unstyled ? UNSET : c, bg: UNSET, attr: 0 });
            fg.stShell = sty(shellColor); fg.stWhite = sty(WHITE); fg.stFinal = sty(fg.finalColor);
            fg.stBloom = fg.bloomColors.map(sty); fg.stFall = fg.fallColors.map(sty);
            f.glyphs[i] = fg;
          }
        }
        f.active = [];
        if (!f.rng) f.rng = new Rand(new PCG(0n, 0n));
        f.totalTicks = 0;
        if (duration > 0) {
          f.reset();
          while (!f.done && f.tick < 30000) f.advanceTick();
          f.totalTicks = f.tick;
        }
        f.reset();
      },

      reset() {
        if (f.rng) f.rng.src.seed(f.seed ^ 0x517cc1b727220a95n, f.seed ^ 0x9e3779b97f4a7c15n);
        f.shellsLeft = f.shellRanges.length;
        f.launchDelay = 0; f.tick = 0; f.elapsed = 0; f.drawnInitial = false;
        f.done = f.glyphs.length === 0; f.active = [];
        const bottomY = Math.max(0, (f.target ? f.target.height : 0) - 1);
        for (const g of f.glyphs) {
          g.visible = false; g.layer = 2; g.cellX = g.originX; g.cellY = bottomY;
          g.pathStage = P_APEX; g.pathStep = 0; g.sceneStage = S_LAUNCH; g.launchTick = 0;
          g.fallFrame = 0; g.fallTicks = 0; g.drawScene = S_LAUNCH; g.drawFrame = 0; g.drawIsWhite = false;
        }
      },

      step(dt, dst) {
        if (f.glyphs.length === 0) {
          if (f.drawnInitial) return [false, true];
          dst.clear(); f.drawnInitial = true; f.done = true; return [true, true];
        }
        if (f.done && f.drawnInitial) return [false, true];
        if (dt > 0) f.elapsed += dt;
        const targetTick = scaleTargetTick(f.elapsed, duration, f.totalTicks);
        if (!f.drawnInitial) {
          f.advanceTick(); f.drawnInitial = true;
          while (f.tick <= targetTick && !f.done) f.advanceTick();
          f.render(dst); return [true, f.done];
        }
        if (targetTick < f.tick) return [false, false];
        while (f.tick <= targetTick && !f.done) f.advanceTick();
        f.render(dst); return [true, f.done];
      },

      advanceTick() {
        f.tick++;
        if (f.shellsLeft > 0 && f.launchDelay <= 0) {
          f.shellsLeft--;
          const [s, e] = f.shellRanges[f.shellsLeft];
          for (let i = s; i < e; i++) { f.glyphs[i].visible = true; f.active.push(i); }
          f.launchDelay = Math.trunc(LAUNCH_DELAY_BASE * (0.5 + f.rng.float64()));
        }
        f.launchDelay--;
        const bottomY = Math.max(0, f.target.height - 1);
        let kept = 0;
        const act = f.active;
        for (let ai = 0; ai < act.length; ai++) {
          const idx = act[ai], g = f.glyphs[idx];
          switch (g.pathStage) {
            case P_APEX:
              if (g.apexMaxSteps <= 0 || g.pathStep >= g.apexMaxSteps) {
                g.cellX = g.originX; g.cellY = g.originY; g.pathStage = P_EXPLODE; g.pathStep = 0; g.sceneStage = S_BLOOM;
              } else {
                g.pathStep++;
                const factor = outExpo(g.pathStep / g.apexMaxSteps);
                const y = (1.0 - factor) * bottomY + factor * g.originY;
                g.cellX = g.originX; g.cellY = rte(y);
                if (g.pathStep >= g.apexMaxSteps) {
                  g.cellX = g.originX; g.cellY = g.originY; g.pathStage = P_EXPLODE; g.pathStep = 0; g.sceneStage = S_BLOOM;
                }
              }
              break;
            case P_EXPLODE:
              if (g.explodeMaxSteps <= 0 || g.explodeTotalLen === 0 || g.pathStep >= g.explodeMaxSteps) {
                g.cellX = g.bloomX; g.cellY = g.bloomY; g.pathStage = P_INPUT; g.pathStep = 0;
                g.sceneStage = S_FALL; g.fallFrame = 0; g.fallTicks = 0;
              } else {
                g.pathStep++;
                const dist = outCirc(g.pathStep / g.explodeMaxSteps) * g.explodeTotalLen;
                let px, py;
                if (dist <= g.explodeSeg0Len) {
                  const t = g.explodeSeg0Len > 0 ? dist / g.explodeSeg0Len : 0.0;
                  px = (1.0 - t) * g.originX + t * g.explodeX;
                  py = (1.0 - t) * g.originY + t * g.explodeY;
                } else {
                  const t = g.explodeSeg1Len > 0 ? (dist - g.explodeSeg0Len) / g.explodeSeg1Len : 0.0;
                  const u = 1.0 - t, p = u * u, q = 2.0 * u * t, r = t * t;
                  px = p * g.explodeX + q * g.bloomCtrlX + r * g.bloomX;
                  py = p * g.explodeY + q * g.bloomCtrlY + r * g.bloomY;
                }
                g.cellX = rte(px); g.cellY = rte(py);
                if (g.pathStep >= g.explodeMaxSteps) {
                  g.cellX = g.bloomX; g.cellY = g.bloomY; g.pathStage = P_INPUT; g.pathStep = 0;
                  g.sceneStage = S_FALL; g.fallFrame = 0; g.fallTicks = 0;
                }
              }
              break;
            case P_INPUT:
              if (g.inputMaxSteps <= 0 || g.pathStep >= g.inputMaxSteps) {
                g.cellX = g.targetX; g.cellY = g.targetY; g.pathStage = P_DONE; g.layer = 0;
              } else {
                g.pathStep++;
                const t = inOutQuart(g.pathStep / g.inputMaxSteps);
                const u = 1.0 - t, p = u * u, q = 2.0 * u * t, r = t * t;
                g.cellX = rte(p * g.bloomX + q * g.inputCtrlX + r * g.targetX);
                g.cellY = rte(p * g.bloomY + q * g.inputCtrlY + r * g.targetY);
                if (g.pathStep >= g.inputMaxSteps) {
                  g.cellX = g.targetX; g.cellY = g.targetY; g.pathStage = P_DONE; g.layer = 0;
                }
              }
              break;
          }
          switch (g.sceneStage) {
            case S_LAUNCH:
              g.drawScene = S_LAUNCH; g.drawIsWhite = g.launchTick % 3 === 2; g.launchTick++;
              break;
            case S_BLOOM: {
              g.drawScene = S_BLOOM;
              let ratio = 0.0;
              if (g.pathStage === P_EXPLODE && g.explodeMaxSteps > 0) ratio = g.pathStep / g.explodeMaxSteps;
              ratio = clamp01(ratio);
              let fi = rte((BLOOM_FRAMES - 1) * ratio);
              if (fi < 0) fi = 0; else if (fi >= BLOOM_FRAMES) fi = BLOOM_FRAMES - 1;
              g.drawFrame = fi;
              break;
            }
            case S_FALL:
              g.drawScene = S_FALL; g.drawFrame = g.fallFrame; g.fallTicks++;
              if (g.fallTicks >= FALL_FRAME_DUR) {
                g.fallTicks = 0; g.fallFrame++;
                if (g.fallFrame >= FALL_FRAMES) { g.sceneStage = S_SETTLED; g.drawScene = S_SETTLED; g.fallFrame = 0; }
              }
              break;
          }
          if (g.pathStage !== P_DONE || g.sceneStage !== S_SETTLED) act[kept++] = idx;
        }
        act.length = kept;
        if (f.shellsLeft === 0 && act.length === 0) f.done = true;
      },

      render(dst) {
        dst.clear();
        const tg = f.target.glyphs;
        for (let pass = 0; pass < 2; pass++) {
          const want = pass === 1 ? 2 : 0;
          for (let i = 0; i < f.glyphs.length; i++) {
            const g = f.glyphs[i];
            if (!g.visible || g.layer !== want) continue;
            switch (g.drawScene) {
              case S_LAUNCH: dst.setRune(g.cellX, g.cellY, SYMBOL, g.drawIsWhite ? g.stWhite : g.stShell); break;
              case S_BLOOM: dst.setGlyph(g.cellX, g.cellY, tg[i], g.stBloom[g.drawFrame]); break;
              case S_FALL: dst.setGlyph(g.cellX, g.cellY, tg[i], g.stFall[g.drawFrame]); break;
              default: dst.setGlyph(g.cellX, g.cellY, tg[i], g.stFinal);
            }
          }
        }
      },
    };

    function buildCircle(cx, cy, radius) {
      const out = [];
      if (radius <= 0) { out.push([cx, cy]); return out; }
      const a2 = radius * radius, b = radius / ROW_SCALE, b2 = b * b;
      for (let dx = -radius; dx <= radius; dx++) {
        let rem = 1.0 - (dx * dx) / a2;
        if (rem < 0) rem = 0;
        const maxY = Math.trunc(Math.sqrt(b2 * rem));
        for (let dy = -maxY; dy <= maxY; dy++) out.push([cx + dx, cy + dy]);
      }
      return out;
    }

    return { init: f.init, step: f.step, reset: f.reset };
  }

  globalThis.TARANG_EFFECTS = globalThis.TARANG_EFFECTS || {};
  globalThis.TARANG_EFFECTS.fireworks = fireworks;
})();
