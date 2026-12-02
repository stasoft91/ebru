# Ebru

[Open Ebru on GitHub Pages](https://stasoft91.github.io/ebru/)

Ebru is a browser studio for turning music into animated marbling. Open the
synthesized demo or drop in a local audio file. Audio analysis, simulation, and
encoding run on your device.

- Zoom from the entire track to individual samples. Compare the editable beat
  grid with waveform transients and read the timing difference in milliseconds.
- Split scenes and adjust their palette, movement, drop cadence, and transition.
  Loop a scene or its handoff with the optional metronome.
- Save the score as a JSON project and relink its audio when you reopen it.
- Export up to 15 seconds with audio in draft or Full HD. The browser chooses
  MP4 or WebM according to the encoders available.

Ebru previews paint with WebGL 2 and floating-point textures. The beat editor
uses one tempo and four beats per bar. Full HD rendering can take time.

## Run locally

With Node.js 22 or newer and Python 3:

```sh
npm ci
npm run build:pages
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/pages
```

Open [the local studio](http://127.0.0.1:4173/).

## Deploy a fork

In **Settings → Pages**, select **GitHub Actions** as the source. Then run
**Publish Ebru studio** from the Actions tab. Later pushes to `main` also
publish automatically. The workflow publishes the static
build in `dist/pages`. Update the launch link above for your fork.

## Third-party software

Ebru bundles Mediabunny under MPL 2.0. See the
[license and exact source download](third-party-notices.html).
