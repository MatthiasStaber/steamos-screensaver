// Minimal JS port of tarang's core types (target.go, frame.go, style/color, player.go).
// Shared by the effect ports in effects/*.js. Works in the browser (global TarangCore)
// and in node (module.exports).
//
// Conventions for effect ports:
//   - Durations are integer NANOSECONDS (JS Number), like Go's time.Duration.
//     One 60 fps frame = Math.floor(1e9 / 60) = 16666666 ns.
//   - Colors are objects { r, g, b, set } like tarang.Color. Unset = { r:0,g:0,b:0,set:false }.
//   - Style is { fg: Color, bg: Color, attr: 0 }.
//   - Effect interface: { init(target, seed), step(dtNs, frame) -> [changed, done], reset() }.
//   - seed is a JS BigInt (uint64), e.g. 1n.
(function (root) {
  "use strict";

  const UNSET = Object.freeze({ r: 0, g: 0, b: 0, set: false });
  function rgb(r, g, b) { return { r: r & 255, g: g & 255, b: b & 255, set: true }; }
  function mustHex(h) {
    h = h.replace(/^#/, "");
    return rgb(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16));
  }
  function colorEq(a, b) { return a.set === b.set && (!a.set || (a.r === b.r && a.g === b.g && a.b === b.b)); }
  function style(fg) { return { fg: fg || UNSET, bg: UNSET, attr: 0 }; }
  const EMPTY_STYLE = Object.freeze({ fg: UNSET, bg: UNSET, attr: 0 });

  // ParseTarget for plain text where every visible char is one cell wide
  // (enough for our ASCII/box/block art). Spaces are not emitted as glyphs.
  function parseTarget(text, width, height) {
    let s = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\t/g, "    ")
      .replace(/[\x00-\x09\x0b-\x1f\x7f]/g, "");
    const lines = s === "" ? [] : s.split("\n");
    let natW = 0;
    for (const l of lines) natW = Math.max(natW, [...l].length);
    const tg = { width: width > 0 ? width : natW, height: height > 0 ? height : lines.length, glyphs: [], text };
    for (let y = 0; y < lines.length && y < tg.height; y++) {
      let x = 0;
      for (const ch of lines[y]) {
        if (ch !== " " && x + 1 <= tg.width) {
          tg.glyphs.push({ x, y, rune: ch, extra: "", width: 1, index: tg.glyphs.length });
        }
        x += 1;
      }
    }
    return tg;
  }

  // Frame: flat grid of cells { rune, width, style }.
  class Frame {
    constructor(w, h) { this.resize(w, h); }
    get width() { return this.w; }
    get height() { return this.h; }
    resize(w, h) {
      this.w = Math.max(0, w); this.h = Math.max(0, h);
      this.cells = new Array(this.w * this.h);
      this.clear(EMPTY_STYLE);
    }
    clear(st) {
      st = st || EMPTY_STYLE;
      for (let i = 0; i < this.cells.length; i++) this.cells[i] = { rune: " ", width: 1, style: st };
    }
    at(x, y) {
      if (x < 0 || x >= this.w || y < 0 || y >= this.h) return { rune: " ", width: 1, style: EMPTY_STYLE };
      return this.cells[y * this.w + x];
    }
    set(x, y, c) {
      if (x < 0 || x >= this.w || y < 0 || y >= this.h || c.width === 0) return;
      this.cells[y * this.w + x] = { rune: c.rune, width: 1, style: c.style || EMPTY_STYLE };
    }
    setRune(x, y, r, st) { this.set(x, y, { rune: r, width: 1, style: st }); }
    setGlyph(x, y, g, st) { this.set(x, y, { rune: g.rune, width: g.width, style: st }); }
    plainString() {
      const out = [];
      for (let y = 0; y < this.h; y++) {
        let l = "";
        for (let x = 0; x < this.w; x++) l += this.cells[y * this.w + x].rune;
        out.push(l.replace(/\s+$/, ""));
      }
      return out.join("\n");
    }
  }

  // Player: mirrors tarang.Player (New, start, Advance). maxStep default 100ms.
  class Player {
    constructor(text, fx, { seed = 1n, width = 0, height = 0, maxStepNs = 100e6 } = {}) {
      this.fx = fx; this.seed = seed; this.maxStep = maxStepNs;
      this.target = parseTarget(text, width, height);
      this.frame = new Frame(this.target.width, this.target.height);
      this.elapsed = 0;
      this.fx.init(this.target, this.seed);
      const r = this.fx.step(0, this.frame);
      this.done = r[1];
    }
    advance(dtNs) {
      if (this.done || dtNs <= 0) return false;
      if (dtNs > this.maxStep) dtNs = this.maxStep;
      this.elapsed += dtNs;
      const [changed, done] = this.fx.step(dtNs, this.frame);
      if (done) this.done = true;
      return changed;
    }
  }

  // centerText from tarang's scripts/gencasts/main.go
  function centerText(text, width, height) {
    const lines = text.split("\n");
    const maxW = Math.max(...lines.map(l => [...l].length));
    const left = width > maxW ? Math.floor((width - maxW) / 2) : 0;
    const top = height > lines.length ? Math.floor((height - lines.length) / 2) : 0;
    const pad = " ".repeat(left);
    const out = [];
    for (let i = 0; i < top; i++) out.push("");
    for (const l of lines) out.push(l === "" ? "" : pad + l);
    return out.join("\n");
  }

  const api = { UNSET, rgb, mustHex, colorEq, style, EMPTY_STYLE, parseTarget, Frame, Player, centerText };
  root.TarangCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
