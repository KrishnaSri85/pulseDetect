# Handoff

Written for Krishna: what this is, how it hangs together, and what to know before you present it as your work.

## What was built

v1 was a 142-line Python script that magnified colour in the middle of a webcam frame and printed a rate. It is now a browser application that tracks the face, extracts the pulse with published methods, shows every step, and withholds the number when the evidence is weak.

## Read the code in this order

1. [session.ts](../src/dsp/session.ts): 60 lines. Samples go in, readings come out. The whole product in miniature.
2. [extract.ts](../src/dsp/extract.ts): POS. The mathematical heart.
3. [spectrum.ts](../src/dsp/spectrum.ts): from waveform to rate and signal-to-noise ratio.
4. [analyze.ts](../src/dsp/analyze.ts): fusion and the nine checks.
5. [live.ts](../src/capture/live.ts) and [tracker.ts](../src/capture/tracker.ts): camera, timing, worker.
6. [simulate.ts](../src/dsp/simulate.ts): how the test subject is made.

The UI in `src/ui` only displays what these produce.

## The hardest decisions

1. **Browser or server.** A server would receive people's faces, cost money and get compressed video. In the browser, privacy and deployment both become simple.
2. **Separating tracking from sampling.** Tracking every frame cut sampling to 8 fps. Moving it to a worker fixed the rate and the frozen interface.
3. **The background control.** Two versions were wrong, in opposite directions. [ENGINEERING.md](ENGINEERING.md#the-negative-control-took-three-attempts) has the story, and it is the best one in the project.
4. **No confidence percentage.** Nothing here could justify one, so the app shows measured quantities instead.

## Explaining it in an interview

**In 30 seconds.** "Blood absorbs green light, so your face changes colour slightly with each heartbeat. pulseDetect measures that with a webcam, in the browser. The interesting part is not getting a number, because a spectrum always has a peak. It is deciding whether to believe it. I run nine checks, including a negative control on the wall behind you, and show nothing if one fails."

**Questions to expect**

- *Why not just use the green channel?* Movement and lighting change it more than blood does. POS looks along directions where equal changes in all channels cancel.
- *Why a 12-second window?* Resolution is 1/T. Longer separates rates better but reacts more slowly. 12 s gives 5 BPM.
- *Then how can you report 61 and not "about 60"?* Locating one clean peak is finer than separating two. Be ready to explain the difference.
- *How accurate is it?* "On two public clips the mean error was 1.4 and 0.4 BPM. That is not enough to claim an accuracy. In simulation I can measure how often it is fooled: at most 0.5% of windows." Do not go beyond that.
- *Does it work for everyone?* No. Darker skin returns less light. The simulator shows the app going silent more often, and it has not been tested on real people with darker skin. Say so before you are asked.
- *Why no deep learning?* No dataset to validate it on, and a classical method can be explained line by line. MediaPipe's landmark model is a neural network, but it only finds the face.
- *Can a photo fool it?* Rarely. A replayed video of a face can: it contains a real pulse.
- *How do you know nothing is uploaded?* The browser enforces it. MediaPipe tried to send statistics, and I confirmed the request appears without the policy and not with it.

**Be straightforward about AI help.** This version was built with an AI coding assistant. If asked, say so, then show that you understand it. The list below is how you get there.

## What you need to learn

- [ ] Derive why X = G − B and Y = G + B − 2R ignore brightness. Work through one example by hand.
- [ ] Explain aliasing, spectral leakage and the Hann window.
- [ ] Explain resolution against zero-padding.
- [ ] Read the POS paper: Wang et al. 2017, sections II and III.
- [ ] In the Lab, raise "Head movement" until each check fails, and predict which one goes first.
- [ ] Change one limit in `LIMITS`, run `npm run benchmark`, and explain what moved.
- [ ] Explain why v1's use of the FFT's real part is wrong.

## What you need to verify

- [ ] Use it with your own webcam. **This has not been done.** It was tested with recorded faces only.
- [ ] Log at least ten comparisons with a pulse oximeter or your wrist, and add them to [VALIDATION.md](VALIDATION.md).
- [ ] Try a phone, Safari and Firefox.
- [ ] Deploy it and work through the [checklist](DEPLOYMENT.md#checklist-after-deploying).
- [ ] Choose a licence. The repository has none, so by default others may not reuse the code.
