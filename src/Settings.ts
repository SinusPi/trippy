import { Storage } from './Storage';

export interface SettingsData {
  theme: 'auto' | 'light' | 'dark';
  notifyMode: 'none' | 'visual' | 'audible' | 'both';
}

export const Settings = (() => {
  const DEFAULTS: SettingsData = { theme: 'auto', notifyMode: 'none' };

  // Filled in initialize(): Storage is not yet evaluated when this module loads (import cycle).
  let current: SettingsData = { ...DEFAULTS };

  function applyTheme() {
    if (current.theme === 'light' || current.theme === 'dark') {
      document.documentElement.setAttribute('data-theme', current.theme);
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }

  function syncDialog() {
    $('#setting-theme').val(current.theme);
    $('#setting-notify').val(current.notifyMode);
  }

  /** Load the stored settings for the current session (account or device). */
  async function load() {
    try {
      current = { ...DEFAULTS, ...(await Storage.loadSettings()) };
    } catch (e) {
      Storage.reportStorageError('Loading settings failed', e);
    }
    applyTheme();
    syncDialog();
  }

  async function set(patch: Partial<SettingsData>) {
    current = { ...current, ...patch };
    applyTheme();
    try { await Storage.saveSettings(current); }
    catch (e) { Storage.reportStorageError('Saving settings failed', e); }
  }

  function initialize() {
    current = { ...DEFAULTS, ...Storage.readCachedSettings() };
    applyTheme();
    syncDialog();
    $('#btn-settings').on('click', () => $('#settings-modal').removeClass('hidden'));
    $('#settings-modal-close').on('click', () => $('#settings-modal').addClass('hidden'));
    $('#settings-modal').on('click', function (e) {
      if ($(e.target).is('#settings-modal')) $('#settings-modal').addClass('hidden');
    });
    $('#setting-theme').on('change', () => {
      set({ theme: $('#setting-theme').val() as SettingsData['theme'] });
    });
    $('#setting-notify').on('change', () => {
      set({ notifyMode: $('#setting-notify').val() as SettingsData['notifyMode'] });
    });
  }

  return { initialize, load, get current() { return current; } };
})();
