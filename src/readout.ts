import { getLanguage } from './i18n';
import { formatMeanGray } from './gray-math';
import type { AnalysisSession } from './analysis-session';
import type { AnalysisResult } from './types';

export type Readout = 'gray' | 'rgb';
let readout: Readout = 'gray';
export const getReadout = (): Readout => readout;
export const setReadout = (next: Readout): void => { readout = next; };
const node = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const channels = ['r', 'g', 'b'] as const;

export function rgbText(result: AnalysisResult | null): string {
  return channels.map(c => `${c.toUpperCase()} ${result?.meanRgb ? formatMeanGray(result.meanRgb[c]) : '—'}`).join('\n');
}

export function prepareReadout(): void {
  const setting = document.createElement('div'); setting.className = 'settings-language';
  setting.innerHTML = '<span id="readout-label"></span><div class="language-choices" role="group" aria-labelledby="readout-label"><button id="readout-gray" type="button"></button><button id="readout-rgb" type="button">RGB</button></div>';
  node('help-sheet').querySelector('.sheet-content')!.prepend(setting);
  const panel = document.createElement('section'); panel.id = 'rgb-results'; panel.hidden = true;
  panel.setAttribute('aria-labelledby', 'rgb-title');
  panel.innerHTML = `<h2 id="rgb-title"></h2><p id="rgb-hint" class="hint"></p><div class="rgb-table"><div class="rgb-table-heading"><span></span><span>R</span><span>G</span><span>B</span></div>${(['blank', 'sample', 'single'] as const).map(id => `<div id="rgb-${id}-row"><div><span id="rgb-${id}-label"></span><small id="rgb-${id}-pixels"></small></div>${channels.map(c => `<output id="rgb-${id}-${c}">—</output>`).join('')}</div>`).join('')}</div><p id="rgb-state" class="hint" role="status" aria-live="polite"></p>`;
  document.querySelector('.summary-pane')!.append(panel);
  const method = document.createElement('p'); method.id = 'rgb-method';
  document.querySelector('.methods')!.append(method);
}

/** Pure presentation switch: no changes to ROI, session, calibration or numeric results. */
export function renderReadout(session: AnalysisSession, quant: boolean): void {
  const rgb = readout === 'rgb', zh = getLanguage() === 'zh';
  document.body.classList.toggle('rgb-mode', rgb);
  node('readout-label').textContent = zh ? '读取方式' : 'Readout';
  node('readout-gray').textContent = zh ? '平均灰度' : 'Mean Gray';
  node('readout-gray').setAttribute('aria-pressed', String(!rgb));
  node('readout-rgb').setAttribute('aria-pressed', String(rgb));
  node('rgb-results').hidden = !rgb;
  node('rgb-title').textContent = zh ? '平均 RGB' : 'Mean RGB';
  node('rgb-hint').textContent = zh ? '选区内通道均值 · 0–255' : 'Mean channels within ROI · 0–255';
  node('rgb-method').textContent = zh
    ? 'RGB 为同一原图选区内 R、G、B 各通道的算术平均值（0–255），透明像素先按白底合成。显示两位小数，复制包含完整精度。RGB 读取不使用灰度标准曲线换算浓度。'
    : 'RGB reports the arithmetic mean of each channel (0–255) in the same original-pixel ROI, after white compositing for transparency. Display uses two decimals; copied results include full precision. RGB is not converted to concentration using the grayscale curve.';
  const ids = quant ? ['blank', 'sample'] as const : ['single'] as const;
  for (const id of ['blank', 'sample', 'single'] as const) {
    node(`rgb-${id}-row`).hidden = !ids.some(value => value === id);
    node(`rgb-${id}-label`).textContent = id === 'single' ? (zh ? '当前选区' : 'Current ROI') : id === 'blank' ? 'Blank' : 'Sample';
    const result = session.slots[id].result;
    node(`rgb-${id}-pixels`).textContent = result ? `N = ${result.pixelCount}` : '';
    for (const c of channels) node(`rgb-${id}-${c}`).textContent = result?.meanRgb ? formatMeanGray(result.meanRgb[c]) : '—';
  }
  const measured = ids.some(id => !!session.slots[id].result?.meanRgb);
  node('rgb-state').textContent = measured
    ? (zh ? 'RGB 读取不换算 H₂O₂ 浓度' : 'RGB readout does not convert to H₂O₂ concentration')
    : (zh ? '选择圆形区域后点击读取。' : 'Select a circular ROI, then tap Read.');
  if (rgb && quant) {
    node<HTMLButtonElement>('quant-copy').disabled = !measured;
    node('quant-copy').textContent = zh ? '复制 RGB 结果' : 'Copy RGB results';
  }
}

export function rgbSummary(session: AnalysisSession, quant: boolean): string {
  const ids = quant ? ['blank', 'sample'] as const : ['single'] as const;
  return ['Plant H₂O₂ Analyzer v1.7.0 · Mean RGB (0–255) · white composite', ...ids.flatMap(id => {
    const slot = session.slots[id], result = slot.result;
    if (!result?.meanRgb) return [];
    return [`${id}: ${slot.file?.name ?? '—'}`, `ROI=${JSON.stringify(slot.roi)} · N=${result.pixelCount}`, rgbText(result).replaceAll('\n', ' · '), ...channels.map(c => `${c.toUpperCase()}_raw=${result.meanRgb![c]}`)];
  }), 'RGB readout only; no ΔGray or H₂O₂ concentration conversion.'].join('\n');
}
