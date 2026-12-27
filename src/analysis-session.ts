import type { AnalysisResult, AnalysisSlot, EditorSnapshot, Roi, Size } from './types';

export interface SlotState {
  selection?:import('./fixed-radius').Selection;
  file: File | null; size: Size | null; snapshot: EditorSnapshot | null; roi: Roi | null;
  result: AnalysisResult | null; version: number;
}
const empty = (): SlotState => ({ file: null, size: null, snapshot: null, roi: null, result: null, version: 0 });
export class AnalysisSession {
  readonly slots: Record<AnalysisSlot, SlotState> = { single: empty(), blank: empty(), sample: empty() };
  active: AnalysisSlot = 'single';
  replace(id: AnalysisSlot, file: File): void {
    this.slots[id] = { ...empty(), file, version: this.slots[id].version + 1 };
  }
  edit(id: AnalysisSlot, roi: Roi | null): void {
    const slot = this.slots[id]; slot.selection=undefined; slot.version++; slot.roi = roi && { ...roi }; slot.result = null;
  }
  accept(id: AnalysisSlot, version: number, result: AnalysisResult): boolean {
    if (this.slots[id].version !== version) return false;
    this.slots[id].result = { ...result }; return true;
  }
}
