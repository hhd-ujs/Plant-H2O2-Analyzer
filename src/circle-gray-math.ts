import { AnalysisError } from './errors';
import { GrayAccumulator } from './gray-math';
import { circlePixelRows } from './circle-geometry';
import type { Circle, CircleGrayResult } from './types';

export function circleResult(circle: Circle, accumulator: GrayAccumulator): CircleGrayResult {
  return { ...circle, diameter: 2 * circle.r, pixelCount: accumulator.count, meanGray: accumulator.mean() };
}
export function calculateCircleMeanGray(data: Uint8ClampedArray, width: number, height: number, circle: Circle): CircleGrayResult {
  const spans = circlePixelRows(circle, { width, height });
  if (data.length !== width * height * 4) throw new AnalysisError('pixelRead');
  const accumulator = new GrayAccumulator();
  for (let y = spans.y0; y < spans.y1; y++) {
    const [left, right] = spans.rows[y - spans.y0];
    if (right > left) accumulator.addRGBA(data.subarray((y * width + left) * 4, (y * width + right) * 4));
  }
  if (accumulator.count !== spans.pixelCount) throw new AnalysisError('pixelRead');
  return circleResult(circle, accumulator);
}
