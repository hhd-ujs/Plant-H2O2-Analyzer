import './style.css';
import './minimal-ui.css';
import { AutoRoiPanel } from './auto-roi-panel';
import { PairComparison } from './pair-comparison';
import { prepareUiShell, setupUiShell, refreshUiShell, closePanel } from './ui-shell';
import { analyzeRoi } from './analysis';
import { AnalysisError } from './errors';
import { ALGORITHM_VERSION } from './gray-math';
import { loadImage, type LoadedImage } from './image-loader';
import { getLanguage, setLanguage, t, translatePage, type TextKey } from './i18n';
import { pixelBounds } from './roi-geometry';
import { circlePixelRows, moveCircle, resizeCircle, CIRCLE_RULE_VERSION } from './circle-geometry';
import { RoiEditor } from './roi-editor';
import { copyMeanGray, copyText, showResult } from './results-panel';
import { getReadout, setReadout, rgbSummary } from './readout';
import { isCircle, type AnalysisResult, type Circle, type Rect, type Roi, type RoiShape } from './types';
import { setupPwa } from './pwa';
import { AnalysisSession } from './analysis-session';
import { QuantitativePanel, quantitativeTabsHtml, quantitativeResultsHtml, q } from './quantitative-panel';
import { QuantError, type QuantErrorCode } from './errors';
import { copyRoiSize } from './roi-copy';
import type { AnalysisSlot } from './types';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <header class="header"><div class="brand"><h1>Plant H₂O₂ Analyzer</h1><span class="version" data-i18n="phase"></span></div><button id="language" class="language" type="button" data-label="languageLabel">EN</button></header>
  <main>
    ${quantitativeTabsHtml}
    <details class="pwa-card"><summary><span id="pwa-heading"></span><span id="pwa-state" role="status" aria-live="polite"></span><span id="pwa-update-badge" data-i18n="updateAvailable" hidden></span></summary><p id="pwa-guidance"></p><p id="pwa-detail"></p><div class="pwa-actions"><button id="pwa-install" type="button" hidden></button><button id="pwa-update" type="button" hidden></button><button id="pwa-retry" type="button" hidden></button></div><p id="pwa-update-error" class="warning" hidden></p><p id="pwa-note" class="hint"></p></details>
    <section class="import-card" aria-labelledby="import-heading"><h2 id="import-heading" class="sr-only" data-i18n="importHeading"></h2><div class="import-actions"><span id="analysis-state" role="status" aria-live="polite"></span><div><button id="import" type="button" data-i18n="importPhoto"></button><button id="camera" type="button" data-i18n="camera"></button></div></div><input id="camera-input" type="file" accept="image/*" capture="environment" hidden /><input id="file-input" type="file" accept="image/jpeg,image/png,image/heic,image/heif,.jpg,.jpeg,.png,.heic,.heif" hidden /></section>
    <p id="image-warning" class="warning" hidden></p><div id="status" role="status" aria-live="polite" hidden></div>
    <div class="workspace"><section class="editor-card" aria-labelledby="roi-heading">
      <h2 id="roi-heading" class="sr-only" data-i18n="roiHeading"></h2>
      <div class="editor-toolbar"><div class="shape-controls" role="group" data-label="shapeLabel"><button id="shape-rectangle" type="button" aria-pressed="true" data-i18n="rectangleShape" disabled></button><button id="shape-circle" type="button" aria-pressed="false" data-i18n="circleShape" disabled></button></div><div class="gesture-modes"><button id="roi-mode" type="button" aria-pressed="true" data-i18n="roiMode" disabled></button><button id="pan-mode" type="button" aria-pressed="false" data-i18n="panMode" disabled></button></div></div>
      <div class="preview-wrap"><canvas id="preview" data-label="previewLabel"></canvas><div id="empty-preview"><span aria-hidden="true">＋</span><strong data-i18n="emptyHeading"></strong><p data-i18n="emptyText"></p></div></div>
      <div class="view-controls"><button id="zoom-out" type="button" data-label="zoomOut" disabled>−</button><button id="fit" type="button" data-i18n="fit" disabled></button><span id="zoom-value" class="zoom-value"></span><button id="zoom-in" type="button" data-label="zoomIn" disabled>＋</button></div><p id="gesture-hint" class="hint" data-i18n="gestureHint"></p>
      <details class="exact"><summary data-i18n="exact"></summary><div class="roi-actions"><button id="reset" type="button" data-i18n="reset" disabled></button><button id="full" type="button" data-i18n="full" disabled></button></div><div id="size-copy-actions" class="roi-actions" hidden><button id="copy-size-blank" type="button" data-q="copyBlank" disabled></button><button id="copy-size-sample" type="button" data-q="copySample" disabled></button></div><form id="exact-form"><div id="rectangle-coordinates" class="coordinate-grid">
          <label>x0<input id="x0" type="number" step="any" inputmode="decimal" required disabled /></label>
          <label>y0<input id="y0" type="number" step="any" inputmode="decimal" required disabled /></label>
          <label>x1<input id="x1" type="number" step="any" inputmode="decimal" required disabled /></label>
          <label>y1<input id="y1" type="number" step="any" inputmode="decimal" required disabled /></label>
        </div><div id="circle-coordinates" class="coordinate-grid" hidden><label><span data-i18n="centerX"></span><input id="cx" type="number" step="any" inputmode="decimal" required disabled /></label><label><span data-i18n="centerY"></span><input id="cy" type="number" step="any" inputmode="decimal" required disabled /></label><label><span data-i18n="radius"></span><input id="r" type="number" step="any" inputmode="decimal" required disabled /></label></div><button id="apply" type="submit" class="secondary" data-i18n="apply" disabled></button></form><div class="nudge-controls"><label><span data-i18n="nudgeTarget"></span><select id="nudge-target"></select></label><div><button id="nudge-minus" type="button" data-label="minusPixel" disabled>−1 px</button><button id="nudge-plus" type="button" data-label="plusPixel" disabled>＋1 px</button></div></div></details>
      <details id="photo-details" class="photo-details"><summary data-i18n="photoDetails"></summary><p id="image-info" class="image-info" hidden></p><p id="roi-info" class="roi-info"></p><details id="import-help" class="import-help"><summary data-i18n="photoHelp"></summary><p class="hint" data-i18n="importHint"></p></details><div id="pair-information" hidden><p id="blank-info" class="image-info"></p><p id="sample-info" class="image-info"></p></div></details>
    </section>
    <section class="result-card" aria-labelledby="result-heading"><h2 id="result-heading" class="sr-only" data-i18n="resultHeading"></h2><div class="mean"><span data-i18n="meanLabel"></span><output id="mean-value" aria-live="polite">—</output><span class="range">0 — 255</span></div><dl class="metrics"><div><dt data-i18n="shapeLabel"></dt><dd id="result-shape">—</dd></div><div id="width-metric"><dt data-i18n="width"></dt><dd id="roi-width">—</dd></div><div id="height-metric"><dt data-i18n="height"></dt><dd id="roi-height">—</dd></div><div id="radius-metric" hidden><dt data-i18n="radius"></dt><dd id="roi-radius">—</dd></div><div id="diameter-metric" hidden><dt data-i18n="diameter"></dt><dd id="roi-diameter">—</dd></div><div><dt data-i18n="pixels"></dt><dd id="pixel-count">—</dd></div></dl><button id="copy" type="button" data-i18n="copy" disabled></button><p id="result-hint" class="hint" data-i18n="resultHint"></p></section>
    ${quantitativeResultsHtml}</div>
    <details class="methods"><summary data-i18n="methods"></summary><p data-i18n="privacy"></p><p data-i18n="formula"></p><p data-i18n="alpha"></p><p data-i18n="boundaries"></p><p data-i18n="circleBoundaries"></p><p><span data-i18n="methodVersion"></span>: <code>${ALGORITHM_VERSION}</code> · <code>${CIRCLE_RULE_VERSION}</code></p><p id="color-info"></p><p data-i18n="limitations"></p></details>
    <div id="action-bar" class="action-bar"><div><span id="active-gray-label" data-i18n="meanLabel"></span><output id="quick-mean">—</output></div><button id="calculate" type="button" class="primary" data-i18n="calculate" disabled></button></div>
  </main>`;

prepareUiShell();

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const session = new AnalysisSession();
let quantitative: QuantitativePanel | null = null;
let autoRoi: AutoRoiPanel | null = null;
let comparison: PairComparison | null = null;
let restoring = false;
let lastQuantSlot: 'blank' | 'sample' = 'blank';
let image: LoadedImage | null = null;
let roi: Roi | null = null;
let result: AnalysisResult | null = null;
let shape: RoiShape = 'circle';
let statusTimer: number | undefined;
let revision = 0;
let loadRevision = 0;
let busy = false;
let loading = false;
let mode: 'roi' | 'pan' = 'roi';
let statusKey: TextKey | null = null;
let quantStatusKey: QuantErrorCode | null = null;
let statusError = false;
const editor = new RoiEditor(el<HTMLCanvasElement>('preview'), changedROI, zoom => { el('zoom-value').textContent = `${t('zoomLabel')} ${Math.round(zoom * 100)}%`; }, changedROI);

function status(key: TextKey | null, error = false): void {
  window.clearTimeout(statusTimer);
  quantStatusKey = null;
  statusKey = key; statusError = error;
  el('status').hidden = !key;
  el('status').textContent = key ? t(key) : ''; el('status').dataset.key = key ?? '';
  el('status').className = error ? 'error-status' : 'ok-status';
  el('status').setAttribute('role', error ? 'alert' : 'status');
  if (!error && key && ['done', 'copied', 'resetDone'].includes(key)) statusTimer = window.setTimeout(() => { statusKey = null; el('status').hidden = true; }, 3000);
}
function showError(error: unknown): void {
  window.clearTimeout(statusTimer);
  if (error instanceof QuantError) { statusKey = null; quantStatusKey = error.code; statusError = true; el('status').hidden = false; el('status').className = 'error-status'; el('status').setAttribute('role', 'alert'); el('status').textContent = q(error.code); }
  else status(error instanceof AnalysisError ? error.code : 'pixelRead', true);
}
function validROI(): boolean { if (!image || !roi) return false; try { if (isCircle(roi)) circlePixelRows(roi, image); else pixelBounds(roi, image); return true; } catch { return false; } }
function refresh(): void {
  for (const id of ['roi-mode', 'pan-mode', 'zoom-out', 'zoom-in', 'fit', 'reset', 'full', 'apply', 'shape-rectangle', 'shape-circle']) el<HTMLButtonElement>(id).disabled = !image || loading;
  for (const id of ['x0', 'x1', 'y0', 'y1']) el<HTMLInputElement>(id).disabled = !image || loading || shape === 'circle';
  for (const id of ['cx', 'cy', 'r']) el<HTMLInputElement>(id).disabled = !image || loading || shape === 'rectangle';
  el<HTMLButtonElement>('calculate').disabled = !validROI() || busy || loading;
  el('calculate').textContent = busy ? t('calculating') : quantitative?.isQuant ? q(session.active === 'sample' ? 'calculateSample' : 'calculateBlank') : t('calculate');
  if (!busy && getReadout() === 'rgb') {
    const slot = quantitative?.isQuant ? (session.active === 'sample' ? 'Sample' : 'Blank') : '';
    el('calculate').textContent = getLanguage() === 'zh' ? `读取 ${slot} RGB`.replace('  ', ' ') : `Read ${slot} RGB`.replace('  ', ' ');
  }
  el('active-gray-label').textContent = quantitative?.isQuant ? q(session.active === 'sample' ? 'sampleGray' : 'blankGray') : t('meanLabel');
  el('analysis-state').textContent = loading ? t('loading') : busy ? t('calculating') : !image ? t('stateNoPhoto') : result ? t('stateDone') : validROI() ? t('stateRoi') : t('stateChooseRoi');
  document.body.classList.toggle('quant-mode', !!quantitative?.isQuant);
  el('size-copy-actions').hidden = !quantitative?.isQuant;
  el('pair-information').hidden = !quantitative?.isQuant;
  document.body.classList.toggle('has-photo', !!image);
  for (const id of ['nudge-minus', 'nudge-plus']) el<HTMLButtonElement>(id).disabled = !roi || loading;
  el('rectangle-coordinates').hidden = shape === 'circle'; el('circle-coordinates').hidden = shape === 'rectangle';
  el<HTMLButtonElement>('shape-rectangle').disabled = true; el('shape-rectangle').setAttribute('aria-pressed', 'false'); el('shape-circle').setAttribute('aria-pressed', String(shape === 'circle'));
  el('full').textContent = t(shape === 'circle' ? 'fullCircle' : 'full');
  el<HTMLButtonElement>('camera').disabled = loading;
  el<HTMLButtonElement>('import').disabled = loading;
  el('import').textContent = t(image ? 'replace' : 'importPhoto');
  el('empty-preview').hidden = !!image;
  el('roi-mode').setAttribute('aria-pressed', String(mode === 'roi'));
  el('pan-mode').setAttribute('aria-pressed', String(mode === 'pan'));
  el('gesture-hint').textContent = t(mode === 'pan' ? 'panHint' : shape === 'circle' ? 'circleHint' : 'gestureHint');
  el('image-info').hidden = !image;
  if (image) el('image-info').textContent = `${image.name} · ${image.width} × ${image.height} px · ${image.format.toUpperCase()}`;
  const warnings: string[] = [];
  if (image && !image.colorVerified) warnings.push(t('colorNotice'));
  if (image?.nativeHeic) warnings.push(t('heicNotice'));
  el('image-warning').hidden = !warnings.length;
  el('image-warning').textContent = warnings.join(' ');
  el('color-info').textContent = image ? `${t('colorLabel')}: ${t(image.colorVerified ? 'srgbVerified' : 'srgbFallback')}` : '';
  let info = t('noRoi');
  if (validROI()) {
    if (isCircle(roi!)) { const c = roi as Circle; info = `${t('circleShape')} · (${c.cx.toFixed(2)}, ${c.cy.toFixed(2)}) · r = ${c.r.toFixed(2)} px · N = ${circlePixelRows(c, image!).pixelCount}`; }
    else { const b = pixelBounds(roi as Rect, image!); info = `${t('roiBounds')} [${b.x0}, ${b.x1}) × [${b.y0}, ${b.y1}) · ${b.width} × ${b.height} px · N = ${b.pixelCount}`; }
  }
  const auto=session.slots[session.active].selection;
  if(auto)info+=' · ROI 90% · R = '+auto.base.r.toFixed(2)+' px';
  el('roi-info').textContent = info;
  showResult(result);
  quantitative?.render(loading);
  autoRoi?.refresh(image, loading);
  comparison?.refresh(!!quantitative?.isQuant, loading || busy);
  refreshUiShell();
}
function changedROI(next: Roi | null): void {
  roi = next;
  if (!restoring) { revision++; busy = false; result = null; session.edit(session.active, next); }
  for (const key of ['x0', 'y0', 'x1', 'y1'] as const) el<HTMLInputElement>(key).value = next && !isCircle(next) ? String(next[key]) : '';
  for (const key of ['cx', 'cy', 'r'] as const) el<HTMLInputElement>(key).value = next && isCircle(next) ? String(next[key]) : '';
  refresh();
  if (!restoring && image && !loading) status(next && validROI() ? 'roiReady' : null);
}

function saveView(): void {
  if (loading) return;
  const slot = session.slots[session.active];
  slot.snapshot = editor.snapshot(); slot.roi = editor.getSelection(); slot.result = result;
}
async function selectSlot(id: AnalysisSlot, replacement?: File): Promise<void> {
  if (session.active === id && !replacement && !loading) { refresh(); return; }
  autoRoi?.invalidate();
  const nextShape = replacement ? (session.active === id ? shape : session.slots[id].snapshot?.shape ?? 'circle') : session.slots[id].snapshot?.shape ?? 'circle';
  saveView();
  const token = ++loadRevision;
  revision++; busy = false; loading = true;
  session.active = id; if (id !== 'single') lastQuantSlot = id;
  if (replacement) session.replace(id, replacement);
  const slot = session.slots[id];
  restoring = true; editor.setImage(null); image?.dispose(); image = null; roi = null; result = slot.result;
  shape = nextShape; mode = slot.snapshot?.mode ?? 'roi'; editor.setShape(shape); restoring = false;
  status('loading'); refresh();
  try {
    if (!slot.file) { status(null); return; }
    const loaded = await loadImage(slot.file);
    if (token !== loadRevision) { loaded.dispose(); return; }
    if (slot.size && (slot.size.width !== loaded.width || slot.size.height !== loaded.height)) { loaded.dispose(); throw new AnalysisError('badDimensions'); }
    image = loaded;
    slot.size = { width: image.width, height: image.height };
    el<HTMLDetailsElement>('import-help').open = false;
    restoring = true;
    editor.setImage(image); editor.setMode(mode);
    if (slot.snapshot) editor.restore(slot.snapshot);
    roi = editor.getSelection(); result = slot.result;
    restoring = false; updateNudgeTargets();
    status('ready');
  } catch (error) { if (token === loadRevision) { restoring = false; session.edit(id, null); slot.snapshot = null; slot.size = null; result = null; showError(error); } }
  finally { if (token === loadRevision) { loading = false; refresh(); } }
}
async function importFile(file: File): Promise<void> { await selectSlot(session.active, file); }
for (const [button, input] of [['camera', 'camera-input'], ['import', 'file-input']]) {
  el(button).addEventListener('click', () => { el<HTMLInputElement>(input).value = ''; el(input).click(); });
  el<HTMLInputElement>(input).addEventListener('change', event => {
    const inputElement = event.target as HTMLInputElement;
    const file = inputElement.files?.[0]; inputElement.value = '';
    if (file) void importFile(file);
  });
}
el('roi-mode').addEventListener('click', () => { mode = 'roi'; editor.setMode(mode); refresh(); });
el('pan-mode').addEventListener('click', () => { mode = 'pan'; editor.setMode(mode); refresh(); });
el('fit').addEventListener('click', () => editor.fit());
el('zoom-in').addEventListener('click', () => editor.zoom(1.4));
el('zoom-out').addEventListener('click', () => editor.zoom(1 / 1.4));
el('reset').addEventListener('click', () => { mode = 'roi'; editor.setMode(mode); editor.resetROI(); status('resetDone'); closePanel('roi'); refresh(); });
el('full').addEventListener('click', () => { if (!image) return; if (shape === 'circle') editor.setCircleROI({ shape: 'circle', cx: image.width / 2, cy: image.height / 2, r: Math.min(image.width, image.height) / 2 }); else editor.setROI({ x0: 0, y0: 0, x1: image.width, y1: image.height }); closePanel('roi'); });
el('exact-form').addEventListener('submit', event => {
  event.preventDefault(); if (!image) return;
  // Dismiss the keyboard after submission begins. Blurring the submit button
  // in its click event can cancel WebKit's native form activation.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (shape === 'circle') {
    const next: Circle = { shape: 'circle', cx: el<HTMLInputElement>('cx').valueAsNumber, cy: el<HTMLInputElement>('cy').valueAsNumber, r: el<HTMLInputElement>('r').valueAsNumber };
    try { circlePixelRows(next, image); editor.setCircleROI(next); closePanel('roi'); } catch (error) { showError(error); }
    return;
  }
  const next = Object.fromEntries(['x0', 'y0', 'x1', 'y1'].map(key => [key, el<HTMLInputElement>(key).valueAsNumber])) as unknown as Rect;
  try {
    const b = pixelBounds(next, image);
    // Numeric entry uses the same declared pixel rules and displays the actual clipped bounds.
    editor.setROI({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 });
  } catch (error) { showError(error); }
});
async function calculate(): Promise<void> {
  if (!image || !roi || busy) return;
  const token = ++revision;
  const slotId = session.active, slotVersion = session.slots[slotId].version;
  result = null; session.slots[slotId].result = null;
  busy = true; status('calculating'); refresh();
  try {
    const computed = await analyzeRoi(image, { ...roi }, () => token !== revision);
    if (token === revision && computed && session.active === slotId && session.accept(slotId, slotVersion, computed)) {
      result = computed;
      if (slotId === 'blank' || slotId === 'sample') comparison?.capture(slotId, image);
      status('done');
    }
  } catch (error) { if (token === revision) { result = null; showError(error); } }
  finally { if (token === revision) { busy = false; refresh(); } }
}
el('calculate').addEventListener('click', () => void calculate());

el('copy').addEventListener('click', async () => {
  if (!result) return;
  const token = revision;
  const succeeded = await (getReadout() === 'rgb' ? copyText(rgbSummary(session, false)) : copyMeanGray(result));
  if (token === revision) status(succeeded ? 'copied' : 'copyFailed', !succeeded);
});
function changeInterfaceLanguage(language: 'zh' | 'en'): void {
  if (getLanguage() === language) return;
  setLanguage(language);
  translatePage();
  refresh();
  if (quantStatusKey) el('status').textContent = q(quantStatusKey); else status(statusKey, statusError);
  refreshPwa();
  updateNudgeTargets();
  // Update zoom label without changing the view or ROI.
  el('zoom-value').textContent = el('zoom-value').textContent!.replace(/^(视图|View)/, t('zoomLabel'));
}
el('language').addEventListener('click', () => changeInterfaceLanguage('en'));
el('language-zh').addEventListener('click', () => changeInterfaceLanguage('zh'));
for (const mode of ['gray', 'rgb'] as const) el('readout-' + mode).addEventListener('click', () => {
  setReadout(mode); refresh();
});
function updateNudgeTargets(): void {
  const target = el<HTMLSelectElement>('nudge-target'), previous = target.value;
  const options = shape === 'circle' ? [['cx', t('centerX')], ['cy', t('centerY')], ['r', t('radius')]] : [['move-x', t('moveX')], ['move-y', t('moveY')], ['x0', 'x0'], ['y0', 'y0'], ['x1', 'x1'], ['y1', 'y1']];
  target.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
  if (options.some(([value]) => value === previous)) target.value = previous;
}
for (const next of ['circle'] as const) el(`shape-${next}`).addEventListener('click', () => { shape = next; mode = 'roi'; editor.setMode(mode); updateNudgeTargets(); editor.setShape(shape); refresh(); });
function nudge(delta: number): void {
  if (!image || !roi) return;
  const target = el<HTMLSelectElement>('nudge-target').value;
  try {
    if (isCircle(roi)) {
      const next = target === 'r' ? resizeCircle(roi, roi.r + delta, image) : moveCircle(roi, { x: target === 'cx' ? delta : 0, y: target === 'cy' ? delta : 0 }, image);
      circlePixelRows(next, image); editor.setCircleROI(next);
    } else {
      const next = { ...roi };
      if (target === 'move-x' || target === 'move-y') { const axis = target === 'move-x' ? ['x0', 'x1'] as const : ['y0', 'y1'] as const; const extent = target === 'move-x' ? image.width : image.height; const d = Math.max(-next[axis[0]], Math.min(delta, extent - next[axis[1]])); for (const key of axis) next[key] += d; }
      else next[target as keyof Rect] += delta;
      if (next.x0 < 0 || next.y0 < 0 || next.x1 > image.width || next.y1 > image.height) return;
      pixelBounds(next, image); editor.setROI(next);
    }
  } catch (error) { showError(error); }
}
el('nudge-minus').addEventListener('click', () => nudge(-1)); el('nudge-plus').addEventListener('click', () => nudge(1));
// Layout changes retain the same Canvas and original-pixel editor.
new MutationObserver(() => { el('pwa-update-badge').hidden = el('pwa-update').hidden; }).observe(el('pwa-update'), { attributes: true, attributeFilter: ['hidden'] });
const refreshInputFocus = () => {
  const active = document.activeElement;
  const entering = active instanceof HTMLInputElement || active instanceof HTMLSelectElement || active instanceof HTMLTextAreaElement;
  document.body.classList.toggle('editing-exact', entering && !!active?.closest('.exact, .calibration-settings'));
};
document.addEventListener('focusin', refreshInputFocus);
document.addEventListener('focusout', () => requestAnimationFrame(refreshInputFocus));
document.addEventListener('pointerdown', event => {
  if (event.target instanceof Element && !event.target.closest('.exact, .calibration-settings')) {
    if (document.activeElement instanceof HTMLElement && document.activeElement.closest('.exact, .calibration-settings')) document.activeElement.blur();
    document.body.classList.remove('editing-exact');
  }
});
quantitative = new QuantitativePanel(session, {
  select: id => { void selectSlot(id); },
  mode: quant => { void selectSlot(quant ? lastQuantSlot : 'single'); },
  file: (id, file) => { void selectSlot(id, file); },
  copySize: sourceId => {
    const targetId = sourceId === 'blank' ? 'sample' : 'blank', source = session.slots[sourceId], target = session.slots[targetId];
    if (!source.roi || !source.size || !target.size || loading) return;
    if (sourceId === session.active) saveView();
    try {
      const next = copyRoiSize(source.roi, source.size, target.roi, target.size);
      const targetShape = targetId === session.active ? shape : target.snapshot?.shape ?? 'circle', nextShape = isCircle(next) ? 'circle' : 'rectangle';
      if (targetShape !== nextShape && !window.confirm(q('copyShapeConfirm'))) return;
      if (targetId === session.active) {
        shape = nextShape; editor.setShape(shape); if (isCircle(next)) editor.setCircleROI(next); else editor.setROI(next); updateNudgeTargets();
      } else {
        session.edit(targetId, next);
        if (target.snapshot) target.snapshot = { ...target.snapshot, shape: nextShape, rectangle: isCircle(next) ? target.snapshot.rectangle : next, circle: isCircle(next) ? next : target.snapshot.circle };
      }
      refresh();
    } catch (error) { showError(error); }
  },
});
editor.setShape('circle');
translatePage(); updateNudgeTargets(); refresh();
setupUiShell();
// The current presentation exposes quantitative analysis only; retain the single-image implementation.
el('analysis-quant').click();
autoRoi = new AutoRoiPanel(() => image, (circle, choice) => {
  shape = 'circle'; mode = 'roi'; editor.setMode(mode); editor.setCircleROI(circle); session.slots[session.active].selection=choice; updateNudgeTargets(); refresh();
});
refresh();
comparison = new PairComparison(session, id => { void selectSlot(id); });
refresh();
const refreshPwa = setupPwa();

