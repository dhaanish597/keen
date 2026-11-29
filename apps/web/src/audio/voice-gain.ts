/** Recorded clips are normalised so their peak is -6 dBFS: loud enough to hear, never harsh. */
export const VOICE_PEAK_DBFS = -6;
/** A very quiet clip is not amplified more than this, so its noise does not become the message. */
export const MAX_VOICE_GAIN = 4;

/** The linear gain that brings the clip's peak to the target, at most 4x. 1 for silence. */
export function normaliseGain(samples: Float32Array): number {
  let peak = 0;
  for (const sample of samples) {
    const size = Math.abs(sample);
    if (Number.isFinite(size) && size > peak) peak = size;
  }
  if (peak === 0) return 1;
  return Math.min(MAX_VOICE_GAIN, 10 ** (VOICE_PEAK_DBFS / 20) / peak);
}
