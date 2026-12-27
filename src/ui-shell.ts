import { getLanguage, t } from './i18n';
import { q } from './quantitative-panel';
import { getReadout, prepareReadout } from './readout';

const node = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Panel = 'roi' | 'photo' | 'calibration' | 'help';
const panels: Panel[] = ['roi', 'photo', 'calibration', 'help'];
const zh = { help: '工具与设置', close: '完成', roi: '精确设置', photo: '照片信息', calibration: '校准设置', copy: '复制', editing: '编辑圆形', pan: '平移', ready: '离线已就绪', update: '有新版本', notReady: '离线未就绪' };
const en: Record<keyof typeof zh, string> = { help: 'Tools & settings', close: 'Done', roi: 'Precise ROI', photo: 'Photo info', calibration: 'Calibration', copy: 'Copy', editing: 'Edit circle', pan: 'Pan', ready: 'Offline ready', update: 'Update ready', notReady: 'Offline not ready' };
const label = (key: keyof typeof zh) => (getLanguage() === 'zh' ? zh : en)[key];

/** Reuses all existing inputs, outputs and event targets. No measurement state is held here. */
export function prepareUiShell(): void {
  const header = document.querySelector('.header')!;
  const tools = document.createElement('div'); tools.className = 'header-tools';
  tools.append(node('language'));
  const help = document.createElement('button'); help.id = 'open-help'; help.type = 'button';
  help.innerHTML = '<span id="offline-indicator" aria-hidden="true"></span><span aria-hidden="true">•••</span>';
  tools.append(help); header.append(tools);

  for (const id of panels) {
    const dialog = document.createElement('dialog'); dialog.id = `${id}-sheet`; dialog.className = 'settings-sheet';
    dialog.setAttribute('aria-labelledby', `${id}-sheet-title`);
    dialog.innerHTML = `<div class="sheet-header"><h2 id="${id}-sheet-title"></h2><button type="button" class="sheet-close"></button></div><div class="sheet-content"></div>`;
    document.body.append(dialog);
  }
  const content = (id: Panel) => node(`${id}-sheet`).querySelector('.sheet-content')!;
  content('roi').append(document.querySelector('.exact')!);
  const roiFeedback = document.createElement('p'); roiFeedback.id = 'roi-feedback'; roiFeedback.className = 'warning'; roiFeedback.hidden = true; roiFeedback.setAttribute('role', 'alert');
  content('roi').append(roiFeedback);
  content('photo').append(node('photo-details'));
  content('calibration').append(node('curve-summary'), node('calibration-settings'), node('curve-storage-state'), node('curve-feedback'));
  content('help').append(document.querySelector('.pwa-card')!, document.querySelector('.methods')!);
  const gestures = document.createElement('p'); gestures.id = 'help-gestures'; gestures.className = 'hint'; content('help').prepend(gestures);
  content('roi').append(document.querySelector('.size-note')!);

  const workspace = document.querySelector('.workspace')!;
  const pwaNotice = document.createElement('button'); pwaNotice.id = 'pwa-notice'; pwaNotice.type = 'button'; pwaNotice.hidden = true;
  workspace.before(pwaNotice);
  const editor = document.querySelector('.editor-card')!;
  workspace.prepend(node('quant-results')); workspace.prepend(document.querySelector('.result-card')!);
  workspace.prepend(node('analysis-state'));
  editor.prepend(node('quant-photos'));
  node('quant-jump').hidden = true; node('editing-slot').hidden = true;

  const shapeControls = document.querySelector<HTMLElement>('.shape-controls')!; shapeControls.hidden = true;
  const toolbar = document.querySelector('.editor-toolbar')!;
  toolbar.append(document.querySelector('.import-actions > div')!);
  editor.append(node('camera-input'), node('file-input'));
  document.querySelector('.import-card')!.remove();
  editor.insertBefore(node('image-warning'), document.querySelector('.preview-wrap'));
  editor.insertBefore(node('status'), document.querySelector('.preview-wrap'));
  node('gesture-hint').hidden = true;

  const more = document.createElement('div'); more.className = 'more-tools';
  more.innerHTML = '<button id="open-roi" type="button"></button><button id="open-photo" type="button"></button>';
  editor.append(more);
  const calibrationRow = document.createElement('div'); calibrationRow.className = 'calibration-row';
  calibrationRow.innerHTML = '<button id="curve-brief" type="button"></button>';
  calibrationRow.append(node('open-calibration')); node('quant-results').append(calibrationRow);
  const alert = document.createElement('p'); alert.id = 'curve-alert'; alert.className = 'warning'; alert.hidden = true;
  node('quant-results').append(alert);

  node('action-bar').prepend(node('quant-copy'), node('copy'));
  const copyNotice = document.createElement('span'); copyNotice.id = 'copy-notice'; copyNotice.hidden = true; copyNotice.setAttribute('role', 'status');
  node('action-bar').prepend(copyNotice);
  node('copy').classList.add('dock-copy'); node('quant-copy').classList.add('dock-copy');
  document.querySelector('.result-card .metrics > div')!.classList.add('shape-metric');
  prepareMinimalLayout();
  prepareReadout();
}

