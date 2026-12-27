import { RgbGrayAccumulator } from './rgb-math';
import { AnalysisError } from './errors';
import { readPixels, type LoadedImage } from './image-loader';
import { pixelBounds } from './roi-geometry';
import type { GrayResult, Rect } from './types';
import { isCircle, type Roi, type AnalysisResult } from './types';
import { circlePixelRows } from './circle-geometry';
import { circleResult } from './circle-gray-math';

/** Tile read-back bounds temporary memory; all original pixels are still included. */
export async function analyze(image: LoadedImage, roi: Rect, cancelled: () => boolean): Promise<GrayResult | null> {
  const bounds = pixelBounds(roi, image);
  const accumulator = new RgbGrayAccumulator();
  for (let y = bounds.y0; y < bounds.y1; y += 256) {
    for (let x = bounds.x0; x < bounds.x1; x += 512) {
      if (cancelled()) return null;
      const tile = readPixels(image.context, x, y, Math.min(512, bounds.x1 - x), Math.min(256, bounds.y1 - y));
      accumulator.addRGBA(tile.data);
    }
    // Yield so ROI edits/photo replacement can invalidate a pending result.
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  if (cancelled()) return null;
  if (accumulator.count !== bounds.pixelCount) throw new AnalysisError('pixelRead');
  return { ...bounds, meanGray: accumulator.mean(), meanRgb: accumulator.meanRgb() };
}

/** Both readouts share the original ROI traversal; grayscale arithmetic is unchanged. */
export async function analyzeRoi(image: LoadedImage, roi: Roi, cancelled: () => boolean): Promise<AnalysisResult | null> {
  if (!isCircle(roi)) return analyze(image, roi, cancelled);
  const spans = circlePixelRows(roi, image);
  const accumulator = new RgbGrayAccumulator();
  const x0 = Math.max(0, Math.floor(roi.cx - roi.r)), x1 = Math.min(image.width, Math.ceil(roi.cx + roi.r));
  for (let y = spans.y0; y < spans.y1; y += 64) {
    const height = Math.min(64, spans.y1 - y);
    for (let x = x0; x < x1; x += 512) {
      if (cancelled()) return null;
      const width = Math.min(512, x1 - x), tile = readPixels(image.context, x, y, width, height);
      for (let row = 0; row < height; row++) {
        const [left, right] = spans.rows[y + row - spans.y0], start = Math.max(left, x), end = Math.min(right, x + width);
        if (end > start) accumulator.addRGBA(tile.data.subarray((row * width + start - x) * 4, (row * width + end - x) * 4));
      }
    }
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  if (cancelled()) return null;
  if (accumulator.count !== spans.pixelCount) throw new AnalysisError('pixelRead');
  return { ...circleResult(roi, accumulator), meanRgb: accumulator.meanRgb() };
}
