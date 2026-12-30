export type RGB = [number, number, number]

export const REGION_NAMES = ['Forehead', 'Left cheek', 'Right cheek'] as const

/** Everything the signal pipeline knows about one video frame. No pixels, only averages. */
export interface Sample {
  /** Capture time in seconds. Irregular: cameras drop and delay frames. */
  t: number
  /** Mean colour of each skin region (0-255), in REGION_NAMES order. */
  regions: RGB[]
  /** Mean colour of the background patches, or null when the face fills the frame. */
  control: RGB | null
  /** Face centre in units of face width, so motion is scale-free. */
  face: { x: number; y: number }
  /** Fraction of skin pixels at the sensor's ceiling or floor. */
  clipped: number
}

export type Method = 'pos' | 'chrom' | 'green'