/** Presentation only: reuse the existing controls, events and analysis outputs. */
function prepareMinimalLayout(): void {
  document.body.classList.add('minimal-ui');
  const brand = document.querySelector('.brand')!;
  const logo = document.createElement('img'); logo.className = 'analyzer-icon';
  logo.src = './icons/leaf-drop.svg'; logo.alt = ''; logo.width = 48; logo.height = 48;
  const name = document.createElement('div'); name.className = 'brand-name';
  const university = document.createElement('span'); university.id = 'university-name';
  name.append(university, brand.querySelector('h1')!); brand.prepend(logo); brand.append(name);
  const helpContent = node('help-sheet').querySelector('.sheet-content')!;
  const links = document.createElement('div'); links.className = 'settings-tools';
  links.append(node('open-roi'), node('open-photo'), node('camera'));
  const languageSetting = document.createElement('div'); languageSetting.className = 'settings-language';
  const languageLabel = document.createElement('span'); languageLabel.id = 'settings-language-label';
  languageLabel.textContent = '界面语言 / Language';
  const languageChoices = document.createElement('div'); languageChoices.className = 'language-choices';
  languageChoices.setAttribute('role', 'group'); languageChoices.setAttribute('aria-labelledby', languageLabel.id);
  const chinese = document.createElement('button'); chinese.id = 'language-zh'; chinese.type = 'button';
  chinese.textContent = '中文'; chinese.lang = 'zh-CN';
  const english = node('language'); english.textContent = 'English'; english.lang = 'en';
  english.removeAttribute('data-label'); english.removeAttribute('title'); english.removeAttribute('aria-label');
  languageChoices.append(chinese, english); languageSetting.append(languageLabel, languageChoices);
  const gestures = document.createElement('div'); gestures.className = 'settings-gestures';
  gestures.append(document.querySelector('.gesture-modes')!, document.querySelector('.view-controls')!);
  const version = document.createElement('p'); version.className = 'settings-version';
  version.append(document.querySelector('.version')!);
  helpContent.prepend(languageSetting, document.querySelector('.calibration-row')!, links, gestures); helpContent.append(version);

  const editor = document.querySelector('.editor-card')!;
  const actions = document.createElement('div'); actions.className = 'photo-actions'; actions.append(node('import'));
  const toolButton = document.createElement('button'); toolButton.id = 'photo-tools'; toolButton.type = 'button';
  actions.append(toolButton); editor.append(actions);
  toolButton.addEventListener('click', () => openPanel('help'));
  const empty = document.createElement('button'); empty.id = 'empty-import'; empty.type = 'button';
  empty.addEventListener('click', () => node('import').click()); node('empty-preview').append(empty);

  const summary = document.createElement('aside'); summary.className = 'summary-pane';
  summary.append(node('analysis-state'), document.querySelector('.result-card')!, node('quant-results'));
  const workspace = document.querySelector('.workspace')!;
  workspace.prepend(summary);
  document.querySelector<HTMLElement>('.analysis-modes')!.hidden = true;
}

