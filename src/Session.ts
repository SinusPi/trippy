import { Storage } from './Storage';
import { Trips } from './Trips';
import { ImportFlow } from './ImportFlow';
import { Settings } from './Settings';

export const Session = (() => {
  // The auth token from the login action is remembered in a cookie; logout just deletes it.
  async function startSession(user) {
    Storage.deviceOnly = false;
    $('body').addClass('authenticated');
    $('#login-modal').addClass('hidden');
    $('#current-user').text(user);
    $('#user-bar').removeClass('hidden');
    try { Trips.trips = await Storage.loadTrips(); }
    catch (e) {
      Storage.reportStorageError('Loading trips failed', e);
      return;
    }
    await Storage.importLocalTrips();
    Trips.populateTripSelector();
    await Settings.load();
    ImportFlow.importTripFromLink();
  }

  async function startDeviceSession() {
    try {
      const localTrips = Storage.readLocalTrips();
      localStorage.setItem(Storage.LOCAL_MODE_KEY, '1');
      Storage.deviceOnly = true;
      Trips.trips = localTrips;
      $('body').addClass('authenticated');
      $('#login-modal').addClass('hidden');
      $('#current-user').text('This device only');
      $('#btn-logout').text('log in');
      $('#btn-device-only').text('Back to device-only mode');
      $('#user-bar').removeClass('hidden');
      Trips.populateTripSelector();
      await Settings.load();
      ImportFlow.importTripFromLink();
    } catch (e) {
      $('#login-error').text('Cannot use device storage: ' + e.message);
    }
  }

  async function doLogin() {
    const name = ($('#login-username').val() as string).trim();
    if (!name) return;
    try {
      const res = await Storage.apiCall('login', { username: name });
      if (Storage.deviceOnly) localStorage.removeItem(Storage.LOCAL_MODE_KEY);
      Storage.setToken(res.token);
      if (Storage.deviceOnly) location.reload();
      else await startSession(res.user);
    } catch (e) {
      $('#login-error').text(e.message);
    }
  }

  function initialize() {
    $(window).on('hashchange', () => {
      if ($('body').hasClass('authenticated')) ImportFlow.importTripFromLink();
    });
    $('#btn-login').on('click', doLogin);
    $('#btn-device-only').on('click', () => {
      if (Storage.deviceOnly) $('#login-modal').addClass('hidden');
      else startDeviceSession();
    });
    $('#login-username').on('keydown', e => { if (e.key === 'Enter') doLogin(); });
    $('#btn-logout').on('click', async function () {
      if (Storage.deviceOnly) {
        $('#login-error').text('');
        $('#login-modal').removeClass('hidden');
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

    if (Storage.getToken()) {
      Storage.apiCall('me').then(res => startSession(res.user)).catch(() => {
        Storage.setToken('');
        $('#login-modal').removeClass('hidden');
      });
    } else {
      try {
        if (localStorage.getItem(Storage.LOCAL_MODE_KEY) === '1') startDeviceSession();
        else $('#login-modal').removeClass('hidden');
      } catch (e) {
        $('#login-error').text('Cannot access device storage: ' + e.message);
      }
    }
  }

  return { initialize };
})();

