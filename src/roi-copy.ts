import { QuantError } from './errors';
import { pixelBounds } from './roi-geometry';
import { circlePixelRows } from './circle-geometry';
import { isCircle, type Roi, type Size } from './types';

export function copyRoiSize(source: Roi, sourceSize: Size, target: Roi | null, targetSize: Size): Roi {
  const center = target ? isCircle(target) ? { x: target.cx, y: target.cy } : { x: (target.x0 + target.x1) / 2, y: (target.y0 + target.y1) / 2 } : { x: targetSize.width / 2, y: targetSize.height / 2 };
  if (isCircle(source)) {
    circlePixelRows(source, sourceSize);
    if (source.r * 2 > Math.min(targetSize.width, targetSize.height)) throw new QuantError('copySize');
    const circle = { shape: 'circle' as const, r: source.r, cx: Math.max(source.r, Math.min(center.x, targetSize.width - source.r)), cy: Math.max(source.r, Math.min(center.y, targetSize.height - source.r)) };
    circlePixelRows(circle, targetSize); return circle;
  }
  const { width, height } = pixelBounds(source, sourceSize);
  if (width > targetSize.width || height > targetSize.height) throw new QuantError('copySize');
  const x0 = Math.max(0, Math.min(Math.round(center.x - width / 2), targetSize.width - width));
  const y0 = Math.max(0, Math.min(Math.round(center.y - height / 2), targetSize.height - height));
  return { x0, y0, x1: x0 + width, y1: y0 + height };
}
