/**
 * Faithful port of the heart-rate estimator in legacy/detect.py (pulseDetect v1), kept so the
 * two versions can be compared on identical input. Its behaviour is preserved, flaws included:
 *
 *  - it assumes 15 frames per second whatever the camera delivers;
 *  - it picks the largest *real part* of the FFT, not the largest magnitude, so the answer
 *    depends on the phase of the pulse and on where the ring buffer has wrapped;
 *  - it searches only 60-120 BPM and always reports a number.
 *
 * v1 averaged the FFT of a Gaussian pyramid over all its pixels. The FFT is linear, so that
 * equals the FFT of the average pixel value, which is what is computed here.
 */
export class LegacyEstimator {
  static readonly ASSUMED_FPS = 15
  static readonly SIZE = 150
  private buffer = new Float64Array(LegacyEstimator.SIZE)
  private index = 0
  private readings = new Float64Array(10)
  private readingIndex = 0
  private count = 0

  push(centreMean: number): void {
    const { SIZE, ASSUMED_FPS } = LegacyEstimator
    this.buffer[this.index] = centreMean
    if (this.index % 15 === 0) {
      this.count++
      let best = 0 // argmax over a masked array: masked bins are 0 and bin 0 comes first
      let bestValue = 0
      for (let k = 10; k <= 20; k++) {
        let re = 0
        for (let n = 0; n < SIZE; n++) re += this.buffer[n] * Math.cos((2 * Math.PI * k * n) / SIZE)
        if (re > bestValue) {
          bestValue = re
          best = k
        }
      }
      this.readings[this.readingIndex] = (60 * best * ASSUMED_FPS) / SIZE
      this.readingIndex = (this.readingIndex + 1) % this.readings.length
    }
    this.index = (this.index + 1) % SIZE
  }

  get bpm(): number | null {
    if (this.count <= this.readings.length) return null
    return Math.trunc(this.readings.reduce((a, b) => a + b, 0) / this.readings.length)
  }
}
