import { getLanguage } from './i18n';

const words = {
  zh: {
    heading: '安装与离线使用', preparing: '正在准备离线资源，请保持联网…',
    ready: '离线已就绪', offline: '当前离线 · 本机分析可用', failed: '离线尚未就绪，请联网重试。',
    insecure: '当前地址不支持离线安装。请用 HTTPS 地址打开；电脑 localhost 仅供测试。',
    unsupported: '此浏览器无法保存离线程序，请使用 iPhone Safari 或支持 PWA 的浏览器。',
    development: '开发预览不启用离线缓存。请打开生产构建的 HTTPS 地址。',
    retry: '重新准备离线资源', install: '安装到设备', update: '新版本已准备好 · 更新并重开',
    updateConfirm: '更新会重新打开软件，清除当前照片、ROI 和结果。请先记下结果。现在更新吗？',
    updateFailed: '新版本资源不完整，请联网后重试更新。当前版本仍可使用。',
    guidance: 'iPhone：在 Safari 点“共享”→“添加到主屏幕”。添加后保持联网，从主屏幕图标再打开一次，确认这里显示“离线已就绪”，再断网。',
    standalone: '已从主屏幕打开。显示“离线已就绪”后，可关闭网络再重新打开。',
    note: '缓存只保存程序、样式和图标，不保存你的照片或测量记录。照片须先下载到手机；仅存于 iCloud 的原片断网时可能无法读取。清理网站数据或系统回收缓存后，需要联网重新准备。',
    detail: '离线验收：关闭 Wi-Fi、移动数据和代理，彻底关闭此应用，再从主屏幕图标打开；导入本地 JPEG/PNG，框选 ROI 并计算。',
  },
  en: {
    heading: 'Install and use offline', preparing: 'Preparing offline resources. Stay connected…',
    ready: 'Ready for offline use', offline: 'Offline · Local analysis available', failed: 'Offline resources are not ready. Reconnect and retry.',
    insecure: 'Offline installation requires HTTPS. Computer localhost is for testing only.',
    unsupported: 'This browser cannot save the offline app. Use iPhone Safari or a PWA-compatible browser.',
    development: 'Offline caching is disabled in development. Open the production HTTPS address.',
    retry: 'Prepare offline resources again', install: 'Install on this device', update: 'Update ready · Update and reopen',
    updateConfirm: 'Updating reopens the app and clears the current photo, ROI, and result. Record your result first. Update now?',
    updateFailed: 'The update cache is incomplete. Reconnect and retry. The current version remains available.',
    guidance: 'iPhone: Safari → Share → Add to Home Screen. While still online, open the new Home Screen icon once and confirm “Ready for offline use” before disconnecting.',
    standalone: 'Opened from the Home Screen. Wait for “Ready for offline use” before disconnecting and reopening.',
    note: 'Only app files, styles and icons are cached, never your photos or measurements. Download photos to the phone first; iCloud-only originals may be unavailable offline. Clearing website data or system cache eviction requires online preparation again.',
    detail: 'Offline check: turn off Wi-Fi, cellular data and the proxy, fully close this app, and reopen its Home Screen icon. Import a local JPEG/PNG, select an ROI and calculate.',
  },
};
type State = 'preparing' | 'ready' | 'failed' | 'insecure' | 'unsupported' | 'development';
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type CacheResult = { ready: boolean; version?: string; resources?: number };