export function closePanel(id: Panel): void { node<HTMLDialogElement>(`${id}-sheet`).close(); }
export function openPanel(id: Panel): void {
  for (const other of panels) if (other !== id) closePanel(other);
  const dialog = node<HTMLDialogElement>(`${id}-sheet`);
  for (const details of dialog.querySelectorAll<HTMLDetailsElement>(':scope > .sheet-content > details')) {
    if (id !== 'help') details.open = true;
  }
  if (!dialog.open) dialog.showModal();
}

/** Available viewport changes affect only the existing Canvas view, never original pixels. */
let scheduled = false;
function scheduleLayout(): void {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    const canvas = node('preview');
    const bottom = ['action-bar'].reduce((n, id) => n + node(id).getBoundingClientRect().height, 0);
    const editor = document.querySelector('.editor-card')!;
    const below = [...editor.querySelectorAll<HTMLElement>(':scope > .photo-actions')].reduce((n, el) => n + el.getBoundingClientRect().height, 0);
    const available = innerHeight - canvas.getBoundingClientRect().top - bottom - below - 20;
    const height = Math.max(150, Math.floor(Math.min(285, innerHeight * 0.32, available)));
    const value = `${height}px`;
    if (canvas.style.getPropertyValue('--preview-height') !== value) canvas.style.setProperty('--preview-height', value);
  });
}

export function refreshUiShell(): void {
  const chinese = getLanguage() === 'zh';
  node('language-zh').setAttribute('aria-pressed', String(chinese));
  node('language').setAttribute('aria-pressed', String(!chinese));
  node('university-name').textContent = chinese ? '江苏大学' : 'Jiangsu University';
  const panning = node('pan-mode').getAttribute('aria-pressed') === 'true';
  node('photo-tools').textContent = panning ? (chinese ? '平移中 · 工具' : 'Pan · Tools') : (chinese ? '工具' : 'Tools');
  node('empty-import').textContent = chinese ? '选择照片' : 'Choose photo';
  node('open-help').setAttribute('aria-label', label('help'));
  for (const id of panels) {
    node(`${id}-sheet-title`).textContent = label(id === 'help' ? 'help' : id);
    node(`${id}-sheet`).querySelector('button.sheet-close')!.textContent = label('close');
  }
  node('open-roi').textContent = label('roi') + ' ›'; node('open-photo').textContent = label('photo') + ' ›';
  node('roi-mode').textContent = label('editing'); node('pan-mode').textContent = label('pan');
  node('help-gestures').textContent = t('circleHint') + ' · ' + t('panHint');
  const roiError = node<HTMLDialogElement>('roi-sheet').open && !node('status').hidden && node('status').getAttribute('role') === 'alert';
  node('roi-feedback').hidden = !roiError; node('roi-feedback').textContent = roiError ? node('status').textContent : '';
  node('open-calibration').textContent = label('calibration') + ' ›';
  node('quant-jump').hidden = true; node('editing-slot').hidden = true;
  const quant = document.body.classList.contains('quant-mode');
  node('copy').hidden = quant; node('quant-copy').hidden = !quant;
  node('copy').setAttribute('aria-label', t('copy'));
  node('quant-copy').setAttribute('aria-label', getReadout() === 'rgb' ? (chinese ? '复制 RGB 结果' : 'Copy RGB results') : q('copySummary'));
  node('radius-metric').querySelector('dt')!.textContent = 'r';
  const summary = node('curve-summary').textContent ?? '';
  const name = node<HTMLInputElement>('curve-name').value.trim() || '—';
  const time = node<HTMLInputElement>('curve-time').value || '—';
  const min = node<HTMLInputElement>('curve-min').value, max = node<HTMLInputElement>('curve-max').value;
  node('curve-brief').textContent = name === '—'
    ? (chinese ? '未设置校准' : 'No calibration')
    : `${name} · ${time} min · ${min || '—'}–${max || '—'} μM · ${summary.split(' · ').at(-1) ?? ''}`;
  node('curve-brief').title = summary;
  node('curve-brief').setAttribute('aria-label', summary + ' · ' + label('calibration'));
  const storage = node('curve-storage-state');
  const storageWarning = ['error', 'unsaved', 'legacy'].includes(storage.dataset.state ?? '');
  const feedback = node('curve-feedback');
  node('copy-notice').hidden = feedback.hidden || feedback.textContent !== q('copied');
  node('copy-notice').textContent = feedback.textContent;
  const feedbackError = !feedback.hidden && feedback.classList.contains('warning');
  node('curve-alert').hidden = !storageWarning && !feedbackError;
  node('curve-alert').textContent = feedbackError ? feedback.textContent : storage.textContent;
  node('curve-alert').setAttribute('role', storage.dataset.state === 'error' || feedbackError ? 'alert' : 'status');
  const pwa = node('pwa-state'), update = !node('pwa-update').hidden;
  const ready = pwa.dataset.state === 'ready';
  node('offline-indicator').dataset.state = update ? 'update' : ready ? 'ready' : 'pending';
  node('open-help').title = update ? label('update') : ready ? label('ready') : pwa.textContent || label('notReady');
  node('open-help').setAttribute('aria-label', label('help') + ' · ' + node('open-help').title);
  node('pwa-notice').hidden = !update && !['failed', 'unsupported'].includes(pwa.dataset.state ?? '');
  node('pwa-notice').textContent = (update ? label('update') : label('notReady')) + ' ›';
  scheduleLayout();
}

