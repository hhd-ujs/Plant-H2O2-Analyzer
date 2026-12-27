import { openPanel, refreshUiShell } from './ui-shell';
import { getLanguage, t } from './i18n';
import { pixelBounds } from './roi-geometry';
import { formatMeanGray } from './gray-math';
import { copyText } from './results-panel';
import { getReadout, renderReadout, rgbSummary } from './readout';
import { calibrationSignature, requireActiveCalibration, validateCalibration } from './calibration';
import { loadSavedCalibration, saveCalibration, type SavedCalibration } from './calibration-store';
import { calculateConcentration, deltaGray, formatConcentration, formatDelta } from './quantification';
import { QuantError } from './errors';
import type { AnalysisSession } from './analysis-session';
import { isCircle, type AnalysisSlot, type Calibration } from './types';

const zh = {
  single: '单图灰度', quant: 'H₂O₂ 定量',
  concentrationLabel: 'H₂O₂ 浓度', openCalibration: '设置 / 核对校准', calculateBlank: '计算 Blank', calculateSample: '计算 Sample', blankGray: 'Blank 灰度', sampleGray: 'Sample 灰度', copyBlank: 'Blank 尺寸 → Sample', copySample: 'Sample 尺寸 → Blank', blank: 'Blank · 空白', sample: 'Sample · 样品',
  select: '选择照片', edit: '编辑选区', copySizeAction: '复制尺寸到另一张', noPhoto: '尚未导入', notMeasured: '请编辑 ROI 并计算',
  jump: '查看结果', current: '当前编辑', results: 'ΔGray 与 H₂O₂ 结果', calibration: '标准曲线设置', name: '曲线名称 / 编号', slope: '斜率 a', intercept: '截距 b',
  min: '有效浓度下限 · μM', max: '有效浓度上限 · μM', time: '检测时间 · min', until: '有效至（可选）', disabled: '停用此曲线',
  conditions: '确认本次反应时间与本曲线一致，并确认曲线适用于本次实验', confirm: '确认使用本曲线', save: '保存校准参数', discard: '放弃修改，恢复已保存参数',
  needPair: '先完成 Blank 与 Sample 的灰度计算。', needCurve: '请输入并确认实验校准曲线。', confirmed: '已确认', unconfirmed: '待确认',
  within: '有效范围内', below: '低于有效范围 · 外推估计，不作为有效定量', above: '高于有效范围 · 外推估计，不作为有效定量',
  negative: 'ΔGray 为负，请核对 Blank / Sample 和实验条件；结果保留符号。', noExpiry: '未设置有效期，需确认适用性',
  saved: '校准参数已保存', loaded: '已自动恢复保存的校准参数', restored: '已恢复保存的校准参数', noSaved: '本机未保存校准参数，请输入并确认标准曲线。', unsaved: '存在未保存的修改', savedState: '已保存到本机', legacy: '已加载旧版参数，请确认并保存一次以启用自动恢复确认状态。', storageError: '本地校准数据无法保存或读取，请重新输入、确认并保存；不会使用默认参数。',
  copySummary: '复制定量摘要', copied: '已复制', copyFailed: '复制失败，请选中结果手动复制。',
  sizeNote: '尺寸按原图 px 复制；不同拍摄倍率不保证相同实际面积。圆形像素数以实际统计为准。',
  copyShapeConfirm: '复制尺寸会将目标切换为源选区形状，并清除目标灰度和定量结果。继续吗？',
  curveName: '请输入不超过 120 字的曲线名称或编号。', curveSlope: '斜率 a 必须是有限数值且不为 0。', curveIntercept: '截距 b 必须是有限数值。',
  curveRange: '有效范围必须满足 0 < 下限 < 上限，单位 μM。', curveTime: '检测时间必须大于 0，单位 min。', curveDate: '有效期日期或曲线状态无效。',
  curveExpired: '此曲线已过期，不能输出有效浓度。', curveDisabled: '此曲线已停用，不能输出有效浓度。', curveUnconfirmed: '请确认检测时间与实验适用性，再点击确认使用本曲线。',
  quantNumber: '浓度反算溢出、下溢或无法可靠表示；未输出 0 或无限大浓度。', quantGray: '灰度或 ΔGray 无效，请重新计算原图 ROI。', copySize: '目标照片容纳不了源选区尺寸；未自动缩小。',
};
type QKey = keyof typeof zh;
const en: Record<QKey, string> = {
  single: 'Single gray', quant: 'H₂O₂ quantification',
  concentrationLabel: 'H₂O₂ concentration', openCalibration: 'Review calibration', calculateBlank: 'Calculate Blank', calculateSample: 'Calculate Sample', blankGray: 'Blank gray', sampleGray: 'Sample gray', copyBlank: 'Blank size → Sample', copySample: 'Sample size → Blank', blank: 'Blank', sample: 'Sample',
  select: 'Choose photo', edit: 'Edit ROI', copySizeAction: 'Copy size to other photo', noPhoto: 'No photo', notMeasured: 'Edit an ROI and calculate',
  jump: 'View results', current: 'Editing', results: 'ΔGray & H₂O₂ results', calibration: 'Calibration settings', name: 'Curve name / ID', slope: 'Slope a', intercept: 'Intercept b',
  min: 'Minimum concentration · μM', max: 'Maximum concentration · μM', time: 'Detection time · min', until: 'Valid through (optional)', disabled: 'Disable this curve',
  conditions: 'Confirm the reaction time matches this curve and the curve applies to this experiment', confirm: 'Confirm this curve', save: 'Save calibration parameters', discard: 'Discard edits and restore saved parameters',
  needPair: 'Calculate both Blank and Sample first.', needCurve: 'Enter and confirm your experimental calibration.', confirmed: 'Confirmed', unconfirmed: 'Needs confirmation',
  within: 'Within valid range', below: 'Below valid range · Extrapolated estimate, not valid quantification', above: 'Above valid range · Extrapolated estimate, not valid quantification',
  negative: 'ΔGray is negative. Check Blank / Sample and experimental conditions; its sign is retained.', noExpiry: 'No expiry set; confirm applicability',
  saved: 'Calibration parameters saved', loaded: 'Saved calibration parameters restored automatically', restored: 'Saved calibration parameters restored', noSaved: 'No saved calibration. Enter and confirm your calibration.', unsaved: 'Unsaved changes', savedState: 'Saved on this device', legacy: 'Legacy parameters loaded. Confirm and save once to enable automatic restoration of confirmation.', storageError: 'Cannot save or read local calibration. Re-enter, confirm and save; no default parameters will be used.',
  copySummary: 'Copy quantitative summary', copied: 'Copied', copyFailed: 'Copy failed. Select and copy the values manually.',
  sizeNote: 'Sizes are original px. Different imaging magnification does not imply equal physical area. Circular pixel counts are measured.',
  copyShapeConfirm: 'Copying changes the target to the source shape and clears its gray and quantitative results. Continue?',
  curveName: 'Enter a curve name / ID of at most 120 characters.', curveSlope: 'Slope a must be finite and nonzero.', curveIntercept: 'Intercept b must be finite.',
  curveRange: 'Valid range must satisfy 0 < minimum < maximum, in μM.', curveTime: 'Detection time must be positive, in min.', curveDate: 'Invalid expiry date or curve status.',
  curveExpired: 'This calibration has expired. No valid concentration.', curveDisabled: 'This calibration is disabled. No valid concentration.', curveUnconfirmed: 'Confirm reaction time and applicability, then confirm this curve.',
  quantNumber: 'Concentration overflowed, underflowed or cannot be represented reliably. No zero/infinite concentration was reported.', quantGray: 'Invalid gray or ΔGray. Recalculate the original ROI.', copySize: 'Target image cannot fit the source size. It was not reduced.',
};
export const q = (key: QKey): string => (getLanguage() === 'zh' ? zh : en)[key];
const node = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const quantitativeTabsHtml = `<div class="segmented analysis-modes"><button id="analysis-single" type="button" data-q="single" aria-pressed="true"></button><button id="analysis-quant" type="button" data-q="quant" aria-pressed="false"></button></div><section id="quant-photos" hidden><div class="pair-grid">${(['blank','sample'] as const).map(id => `<section class="pair-card" id="${id}-card"><button id="edit-${id}" type="button" aria-pressed="false"><span data-q="${id}"></span><span id="${id}-compact" class="slot-state"></span></button><button id="choose-${id}" type="button" hidden data-q="select"></button><input id="${id}-file" type="file" accept="image/jpeg,image/png,image/heic,image/heif,.jpg,.jpeg,.png,.heic,.heif" hidden /></section>`).join('')}</div><button id="quant-jump" type="button" data-q="jump"></button><p id="editing-slot" class="editing-slot"></p><p class="hint size-note" data-q="sizeNote"></p></section>`;
export const quantitativeResultsHtml = `<section id="quant-results" class="quant-results" hidden><h2 class="sr-only" data-q="results"></h2><div class="concentration"><span data-q="concentrationLabel"></span><div><output id="concentration-value">—</output><span>μM</span></div></div><p id="quant-state" role="status" aria-live="polite"></p><div class="quant-gray-grid"><div><span>Gray_blank</span><output id="gray-blank">—</output></div><div><span>Gray_sample</span><output id="gray-sample">—</output></div><div><span>ΔGray</span><output id="delta-gray">—</output></div></div><p id="delta-warning" class="warning" hidden></p><p id="curve-summary" class="curve-summary"></p><button id="quant-copy" type="button" data-q="copySummary" disabled></button><button id="open-calibration" type="button" data-q="openCalibration"></button><details id="calibration-settings" class="calibration-settings"><summary data-q="calibration"></summary><p class="hint">ΔGray = a × log10(C) + b · C / μM</p><div class="curve-grid"><label><span data-q="name"></span><input id="curve-name" type="text" maxlength="120" autocomplete="off" /></label>${[['a','slope'],['b','intercept'],['min','min'],['max','max'],['time','time']].map(([id,key]) => `<label><span data-q="${key}"></span><input id="curve-${id}" type="number" inputmode="${id === 'a' || id === 'b' ? 'text' : 'decimal'}" step="any" /></label>`).join('')}<label><span data-q="until"></span><input id="curve-until" type="date" /></label></div><label class="check-row"><input id="curve-disabled" type="checkbox" /><span data-q="disabled"></span></label><label class="check-row"><input id="curve-conditions" type="checkbox" /><span data-q="conditions"></span></label><div class="curve-actions"><button id="curve-confirm" type="button" class="primary" data-q="confirm"></button><button id="curve-save" type="button" data-q="save"></button><button id="curve-discard" type="button" data-q="discard" hidden></button></div></details><p id="curve-storage-state" class="hint" role="status" aria-live="polite"></p><p id="curve-feedback" class="hint" aria-live="polite" hidden></p></section>`;

