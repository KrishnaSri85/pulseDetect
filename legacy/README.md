# pulseDetect v1

The original script, unchanged. It used Eulerian Video Magnification: amplify slow colour changes in the centre of the frame, take an FFT, report the strongest rate between 60 and 120 BPM.

It is kept for history, and because the current app runs its estimator next to the new one ([src/dsp/legacy.ts](../src/dsp/legacy.ts)). [docs/ENGINEERING.md](../docs/ENGINEERING.md#what-v1-taught-us) explains what it got wrong.
