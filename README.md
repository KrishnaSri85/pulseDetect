# pulseDetect

Estimates your pulse from the colour of your face, using an ordinary camera, entirely in your browser. When the evidence is weak it shows no number and says why.

![The Lab page: a simulated subject, a released reading of 72 BPM and the nine release checks](docs/lab.png)

Most webcam heart-rate demos print a number for anything, including a wall. A spectrum always has a highest peak, so finding one proves nothing. pulseDetect treats the decision to show a number as the main problem:

- **Nine release checks** run twice a second. If any fails, the reading is withheld and the page names the cause.
- **A negative control.** The wall behind you is measured too. If its colour changes at the same rate as your face, the cause is the light, not your heart.
- **Every step is visible:** skin colour, extracted pulse, spectrum, agreement between regions and methods.
- **A Lab** with a simulated subject whose true pulse you set, so you can try to break it.
- **The original v1 algorithm** runs on the same frames for comparison.

> This is an engineering demonstration, not a medical device.

## Run it

Needs Node.js 22.12 or newer.

```sh
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm test` | 34 unit tests: signal processing, release checks, region geometry |
| `npm run build` then `npm run preview` | Production build on http://localhost:4173 |
| `npm run e2e` | Checks the production build in Chrome (run `npm run build` first) |
| `npm run benchmark` | Regenerates the simulation results shown on the site |
| `npm run analyze -- signal.csv` | Replays a signal saved from the app |

## How it works

```
camera ──► every frame ──► mean colour of forehead, cheeks, wall ──► 12 s buffer
   │                              ▲                                      │ twice a second
   └──► web worker: face landmarks┘                                      ▼
                       resample ► POS / CHROM / green ► spectrum ► 9 checks ► number or reason
```

Everything runs in the tab. There is no backend. A Content-Security-Policy makes the browser refuse connections to other sites, which also stops the usage statistics that MediaPipe otherwise sends to Google.

| Path | Contents |
|---|---|
| `src/dsp/` | Signal processing. Plain TypeScript, no browser APIs |
| `src/capture/` | Camera and video input, face tracking worker, region averaging |
| `src/ui/` | React interface |
| `scripts/` | Benchmark, trace replay, browser checks |
| `legacy/` | The original Python script |

## How well does it work?

On two short public clips of real people, the estimate was on average 1.4 BPM (12 s clip) and 0.4 BPM (21 s clip) from a contact sensor. **Two clips are not an accuracy figure.** Both people have light skin and sat still.

In simulation, a pulse-free face got a number in at most 0.5% of windows, against 100% for v1. The weak spot is just as clear: for simulated dark skin, a reading was shown only 24% of the time. Method, full tables and open gaps are in [docs/VALIDATION.md](docs/VALIDATION.md).

## Deploy

It is a static site, configured for Render in [render.yaml](render.yaml). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## More

- [docs/ENGINEERING.md](docs/ENGINEERING.md): concepts, maths, architecture and decisions
- [docs/VALIDATION.md](docs/VALIDATION.md): what was tested, how, and what was not
- [docs/HANDOFF.md](docs/HANDOFF.md): guided tour and interview preparation

Third-party components: MediaPipe Tasks Vision and its Face Landmarker model (Apache-2.0), React (MIT), Archivo typeface (OFL-1.1).
