# Engineering notes

## The problem

When the heart beats, blood volume in facial skin rises briefly. Haemoglobin absorbs green light strongly, so the skin returns slightly less light and shifts in colour. The change is usually under 1% of brightness. Head movement, lamps, screens and the camera's own exposure control cause changes many times larger.

So there are two problems. One is extracting a tiny signal. The other is knowing whether what was extracted is a pulse. The second gets less attention and is the focus here.

## Pipeline

### 1. Regions ([regions.ts](../src/capture/regions.ts), [tracker.worker.ts](../src/capture/tracker.worker.ts))

MediaPipe Face Landmarker returns 478 points. Three polygons built from them cover the forehead and both cheeks. A polygon tied to landmarks follows the head, so the same skin is measured in each frame. Averaging N pixels reduces independent sensor noise by √N, which is what makes a sub-1% change measurable with 8-bit video.

Two background patches beside the head are averaged as well, for the control.

### 2. Uniform time ([filters.ts](../src/dsp/filters.ts))

Webcams drop and delay frames. Each sample carries its frame's own timestamp (`requestVideoFrameCallback`) and is interpolated onto a 30 Hz grid. If you assume a frame rate instead, a wrong assumption scales the answer: a 30 fps camera treated as 15 fps halves every rate.

### 3. Extraction ([extract.ts](../src/dsp/extract.ts))

Skin colour can be modelled as `light × (skin tone + pulse) + surface reflection`. Dividing a channel by its mean over a short window removes skin tone and lamp colour. After that, a brightness change adds the same amount to R, G and B: it moves along the direction (1, 1, 1). Blood moves the three channels by different amounts.

**POS** (Wang et al. 2017) projects onto two axes perpendicular to (1, 1, 1):

```
X = G − B
Y = G + B − 2R
h = X + (σX / σY) · Y
```

Brightness changes vanish from both X and Y. The pulse appears in both with the same sign, so it adds up. Remaining distortions tend to appear with opposite signs, and the ratio of standard deviations scales them to cancel. Windows of 1.6 s, long enough for at least one beat at usual rates, are overlapped and added.

**CHROM** (de Haan & Jeanne 2013) builds different colour differences from an assumed standard skin tone. **Green** is the plain green channel, as a baseline.

### 4. Rate ([spectrum.ts](../src/dsp/spectrum.ts))

A zero-phase Butterworth band-pass keeps 0.7–3.5 Hz (42–210 BPM). A Hann window reduces leakage, then an FFT gives the spectrum. Two ideas that are easy to confuse:

- *Resolution* is the ability to separate two nearby rates. It is 1/T: for 12 s, 0.083 Hz or 5 BPM. Zero-padding does not improve it.
- *Precision* in locating a single clean peak can be much finer. Zero-padding and a parabola through the top three bins provide that.

The three regions are fused, weighted by their signal-to-noise ratio.

### 5. Release checks ([analyze.ts](../src/dsp/analyze.ts))

| Check | Limit | Guards against |
|---|---|---|
| Enough signal | 8 s | too few beats |
| Frame timing | ≥ 14 fps, gaps ≤ 350 ms | stalls, slow cameras |
| Exposure | ≤ 10% clipped | saturated skin carries no signal |
| Head still | ≤ 1.2% of face width, in the heart-rate band | nodding, talking |
| Signal to noise | ≥ 2 dB | no dominant rhythm |
| Regions agree | 2 of 3 within 6 BPM | local shadows, hair |
| POS and CHROM agree | within 6 BPM | method-specific artefacts |
| Background does not pulse | ≤ 50% of the face's colour change at the same rate | flashing light |
| Holds steady | ≤ 8 BPM over 4 s | noise peaks jumping about |

The limits are engineering choices checked against the simulator. They were not fitted to a clinical dataset.

The "agree to within N BPM" shown with a reading is the spread between sources. It is not a confidence interval. There is no "confidence %" because nothing here could calibrate one.

## Architecture

Static site: TypeScript, React, Vite. No backend.

