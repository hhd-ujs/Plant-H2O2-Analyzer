import { calibrationSignature, requireActiveCalibration, validateCalibration } from './calibration';
import type { Calibration } from './types';

export const CALIBRATION_STORAGE_KEY = 'plant-h2o2-current-calibration-v1';
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;
export const CALIBRATION_EQUATION = 'deltaGray=a*log10(C)+b';
export interface SavedCalibration { curve: Calibration; confirmed: boolean; legacy: boolean }
function parameters(value: unknown): Calibration {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid saved calibration');
  const { name, a, b, cMin, cMax, timeMin, validUntil, disabled } = value as Calibration;
  const curve: Calibration = { name, a, b, cMin, cMax, timeMin, validUntil, disabled };
  validateCalibration(curve); return curve;
}
/** One atomic localStorage write; only an explicit user save may replace the record. */
export function saveCalibration(storage: StorageAccess, curve: Calibration, confirmed = false): void {
  const saved = parameters(curve); requireActiveCalibration(saved);
  storage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify({
    schema: 2, equation: CALIBRATION_EQUATION, concentrationUnit: 'μM', timeUnit: 'min', curve: saved,
    confirmation: confirmed ? calibrationSignature(saved) : null,
  }));
}
export function loadSavedCalibration(storage: StorageAccess): SavedCalibration | null {
  const raw = storage.getItem(CALIBRATION_STORAGE_KEY); if (raw === null) return null;
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid saved calibration');
  const curve = parameters(parsed.curve);
  // v1.2/v1.3 records stored no applicability confirmation. Preserve their
  // complete values, but require one explicit confirmation and new save.
  if (parsed.schema === 1) return { curve, confirmed: false, legacy: true };
  if (parsed.schema !== 2 || parsed.equation !== CALIBRATION_EQUATION || parsed.concentrationUnit !== 'μM' || parsed.timeUnit !== 'min') throw new Error('Unsupported saved calibration');
  if (parsed.confirmation !== null && parsed.confirmation !== calibrationSignature(curve)) throw new Error('Saved confirmation does not match parameters');
  // Expiry and disabled state must still be checked each time it is used.
  return { curve, confirmed: parsed.confirmation !== null, legacy: false };
}
export function loadCalibration(storage: StorageAccess): Calibration | null {
  return loadSavedCalibration(storage)?.curve ?? null;
}
