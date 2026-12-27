import { Format } from './Format';
import { Trips } from './Trips';
import { MAX_TRIPS, MAX_WAYPOINTS } from './TripLimits';

export const Storage = (() => {
  const API_URL = 'api/index.php';

  const saveTimers = new Map();

  const tripRequests = new Map();

  const tripLoads = new Map();

  const TOKEN_COOKIE = 'trippy_token';

  const LOCAL_TRIPS_KEY = 'trippy_trips';

  const LOCAL_MODE_KEY = 'trippy_device_only';

  let deviceOnly = false;

  function readLocalTrips() {
    const value = localStorage.getItem(LOCAL_TRIPS_KEY);
    if (value === null) return [];
    const localTrips = JSON.parse(value);
    if (!Array.isArray(localTrips) || localTrips.some(t =>
      !t || typeof t.id !== 'string' || typeof t.name !== 'string' || !Array.isArray(t.waypoints))) {
      throw new Error('Invalid local trip data');
    }
    return localTrips;
  }

  function writeLocalTrips(localTrips) {
    localStorage.setItem(LOCAL_TRIPS_KEY, JSON.stringify(localTrips));
  }

  function getToken() {
    const m = document.cookie.match(new RegExp('(?:^|; )' + TOKEN_COOKIE + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  }

  function setToken(token) {
    const age = token ? 60 * 60 * 24 * 365 : 0;
    document.cookie = TOKEN_COOKIE + '=' + encodeURIComponent(token) + '; max-age=' + age + '; path=/; SameSite=Lax';
  }

  function apiCall(action, payload?) {
    return fetch(API_URL + '?action=' + action, {
      method: payload ? 'POST' : 'GET',
      headers: Object.assign(
        payload ? { 'Content-Type': 'application/json' } : {},
        getToken() ? { Authorization: 'Bearer ' + getToken() } : {}
      ),
      body: payload ? JSON.stringify(payload) : undefined,
      credentials: 'same-origin',
    }).then(r => r.json().catch(() => {
      throw new Error('Invalid server response (HTTP ' + r.status + ')');
    }).then(j => {
      if (!r.ok) throw new Error(j.error || r.statusText);
      return j;
    }));
  }

  async function loadTrips() {
    if (deviceOnly) return readLocalTrips();
    const res = await apiCall('trip-list');
    if (!Array.isArray(res.trips)) throw new Error('Invalid trip list');
    return res.trips;
  }

  async function loadTrip(id) {
    const trip = Trips.trips.find(t => t.id === id);
    if (!trip) throw new Error('Trip not found');
    if (Array.isArray(trip.waypoints)) return trip;
    if (!tripLoads.has(id)) {
      const request = apiCall('trip&id=' + encodeURIComponent(id)).then(res => {
        if (!res.trip || res.trip.id !== id || !Array.isArray(res.trip.waypoints)) {
          throw new Error('Invalid trip data');
        }
        // An import may have replaced this trip while the request was in flight.
        if (!Array.isArray(trip.waypoints)) Object.assign(trip, res.trip);
        return trip;
      }).finally(() => tripLoads.delete(id));
      tripLoads.set(id, request);
    }
    return tripLoads.get(id);
  }

  /** Fetch a trip by id for copy-import: from this device's local trips, else from the server. */
  async function fetchSharedTrip(id) {
    try {
      const local = readLocalTrips().find(t => t.id === id);
      if (local) return local;
    } catch (e) { /* ignore unreadable local data */ }
    const res = await apiCall('shared-trip&id=' + encodeURIComponent(id));
    if (!res.trip || !Array.isArray(res.trip.waypoints)) throw new Error('Invalid trip data');
    return res.trip;
  }

  /** Settings: localStorage when device-only, else the server (with a local cache for instant startup). */
  const settingsKey = () => deviceOnly || localStorage.getItem(LOCAL_MODE_KEY) === '1'
    ? 'trippy_settings' : 'trippy_settings_cache';

  function readCachedSettings() {
    try { return JSON.parse(localStorage.getItem(settingsKey()) || '{}') || {}; }
    catch (e) { return {}; }
  }

  async function loadSettings() {
    if (deviceOnly) return readCachedSettings();
    const res = await apiCall('settings');
    const settings = res.settings && typeof res.settings === 'object' ? res.settings : {};
    localStorage.setItem(settingsKey(), JSON.stringify(settings));
    return settings;
  }

  function saveSettings(settings) {
    try { localStorage.setItem(settingsKey(), JSON.stringify(settings)); } catch (e) { /* cache only */ }
    if (deviceOnly) return Promise.resolve();
    return apiCall('settings', { settings });
  }

  function queueTripRequest(id, action, payload) {
    const previous = tripRequests.get(id) || Promise.resolve();
    const request = previous.catch(() => {}).then(() => apiCall(action, payload));
    tripRequests.set(id, request);
    request.finally(() => {
      if (tripRequests.get(id) === request) tripRequests.delete(id);
    }).catch(() => {});
    return request;
  }

  function reportStorageError(action, error) {
    console.error(action + ':', error);
    alert(action + ': ' + error.message);
  }

  function saveTrip(trip) {
    if (deviceOnly) {
      try {
        const localTrips = readLocalTrips();
        const index = localTrips.findIndex(t => t.id === trip.id);
        if (index < 0) localTrips.push(trip);
        else localTrips[index] = trip;
        writeLocalTrips(localTrips);
      } catch (e) {
        reportStorageError('Saving trip failed', e);
      }
      return;
    }
    const pending = saveTimers.get(trip.id);
    if (pending) clearTimeout(pending.timer);
    const timer = setTimeout(() => {
      flushTripSave(trip.id).catch(e => reportStorageError('Saving trip failed', e));
    }, 400);
    saveTimers.set(trip.id, { timer, trip });
  }

  function flushTripSave(id) {
    const pending = saveTimers.get(id);
    if (!pending) return tripRequests.get(id) || Promise.resolve();
    clearTimeout(pending.timer);
    saveTimers.delete(id);
    const { name, waypoints } = pending.trip;
    return queueTripRequest(id, 'trip', { trip: JSON.parse(JSON.stringify({ id, name, waypoints })) });
  }

  function deleteTrip(id) {
    if (deviceOnly) {
      try {
        writeLocalTrips(readLocalTrips().filter(trip => trip.id !== id));
        return Promise.resolve();
      } catch (e) {
        return Promise.reject(e);
      }
    }
    const pending = saveTimers.get(id);
    if (pending) clearTimeout(pending.timer);
    saveTimers.delete(id);
    return queueTripRequest(id, 'delete-trip', { id });
  }

  async function flushPendingSaves() {
    await Promise.all([...saveTimers.keys()].map(flushTripSave));
    await Promise.all([...tripRequests.values()]);
  }

  async function importLocalTrips() {
    try {
      let localTrips = readLocalTrips();
      if (localTrips.some(trip => trip.waypoints.length > MAX_WAYPOINTS)) {
        throw new Error(`Some device-only routes exceed the ${MAX_WAYPOINTS}-waypoint limit. Remove excess waypoints before importing.`);
      }
      if (localTrips.length + Trips.trips.length > MAX_TRIPS) {
        throw new Error(`Importing these routes would exceed the ${MAX_TRIPS}-route limit. Delete routes from your account or device first.`);
      }
      if (!localTrips.length || !confirm(`Import ${localTrips.length} trip(s) saved on this device into your account? Imported trips will be removed from this device's local storage.`)) return;
      const known = new Set(Trips.trips.map(t => t.id));
      while (localTrips.length) {
        const original = localTrips[0];
        let id = original.id;
        while (known.has(id)) id = Format.uid();
        const trip = { ...original, id };
        await queueTripRequest(id, 'trip', { trip });
        known.add(id);
        Trips.trips.push(trip);
        localTrips = localTrips.slice(1);
        writeLocalTrips(localTrips);
      }
    } catch (e) {
      reportStorageError('Importing local trips failed', e);
    }
  }

  return {
    get LOCAL_MODE_KEY() { return LOCAL_MODE_KEY; },
    get deviceOnly() { return deviceOnly; },
    set deviceOnly(value) { deviceOnly = value; },
    readLocalTrips,
    getToken,
    setToken,
    apiCall,
    loadTrips,
    loadTrip,
    fetchSharedTrip,
    readCachedSettings,
    loadSettings,
    saveSettings,
    reportStorageError,
    saveTrip,
    flushTripSave,
    flushPendingSaves,
    deleteTrip,
    importLocalTrips,
  };
})();
