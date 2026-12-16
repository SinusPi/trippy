import { Storage } from './Storage';
import { Trips } from './Trips';
import { ImportFlow } from './ImportFlow';
import { Settings } from './Settings';

export const Session = (() => {
  function showLogin() {
    $('#splash, #loading-modal').addClass('hidden');
    $('#login-modal').removeClass('hidden');
  }

  function showLoading() {
    $('#splash, #login-modal').addClass('hidden');
    $('#loading-modal').removeClass('hidden');
  }

  // Reveals the app and dismisses the login modal only once the session is ready.
  function showApp() {
    $('body').addClass('authenticated');
    $('#splash, #loading-modal, #login-modal').addClass('hidden');
    $('#user-bar').removeClass('hidden');
  }

  // The auth token from the login action is remembered in a cookie; logout just deletes it.
  async function startSession(user) {
    showLoading();
    Storage.deviceOnly = false;
    $('#current-user').text(user);
    try { Trips.trips = await Storage.loadTrips(); }
    catch (e) {
      showApp();
      Storage.reportStorageError('Loading trips failed', e);
      return;
    }
    await Storage.importLocalTrips();
    Trips.populateTripSelector();
    await Settings.load();
    showApp();
    ImportFlow.importTripFromLink();
  }

  async function startDeviceSession() {
    showLoading();
    try {
      const localTrips = Storage.readLocalTrips();
      localStorage.setItem(Storage.LOCAL_MODE_KEY, '1');
      Storage.deviceOnly = true;
      Trips.trips = localTrips;
      $('#current-user').text('This device only');
      $('#btn-logout').text('log in');
      $('#btn-device-only').text('Back to device-only mode');
      Trips.populateTripSelector();
      await Settings.load();
      showApp();
      ImportFlow.importTripFromLink();
    } catch (e) {
      $('#login-error').text('Cannot use device storage: ' + e.message);
      showLogin();
    }
  }

  async function doLogin() {
    const name = ($('#login-username').val() as string).trim();
    if (!name) return;
    $('#login-error').text('');
    showLoading();
    try {
      const res = await Storage.apiCall('login', { username: name });
      if (Storage.deviceOnly) localStorage.removeItem(Storage.LOCAL_MODE_KEY);
      Storage.setToken(res.token);
      if (Storage.deviceOnly) location.reload();
      else await startSession(res.user);
    } catch (e) {
      $('#login-error').text(e.message);
      showLogin();
    }
  }

  function initialize() {
    $(window).on('hashchange', () => {
      if ($('body').hasClass('authenticated')) ImportFlow.importTripFromLink();
    });
    $('#btn-login').on('click', doLogin);
    $('#btn-device-only').on('click', () => {
      if (Storage.deviceOnly) $('#login-modal').addClass('hidden');
      else return startDeviceSession();
    });
    $('#login-username').on('keydown', e => { if (e.key === 'Enter') doLogin(); });
    $('#btn-logout').on('click', async function () {
      if (Storage.deviceOnly) {
        $('#login-error').text('');
        showLogin();
        return;
      }
      try {
        await Storage.flushPendingSaves();
        Storage.setToken('');
        location.reload();
      } catch (e) {
        Storage.reportStorageError('Saving trips before logout failed', e);
      }
    });

    try {
      if (Storage.getToken()) {
        showLoading();
        Storage.apiCall('me').then(res => startSession(res.user), () => {
          Storage.setToken('');
          showLogin();
        });
      } else if (localStorage.getItem(Storage.LOCAL_MODE_KEY) === '1') {
        startDeviceSession();
      } else {
        showLogin();
      }
    } catch (e) {
      $('#login-error').text('Cannot access browser storage: ' + e.message);
      showLogin();
    }
  }

  return { initialize };
})();

