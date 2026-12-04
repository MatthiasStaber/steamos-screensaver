# Third-party notices

## tarang

The effects in `src/effects/` (laseretch, thunderstorm, fireworks, colorshift) and the core types in
`src/core.js` are JavaScript ports of [tarang](https://github.com/vyrx-dev/tarang) by
vyrx-dev ([site](https://vyrx-dev.github.io/tarang)), a Go library of terminal text
animations. The ports follow tarang's code line by line: same algorithms, constants,
default colours, random-number streams and timing, with these changes: thunderstorm
(flash curve, lightning branches) and laseretch (20 % fewer sparks), and colorshift holds its final stripes 3 s and then reports done; the changes are
marked with comments in the code.

```

The MIT License (MIT)

Copyright (c) 2026 tarang

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

```

## TerminalTextEffects

tarang's effects are inspired by and modelled on
[TerminalTextEffects](https://github.com/ChrisBuilds/terminaltexteffects) (TTE) by
ChrisBuilds, a Python tool and library.
No TTE code is copied here directly; it is credited as the origin of the effects.

```
MIT License

Copyright (c) [2023] [ChrisBuilds]

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## ANSI Shadow font

The "steamOS" lettering uses the FIGlet font **ANSI Shadow** (`tools/ansishadow.flf`),
taken from [xero/figlet-fonts](https://github.com/xero/figlet-fonts). The font file names
no author; it notes that it was made with patorjk's
[FIGfont editor](http://patorjk.com/figfont-editor) and points to the
[TheDraw fonts collection](https://web.archive.org/web/20120819044459/http://www.roysac.com/thedrawfonts-tdf.asp)
for more information. The file is included unchanged.
