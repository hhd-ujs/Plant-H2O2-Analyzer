import { AnalysisError } from './errors';
import { pixelBounds } from './roi-geometry';
import type { GrayResult, Rect } from './types';

export const ALGORITHM_VERSION = 'rgb-luma-white-v1.0.0';

/** White background in sRGB encoded channel space, with no intermediate rounding. */
export function grayOnWhite(r: number, g: number, b: number, alpha = 255): number {
  const a = alpha / 255;
  const cr = r * a + 255 * (1 - a);
  const cg = g * a + 255 * (1 - a);
  const cb = b * a + 255 * (1 - a);
  // Integer coefficient form of 0.299R + 0.587G + 0.114B avoids 255 becoming 254.999…
  return (299 * cr + 587 * cg + 114 * cb) / 1000;
}

export class GrayAccumulator {
  private sum = 0;
  private compensation = 0;
  count = 0;
  addRGBA(data: Uint8ClampedArray): void {
    if (data.length % 4) throw new AnalysisError('pixelRead');
    for (let i = 0; i < data.length; i += 4) {
      const v = grayOnWhite(data[i], data[i + 1], data[i + 2], data[i + 3]);
      const adjusted = v - this.compensation;
      const next = this.sum + adjusted;
      this.compensation = (next - this.sum) - adjusted;
      this.sum = next;
    }
    this.count += data.length / 4;
  }
  mean(): number {
    if (!this.count) throw new AnalysisError('emptyRoi');
    return Math.max(0, Math.min(255, this.sum / this.count));
  }
}

/** Pure function for whole decoded RGBA buffers; no DOM, scaling, or UI dependency. */
export function calculateMeanGray(data: Uint8ClampedArray, width: number, height: number, roi: Rect): GrayResult {
  const bounds = pixelBounds(roi, { width, height });
  if (data.length !== width * height * 4) throw new AnalysisError('pixelRead');
  const accumulator = new GrayAccumulator();
  for (let y = bounds.y0; y < bounds.y1; y++) {
    accumulator.addRGBA(data.subarray((y * width + bounds.x0) * 4, (y * width + bounds.x1) * 4));
  }
  return { ...bounds, meanGray: accumulator.mean() };
}

export function formatMeanGray(mean: number): string {
  if (!Number.isFinite(mean) || mean < 0 || mean > 255) throw new AnalysisError('pixelRead');
  return (Math.round((mean + Number.EPSILON * mean) * 100) / 100).toFixed(2);
}
