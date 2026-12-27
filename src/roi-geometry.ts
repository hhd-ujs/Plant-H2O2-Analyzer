import { AnalysisError } from './errors';
import type { PixelBounds, Point, Rect, Size, Transform } from './types';

export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const stable = (n: number) => Math.abs(n - Math.round(n)) < 1e-9 ? Math.round(n) : n;
export const imageToScreen = (p: Point, t: Transform): Point => ({ x: p.x * t.scale + t.tx, y: p.y * t.scale + t.ty });
export function screenToImage(p: Point, t: Transform): Point {
  if (!Number.isFinite(t.scale) || t.scale <= 0) throw new AnalysisError('invalidRoi');
  return { x: stable((p.x - t.tx) / t.scale), y: stable((p.y - t.ty) / t.scale) };
}
export const clampPoint = (p: Point, size: Size): Point => ({ x: clamp(p.x, 0, size.width), y: clamp(p.y, 0, size.height) });
export const rectangle = (a: Point, b: Point): Rect => ({ x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) });

export function pixelBounds(roi: Rect, size: Size): PixelBounds {
  if (![roi.x0, roi.y0, roi.x1, roi.y1].every(Number.isFinite) || !Number.isSafeInteger(size.width) || !Number.isSafeInteger(size.height) || size.width <= 0 || size.height <= 0) throw new AnalysisError('invalidRoi');
  if (roi.x1 < roi.x0 || roi.y1 < roi.y0) throw new AnalysisError('invalidRoi');
  if (roi.x1 === roi.x0 || roi.y1 === roi.y0) throw new AnalysisError('emptyRoi');
  const x0 = clamp(Math.floor(roi.x0), 0, size.width);
  const y0 = clamp(Math.floor(roi.y0), 0, size.height);
  const x1 = clamp(Math.ceil(roi.x1), 0, size.width);
  const y1 = clamp(Math.ceil(roi.y1), 0, size.height);
  const width = x1 - x0, height = y1 - y0;
  if (width <= 0 || height <= 0) throw new AnalysisError('emptyRoi');
  return { x0, y0, x1, y1, width, height, pixelCount: width * height };
}

export function fitTransform(image: Size, viewport: Size): Transform {
  const scale = Math.min(viewport.width / image.width, viewport.height / image.height);
  return { scale, tx: (viewport.width - image.width * scale) / 2, ty: (viewport.height - image.height * scale) / 2 };
}

export function zoomAt(t: Transform, anchor: Point, scale: number): Transform {
  const p = screenToImage(anchor, t);
  return { scale, tx: anchor.x - p.x * scale, ty: anchor.y - p.y * scale };
}

export function resizeViewport(t: Transform, oldView: Size, newView: Size, image: Size): Transform {
  const center = screenToImage({ x: oldView.width / 2, y: oldView.height / 2 }, t);
  const factor = t.scale / fitTransform(image, oldView).scale;
  const scale = fitTransform(image, newView).scale * factor;
  return { scale, tx: newView.width / 2 - center.x * scale, ty: newView.height / 2 - center.y * scale };
}

export function moveRect(roi: Rect, delta: Point, size: Size): Rect {
  const dx = clamp(delta.x, -roi.x0, size.width - roi.x1);
  const dy = clamp(delta.y, -roi.y0, size.height - roi.y1);
  return { x0: roi.x0 + dx, y0: roi.y0 + dy, x1: roi.x1 + dx, y1: roi.y1 + dy };
}
