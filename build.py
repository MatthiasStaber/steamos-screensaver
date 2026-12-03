#!/usr/bin/env python3
"""Build steamos/index.html, one self-contained file for Steam, from
src/page.html + src/core.js + src/effects/*.js + src/art.txt.
Run: python3 build.py"""
import json
import pathlib

here = pathlib.Path(__file__).resolve().parent
src = here / "src"
page = (src / "page.html").read_text(encoding="utf-8")
core = (src / "core.js").read_text(encoding="utf-8")
fx = sorted((src / "effects").glob("[a-z]*.js"))
effects = "\n".join(p.read_text(encoding="utf-8") for p in fx)
art = (src / "art.txt").read_text(encoding="utf-8").rstrip("\n")

out = (page.replace("/*__CORE__*/", core)
           .replace("/*__EFFECTS__*/", effects)
           .replace("/*__ART__*/", json.dumps(art)))
(here / "steamos").mkdir(exist_ok=True)
(here / "steamos" / "index.html").write_text(out, encoding="utf-8")
print(f"built steamos/index.html ({len(out)} bytes), effects: {[p.stem for p in fx]}")