export function setupPwa(): () => void {
  const node = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  let state: State = 'preparing';
  let registration: ServiceWorkerRegistration | undefined;
  let prompt: InstallEvent | undefined;
  let updating = false;
  let checking = false;
  let updateFailed = false;
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  function render(): void {
    const text = words[getLanguage()];
    node('pwa-heading').textContent = text.heading;
    node('pwa-state').textContent = state === 'ready' && !navigator.onLine ? text.offline : text[state];
    node('pwa-state').dataset.state = state;
    node('pwa-retry').textContent = text.retry;
    node('pwa-install').textContent = text.install;
    node('pwa-update').textContent = text.update;
    node('pwa-guidance').textContent = standalone() ? text.standalone : text.guidance;
    node('pwa-note').textContent = text.note;
    node('pwa-detail').textContent = text.detail;
    node('pwa-update-error').textContent = updateFailed ? text.updateFailed : '';
    node('pwa-update-error').hidden = !updateFailed;
    node('pwa-retry').hidden = !['ready', 'failed'].includes(state);
    node<HTMLButtonElement>('pwa-retry').disabled = checking;
    node('pwa-install').hidden = !prompt || standalone() || state !== 'ready';
    node('pwa-update').hidden = !registration?.waiting;
  }
  function message(worker: ServiceWorker, type: string): Promise<CacheResult> {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timeout = window.setTimeout(() => { channel.port1.close(); reject(new Error('Offline cache check timed out')); }, 20000);
      channel.port1.onmessage = event => {
        window.clearTimeout(timeout); channel.port1.close(); resolve(event.data as CacheResult);
      };
      worker.postMessage({ type }, [channel.port2]);
    });
  }
  async function verify(repair = false): Promise<void> {
    if (checking) return;
    const worker = navigator.serviceWorker.controller;
    if (!worker) return;
    checking = true; state = 'preparing'; render();
    try {
      const result = await message(worker, repair ? 'REPAIR_OFFLINE' : 'VERIFY_OFFLINE');
      state = result.ready ? 'ready' : 'failed';
      node('pwa-state').dataset.build = result.version ?? '';
      if (result.ready && standalone() && navigator.storage?.persist) {
        // Best effort only. Never claim Safari guarantees permanent storage.
        void navigator.storage.persist().catch(() => false);
      }
    } catch { state = 'failed'; }
    finally { checking = false; render(); }
  }
  function watch(): void {
    render();
    const worker = registration?.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !navigator.serviceWorker.controller) { state = 'failed'; render(); }
      if (worker.state === 'installed' || worker.state === 'activated') {
        render(); void verify();
      }
    });
  }
  async function register(): Promise<void> {
    // A cold offline launch may reject register() while an existing worker is
    // already serving the cached shell. Verify that worker independently.
    if (navigator.serviceWorker.controller) await verify();
    try {
      registration = await navigator.serviceWorker.register(new URL('sw.js', new URL(import.meta.env.BASE_URL, document.baseURI)), { updateViaCache: 'none' });
      registration.addEventListener('updatefound', watch); watch();
      await verify();
    } catch {
      if (navigator.serviceWorker.controller) await verify();
      else { state = 'failed'; render(); }
    }
  }
  node('pwa-retry').addEventListener('click', async () => {
    if (navigator.serviceWorker.controller) await verify(true);
    else { state = 'preparing'; render(); await register(); await registration?.update().catch(() => { state = 'failed'; render(); }); }
  });
  node('pwa-update').addEventListener('click', async () => {
    const worker = registration?.waiting;
    if (!worker || !window.confirm(words[getLanguage()].updateConfirm)) return;
    try {
      if (!(await message(worker, 'VERIFY_OFFLINE')).ready) throw new Error('Incomplete update');
      updating = true; worker.postMessage({ type: 'ACTIVATE_UPDATE' });
    } catch { updateFailed = true; render(); }
  });
  node('pwa-install').addEventListener('click', async () => {
    if (!prompt) return;
    try { await prompt.prompt(); await prompt.userChoice; } finally { prompt = undefined; render(); }
  });
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); prompt = event as InstallEvent; render(); });
  window.addEventListener('appinstalled', () => { prompt = undefined; render(); });
  window.addEventListener('online', () => { render(); if (registration) { void verify(); void registration.update().catch(() => undefined); } });
  window.addEventListener('offline', render);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && registration) void verify(); });
  if (import.meta.env.DEV) state = 'development';
  else if (!window.isSecureContext) state = 'insecure';
  else if (!('serviceWorker' in navigator) || !('caches' in window)) state = 'unsupported';
  else {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (updating) { window.location.reload(); return; }
      void verify();
    });
    void register();
    window.setTimeout(() => { if (state === 'preparing' && !checking) { state = 'failed'; render(); } }, 30000);
  }
  render();
  return render;
}
