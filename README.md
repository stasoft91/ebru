# Ebru

[Open Ebru on GitHub Pages](https://stasoft91.github.io/ebru/)

Ebru is a showcase for turning music into animated marbling. The browser demo
lets you try the timing and paint tools with your own audio. Analysis,
simulation, and encoding run on your device.

The main use for this repo is as a starting point for a creative coding agent.
Give it the repo, a track, and a brief. Ask it to make something genuinely fun
to watch at the best quality your machine can render. It can change the engine,
choreography, and export pipeline to suit the piece.

> Use Ebru as a starting point. Make an inventive marbling video for this track.
> Check the beat grid against the waveform, choreograph the drops and combs
> around the music, and make the transitions part of the performance. Preview
> strong moments first, then render at the best quality this machine can manage.

- Zoom from the entire track to individual samples. Compare the editable beat
  grid with waveform transients and read the timing difference in milliseconds.
- Split scenes and adjust their palette, movement, drop cadence, and transition.
  Loop a scene or its handoff with the optional metronome.
- Save the score as a JSON project and relink its audio when you reopen it.
- Export up to 15 seconds with audio in draft or Full HD. The browser chooses
  MP4 or WebM according to the encoders available.

Ebru previews paint with WebGL 2 and floating-point textures. For imported
tracks, [Beat This!](https://github.com/CPJKU/beat_this) runs in a WebAssembly
worker. The first analysis loads about 24 MB of model and runtime files from
this site. Blue markers show tracked beats and downbeats. The editable grid
fits a single tempo and four beats per bar. When nearby waveform transients
agree across the track, Ebru uses them to refine the grid. Use **½×** or **2×** to audition
another interpretation while preserving scene times. Full HD rendering can
take time.

## Screenshots

**Studio overview** · Paint preview, scene settings, and the full beat grid.

![Ebru studio with concentric paint, scene settings, and a full-track waveform](docs/screenshots/studio.jpg)

**Beat alignment** · Zoomed in on a single attack at the playhead.

![Zoomed waveform at a kick attack with BPM and beat offset controls](docs/screenshots/beat-alignment.jpg)

**Spiral bloom** · Later in the demo, the spiral stylus draws the existing paint into new shapes.

![Spiral bloom scene with curled ribbons of red, cyan, yellow, and indigo paint](docs/screenshots/spiral-scene.jpg)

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

Ebru bundles Mediabunny under MPL 2.0, Beat This! under MIT, and ONNX Runtime
Web under MIT. See [third-party notices](third-party-notices.html) for license
texts and source links.
