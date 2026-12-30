const twiddles = new Map<number, { cos: Float64Array; sin: Float64Array }>()

function twiddle(n: number) {
  let w = twiddles.get(n)
  if (!w) {
    w = { cos: new Float64Array(n / 2), sin: new Float64Array(n / 2) }
    for (let k = 0; k < n / 2; k++) {
      w.cos[k] = Math.cos((-2 * Math.PI * k) / n)
      w.sin[k] = Math.sin((-2 * Math.PI * k) / n)
    }
    twiddles.set(n, w)
  }
  return w
}

/** In-place iterative radix-2 FFT. Length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  if (n === 0 || (n & (n - 1)) !== 0) throw new Error(`FFT length must be a power of two, got ${n}`)

  // Bit-reversal permutation.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const r = re[i]
      re[i] = re[j]
      re[j] = r
      const m = im[i]
      im[i] = im[j]
      im[j] = m
    }
  }

  const { cos, sin } = twiddle(n)
  for (let len = 2; len <= n; len <<= 1) {
    const stride = n / len
    const half = len >> 1
    for (let k = 0; k < half; k++) {
      const wr = cos[k * stride]
      const wi = sin[k * stride]
      for (let i = k; i < n; i += len) {
        const j = i + half
        const xr = re[j] * wr - im[j] * wi
        const xi = re[j] * wi + im[j] * wr
        re[j] = re[i] - xr
        im[j] = im[i] - xi
        re[i] += xr
        im[i] += xi
      }
    }
  }
}
