/**
 * Safe browser / service-worker notification helper for price alerts & triggers.
 */
export async function requestBrowserNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'default';
  }
}

export async function notifyBrowser({ title, body, tag = 'finnexa-alert' }) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          tag,
          icon: './favicon.svg',
          badge: './favicon.svg'
        });
        return true;
      }
    }
    new Notification(title, { body, tag, icon: './favicon.svg' });
    return true;
  } catch {
    return false;
  }
}
