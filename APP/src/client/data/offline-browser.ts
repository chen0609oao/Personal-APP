import { api, ApiError } from './api';
import { offlineEnabled, type Transport } from './offline-client';

export const offlineTransport: Transport = async (path, method, data, token) => {
  if (!navigator.onLine) throw new ApiError('尚未連接電腦', 'CONNECTION');
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 5000);
  try { return await api(path, method, data, token, controller.signal); }
  finally { clearTimeout(timer); }
};
let updateHooksInstalled = false;
let lastUpdate = 0;
export async function prepareOffline() {
  if (!offlineEnabled() || !('serviceWorker' in navigator)) throw Error('此瀏覽器未支援離線啟動');
  const registration = await navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' });
  const checkForUpdate = () => {
    if (!navigator.onLine || Date.now() - lastUpdate < 30000) return;
    lastUpdate = Date.now();
    void registration.update().catch(() => {});
  };
  checkForUpdate();
  if (!updateHooksInstalled) {
    updateHooksInstalled = true;
    window.addEventListener('pageshow', checkForUpdate);
    window.addEventListener('focus', checkForUpdate);
    window.addEventListener('online', checkForUpdate);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkForUpdate();
    });
  }
  await navigator.serviceWorker.ready;
  // This is a request, not a promise that iOS will never clear this site's data.
  await navigator.storage?.persist?.().catch(() => false);
}
export function downloadJson(value: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value)], { type: 'application/json' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
