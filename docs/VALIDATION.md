# Validation

What has been tested, how, and what has not.

## Real video with contact-sensor reference

**Data.** Two example clips from [vitallens-python](https://github.com/Rouast-Labs/vitallens-python/tree/main/examples), each with a contact PPG recording. Clip 2 comes from the VitalVideos dataset. The clips show real people, so they are not copied into this repository.

**Method.** Each clip was opened with "Open a video file" in the production build. The signal was exported and compared with the PPG in every analysis window. The reference is the spectral peak of the PPG over the same 12 seconds.

| Clip | Windows | Reference | Mean absolute error, all candidates | Released |
|---|---|---|---|---|
| 1 (12 s) | 6 | 76 BPM | 1.43 BPM | 0, clip ends before the estimate settles |
| 2 (21 s) | 25 | 58–63 BPM | 0.37 BPM | 19, with a mean error of 0.45 BPM |

In clip 2 the estimate followed the heart rate as it rose from 58 to 63 BPM and fell back.

**Reading this honestly**

- Two people. Windows overlap by over 95%, so 25 windows are nowhere near 25 measurements.
- Both have light skin and sat still.
- Clip 1 led to a redesign of the background control, so it is not independent evidence for that check.
- In clip 2 the control withheld six windows with correct estimates. It is sometimes too strict.
- Results vary slightly between runs, because playback on a busy machine drops different frames.

**Repeat it**

```sh
npm run build && npm run preview
# open the clip in the app, wait for the end, choose "Save signal"
npm run analyze -- pulsedetect-signal.csv sample_vitals_2.csv 30
```

## Simulation

`npm run benchmark` runs 60 simulated subjects in each of 12 conditions, with true rates from 50 to 140 BPM. It uses fixed random seeds, so results are repeatable. The simulator uses the same skin model POS is derived from. That makes it a fair test of the code and an optimistic test of the method.

"Shown" is the share of analysis windows with a number. Errors are in BPM.

| Condition | Shown | Error when shown | Error without checks | v1 error |
|---|---|---|---|---|
| Still, good light | 100% | 0.13 | 0.13 | 24.1 |
| Dark skin | 23.6% | 0.64 | 2.56 | 23.4 |
| Weak pulse | 80.3% | 0.30 | 0.30 | 24.2 |
| Noisy camera | 55.3% | 0.52 | 1.12 | 24.3 |
| Slow, uneven camera (18 fps) | 99.5% | 0.18 | 0.18 | 20.9 |
| Steady 15 fps, as v1 assumed | 100% | 0.17 | 0.17 | 14.4 |
| Some movement | 100% | 0.14 | 0.14 | 26.6 |
| Heavy movement | 0% | – | 0.21 | 25.9 |
| Coloured flicker | 79.4% | 0.17 | 0.60 | 27.7 |

| No pulse present | Windows with a number | Subjects affected | v1 |
|---|---|---|---|
| Photograph | 0.1% | 1.7% | 100% |
| Photograph, some movement | 0.5% | 1.7% | 100% |
| Photograph, coloured flicker | 0% | 0% | 100% |

- The false-release rate is low, not zero.
- "Heavy movement" shows the price of caution: the estimates were good and were withheld anyway. Real movement is messier than simulated movement, so the limit stays strict.
- "Dark skin" combines lower reflectance with a weaker pulse. The app stays silent far more often, which is safer than being wrong but is still unequal service.
- v1 can only answer 60–120 BPM, so rates outside that range add to its error.

The v1 port gave the same output as the original NumPy arithmetic on four test series.

## Automated checks

- `npm test`: 34 tests, including known sines, brightness rejection, camera speeds from 18 to 60 fps, a photograph, a flashing screen, auto-exposure and black frames.
- `npm run e2e`: Chrome against the production build with production headers. Layout at 360, 768 and 1440 px, Lab scenarios, blocked camera, unreadable file, a camera with no face, and no request leaving the site.
- `npm run e2e -- --telemetry` keeps the camera on for 75 s, long enough to catch MediaPipe's 60 s statistics upload.
- `npm run e2e -- --clip face.mp4` also expects a reading from a video of a still face.

## Not verified

- **A physical webcam.** The camera path was tested with a real face clip fed to Chrome as its camera, not with a person in front of a lens.
- **Phones, Safari and Firefox.** Only desktop Chrome was run. Mobile widths were checked for layout, not speed.
- **Darker skin on real people.**
- **Rates above about 80 BPM on real people,** or after exercise.
- **The public deployment.**
- **Screen readers.** Labels and roles are in place, but no screen reader was used.

## Test it on yourself

1. Sit facing a window. Start the camera and wait for a reading.
2. Take a pulse-oximeter reading, or tap along with your wrist pulse, under "Check it against yourself".
3. Repeat at least ten times: at rest, after climbing stairs, by daylight and by lamplight.
4. Save the comparison. Report the mean absolute error, the bias, **and** how often the reading was withheld. Without the last number, the first two can look good simply because the app stayed silent.
