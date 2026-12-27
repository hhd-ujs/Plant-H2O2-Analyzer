import { QuantError } from './errors';
import { requireActiveCalibration } from './calibration';
import type { Calibration, ConcentrationResult } from './types';

export function deltaGray(blank: number, sample: number): number {
  if (![blank, sample].every(n => Number.isFinite(n) && n >= 0 && n <= 255)) throw new QuantError('quantGray');
  return blank - sample; // Full precision, never parse the two-decimal UI values.
}
export function calculateConcentration(delta: number, curve: Calibration, today?: string): ConcentrationResult {
  requireActiveCalibration(curve, today);
  if (!Number.isFinite(delta) || delta < -255 || delta > 255) throw new QuantError('quantGray');
  const log10C = (delta - curve.b) / curve.a, value = 10 ** log10C;
  if (!Number.isFinite(log10C) || !Number.isFinite(value) || value <= 0) throw new QuantError('quantNumber');
  const low = Math.log10(curve.cMin), high = Math.log10(curve.cMax);
  // Compare in response space. Exact forward evaluations at declared endpoints
  // are included without a user-visible epsilon that broadens the fitted range.
  const endpoint1 = curve.a * low + curve.b, endpoint2 = curve.a * high + curve.b;
  let range: ConcentrationResult['range'];
  if (Number.isFinite(endpoint1) && Number.isFinite(endpoint2) && endpoint1 !== endpoint2) {
    range = curve.a > 0 ? (delta < endpoint1 ? 'below' : delta > endpoint2 ? 'above' : 'within') : (delta > endpoint1 ? 'below' : delta < endpoint2 ? 'above' : 'within');
  } else range = log10C < low ? 'below' : log10C > high ? 'above' : 'within';
  return { value, log10C, range };
}
export function formatConcentration(value: number): string {
  if (!Number.isFinite(value) || value <= 0) throw new QuantError('quantNumber');
  return value < 0.01 || value >= 10000 ? value.toExponential(2) : Number(value.toPrecision(3)).toString();
}
export const formatDelta = (delta: number): string => Object.is(delta, -0) ? '0.00' : delta.toFixed(2);
