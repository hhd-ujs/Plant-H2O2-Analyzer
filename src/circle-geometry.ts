import { AnalysisError } from './errors';
import { clamp } from './roi-geometry';
import type { Circle, Point, Size } from './types';

export const CIRCLE_RULE_VERSION = 'pixel-center-inclusive-v1';
export function maxRadius(center: Point, size: Size): number {
  return Math.max(0, Math.min(center.x, center.y, size.width - center.x, size.height - center.y));
}
export function validateCircle(circle: Circle, size: Size): void {
  if (![circle.cx, circle.cy, circle.r].every(Number.isFinite) || !Number.isSafeInteger(size.width) || !Number.isSafeInteger(size.height) || size.width <= 0 || size.height <= 0 || circle.r < 0) throw new AnalysisError('invalidRoi');
  if (circle.r === 0) throw new AnalysisError('emptyRoi');
  if (circle.cx < 0 || circle.cy < 0 || circle.cx > size.width || circle.cy > size.height || circle.r > maxRadius({ x: circle.cx, y: circle.cy }, size)) throw new AnalysisError('invalidRoi');
}
/** Each original pixel participates in full iff its center is on or inside the circle. No epsilon or antialias weighting. */
export function containsPixel(circle: Circle, x: number, y: number): boolean {
  const dx = x + 0.5 - circle.cx, dy = y + 0.5 - circle.cy;
  return dx * dx + dy * dy <= circle.r * circle.r;
}
/** Half-open row span. Sqrt only estimates endpoints; the declared squared-distance predicate decides membership. */
export function circleRowSpan(circle: Circle, y: number, width: number): [number, number] {
  const dy = y + 0.5 - circle.cy, remaining = circle.r * circle.r - dy * dy;
  if (remaining < 0) return [0, 0];
  const reach = Math.sqrt(remaining);
  let left = clamp(Math.ceil(circle.cx - reach - 0.5) - 1, 0, width);
  let right = clamp(Math.floor(circle.cx + reach - 0.5) + 2, 0, width);
  while (left < right && !containsPixel(circle, left, y)) left++;
  while (right > left && !containsPixel(circle, right - 1, y)) right--;
  return [left, right];
}
export function circlePixelRows(circle: Circle, size: Size): { y0: number; y1: number; rows: [number, number][]; pixelCount: number } {
  validateCircle(circle, size);
  const y0 = clamp(Math.ceil(circle.cy - circle.r - 0.5) - 1, 0, size.height);
  const y1 = clamp(Math.floor(circle.cy + circle.r - 0.5) + 2, 0, size.height);
  const rows: [number, number][] = [];
  let pixelCount = 0;
  for (let y = y0; y < y1; y++) { const span = circleRowSpan(circle, y, size.width); rows.push(span); pixelCount += span[1] - span[0]; }
  if (!pixelCount) throw new AnalysisError('emptyRoi');
  return { y0, y1, rows, pixelCount };
}
export function moveCircle(circle: Circle, delta: Point, size: Size): Circle {
  return { ...circle, cx: clamp(circle.cx + delta.x, circle.r, size.width - circle.r), cy: clamp(circle.cy + delta.y, circle.r, size.height - circle.r) };
}
export function resizeCircle(circle: Circle, radius: number, size: Size): Circle {
  return { ...circle, r: clamp(radius, 0, maxRadius({ x: circle.cx, y: circle.cy }, size)) };
}
