import { formatMeanGray } from './gray-math';
import type { AnalysisResult } from './types';
import { t } from './i18n';

export function showResult(result: AnalysisResult | null): void {
  const circular = !!result && 'shape' in result;
  document.querySelector<HTMLElement>('#mean-value')!.textContent = result ? formatMeanGray(result.meanGray) : '—';
  document.querySelector<HTMLElement>('#roi-width')!.textContent = result && !('shape' in result) ? `${result.width} px` : '—';
  document.querySelector<HTMLElement>('#roi-height')!.textContent = result && !('shape' in result) ? `${result.height} px` : '—';
  document.querySelector<HTMLElement>('#pixel-count')!.textContent = result ? String(result.pixelCount) : '—';
  document.querySelector<HTMLButtonElement>('#copy')!.disabled = !result;
  document.querySelector<HTMLElement>('#result-hint')!.hidden = !!result;
  document.querySelector<HTMLElement>('#quick-mean')!.textContent = result ? formatMeanGray(result.meanGray) : '—';
  document.querySelector<HTMLElement>('#result-shape')!.textContent = result ? t(circular ? 'circleShape' : 'rectangleShape') : '—';
  for (const id of ['width-metric', 'height-metric']) document.getElementById(id)!.hidden = circular;
  for (const id of ['radius-metric', 'diameter-metric']) document.getElementById(id)!.hidden = !circular;
  document.getElementById('roi-radius')!.textContent = result && 'shape' in result ? `${result.r} px` : '—';
  document.getElementById('roi-diameter')!.textContent = result && 'shape' in result ? `${result.diameter} px` : '—';
}

export async function copyMeanGray(result: AnalysisResult): Promise<boolean> {
  return copyText(formatMeanGray(result.meanGray));
}
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* local fallback */ }
  }
  // Synchronous selection + execCommand supports some Safari LAN/HTTP sessions.
  const field = document.createElement('textarea');
  field.value = text; field.readOnly = true;
  field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px;';
  document.body.append(field);
  const previous = document.activeElement as HTMLElement | null;
  field.focus(); field.select(); field.setSelectionRange(0, text.length);
  try { return document.execCommand('copy'); }
  catch { return false; }
  finally { field.remove(); previous?.focus({ preventScroll: true }); }
}
