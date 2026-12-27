import type { AnalysisSession } from './analysis-session';
import type { LoadedImage } from './image-loader';
import { getLanguage } from './i18n';
import { formatMeanGray } from './gray-math';
import { isCircle } from './types';
import { getReadout, rgbText } from './readout';

type PairSlot = 'blank' | 'sample';
interface Preview { file: File; version: number; serial: number }
const slots: PairSlot[] = ['blank', 'sample'];
const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const words = {
  zh: { title: '选区对照', blank: 'Blank · 空白', sample: 'Sample · 样品', edit: '重新调整选区', hint: '点击圆图可调整对应选区', failed: '圆形预览未能生成，可重新计算重试；测量结果未改变。', editBlank: '调整 Blank 圆形选区', editSample: '调整 Sample 圆形选区' },
  en: { title: 'ROI comparison', blank: 'Blank', sample: 'Sample', edit: 'Adjust ROIs', hint: 'Tap a circle to edit its ROI', failed: 'Circle preview unavailable. Recalculate to retry; measurement results are unchanged.', editBlank: 'Edit Blank circular ROI', editSample: 'Edit Sample circular ROI' },
};

/** Display-only crops made from the measured original canvas. Never used as calculation inputs. */
export class PairComparison {
  private previews: Partial<Record<PairSlot, Preview>> = {};
  private serial = 0;
  private editingPair: string | null = null;
  private showing = false;
  private failed = false;
  private section: HTMLElement;
  private editButton: HTMLButtonElement;
  private warning: HTMLElement;

  constructor(private session: AnalysisSession, private select: (id: PairSlot) => void) {
    this.section = document.createElement('section');
    this.section.id = 'pair-comparison'; this.section.className = 'pair-comparison'; this.section.hidden = true;
    this.section.setAttribute('aria-labelledby', 'comparison-title');
    this.section.innerHTML = `<h2 id="comparison-title" class="sr-only"></h2><div class="comparison-grid">${slots.map(id => `<button id="compare-${id}" class="comparison-item" type="button"><span id="compare-${id}-label"></span><canvas id="compare-${id}-canvas" width="512" height="512" aria-hidden="true"></canvas><output id="compare-${id}-gray"></output></button>`).join('')}</div><p id="comparison-hint"></p>`;
    document.querySelector('.workspace')!.append(this.section);
    this.editButton = document.createElement('button'); this.editButton.id = 'compare-edit'; this.editButton.type = 'button'; this.editButton.className = 'primary'; this.editButton.hidden = true;
    element('action-bar').append(this.editButton);
    this.warning = document.createElement('p'); this.warning.id = 'comparison-warning'; this.warning.className = 'hint'; this.warning.hidden = true; this.warning.setAttribute('role', 'status');
    document.querySelector('.editor-card')!.append(this.warning);
    for (const id of slots) element('compare-' + id).addEventListener('click', () => this.edit(id));
    this.editButton.addEventListener('click', () => this.edit(this.session.active === 'blank' ? 'blank' : 'sample'));
  }

  /** Call only after the corresponding result was accepted by AnalysisSession. */
  capture(id: PairSlot, image: LoadedImage): void {
    const slot = this.session.slots[id], roi = slot.roi;
    if (!slot.file || !slot.result || !roi || !isCircle(roi)) return;
    try {
      const canvas = element<HTMLCanvasElement>('compare-' + id + '-canvas');
      canvas.width = canvas.height = 512;
      const context = canvas.getContext('2d', { colorSpace: 'srgb' });
      if (!context) throw new Error('No preview context');
      const side = canvas.width, diameter = roi.r * 2;
      context.save();
      context.beginPath(); context.arc(side / 2, side / 2, side / 2, 0, 2 * Math.PI); context.clip();
      // Same white background as measurement for transparent PNG, applied to this display canvas only.
      context.fillStyle = '#fff'; context.fillRect(0, 0, side, side);
      context.drawImage(image.canvas, roi.cx - roi.r, roi.cy - roi.r, diameter, diameter, 0, 0, side, side);
      context.restore();
      this.previews[id] = { file: slot.file, version: slot.version, serial: ++this.serial };
      this.failed = false;
    } catch {
      delete this.previews[id]; this.failed = true;
    }
  }

  private pairKey(): string | null {
    for (const id of slots) {
      const slot = this.session.slots[id], preview = this.previews[id];
      if (!slot.result || !slot.roi || !isCircle(slot.roi) || !preview || preview.file !== slot.file || preview.version !== slot.version) return null;
    }
    return `${this.previews.blank!.serial}:${this.previews.sample!.serial}`;
  }

  private edit(id: PairSlot): void {
    this.editingPair = this.pairKey(); this.showing = false;
    this.section.hidden = true; this.editButton.hidden = true;
    document.body.classList.remove('comparison-mode');
    this.select(id);
  }

  refresh(quant: boolean, loading: boolean): void {
    // Invalidation tracks the measured image and ROI revision. View-only restoration
    // can replace a result object with an identical copy without changing its revision.
    for (const id of slots) {
      const preview = this.previews[id], slot = this.session.slots[id];
      if (preview && (preview.file !== slot.file || preview.version !== slot.version || !slot.result)) {
        delete this.previews[id];
        const canvas = element<HTMLCanvasElement>('compare-' + id + '-canvas');
        canvas.width = canvas.height = 0;
      }
    }
    const key = this.pairKey();
    this.showing = quant && !loading && key !== null && key !== this.editingPair;
    const text = words[getLanguage()];
    element('comparison-title').textContent = text.title;
    element('comparison-hint').textContent = text.hint;
    this.editButton.textContent = text.edit;
    for (const id of slots) {
      element('compare-' + id + '-label').textContent = text[id];
      element('compare-' + id).setAttribute('aria-label', id === 'blank' ? text.editBlank : text.editSample);
      element('compare-' + id + '-gray').textContent = getReadout() === 'rgb' ? rgbText(this.session.slots[id].result) : this.session.slots[id].result ? formatMeanGray(this.session.slots[id].result!.meanGray) : '—';
    }
    this.warning.hidden = !this.failed || !quant; this.warning.textContent = text.failed;
    this.section.hidden = !this.showing; this.editButton.hidden = !this.showing;
    document.body.classList.toggle('comparison-mode', this.showing);
  }
}
