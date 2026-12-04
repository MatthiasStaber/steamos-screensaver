# steamos-screensaver

https://github.com/user-attachments/assets/f91269a9-b55a-4d59-b9d5-209670279337

A custom screensaver for Steam Big Picture and the Steam Deck. It shows “steamOS” in big
ANSI Shadow letters and plays a random terminal text effect on it: laseretch, thunderstorm,
fireworks or colorshift. After each effect it pauses briefly and starts the next. The
effects come in shuffled rounds: each plays once per round, in a new random order.

```
███████╗████████╗███████╗ █████╗ ███╗   ███╗ ██████╗ ███████╗
██╔════╝╚══██╔══╝██╔════╝██╔══██╗████╗ ████║██╔═══██╗██╔════╝
███████╗   ██║   █████╗  ███████║██╔████╔██║██║   ██║███████╗
╚════██║   ██║   ██╔══╝  ██╔══██║██║╚██╔╝██║██║   ██║╚════██║
███████║   ██║   ███████╗██║  ██║██║ ╚═╝ ██║╚██████╔╝███████║
╚══════╝   ╚═╝   ╚══════╝╚═╝  ╚═╝╚═╝     ╚═╝ ╚═════╝ ╚══════╝
```

## Credits

The effects come from [tarang](https://github.com/vyrx-dev/tarang) by vyrx-dev
([showcase](https://vyrx-dev.github.io/tarang)), a Go library of terminal text animations.
The four effects here are line-by-line JavaScript ports of tarang’s Go code. Tested
against tarang’s own recordings, every frame matched: same characters, colours and
timing. Since then two effects have small tweaks for a full screen: thunderstorm has one
clean flash per strike and at most two branches that keep their distance from the bolt
(on a full screen the original branches clumped together), and laseretch throws 20 %
fewer sparks. Fireworks is unchanged. Colorshift ends with tarang's rainbow stripes and holds them
3 seconds longer, then the next effect starts (tarang keeps it running unless a duration
is set).

tarang’s effects are inspired by the legendary
[TerminalTextEffects](https://github.com/ChrisBuilds/terminaltexteffects) (TTE) by
ChrisBuilds, a Python tool and library for terminal text effects.

This repo uses only four effects. tarang has 38, and TTE has a large set of its own, so
take a look at both if you like what you see here. Get creative and use those AI subscriptions for something fun.

The lettering uses the FIGlet font ANSI Shadow from
[xero/figlet-fonts](https://github.com/xero/figlet-fonts).

Licences and details are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

The code was written by [Claude Code](https://claude.com/claude-code). I told it what I
wanted, it read through tarang’s library and ported the effects, and after a few rounds of
tweaks... here we are.

## Install on the Steam Deck

Steam lists every folder in `~/.steam/root/config/uioverrides/screensavers/` that contains
an `index.html` as a screensaver.

1. Copy the `steamos` folder there, for example from another computer over SSH:
   ```
   ssh deck@<deck-ip> 'mkdir -p ~/.steam/root/config/uioverrides/screensavers'
   scp -r steamos deck@<deck-ip>:~/.steam/root/config/uioverrides/screensavers/
   ```
   Or in Desktop Mode, copy the folder into that path with the file manager
   (show hidden files to see `.steam`).
2. Go back to Game Mode (or restart Steam).
3. Open **Settings → Customization → Screensaver** and choose **steamos**.

On Windows, the folder is `config\uioverrides\screensavers\` inside the Steam install
folder. Valve hasn’t documented this feature, so a Steam update could change it.

The screensaver is a single static HTML file. It makes no network requests and needs no
install script or plugin.

## Try it in a browser

Open `steamos/index.html` in a browser. To watch one effect only, add `?fx=laseretch`,
`?fx=thunderstorm`, `?fx=fireworks` or `?fx=colorshift` to the address.

## Make your own text

```
python3 tools/flf.py "your text" tools/ansishadow.flf
```

Put the output into `src/art.txt` (without the first line, which is the font name), then
rebuild:

```
python3 build.py
```

`build.py` puts `src/page.html`, `src/core.js`, `src/effects/*.js` and `src/art.txt`
together into `steamos/index.html`. ANSI Shadow only has capital letters; any FIGlet font
works with `flf.py`.

More FIGlet fonts:

- [xero/figlet-fonts](https://github.com/xero/figlet-fonts), a large collection (ANSI
  Shadow comes from here)
- [patorjk’s Text to ASCII Art Generator](https://patorjk.com/software/taag/), to preview
  your text in hundreds of fonts in the browser
- [figlet.org](http://www.figlet.org/), the home of FIGlet and its original fonts

To change the text size, edit `SCREEN_COLS` in `src/page.html` (how many character
columns fit across the screen; a lower number makes bigger letters).

## Licence

MIT, see [LICENSE](LICENSE). The ported tarang code keeps tarang’s MIT notice.
