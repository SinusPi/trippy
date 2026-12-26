interface ScreenWakeLockSentinel extends EventTarget {
  readonly released: boolean;
  release(): Promise<void>;
}

interface ScreenWakeLockApi {
  request(type: 'screen'): Promise<ScreenWakeLockSentinel>;
}

export const ScreenWakeLock = (() => {
  let enabled = false;
  let fullscreen = false;
  let sentinel: ScreenWakeLockSentinel | null = null;
  let requestVersion = 0;

  function isSupported() {
    return window.isSecureContext && 'wakeLock' in navigator;
  }

  function render(held: boolean) {
    $('#btn-keep-awake')
      .toggleClass('active', held)
      .attr({
        title: held ? 'Stop keeping the screen awake' : 'Keep the screen awake',
        'aria-label': held ? 'Stop keeping the screen awake' : 'Keep the screen awake',
        'aria-pressed': String(held),
      });
  }

  function showStatus(message: string) {
    $('#keep-awake-status').text(message).toggleClass('hidden', !message);
  }

  async function synchronize() {
    const shouldHold = enabled && fullscreen;
    if (!shouldHold || document.visibilityState !== 'visible') {
      ++requestVersion;
      const current = sentinel;
      sentinel = null;
      render(false);
      if (current && !current.released) {
        try { await current.release(); }
        catch (error) { console.warn('Could not release screen wake lock:', error); }
      }
      return;
    }

    if (sentinel && !sentinel.released) return;
    if (!isSupported()) {
      render(false);
      showStatus('Keeping the screen awake is not supported here. Use HTTPS and a browser with Screen Wake Lock support.');
      return;
    }

    const version = ++requestVersion;
    try {
      const api = (navigator as Navigator & { wakeLock: ScreenWakeLockApi }).wakeLock;
      const acquired = await api.request('screen');
      if (version !== requestVersion || !enabled || !fullscreen || document.visibilityState !== 'visible') {
        await acquired.release();
        return;
      }
      sentinel = acquired;
      acquired.addEventListener('release', () => {
        if (sentinel !== acquired) return;
        sentinel = null;
        render(false);
        if (enabled && fullscreen && document.visibilityState === 'visible') {
          showStatus('The browser released the screen wake lock. Tap the eye icon to try again.');
        }
      }, { once: true });
      render(true);
      showStatus('');
    } catch (error) {
      render(false);
      showStatus('Could not keep the screen awake. Your browser or device may have blocked the request.');
      console.warn('Could not acquire screen wake lock:', error);
    }
  }

  function initialize() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void synchronize();
    });
    render(false);
  }

  function setEnabled(value: boolean) {
    enabled = value;
    void synchronize();
  }

  function setFullscreen(value: boolean) {
    fullscreen = value;
    void synchronize();
  }

  function retry() {
    showStatus('');
    void synchronize();
  }

  function isHeld() {
    return !!sentinel && !sentinel.released;
  }

  return { initialize, setEnabled, setFullscreen, retry, isHeld };
})();
