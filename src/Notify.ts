/** Waypoint-approach alerts: a visual toast and/or a short beep, per the notifyMode setting. */
export const Notify = (() => {
  let audioCtx: AudioContext | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let serviceWorkerReady: Promise<ServiceWorkerRegistration> | null = null;
  let serviceWorkerError = '';

  function initializeServiceWorker() {
    if (!window.isSecureContext || !('serviceWorker' in navigator)) {
      serviceWorkerError = 'System alerts require a secure connection and service worker support.';
      return;
    }
    serviceWorkerReady = navigator.serviceWorker
      .register(new URL('service-worker.js', document.baseURI))
      .then(() => navigator.serviceWorker.ready)
      .catch(error => {
        serviceWorkerReady = null;
        serviceWorkerError = 'Could not prepare system alerts. Check that the app is served over HTTPS.';
        console.warn('Could not register notification service worker:', error);
        throw error;
      });
    serviceWorkerReady.catch(() => {});
  }

  async function enableSystemAlerts(): Promise<{ ok: boolean; message: string }> {
    if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !window.isSecureContext) {
      return { ok: false, message: 'System alerts are not supported here. Use a secure connection and a compatible browser.' };
    }
    let permission = Notification.permission;
    if (permission === 'default') {
      try { permission = await Notification.requestPermission(); }
      catch (error) {
        console.warn('Could not request notification permission:', error);
        return { ok: false, message: 'Could not request notification permission. Check your browser settings.' };
      }
    }
    if (permission !== 'granted') {
      return { ok: false, message: 'System alerts are blocked. Allow notifications for this site in your browser settings.' };
    }
    try {
      if (!serviceWorkerReady) initializeServiceWorker();
      if (!serviceWorkerReady) throw new Error(serviceWorkerError || 'Service worker is unavailable');
      await serviceWorkerReady;
      return { ok: true, message: '' };
    } catch (error) {
      return { ok: false, message: serviceWorkerError || 'Could not prepare system alerts.' };
    }
  }

  async function systemAlert(name: string, dist: string, eta: string) {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      if (!serviceWorkerReady) throw new Error(serviceWorkerError || 'Notification service worker is unavailable');
      const registration = await serviceWorkerReady;
      await registration.showNotification(`Approaching ${name}`, {
        body: `${dist}, ${eta}`,
        tag: 'trippy-waypoint-' + name,
      });
    } catch (error) {
      $('#setting-notify-help').text('System alert could not be shown. Check browser notification and service-worker permissions.');
      console.warn('Could not show waypoint system alert:', error);
    }
  }

  // Browsers only allow audio after a user gesture, so create the context on the first one.
  function unlockAudio() {
    if (audioCtx || typeof AudioContext === 'undefined') return;
    audioCtx = new AudioContext();
  }

  function beep() {
    unlockAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();
    [0, 0.25].forEach(offset => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.2;
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + offset);
      osc.stop(audioCtx.currentTime + offset + 0.15);
    });
  }

  function toast(text: string) {
    $('#wp-toast').text(text).removeClass('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('#wp-toast').addClass('hidden'), 10000);
  }

  function approaching(name: string, dist: string, eta: string, mode: 'none' | 'visual' | 'audible' | 'both' | 'system') {
    if (mode === 'visual' || mode === 'both') toast(`${name} — ${dist}, ${eta}`);
    if (mode === 'audible' || mode === 'both') beep();
    if (mode === 'system') void systemAlert(name, dist, eta);
  }

  function initialize() {
    initializeServiceWorker();
    document.addEventListener('pointerdown', unlockAudio, { once: true });
    $('#wp-toast').on('click', () => $('#wp-toast').addClass('hidden'));
  }

  return { initialize, approaching, enableSystemAlerts };
})();
