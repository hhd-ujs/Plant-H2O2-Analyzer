import { QuantError } from './errors';
import type { Calibration } from './types';

export function localDate(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1000 || year > 9999) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}
export function validateCalibration(c: Calibration): void {
  if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 120) throw new QuantError('curveName');
  if (!Number.isFinite(c.a) || c.a === 0) throw new QuantError('curveSlope');
  if (!Number.isFinite(c.b)) throw new QuantError('curveIntercept');
  if (![c.cMin, c.cMax].every(Number.isFinite) || c.cMin <= 0 || c.cMax <= c.cMin) throw new QuantError('curveRange');
  if (!Number.isFinite(c.timeMin) || c.timeMin <= 0) throw new QuantError('curveTime');
  if (typeof c.disabled !== 'boolean' || (c.validUntil !== null && (typeof c.validUntil !== 'string' || !validDate(c.validUntil)))) throw new QuantError('curveDate');
}
export function requireActiveCalibration(c: Calibration, today = localDate()): void {
  validateCalibration(c);
  if (c.disabled) throw new QuantError('curveDisabled');
  if (c.validUntil && today > c.validUntil) throw new QuantError('curveExpired');
}
export function calibrationSignature(c: Calibration): string {
  return JSON.stringify([c.name, c.a, c.b, c.cMin, c.cMax, c.timeMin, c.validUntil, c.disabled]);
}
