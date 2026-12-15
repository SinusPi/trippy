import { Settings } from './Settings';

/** Waypoint-approach alerts: a visual toast and/or a short beep, per the notifyMode setting. */
export const Notify = (() => {
  let audioCtx: AudioContext | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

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

  function approaching(name: string, dist: string, eta: string) {
    const mode = Settings.current.notifyMode;
    if (mode === 'visual' || mode === 'both') toast(`${name} — ${dist}, ${eta}`);
    if (mode === 'audible' || mode === 'both') beep();
  }

  function initialize() {
    document.addEventListener('pointerdown', unlockAudio, { once: true });
    $('#wp-toast').on('click', () => $('#wp-toast').addClass('hidden'));
  }

  return { initialize, approaching };
})();