export function setupUiShell(): void {
  node('open-help').addEventListener('click', () => openPanel('help'));
  node('camera-input').addEventListener('change', () => closePanel('help'));
  for (const id of ['roi-mode', 'pan-mode']) node(id).addEventListener('click', () => closePanel('help'));
  const photoActions = document.querySelector('.photo-actions')!;
  new ResizeObserver(scheduleLayout).observe(photoActions);
  node('pwa-notice').addEventListener('click', () => { openPanel('help'); document.querySelector<HTMLDetailsElement>('.pwa-card')!.open = true; });
  node('open-roi').addEventListener('click', () => openPanel('roi'));
  node('open-photo').addEventListener('click', () => openPanel('photo'));
  node('curve-brief').addEventListener('click', () => openPanel('calibration'));
  for (const id of panels) {
    const dialog = node<HTMLDialogElement>(`${id}-sheet`);
    dialog.querySelector('.sheet-close')!.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      // A queued close event from the previous opening must not close a new one.
      if (dialog.open) return;
      document.body.classList.remove('editing-exact');
      for (const details of dialog.querySelectorAll<HTMLDetailsElement>(':scope > .sheet-content > details')) if (id !== 'help') details.open = false;
      scheduleLayout();
    });
    for (const details of dialog.querySelectorAll<HTMLDetailsElement>(':scope > .sheet-content > details')) {
      if (id === 'help') continue;
      new MutationObserver(() => { if (details.open && !dialog.open) openPanel(id); else if (!details.open && dialog.open) dialog.close(); }).observe(details, { attributes: true, attributeFilter: ['open'] });
    }
  }
  const observer = new ResizeObserver(scheduleLayout);
  for (const selector of ['.header', '.analysis-modes', '#pwa-notice', '.result-card', '#quant-results', '.calibration-row', '#quant-photos', '.editor-toolbar', '#status', '#image-warning', '.view-controls', '.more-tools', '#action-bar']) observer.observe(document.querySelector(selector)!);
  new MutationObserver(refreshUiShell).observe(node('pwa-state'), { attributes: true, childList: true, subtree: true });
  new MutationObserver(refreshUiShell).observe(node('status'), { attributes: true, childList: true, subtree: true });
  new MutationObserver(refreshUiShell).observe(node('pwa-update'), { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('resize', scheduleLayout); window.visualViewport?.addEventListener('resize', scheduleLayout);
  refreshUiShell();
}