interface Hooks { select: (id: AnalysisSlot) => void; mode: (quant: boolean) => void; file: (id: AnalysisSlot, file: File) => void; copySize: (source: 'blank' | 'sample') => void }
export class QuantitativePanel {
  isQuant = false;
  private confirmation: string | null = null;
  private feedback: QKey | null = null;
  private loading = false;
  private saved: SavedCalibration | null = null;
  private storageFailed = false;
  private inputState = '';
  private inputSignature(): string {
    return JSON.stringify([...document.querySelectorAll<HTMLInputElement>('#calibration-settings input')].map(input => input.type === 'checkbox' ? input.checked : input.value));
  }
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;
  private setFeedback(key: QKey): void {
    if (this.feedbackTimer !== null) clearTimeout(this.feedbackTimer);
    this.feedbackTimer = null; this.feedback = key;
    if (['saved', 'loaded', 'restored', 'copied'].includes(key)) {
      this.feedbackTimer = setTimeout(() => { this.feedback = null; this.feedbackTimer = null; this.render(); }, 3000);
    }
  }
  private restoreSaved(): void {
    if (!this.saved) return;
    this.fill(this.saved.curve);
    if (this.saved.confirmed) {
      try { requireActiveCalibration(this.saved.curve); this.confirmation = calibrationSignature(this.saved.curve); node<HTMLInputElement>('curve-conditions').checked = true; }
      catch { /* Retain expired/disabled parameters for inspection, never activation. */ }
    }
    this.inputState = this.inputSignature();
  }
  constructor(private session: AnalysisSession, hooks: Hooks) {
    node('open-calibration').addEventListener('click', () => { node<HTMLDetailsElement>('calibration-settings').open = true; openPanel('calibration'); });
    for (const id of ['curve-confirm','curve-save','curve-discard']) node(id).addEventListener('click', () => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
    node('quant-jump').addEventListener('click', () => node('quant-results').scrollIntoView({ block: 'start', behavior: 'smooth' }));
    node('analysis-single').addEventListener('click', () => { this.isQuant = false; hooks.mode(false); this.render(); });
    node('analysis-quant').addEventListener('click', () => { this.isQuant = true; hooks.mode(true); this.render(); });
    for (const id of ['blank', 'sample'] as const) {
      node('choose-' + id).addEventListener('click', () => { node<HTMLInputElement>(id + '-file').value = ''; node(id + '-file').click(); });
      node(id + '-file').addEventListener('change', () => { const input = node<HTMLInputElement>(id + '-file'), file = input.files?.[0]; input.value = ''; if (file) hooks.file(id, file); });
      node('edit-' + id).addEventListener('click', () => hooks.select(id));
      node('copy-size-' + id).addEventListener('click', () => hooks.copySize(id));
    }
    this.inputState = this.inputSignature();
    for (const element of document.querySelectorAll<HTMLInputElement>('#calibration-settings input')) {
      // WebKit can deliver change after the blur/click save handler. Ignore a
      // duplicate of the input event; only actual edits revoke confirmation.
      const invalidate = () => { if (this.inputSignature() === this.inputState) return; this.confirmation = null; if (element.id !== 'curve-conditions') node<HTMLInputElement>('curve-conditions').checked = false; this.inputState = this.inputSignature(); if (this.feedbackTimer !== null) clearTimeout(this.feedbackTimer); this.feedbackTimer = null; this.feedback = null; this.render(); };
      element.addEventListener('input', invalidate); element.addEventListener('change', invalidate);
    }
    node('curve-confirm').addEventListener('click', () => {
      try { const curve = this.draft(); requireActiveCalibration(curve); if (!node<HTMLInputElement>('curve-conditions').checked) throw new QuantError('curveUnconfirmed'); this.confirmation = calibrationSignature(curve); this.setFeedback('confirmed'); }
      catch (error) { this.confirmation = null; this.setFeedback(this.errorKey(error)); } this.render();
    });
    node('curve-save').addEventListener('click', () => {
      try {
        const curve = this.draft(); requireActiveCalibration(curve);
        if (this.confirmation !== calibrationSignature(curve)) throw new QuantError('curveUnconfirmed');
        saveCalibration(window.localStorage, curve, true);
        this.saved = { curve: { ...curve }, confirmed: true, legacy: false }; this.storageFailed = false; this.setFeedback('saved');
      } catch (error) { if (!(error instanceof QuantError)) this.storageFailed = true; this.setFeedback(error instanceof QuantError ? error.code : 'storageError'); } this.render();
    });
    node('curve-discard').addEventListener('click', () => { this.restoreSaved(); this.setFeedback('restored'); this.render(); });
    node('quant-copy').addEventListener('click', async () => { const before = this.summary(); const success = await copyText(before); if (before === this.summary()) { this.setFeedback(success ? 'copied' : 'copyFailed'); this.render(); } });
    try { this.saved = loadSavedCalibration(window.localStorage); if (this.saved) { this.restoreSaved(); this.setFeedback(this.saved.legacy ? 'legacy' : 'loaded'); } } catch { this.storageFailed = true; this.setFeedback('storageError'); }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.render(); });
    window.addEventListener('pageshow', () => this.render());
    window.setInterval(() => this.render(), 30000); // Expiry is rechecked across midnight, including offline.
  }
  private errorKey(error: unknown): QKey { return error instanceof QuantError ? error.code : 'quantNumber'; }
  draft(): Calibration { return { name: node<HTMLInputElement>('curve-name').value.trim(), a: node<HTMLInputElement>('curve-a').valueAsNumber, b: node<HTMLInputElement>('curve-b').valueAsNumber, cMin: node<HTMLInputElement>('curve-min').valueAsNumber, cMax: node<HTMLInputElement>('curve-max').valueAsNumber, timeMin: node<HTMLInputElement>('curve-time').valueAsNumber, validUntil: node<HTMLInputElement>('curve-until').value || null, disabled: node<HTMLInputElement>('curve-disabled').checked }; }
  private fill(curve: Calibration): void {
    node<HTMLInputElement>('curve-name').value = curve.name;
    for (const [id, value] of Object.entries({ a: curve.a, b: curve.b, min: curve.cMin, max: curve.cMax, time: curve.timeMin })) node<HTMLInputElement>('curve-' + id).value = String(value);
    node<HTMLInputElement>('curve-until').value = curve.validUntil ?? ''; node<HTMLInputElement>('curve-disabled').checked = curve.disabled;
    this.confirmation = null; node<HTMLInputElement>('curve-conditions').checked = false;
    this.inputState = this.inputSignature();
  }
  private curveSummary(curve: Calibration): string {
    const number = (value: number) => Number.isFinite(value) ? String(value) : '—';
    let state: QKey = this.confirmation === calibrationSignature(curve) ? 'confirmed' : 'unconfirmed';
    try { requireActiveCalibration(curve); } catch (error) { state = this.errorKey(error); }
    return `${curve.name || '—'} · a=${number(curve.a)}, b=${number(curve.b)} · ${number(curve.cMin)}–${number(curve.cMax)} μM · ${number(curve.timeMin)} min · ${curve.validUntil || q('noExpiry')} · ${q(state)}`;
  }
  render(loading?: boolean): void {
    if (loading !== undefined) this.loading = loading;
    document.querySelectorAll<HTMLElement>('[data-q]').forEach(element => { element.textContent = q(element.dataset.q as QKey); });
    node('quant-jump').hidden = !this.isQuant; node('quant-photos').hidden = !this.isQuant; node('quant-results').hidden = !this.isQuant; node('editing-slot').hidden = !this.isQuant;
    node('analysis-single').setAttribute('aria-pressed', String(!this.isQuant)); node('analysis-quant').setAttribute('aria-pressed', String(this.isQuant));
    node<HTMLButtonElement>('analysis-single').disabled = this.loading; node<HTMLButtonElement>('analysis-quant').disabled = this.loading;
    node('editing-slot').textContent = `${q('current')}: ${q(this.session.active === 'sample' ? 'sample' : 'blank')}`;
    for (const id of ['blank', 'sample'] as const) {
      const slot = this.session.slots[id], other = this.session.slots[id === 'blank' ? 'sample' : 'blank'];
      const size = slot.size ? ` · ${slot.size.width} × ${slot.size.height} px` : '';
      let geometry = '', copyable = !!slot.roi && !!slot.size;
      if (slot.roi && slot.size) {
        if (isCircle(slot.roi)) { geometry = `${t('circleShape')} · cx=${slot.roi.cx}, cy=${slot.roi.cy}, r=${slot.roi.r} px`; copyable = slot.roi.r > 0; }
        else {
          try { const bounds = pixelBounds(slot.roi, slot.size); geometry = `${t('rectangleShape')} · [${bounds.x0},${bounds.x1}) × [${bounds.y0},${bounds.y1}) · ${bounds.width} × ${bounds.height} px`; }
          catch { geometry = t('rectangleShape'); copyable = false; } // Initial touch-down has zero area until the finger moves.
        }
      }
      node(id + '-info').textContent = slot.file ? `${slot.file.name}${size} · ${geometry} · ${slot.result ? `Gray=${formatMeanGray(slot.result.meanGray)} · N=${slot.result.pixelCount}` : q('notMeasured')}` : q('noPhoto');
      node(id + '-card').classList.toggle('active-slot', this.session.active === id);
      node('edit-' + id).setAttribute('aria-pressed', String(this.session.active === id));
      node(id + '-compact').textContent = !slot.file ? '+' : slot.result ? '✓' : '…';
      node('edit-' + id).title = node(id + '-info').textContent ?? '';
      node<HTMLButtonElement>('copy-size-' + id).disabled = this.loading || !copyable || !other.size;
      node<HTMLButtonElement>('edit-' + id).disabled = this.loading; node<HTMLButtonElement>('choose-' + id).disabled = this.loading;
      node('gray-' + id).textContent = slot.result ? formatMeanGray(slot.result.meanGray) : '—';
    }
    const blank = this.session.slots.blank.result, sample = this.session.slots.sample.result, curve = this.draft();
    node('curve-summary').textContent = this.curveSummary(curve);
    const dirty = this.saved ? calibrationSignature(curve) !== calibrationSignature(this.saved.curve) : !!curve.name || [curve.a, curve.b, curve.cMin, curve.cMax, curve.timeMin].some(Number.isFinite) || !!curve.validUntil || curve.disabled;
    const storageState: QKey = this.storageFailed ? 'storageError' : this.saved?.legacy ? 'legacy' : this.saved ? 'savedState' : 'noSaved';
    node('curve-storage-state').textContent = [dirty ? q('unsaved') : '', q(storageState)].filter(Boolean).join(' · ');
    node('curve-storage-state').className = this.storageFailed || dirty ? 'warning' : 'hint';
    node('curve-storage-state').dataset.state = this.storageFailed ? 'error' : dirty ? 'unsaved' : this.saved?.legacy ? 'legacy' : this.saved ? 'saved' : 'empty';
    node('curve-discard').hidden = !this.saved || (!dirty && !this.saved.legacy && this.confirmation === calibrationSignature(this.saved.curve));
    node('concentration-value').textContent = '—'; node('delta-gray').textContent = '—'; node('delta-warning').hidden = true;
    let state: QKey = 'needPair';
    if (blank && sample) {
      const delta = deltaGray(blank.meanGray, sample.meanGray); node('delta-gray').textContent = formatDelta(delta);
      node('delta-warning').hidden = delta >= 0; node('delta-warning').textContent = q('negative');
      try {
        validateCalibration(curve); requireActiveCalibration(curve);
        if (this.confirmation !== calibrationSignature(curve)) throw new QuantError('curveUnconfirmed');
        const result = calculateConcentration(delta, curve); node('concentration-value').textContent = formatConcentration(result.value); state = result.range;
      } catch (error) { state = this.errorKey(error); }
    }
    node('quant-state').textContent = q(state); node('quant-state').dataset.state = state;
    node('quant-state').className = state === 'within' ? 'quant-ok' : state === 'needPair' ? 'hint' : 'warning';
    node('open-calibration').hidden = false;
    node('curve-feedback').hidden = !this.feedback; node('curve-feedback').textContent = this.feedback ? q(this.feedback) : '';
    node('curve-feedback').className = this.feedback && !['saved','loaded','restored','confirmed','copied'].includes(this.feedback) ? 'warning' : 'hint';
    node<HTMLButtonElement>('quant-copy').disabled = !blank || !sample;
    renderReadout(this.session, this.isQuant);
    refreshUiShell();
  }
  private summary(): string {
    if (getReadout() === 'rgb') return rgbSummary(this.session, this.isQuant);
    return ['Plant H₂O₂ Analyzer v1.7.0 · ΔGray=a×log10(C)+b · C/μM · rgb-luma-white-v1.0.0', ...(['blank','sample'] as const).map(id => `${q(id)}: ${node(id + '-info').textContent} · Gray_raw=${this.session.slots[id].result?.meanGray ?? '—'}`), `ΔGray=${node('delta-gray').textContent}`, `ΔGray_raw=${this.session.slots.blank.result && this.session.slots.sample.result ? deltaGray(this.session.slots.blank.result.meanGray, this.session.slots.sample.result.meanGray) : '—'}`, `H₂O₂=${node('concentration-value').textContent} μM`, node('quant-state').textContent, this.curveSummary(this.draft())].join('\n');
  }
}
