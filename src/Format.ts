
export const Format = (() => {
  /** Format metres → human-readable string. */
  function fmtDist(m: number): string {
    if (m < 1000) return Math.round(m) + '\u202fm';
    return (m / 1000).toFixed(1) + '\u202fkm';
  }

  /** Format seconds → human-readable duration string (e.g. "2 min", "1 h 15 min"). */
  function fmtEta(seconds: number): string | null {
    if (!isFinite(seconds) || seconds <= 0) return null;
    const mins = Math.round(seconds / 60);
    if (mins < 1)  return '<1\u202fmin';
    if (mins < 60) return `${mins}\u202fmin`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}\u202fh\u202f${m}\u202fmin` : `${h}\u202fh`;
  }

  /** Generate a small collision-free unique ID. */
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  async function loadAppVersion() {
    try {
      const response = await fetch('package.json', { cache: 'no-store' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const manifest = await response.json();
      if (!manifest || typeof manifest.version !== 'string' || !manifest.version.trim()) {
        throw new Error('Invalid package version');
      }
      $('#app-version').text('v' + manifest.version);
      $('#about-version').text('v' + manifest.version);
    } catch (error) {
      $('#app-version').text('version unavailable');
      $('#about-version').text('version unavailable');
      console.error('Unable to load app version:', error);
    }
  }

  return {
    fmtDist,
    fmtEta,
    uid,
    loadAppVersion,
  };
})();