| Option | Why not |
|---|---|
| Python + OpenCV, local webcam | `VideoCapture(0)` opens the camera of the machine running Python. Deployed, that is a server without a camera |
| FastAPI + streamed frames | Uploads faces, needs a paid always-on server, and video compression damages the very signal being measured |
| Streamlit + WebRTC | Same upload and compression problems, plus relay servers |
| OpenCV.js | A download of several MB for operations that take about 100 lines here |
| Learned rPPG model | Could be more accurate, but harder to explain, tied to its training data, and out of scope without a dataset to validate on |

The browser handles about 4 ms of analysis twice a second plus about 10 ms per frame for reading pixels (measured with a simulated camera on a laptop with Intel Iris Xe graphics).

`src/dsp` uses no browser APIs. The camera, Lab, tests, benchmark and replay tool all call the same `Session` class, so what is tested is what ships.

## Decisions worth knowing

### The signal needs every frame, the tracker does not

Landmark detection took 30–55 ms per frame on that laptop. Run in step with the camera, it reduced sampling to 8 fps. Now detection runs in a worker at its own pace, and each frame is measured with the latest landmarks. Sampling rose to 18–28 fps on the same clips. The cost is that regions trail fast movement by a few frames, which the motion check catches.

The worker uses the CPU. The GPU was about 15 ms faster per detection, but spent 6–11 s compiling shaders at start-up and competed with video readback.

### A privacy claim the browser enforces

MediaPipe posts usage statistics to `odml.pa.googleapis.com` once a minute, and its documentation shows no switch for it. The policy `connect-src 'self'` blocks that. There is a trap: a worker loaded from a normal URL takes its policy from *its own* HTTP headers, not from the page's `<meta>` tag. The worker is therefore started from a `blob:` URL, which inherits the page's policy, so the block works even on hosts that cannot set headers.

This was tested both ways. With the policy removed, the request to Google appeared after 60 s. With the `<meta>` policy alone, it did not. The development server has no policy, so the guarantee applies to production builds only.

### The negative control took three attempts

1. *Compare brightness.* It rejected a real clip with an excellent signal. A likely reason is the camera's exposure control reacting to the face, which makes the wall change brightness.
2. *Run POS on the wall.* The benchmark then let a photograph under a flashing light through 55% of the time. POS cancels whatever dominates. On the face there was other variation, but on the wall there was only the flash, so POS removed it and reported calm.
3. *Compare the two colour axes before POS combines them.* They ignore brightness and cannot tune themselves blind. Both cases pass, and both are now regression tests.

### No smoothing of the result

A median over five readings looked steadier but lagged behind real changes in heart rate. On clip 2 it raised the error of released readings from about 0.4 to 0.9 BPM, so it was removed.

## What v1 taught us

[legacy/detect.py](../legacy/detect.py) had the right idea and several instructive bugs:

- It assumed 15 fps whatever the camera delivered, so a camera at 30 fps halves the measured rate.
- It ranked frequencies by the *real part* of the FFT, not the magnitude. The real part depends on phase, so the answer changed with where the ring buffer had wrapped.
- Its face detector was never called, misspelt its model file and used an undefined variable. The centre of the frame was measured, whatever was there.
- It searched only 60–120 BPM.
- It always printed a number.

The pyramid and colour amplification were useful for *seeing* the pulse but did nothing for the rate: averaging the FFT of all pixels equals the FFT of the average pixel. The visual idea lives on as the pulse map ([pulsemap.ts](../src/dsp/pulsemap.ts)), which shows where on the face brightness follows the pulse.

## Limitations

- One steady rhythm is assumed. Irregular heartbeats break that.
- The window is 12 s long, so sudden changes appear gradually.
- Darker skin returns less light and gives a weaker signal. See [VALIDATION.md](VALIDATION.md).
- A light that flashes on the face but not on the wall defeats the control. So would a video replay of a real face: this is not a liveness detector.
- With no wall in view, the control is reported as unavailable and does not block a reading.

## Future work

1. Validate on a public dataset (UBFC-rPPG, PURE, or MMPD, which covers more skin tones) and report results by skin tone.
2. Set the release limits from that data, as a measured trade-off between silence and error.
3. Lock exposure and white balance where the browser allows it.
4. Compare with a small learned model running in the browser.
