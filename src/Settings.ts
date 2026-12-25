import { Storage } from './Storage';

export interface SettingsData {
  theme: 'auto' | 'light' | 'dark';
  notifyMode: 'none' | 'visual' | 'audible' | 'both';
}

export const Settings = (() => {
  const DEFAULTS: SettingsData = { theme: 'auto', notifyMode: 'none' };

  // Filled in initialize(): Storage is not yet evaluated when this module loads (import cycle).
  let current: SettingsData = { ...DEFAULTS };
  let tutorialDone: (() => void) | null = null;

  function showMenu(tab = 'profile') {
    ['profile', 'settings', 'about'].forEach(name => {
      $('#menu-' + name).toggleClass('active', name === tab);
      $('#menu-' + name + '-panel').toggleClass('hidden', name !== tab);
    });
    $('#settings-modal').removeClass('hidden');
  }

  function showFirstRunTutorial(done: () => void) {
    try {
      if (localStorage.getItem('trippy_tutorial_seen') === '1') { done(); return; }
    } catch (e) { /* Show the tutorial if browser storage is unavailable. */ }
    tutorialDone = done;
    $('#tutorial-modal').removeClass('hidden');
  }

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
    $('#btn-settings, #btn-profile').on('click', () => showMenu());
    $('#menu-profile').on('click', () => showMenu('profile'));
    $('#menu-settings').on('click', () => showMenu('settings'));
    $('#menu-about').on('click', () => showMenu('about'));
    $('#btn-tutorial').on('click', () => {
      $('#settings-modal').addClass('hidden');
      $('#tutorial-modal').removeClass('hidden');
    });
    $('#tutorial-ok').on('click', () => {
      try { localStorage.setItem('trippy_tutorial_seen', '1'); } catch (e) { /* Try again next time. */ }
      $('#tutorial-modal').addClass('hidden');
      const done = tutorialDone;
      tutorialDone = null;
      if (done) done();
    });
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

  return { initialize, load, showMenu, showFirstRunTutorial, get current() { return current; } };
})();
