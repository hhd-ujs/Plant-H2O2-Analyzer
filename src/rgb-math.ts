import { GrayAccumulator } from './gray-math';
import { AnalysisError } from './errors';
import type { MeanRgb } from './types';

/** Extend the unchanged grayscale accumulation with independent channel sums.
 * The caller supplies exactly the same included original pixels to both paths.
 */
export class RgbGrayAccumulator extends GrayAccumulator {
  private channels = [0, 0, 0];
  private corrections = [0, 0, 0];
  override addRGBA(data: Uint8ClampedArray): void {
    super.addRGBA(data);
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      for (let c = 0; c < 3; c++) {
        const value = data[i + c] * a + 255 * (1 - a);
        const adjusted = value - this.corrections[c];
        const next = this.channels[c] + adjusted;
        this.corrections[c] = (next - this.channels[c]) - adjusted;
        this.channels[c] = next;
      }
    }
  }
  meanRgb(): MeanRgb {
    if (!this.count) throw new AnalysisError('emptyRoi');
    const means = this.channels.map(value => Math.max(0, Math.min(255, value / this.count)));
    return { r: means[0], g: means[1], b: means[2] };
  }
}
