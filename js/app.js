'use strict';

// Code map: Format (formatting and IDs), Storage (local/account persistence),
// ImportExport and ImportFlow (trip sharing), Trips (selection and operations),
// Geometry (route calculations), Editor (editing and history), MapView (Leaflet),
// Drive (GPS and fullscreen), Metro (layout, rendering and gestures),
// and the final document-ready block (event wiring and session startup).

// ═══════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════

/**
 * A single stop on a route.
 * @typedef {{ id: string, lat: number, lng: number, name: string, desc: string }} Waypoint
 */

/**
 * A named route consisting of an ordered list of waypoints.
 * @typedef {{ id: string, name: string, waypoints: Waypoint[] }} Trip
 */

/**
 * Pre-computed segment geometry for a waypoint array.
 * @typedef {{ segDists: number[], cumDist: number[], totalDist: number }} SegData
 */

/**
 * Runtime state while a drive session is active. Null when not driving.
 * @typedef {{
 *   tripId:     string,
 *   watchId:    number|null,
 *   posLatLng:  L.LatLng|null,
 *   lastPositionInfo:   PathPositionInfo|null,
 *   testMode:   boolean,
 *   gpsHistory: Array<{ ts: number, lat: number, lng: number, distAlong?: number }>,
 *   segData:    SegData,
 * }} DriveState
 */

/**
 * Result of getPathPositionInfo
 * @typedef {{
 *   position:        L.LatLng,
 *   nearestLatLng:   L.LatLng,
 *   distAlong:       number,
 *   totalDist:       number,
 *   segIdx:          number,
 *   segT:            number,
 *   distFromPath:    number,
 *   cumDist:         number[],
 *   segDists:        number[],
 *   upcomingIndices: number[],
 * }} PathPositionInfo
 */

// ═══════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════















// ═══════════════════════════════════════════
// STORAGE
// ═══════════════════════════════════════════





































// ═══════════════════════════════════════════
// EXPORT / IMPORT
// ═══════════════════════════════════════════

const ImportExport = (() => {
  /** Pending import data while the import modal is open. */
  const V1 = {
    encode: (trip) => {
      return btoa(JSON.stringify(trip));
    },
    decode: (param) => {
      // Legacy format: plain base64-encoded full JSON.
      const fixed  = param.replace(/ /g, '+');
      const binary = atob(fixed);
      const bytes  = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    },
  };

  const V2 = {
  /**
   * Build a compact JSON string for a trip (v2 format).
   * Waypoints are encoded as arrays [lat, lng, name, desc] to minimise size.
   * Coordinates are rounded to 5 decimal places (~1 m precision).
   */
    encode: (trip) => {
      return JSON.stringify({
        n: trip.name,
        w: trip.waypoints.map(wp => [
          parseFloat(wp.lat.toFixed(5)),
          parseFloat(wp.lng.toFixed(5)),
          wp.name || '',
          wp.desc || '',
        ]),
      });
    },
    /**
     * Decode a compact (v2) trip object { n, w } into the standard { name, waypoints } shape.
     */
    decode: (param)=>{
      const b64    = param.slice(3).replace(/-/g, '+').replace(/_/g, '/');
      const binary = atob(b64);
      const bytes  = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const compact = JSON.parse(new TextDecoder().decode(bytes));
      
      if (!compact || typeof compact.n !== 'string' || !Array.isArray(compact.w)) return null;
      return {
        name: compact.n,
        waypoints: compact.w.map(item => {
          if (!Array.isArray(item) || item.length < 2) return null;
          return {
            lat:  typeof item[0] === 'number' ? item[0] : 0,
            lng:  typeof item[1] === 'number' ? item[1] : 0,
            name: typeof item[2] === 'string' ? item[2] : '',
            desc: typeof item[3] === 'string' ? item[3] : '',
          };
        }).filter(Boolean),
      };
    }
  };

  const V3 = (() => {
    /** NEW APPROACH: v3 */

    const basechars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const base = basechars.length;
    const scale = 100000;

    // Helper: Int to 5-char Base64
    const smallIntToBase = (val) => {
        let s = "";
        for (let i = 0; i < 5; i++) {
            s = basechars[val % base] + s;
            val = Math.floor(val / base);
        }
        return s;
    };

    // Helper: 5-char Base64 to Int
    const BaseToSmallInt = (s) => {
        let val = 0;
        for (let i = 0; i < 5; i++) {
            val = (val * base) + basechars.indexOf(s[i]);
        }
        return val;
    };

    const safeText = (str) => {
      // Encode non-alphanumeric/common symbols using variable-length hex
      // Characters 0-255: !HH (2 hex digits)
      // Characters 256+: !xHHHH (4 hex digits with 'x' prefix)
      return str.replace(/[^a-zA-Z0-9 _-]/g, c => {
        const code = c.charCodeAt(0);
        if (code <= 255) {
          return "!" + code.toString(16).padStart(2, '0');
        } else {
          return "!x" + code.toString(16).padStart(4, '0');
        }
      });
    }

    const unsafeText = (str) => {
      return str.replace(/!x([0-9a-f]{4})|!([0-9a-f]{2})/gi, (_, hex4, hex2) => {
        return String.fromCharCode(parseInt(hex4 || hex2, 16));
      });
    }
    
    /** @param {Waypoint} waypoint */
    function packV3Waypoint(waypoint) {
      const latEnc = smallIntToBase(Math.round(((waypoint.lat + 90)) * scale));
      const lngEnc = smallIntToBase(Math.round(((waypoint.lng + 180)) * scale));
      
      // Encode name length as a single Base64 char (Max name length 63)
      // encode in base64, unicode-safe
      const safeName = safeText(waypoint.name);
      const safeDesc = safeText(waypoint.desc);
      
      return `${latEnc}${lngEnc}${safeName}${safeDesc?'.' + safeDesc : ''}`;
    }

    /** @returns {Waypoint|null} */
    function unpackV3Waypoint(str) {
      // str is in format: "latEnc(5 chars)lngEnc(5 chars)name.desc"
      if (!str || str.length < 10) return null; // invalid format
      try {
        let lat = (BaseToSmallInt(str.substring(0, 5)) / scale)-90;
        let lng = (BaseToSmallInt(str.substring(5, 10)) / scale)-180;
        
        // Validate coordinates are in valid range
        if (!isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          return null;
        }
        const nameDescPart = str.substring(10);
        let dotIdx = nameDescPart.indexOf('.');
        if (dotIdx === -1) dotIdx = nameDescPart.length; // split on first dot, if any
        const name = unsafeText(nameDescPart.substring(0, dotIdx));
        const desc = unsafeText(nameDescPart.substring(dotIdx + 1));
        
        return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)), name, desc };
      } catch (e) {
        return null;
      }
    }

    function encodeTripV3(trip) {
      const points = trip.waypoints.map(packV3Waypoint).join(';');
      return `v3;${safeText(trip.name)};${points}`;
    }

    /** @returns {Trip|null} */
    function decodeTripV3(encoded) {
      const parts = encoded.split(';');
      if (parts.length < 3 || parts[0] !== 'v3') return null;
      const name = unsafeText(parts[1]);
      const waypoints = parts.slice(2).map(unpackV3Waypoint).filter(Boolean); // filter out null (invalid) waypoints
      if (waypoints.length === 0) return null; // no valid waypoints
      return { name, waypoints };
    }

    return {
      encode: encodeTripV3,
      decode: decodeTripV3,
    };
  })();


  /**
   * Encode a trip as a URL-safe base64url string (v2 compact format).
   * Produces roughly half the bytes of the old verbose JSON base64 encoding.
   */
  function makeURLsafe(base64EncodedTrip) {
    // got base64, now make it URL-safe by replacing + with -, / with _, and removing padding = chars
    return base64EncodedTrip.replace(/\+/g, '-').replace(/\//g, '_').replace(/ /g,"+").replace(/=+$/, '');
  }

  /**
   * Decode a trip from a URL parameter.
   * Supports the current compact base64url (v2) format and the legacy base64-JSON format.
   * @returns {Trip|null}
   */
  function decodeTripFromParam(param) {
    try {
      if (param.startsWith('v3;')) {
        // New v3 format: plain-text semicolon-delimited fields with compact waypoint encoding.
        return V3.decode(param);
      }
      if (param.startsWith('v2_')) {
        // Compact format: base64url-encoded compact JSON
        return V2.decode(param);
      }
      // Legacy format: plain base64-encoded full JSON.
      // URLSearchParams decodes '+' as space, so restore before calling atob().
      return V1.decode(param)
    } catch (e) {
      return null;
    }
  }


  /**
   * Decode a trip from pasted plain text.
   * Accepts the compact v2 JSON format, the legacy full-JSON format, or a
   * full share URL (so users can paste either the text or the URL into the box).
   * @returns {Trip|null}
   */
  function decodeTripFromText(text) {
    const trimmed = text.trim();
    // If the text looks like a URL, extract the trip param and decode it.
    if (trimmed.includes('?trip=') || trimmed.includes('&trip=')) {
      try {
        const url     = new URL(trimmed);
        const encoded = url.searchParams.get('trip');
        if (encoded) return decodeTripFromParam(encoded);
      } catch (e) { /* fall through */ }
    }
    // Otherwise try parsing as JSON (compact v2 or legacy).
    try {
      let trip = V3.decode(trimmed);
      if (trip) return trip;
      // Try to parse as JSON object (compact format from encodeTripCompact)
      const obj = JSON.parse(trimmed);
      trip = decodeCompactTrip(obj);
      if (trip) return trip;
      trip = V2.decode(trimmed);
      if (trip) return trip;
    } catch (e) {
      return null;
    }
  }

  /**
   * Build a shareable URL for the given trip.
   */
  function buildExportUrl(base64EncodedTrip) {
    return window.location.origin + window.location.pathname + '?trip=' + makeURLsafe(base64EncodedTrip);
  }

  /**
   * Return a trip name that does not conflict with any existing trip name.
   * If baseName already exists, appends -1, -2, … until unique.
   */
  function uniqueTripName(baseName) {
    const names = new Set(Trips.trips.map(t => t.name));
    if (!names.has(baseName)) return baseName;
    let i = 1;
    while (names.has(baseName + '-' + i)) i += 1;
    return baseName + '-' + i;
  }

  /**
   * Validate and extract only the expected fields from an imported waypoint object.
   * A fresh ID is always generated for each waypoint to prevent ID collisions.
   * @param {object} w — raw deserialized object
   * @returns {Waypoint}
   */
  function sanitizeWaypoint(w) {
    return {
      id:   Format.uid(),
      lat:  typeof w.lat  === 'number' ? w.lat  : 0,
      lng:  typeof w.lng  === 'number' ? w.lng  : 0,
      name: typeof w.name === 'string' ? w.name : '',
      desc: typeof w.desc === 'string' ? w.desc : '',
    };
  }

  /** Perform the actual import once the user has confirmed their choice. */
  function doImport(data, existingId) {
    // Strip the query string from the address bar now that the user has confirmed.
    window.history.replaceState({}, '', window.location.pathname);

    if (existingId) {
      // Overwrite: replace waypoints (and name) of the existing trip, keep its id.
      const existing = Trips.trips.find(t => t.id === existingId);
      if (existing) {
        existing.name = data.name;
        existing.waypoints = data.waypoints.map(sanitizeWaypoint);
        Storage.saveTrip(existing);
        Editor.renderTripList();
        $('#import-modal').addClass('hidden');
        if ($('#trip-selector').val() === existingId) Trips.activateSelectedTrip();
        return;
      }
    }

    // New trip
    const trip = {
      id:        Format.uid(),
      name:      data.name,
      waypoints: data.waypoints.map(sanitizeWaypoint),
    };
    Trips.trips.push(trip);
    Storage.saveTrip(trip);
    Editor.renderTripList();
    $('#import-modal').addClass('hidden');
  }

  /**
   * Decode a compact JSON object (from V2.encode) into standard trip format.
   * @param {object} compact - { n: string, w: Array }
   * @returns {Trip|null}
   */
  function decodeCompactTrip(compact) {
    if (!compact || typeof compact.n !== 'string' || !Array.isArray(compact.w)) return null;
    return {
      name: compact.n,
      waypoints: compact.w.map(item => {
        if (!Array.isArray(item) || item.length < 2) return null;
        return {
          lat:  typeof item[0] === 'number' ? item[0] : 0,
          lng:  typeof item[1] === 'number' ? item[1] : 0,
          name: typeof item[2] === 'string' ? item[2] : '',
          desc: typeof item[3] === 'string' ? item[3] : '',
        };
      }).filter(Boolean),
    };
  }

  /**
   * Encode a trip to URL-safe v2_ format (base64url-encoded compact JSON).
   * @param {Trip} trip
   * @returns {string} - v2_ prefixed base64url string
   */
  function encodeTripForUrl(trip) {
    const json = V2.encode(trip);
    // Convert JSON to base64
    const bytes = new TextEncoder().encode(json);
    const binary = String.fromCharCode(...bytes);
    const b64 = btoa(binary);
    // Make URL-safe and add v2_ prefix
    const urlSafe = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return 'v2_' + urlSafe;
  }

  return {
    encodeTrip: V3.encode,
    encodeTripCompact: V2.encode,
    decodeCompactTrip,
    encodeTripForUrl,
    decodeTripFromParam,
    decodeTripFromText,
    encodeURL: (trip) => buildExportUrl(V3.encode(trip)),
    uniqueTripName,
    sanitizeWaypoint,
    importTripFromUrl: (...args) => ImportFlow.importTripFromUrl(...args),
    doImport,
  };
})();

// ═══════════════════════════════════════════
// PATH OPERATIONS
// ═══════════════════════════════════════════



// ═══════════════════════════════════════════
// APPLICATION STATE
// ═══════════════════════════════════════════


 // 'edit' | 'drive'
    // ID of trip currently open in edit mode






 // track widths from the left edge of the unzoomed diagram
 // true while the user holds down on the vertical metro scroll box



// ── Layout / geometry constants ────────────────────────────






// ═══════════════════════════════════════════
// MAP SETUP
// ═══════════════════════════════════════════





// Edit-mode layers



// Drive-mode layers





// ═══════════════════════════════════════════
// GEOMETRY — nearest point on path
// ═══════════════════════════════════════════





// ═══════════════════════════════════════════
// EDIT MODE — map rendering
// ═══════════════════════════════════════════















// ═══════════════════════════════════════════
// EDIT MODE — sidebar
// ═══════════════════════════════════════════













// ═══════════════════════════════════════════
// WAYPOINT MODAL
// ═══════════════════════════════════════════











// ═══════════════════════════════════════════
// DRIVE MODE — map
// ═══════════════════════════════════════════





// ═══════════════════════════════════════════
// DRIVE MODE — logic
// ═══════════════════════════════════════════




























// ═══════════════════════════════════════════
// METRO LINE
// ═══════════════════════════════════════════

/**
 * Build and return the horizontal metro-line SVG element for the given trip
 * and (optional) position info.  Pure DOM function – no jQuery dependency.
 *
 * @param {Trip}          trip
 * @param {PathPositionInfo|null} info     — null if no GPS fix yet
 * @param {SegData}       segData
 * @returns {SVGElement}
 */















// ═══════════════════════════════════════════
// METRO SPACING TOGGLE
// ═══════════════════════════════════════════



// ═══════════════════════════════════════════
// METRO VERTICAL
// ═══════════════════════════════════════════












// Format
const Format = (() => {
  /** Format metres → human-readable string. */
  function fmtDist(m) {
    if (m < 1000) return Math.round(m) + '\u202fm';
    return (m / 1000).toFixed(1) + '\u202fkm';
  }

  /** Format seconds → human-readable duration string (e.g. "2 min", "1 h 15 min"). */
  function fmtEta(seconds) {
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
    } catch (error) {
      $('#app-version').text('version unavailable');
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

// Storage
const Storage = (() => {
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

  function apiCall(action, payload) {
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

  async function importLocalTrips() {
    try {
      let localTrips = readLocalTrips();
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
    get saveTimers() { return saveTimers; },
    get tripRequests() { return tripRequests; },
    get LOCAL_MODE_KEY() { return LOCAL_MODE_KEY; },
    get deviceOnly() { return deviceOnly; },
    set deviceOnly(value) { deviceOnly = value; },
    readLocalTrips,
    getToken,
    setToken,
    apiCall,
    loadTrips,
    loadTrip,
    reportStorageError,
    saveTrip,
    flushTripSave,
    deleteTrip,
    importLocalTrips,
  };
})();

// Trips
const Trips = (() => {
  /**
   * Create an exact copy of a trip with fresh IDs for each waypoint.
   * Returns a new { name, waypoints } object. Does NOT modify the original trip.
   *
   * @param {{ name: string, waypoints: Waypoint[] }} trip
   * @param {string} newName — name for the new trip
   * @returns {{ name: string, waypoints: Waypoint[] }}
   */
  function duplicateTrip(trip, newName) {
    return {
      name: newName,
      waypoints: trip.waypoints.map(w => ({
        id:   Format.uid(),
        lat:  w.lat,
        lng:  w.lng,
        name: w.name,
        desc: w.desc,
      })),
    };
  }

  let trips       = [];

  let mode        = 'drive';

  function populateTripSelector() {
    const $sel = $('#trip-selector');
    const prevVal = $sel.val();
    $sel.empty().append('<option value="">-- select a trip --</option>');
    trips.forEach(trip => {
      const n = Array.isArray(trip.waypoints) ? trip.waypoints.length : Number(trip.waypointCount);
      $sel.append($('<option>').val(trip.id).text(
        `${trip.name || 'Unnamed Trip'} (${n} waypoint${n !== 1 ? 's' : ''})`,
      ));
    });
    // Restore previous selection if the trip still exists.
    if (prevVal && trips.find(t => t.id === prevVal)) {
      $sel.val(prevVal);
    }
  }

  function updateDriveIdleSection() {
    const tripId = $('#trip-selector').val();
    const trip   = trips.find(t => t.id === tripId);
    const msg = !trip ? 'Select a trip above to start driving.'
      : 'This trip needs at least 2 waypoints to drive.';
    $('#drive-idle-msg').text(msg).removeClass('hidden');
  }

  let selectionVersion = 0;

  async function activateSelectedTrip() {
    const version = ++selectionVersion;
    const tripId = $('#trip-selector').val();
    if (Drive.driveState) Drive.stopDrive();
    if (mode === 'edit') Editor.closeTripEdit();
    else {
      $('#drive-idle-section').removeClass('hidden');
      updateDriveIdleSection();
    }
    MapView.syncMapPlacement();
    if (!tripId) return;
    if (mode === 'drive' && !Array.isArray(trips.find(t => t.id === tripId)?.waypoints)) {
      $('#drive-idle-msg').text('Loading trip…').removeClass('hidden');
    }
    try {
      const trip = await Storage.loadTrip(tripId);
      if (version !== selectionVersion) return;
      if (mode === 'edit') Editor.openTripEdit(tripId);
      else if (trip.waypoints.length >= 2) Drive.startDrive();
      else updateDriveIdleSection();
    } catch (e) {
      if (version === selectionVersion) {
        if (mode === 'drive') $('#drive-idle-msg').text('Could not load trip. Select it again to retry.');
        Storage.reportStorageError('Loading trip failed', e);
      }
    }
  }

  return {
    duplicateTrip,
    get trips() { return trips; },
    set trips(value) { trips = value; },
    get mode() { return mode; },
    set mode(value) { mode = value; },
    populateTripSelector,
    get selectionVersion() { return selectionVersion; },
    set selectionVersion(value) { selectionVersion = value; },
    activateSelectedTrip,
  };
})();

// Geometry
const Geometry = (() => {
  /**
   * Compute per-segment distances (metres) and cumulative distances for a
   * sequence of waypoints.  Uses turf.js for geospatial accuracy.
   *
   * @param {Waypoint[]} waypoints
   * @returns {SegData}
   */
  function computeSegmentDistances(waypoints) {
    const n        = waypoints.length;
    const segDists = [];
    const cumDist  = [0];
    for (let i = 0; i < n - 1; i++) {
      const d = turf.distance(
        [waypoints[i].lng, waypoints[i].lat],
        [waypoints[i + 1].lng, waypoints[i + 1].lat],
        { units: 'meters' },
      );
      segDists.push(d);
      cumDist.push(cumDist[i] + d);
    }
    return { segDists, cumDist, totalDist: cumDist[n - 1] || 0 };
  }

  /**
   * Given a Leaflet LatLng and an array of waypoint objects {lat, lng, …},
   * returns:
   *   nearestLatLng   – L.LatLng of the closest point on any segment
   *   distAlong       – metres along the path to that point
   *   totalDist       – total path length in metres
   *   segIdx          – index of the closest segment (segment i → i+1)
   *   segT            – parametric t ∈ [0,1] along that segment
   *   distFromPath    – perpendicular distance from position to path (m)
   *   cumDist         – array of cumulative distances to each waypoint
   *   upcomingIndices – waypoint indices whose cumDist > distAlong
   *
   * Uses turf.js for accurate geospatial calculations on great-circle paths.
   *
   * @param {L.LatLng}   posLatLng
   * @param {Waypoint[]} waypoints
   * @returns {PathPositionInfo|null}
   */
  function getPathPositionInfo(posLatLng, waypoints) {
    if (!waypoints || waypoints.length < 2) return null;

    const n = waypoints.length;

    const { segDists: segLengths, cumDist, totalDist } = computeSegmentDistances(waypoints);

    // Build a GeoJSON LineString (turf.js uses [lng, lat] order)
    const lineCoords = waypoints.map(w => [w.lng, w.lat]);
    const line = turf.lineString(lineCoords);
    const point = turf.point([posLatLng.lng, posLatLng.lat]);

    // Find the nearest point on the line using turf.js
    const nearest = turf.nearestPointOnLine(line, point);
    const distFromPath = nearest.properties.dist * 1000; // turf returns km, convert to metres

    // Determine which segment the nearest point lies on
    let bestSeg = 0;
    let bestT   = 0;
    let distAlong = 0;

    // nearest.properties.index tells us which segment
    if (nearest.properties.index !== undefined) {
      bestSeg = Math.min(nearest.properties.index || 0, n - 2);
      // Calculate t within the segment using the location property
      const nearestCoords = nearest.geometry.coordinates;
      const segStart = lineCoords[bestSeg];
      const segEnd = lineCoords[bestSeg + 1];

      // Calculate parametric t by projecting nearest onto segment
      const [sx, sy] = segStart;
      const [ex, ey] = segEnd;
      const [nx, ny] = nearestCoords;

      const dx = ex - sx;
      const dy = ey - sy;
      const lenSq = dx * dx + dy * dy;

      if (lenSq > 0) {
        bestT = ((nx - sx) * dx + (ny - sy) * dy) / lenSq;
        bestT = Math.max(0, Math.min(1, bestT));
      }

      // Calculate distance along path up to this point
      distAlong = cumDist[bestSeg] + bestT * segLengths[bestSeg];
    }

    // Waypoints whose cumulative distance is strictly ahead of our position
    const upcomingIndices = [];
    for (let i = 1; i < n; i++) {
      if (cumDist[i] > distAlong + Drive.WAYPOINT_PROXIMITY_THRESHOLD && (waypoints[i].name || i === n - 1)) upcomingIndices.push(i);
    }

    return {
      position:       posLatLng,
      nearestLatLng:  L.latLng(nearest.geometry.coordinates[1], nearest.geometry.coordinates[0]),
      distAlong,
      totalDist,
      segIdx:         bestSeg,
      segT:           bestT,
      distFromPath:   distFromPath,
      cumDist,
      segDists:       segLengths,
      upcomingIndices,
    };
  }

  return {
    computeSegmentDistances,
    getPathPositionInfo,
  };
})();

// Editor
const Editor = (() => {
  let editTripId  = null;

  /** Undo history for the current trip being edited (up to EDIT_UNDO_LIMIT snapshots). */
  let editUndoHistory = [];

  /** Redo history for the current trip being edited (up to EDIT_UNDO_LIMIT snapshots). */
  let editRedoHistory = [];

  const EDIT_UNDO_LIMIT = 10;

  function getEditTrip() {
    return Trips.trips.find(t => t.id === editTripId) || null;
  }

  /** Push a snapshot of the current trip's waypoints onto the undo stack, clearing redo. */
  function snapshotEditTrip() {
    const trip = getEditTrip();
    if (!trip) return;
    editUndoHistory.push({
      waypoints: trip.waypoints.map(w => ({ ...w })),
    });
    if (editUndoHistory.length > EDIT_UNDO_LIMIT) editUndoHistory.shift();
    editRedoHistory = [];
    updateUndoRedoButtons();
  }

  /** Restore the most recent undo snapshot for the current trip. */
  function undoEdit() {
    if (!editUndoHistory.length) return;
    const trip = getEditTrip();
    if (!trip) return;
    editRedoHistory.push({
      waypoints: trip.waypoints.map(w => ({ ...w })),
    });
    if (editRedoHistory.length > EDIT_UNDO_LIMIT) editRedoHistory.shift();
    const snapshot = editUndoHistory.pop();
    trip.waypoints = snapshot.waypoints;
    Storage.saveTrip(trip);
    renderWaypointList();
    MapView.renderEditMap(false);
    updateUndoRedoButtons();
  }

  /** Re-apply the most recently undone change. */
  function redoEdit() {
    if (!editRedoHistory.length) return;
    const trip = getEditTrip();
    if (!trip) return;
    editUndoHistory.push({
      waypoints: trip.waypoints.map(w => ({ ...w })),
    });
    if (editUndoHistory.length > EDIT_UNDO_LIMIT) editUndoHistory.shift();
    const snapshot = editRedoHistory.pop();
    trip.waypoints = snapshot.waypoints;
    Storage.saveTrip(trip);
    renderWaypointList();
    MapView.renderEditMap(false);
    updateUndoRedoButtons();
  }

  /** Enable or disable the undo/redo toolbar buttons based on history state. */
  function updateUndoRedoButtons() {
    $('#btn-undo').prop('disabled', editUndoHistory.length === 0);
    $('#btn-redo').prop('disabled', editRedoHistory.length === 0);
  }

  function renderTripList() {
    // Kept for backward compatibility (called by import handlers); delegates to populateTripSelector.
    Trips.populateTripSelector();
  }

  function renderWaypointList() {
    const trip  = getEditTrip();
    const $list = $('#waypoint-list').empty();
    if (!trip) return;
    trip.waypoints.forEach((wp, idx) => {
      const $name = wp.name
        ? $('<span class="wp-name">').text(wp.name)
        : $('<span class="wp-name">').append($('<em>').text('unnamed'));
      const $info = $('<div class="wp-info">').append($name);
      if (wp.desc) $info.append($('<span class="wp-desc">').text(wp.desc));
      $('<li class="wp-item">')
        .append(`<span class="wp-num">${idx + 1}</span>`)
        .append($info)
        .append(`<span class="wp-coords">${wp.lat.toFixed(4)}, ${wp.lng.toFixed(4)}</span>`)
        .on('click', () => { MapView.map.flyTo([wp.lat, wp.lng], 16); openWaypointModal(wp.id); })
        .appendTo($list);
    });
  }

  function openTripEdit(id) {
    editTripId = id;
    editUndoHistory = [];
    editRedoHistory = [];
    const trip = getEditTrip();
    if (!trip) {
      closeTripEdit();
      return;
    }

    $('#edit-no-trip-msg').addClass('hidden');
    $('#trip-edit-section').removeClass('hidden');
    $('#trip-name-input').val(trip.name || '');
    $('#trip-selector').val(id);
    renderWaypointList();
    MapView.renderEditMap(true); // DO rezoom when opening a trip, to frame all its waypoints nicely
    updateUndoRedoButtons();
  }

  function closeTripEdit() {
    editTripId = null;
    MapView.clearEditLayers();
    $('#trip-edit-section').addClass('hidden');
    $('#edit-no-trip-msg').removeClass('hidden');
    Trips.populateTripSelector();
  }

  function duplicateTripUI() {
    const trip = getEditTrip();
    if (!trip) return;
    const newName = ImportExport.uniqueTripName(trip.name + ' (copy)');
    const copy = Trips.duplicateTrip(trip, newName);
    const newTrip = { id: Format.uid(), name: copy.name, waypoints: copy.waypoints };
    Trips.trips.push(newTrip);
    Storage.saveTrip(newTrip);
    Trips.populateTripSelector();
    openTripEdit(newTrip.id);
  }

  function reverseTripInPlace() {
    const trip = getEditTrip();
    if (!trip) return;
    snapshotEditTrip();
    trip.waypoints.reverse();
    Storage.saveTrip(trip);
    renderWaypointList();
    MapView.renderEditMap(false);
  }

  let wpModalId = null;

  function openWaypointModal(wpId) {
    const trip = getEditTrip();
    if (!trip) return;
    const wp = trip.waypoints.find(w => w.id === wpId);
    if (!wp) return;

    wpModalId = wpId;
    const idx = trip.waypoints.indexOf(wp);
    $('#wp-modal-title').text(`Waypoint ${idx + 1}`);
    $('#wp-name-input').val(wp.name || '');
    $('#wp-desc-input').val(wp.desc || '');
    $('#wp-modal').removeClass('hidden');
  }

  function closeWaypointModal() {
    wpModalId = null;
    $('#wp-modal').addClass('hidden');
  }

  function saveWaypointModal() {
    const trip = getEditTrip();
    if (!trip || !wpModalId) return;
    const wp = trip.waypoints.find(w => w.id === wpModalId);
    if (!wp) return;
    snapshotEditTrip();
    wp.name = $('#wp-name-input').val().trim();
    wp.desc = $('#wp-desc-input').val().trim();
    Storage.saveTrip(trip);
    renderWaypointList();
    MapView.renderEditMap(false); // don't rezoom when editing waypoint details
    closeWaypointModal();
  }

  function deleteWaypointInModal() {
    const trip = getEditTrip();
    if (!trip || !wpModalId) return;
    snapshotEditTrip();
    trip.waypoints = trip.waypoints.filter(w => w.id !== wpModalId);
    Storage.saveTrip(trip);
    renderWaypointList();
    MapView.renderEditMap(false);
    closeWaypointModal();
  }

  return {
    get editTripId() { return editTripId; },
    set editTripId(value) { editTripId = value; },
    get editUndoHistory() { return editUndoHistory; },
    set editUndoHistory(value) { editUndoHistory = value; },
    get editRedoHistory() { return editRedoHistory; },
    set editRedoHistory(value) { editRedoHistory = value; },
    get EDIT_UNDO_LIMIT() { return EDIT_UNDO_LIMIT; },
    getEditTrip,
    snapshotEditTrip,
    undoEdit,
    redoEdit,
    updateUndoRedoButtons,
    renderTripList,
    renderWaypointList,
    openTripEdit,
    closeTripEdit,
    duplicateTripUI,
    reverseTripInPlace,
    openWaypointModal,
    closeWaypointModal,
    saveWaypointModal,
    deleteWaypointInModal,
  };
})();

// MapView
const MapView = (() => {
  const map = L.map('map').setView([51.505, -0.09], 5);

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(MapView.map);

  let editMarkers  = [];

  let editPolyline = null;

  let drivePolyline       = null;

  let driveWpMarkers      = [];

  let drivePosMarker      = null;

  let driveNearestMarker  = null;

  function clearEditLayers() {
    editMarkers.forEach(m => map.removeLayer(m));
    editMarkers = [];
    if (editPolyline) { map.removeLayer(editPolyline); editPolyline = null; }
  }

  function renderEditMap(rezoom=true) {
    clearEditLayers();
    const trip = Editor.getEditTrip();
    if (!trip) return;

    const lls = trip.waypoints.map(w => [w.lat, w.lng]);

    if (lls.length >= 2) {
      editPolyline = L.polyline(lls, {
        color: '#2563eb', weight: 4, opacity: 0.8,
      }).addTo(map);

      editPolyline.on('click', e => {
        L.DomEvent.stopPropagation(e);
        const trip = Editor.getEditTrip();
        if (!trip) return;
        const positionInfo = Geometry.getPathPositionInfo(e.latlng, trip.waypoints);
        if (!positionInfo) return;
        const wp = { id: Format.uid(), lat: positionInfo.nearestLatLng.lat, lng: positionInfo.nearestLatLng.lng, name: '', desc: '' };
        Editor.snapshotEditTrip();
        trip.waypoints.splice(positionInfo.segIdx + 1, 0, wp);
        Storage.saveTrip(trip);
        Editor.renderWaypointList();
        renderEditMap(false);
        //openWaypointModal(wp.id);
      });
    }

    trip.waypoints.forEach((wp, idx) => {
      const marker = L.marker([wp.lat, wp.lng], {
        draggable: true,
        title:     wp.name || `Waypoint ${idx + 1}`,
        icon: wp.name ? new L.Icon.Default() : L.divIcon({ html: `<div class="edit-marker"></div>` }),
      }).addTo(map);

      const tipName = $('<span>').text(wp.name || 'Waypoint ' + (idx + 1)).html();
      const tipDesc = wp.desc ? '<br>' + $('<span>').text(wp.desc).html() : '';
      marker.bindTooltip(
        `<b>${tipName}</b>${tipDesc}`,
        { permanent: false },
      );

      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        Editor.snapshotEditTrip();
        wp.lat = ll.lat;
        wp.lng = ll.lng;
        Storage.saveTrip(trip);
        renderEditMap(false); // don't rezoom when dragging a waypoint
        Editor.renderWaypointList();
      });

      marker.on('click', () => Editor.openWaypointModal(wp.id));
      editMarkers.push(marker);
    });

    // rezoom
    if (rezoom && lls.length > 0) {
      map.fitBounds(L.latLngBounds(lls).pad(0.2));
    }
  }

  function clearDriveLayers() {
    driveWpMarkers.forEach(m => map.removeLayer(m));
    driveWpMarkers = [];
    if (drivePolyline)      { map.removeLayer(drivePolyline);      drivePolyline      = null; }
    if (drivePosMarker)     { map.removeLayer(drivePosMarker);     drivePosMarker     = null; }
    if (driveNearestMarker) { map.removeLayer(driveNearestMarker); driveNearestMarker = null; }
  }

  function renderDriveMap(trip) {
    clearDriveLayers();
    const lls = trip.waypoints.map(w => [w.lat, w.lng]);

    if (lls.length >= 2) {
      drivePolyline = L.polyline(lls, {
        color: '#2563eb', weight: 5, opacity: 0.85,
      }).addTo(map);
    }

    trip.waypoints.forEach((wp, idx) => {
      if (!wp.name) return; // skip unnamed waypoints to reduce clutter
      const m = L.circleMarker([wp.lat, wp.lng], {
        radius:      7,
        color:       '#1d4ed8',
        fillColor:   '#93c5fd',
        fillOpacity: 1,
        weight:      2,
      }).addTo(map).bindTooltip(
        `<b>${wp.name || 'WP ' + (idx + 1)}</b>${wp.desc ? '<br>' + wp.desc : ''}`,
      );
      driveWpMarkers.push(m);
    });

    if (lls.length > 0) {
      map.fitBounds(L.latLngBounds(lls).pad(0.15));
    }
  }

  const mobileMq = window.matchMedia('(max-width: 600px)');

  /** On mobile while driving, the map is the last segment of the drive panel. */
  function syncMapPlacement() {
    const el = document.getElementById('map-container');
    const inPanel = mobileMq.matches && Drive.driveState;
    const target = inPanel ? document.getElementById('drive-status-section') : document.body;
    if (el.parentNode !== target) target.appendChild(el);
    document.body.classList.toggle('map-in-panel', !!inPanel);
    el.classList.toggle('hidden', Trips.mode === 'drive' && !Drive.driveState);
    if (Trips.mode === 'edit' || Drive.driveState) map.invalidateSize();
  }

  MapView.mobileMq.addEventListener('change', MapView.syncMapPlacement);

  return {
    get map() { return map; },
    get drivePosMarker() { return drivePosMarker; },
    set drivePosMarker(value) { drivePosMarker = value; },
    get driveNearestMarker() { return driveNearestMarker; },
    set driveNearestMarker(value) { driveNearestMarker = value; },
    clearEditLayers,
    renderEditMap,
    clearDriveLayers,
    renderDriveMap,
    get mobileMq() { return mobileMq; },
    syncMapPlacement,
  };
})();

// Drive
const Drive = (() => {
  /**
   * Compute the current speed in m/s from the last 10 seconds of GPS history
   * stored in driveState.gpsHistory. Returns null if there is not enough data.
   */
  function computeSpeed() {
    if (!driveState || !driveState.gpsHistory || driveState.gpsHistory.length < 2) return null;
    const history = driveState.gpsHistory;
    const latest  = history[history.length - 1].ts;
    const cutoff  = latest - 10000; // 10 seconds before the most recent sample
    const recent  = history.filter(p => p.ts >= cutoff);
    if (recent.length < 2) return null;
    const first = recent[0];
    const last  = recent[recent.length - 1];
    const dt = (last.ts - first.ts) / 1000; // seconds
    if (dt < 0.5) return null;
    const dist = turf.distance(
      [first.lng, first.lat],
      [last.lng,  last.lat],
      { units: 'meters' },
    );
    return dist / dt; // m/s
  }

  /**
   * Compute the current route-speed in m/s from the last 10 seconds of GPS history
   * stored in driveState.gpsHistory. Uses Δ(distAlong) / Δt to measure how fast
   * the vehicle advances along the route polyline, which automatically compensates
   * for route simplification (straight-line segments are shorter than real roads).
   * Returns null if there is not enough data.
   */
  function computeRouteSpeed() {
    if (!driveState || !driveState.gpsHistory || driveState.gpsHistory.length < 2) return null;
    const history = driveState.gpsHistory;
    const latest  = history[history.length - 1].ts;
    const cutoff  = latest - 10000; // 10 seconds before the most recent sample
    const recent  = history.filter(p => p.ts >= cutoff && p.distAlong != null);
    if (recent.length < 2) return null;
    const first = recent[0];
    const last  = recent[recent.length - 1];
    const dt = (last.ts - first.ts) / 1000; // seconds
    if (dt < 0.5) return null;
    const delta = last.distAlong - first.distAlong;
    if (delta <= 0) return null; // not advancing along the route
    return delta / dt; // m/s along the route polyline
  }

  /**
   * Update the GPS indicator dot colour and the coords hover text.
   * @param {'pending'|'error'|'low'|'high'|'test'} state
   * @param {string} text – shown on hover
   */
  function setGpsStatus(state, text) {
    $('#gps-dot')
      .removeClass('gps-dot--pending gps-dot--error gps-dot--low gps-dot--high gps-dot--test')
      .addClass('gps-dot--' + state);
    $('#gps-coords').text(text || '');
  }

  /** @type {DriveState|null} */
  let driveState  = null;

  let driveFullscreen = false;

  let driveNativeFullscreen = false;

  /** Tolerance in metres: a waypoint is considered "passed" when distAlong is within this of its cumDist. */
  const WAYPOINT_PROXIMITY_THRESHOLD = 1;

  /** Minimum route-speed (m/s) before ETAs are displayed (~1.8 km/h – avoids noisy ETAs when stationary). */
  const MIN_SPEED_FOR_ETA_MPS = 0.5;

  function startDrive() {
    const tripId = $('#trip-selector').val();
    if (!tripId) return;
    const trip = Trips.trips.find(t => t.id === tripId);
    if (!trip || !Array.isArray(trip.waypoints) || trip.waypoints.length < 2) return;

    Metro.metroZoom = 1;
    Metro.metroPan = 0;
    driveState = { tripId, watchId: null, posLatLng: null, lastPositionInfo: null, testMode: false, gpsHistory: [],
                    segData: Geometry.computeSegmentDistances(trip.waypoints) };

    $('#drive-idle-section').addClass('hidden');
    $('#drive-status-section').removeClass('hidden');
    $('#drive-trip-name').text(trip.name || 'Unnamed Trip');
    $('#btn-test-mode').removeClass('active').attr('title', 'Test mode: off');
    setGpsStatus('pending', 'Acquiring GPS…');
    $('#progress-card').addClass('hidden');
    $('#stat-progress, #stat-remaining, #stat-total, #stat-speed').text('—');
    $('#progress-bar').css('width', '0%');
    $('#upcoming-waypoints').addClass('hidden');
    $('#metro-section').addClass('hidden');
    $('#metro-v-section').addClass('hidden');

    MapView.syncMapPlacement();
    MapView.renderDriveMap(trip);

    // Draw the metro line straight away (without position info)
    Metro.renderMetroLine(trip, null, driveState.segData);
    $('#metro-section').removeClass('hidden');

    // Draw the vertical metro overview straight away (without position info)
    Metro.renderMetroVertical(trip, null, driveState.segData);

    if (!navigator.geolocation) {
      setGpsStatus('error', 'GPS not supported');
      return;
    }

    driveState.watchId = navigator.geolocation.watchPosition(
      pos  => onGpsUpdate(pos),
      err  => { setGpsStatus('error', 'GPS error'); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  }

  function exitDriveFullscreen() {
    driveFullscreen = false;
    $('body').removeClass('drive-fullscreen');
    $('#btn-drive-fullscreen').attr({
      title: 'Enter fullscreen', 'aria-label': 'Enter fullscreen', 'aria-pressed': 'false',
    });
    requestAnimationFrame(Metro.refreshMetroLine);
    if (driveNativeFullscreen && document.fullscreenElement === document.documentElement) {
      document.exitFullscreen().catch(err => console.warn('Could not exit fullscreen:', err));
    }
  }

  async function enterDriveFullscreen() {
    driveFullscreen = true;
    $('body').addClass('drive-fullscreen');
    $('#btn-drive-fullscreen').attr({
      title: 'Exit fullscreen', 'aria-label': 'Exit fullscreen', 'aria-pressed': 'true',
    });
    requestAnimationFrame(Metro.refreshMetroLine);
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen();
        driveNativeFullscreen = true;
        if (!driveFullscreen) exitDriveFullscreen();
      } catch (err) {
        console.warn('Native fullscreen unavailable; using the browser viewport:', err);
      }
    }
  }

  function stopDrive() {
    if (driveFullscreen) exitDriveFullscreen();
    if (driveState && driveState.watchId !== null) {
      navigator.geolocation.clearWatch(driveState.watchId);
    }

    driveState = null;
    MapView.syncMapPlacement();
    MapView.clearDriveLayers();

    $('#btn-test-mode').removeClass('active').attr('title', 'Test mode: off');
    $('#drive-status-section').addClass('hidden');
    $('#metro-section').addClass('hidden');
    $('#metro-line-container').empty();
    $('#metro-v-section').addClass('hidden');
    $('#metro-v-inner').empty();
    Metro.metroVScrollPaused = false;
  }

  /**
   * Render the upcoming-waypoints list panel.
   * @param {Trip} trip
   * @param {PathPositionInfo} positionInfo
   * @param {number|null} routeSpeedMs
   */
  function renderUpcomingWaypoints(trip, positionInfo, routeSpeedMs) {
    const upcoming = positionInfo.upcomingIndices.slice(0, 3).map(i => ({
      i,
      wp:   trip.waypoints[i],
      dist: positionInfo.cumDist[i] - positionInfo.distAlong,
    }));

    if (upcoming.length > 0) {
      const $list = $('#upcoming-list').empty();
      upcoming.forEach(({ i, wp, dist }) => {
        const displayName = wp.name || 'Destination';
        const $li = $('<li class="upcoming-item">');
        const $labelGroup = $('<div class="up-label-group">')
          .append($('<span class="up-name">').text(displayName));
        if (wp.desc) $labelGroup.append($('<span class="up-desc">').text(wp.desc));
        $li.append($labelGroup);
        const $statGroup = $('<div class="up-stat-group">')
          .append($('<span class="up-dist">').text('in ' + Format.fmtDist(dist)));
        if (routeSpeedMs !== null && routeSpeedMs > 0.5) {
          const etaStr = Format.fmtEta(dist / routeSpeedMs);
          if (etaStr) $statGroup.append($('<span class="up-eta">').text('ETA: ' + etaStr));
        }
        $li.append($statGroup);
        $list.append($li);
      });
      $('#upcoming-waypoints').removeClass('hidden');
    } else {
      $('#upcoming-waypoints').addClass('hidden');
    }
  }

  function onGpsUpdate(geoPos, fromTest = false) {
    if (!driveState) return;
    // When test mode is active, ignore real GPS updates so the test position sticks
    if (driveState.testMode && !fromTest) return;
    const trip = Trips.trips.find(t => t.id === driveState.tripId);
    if (!trip) return;

    const posLL = L.latLng(geoPos.coords.latitude, geoPos.coords.longitude);
    driveState.posLatLng = posLL;

    // ── Update GPS history for speed calculation (keep last 15 s)
    const now = Date.now();
    driveState.gpsHistory.push({ ts: now, lat: posLL.lat, lng: posLL.lng });
    driveState.gpsHistory = driveState.gpsHistory.filter(p => now - p.ts <= 15000);
    // distAlong will be added to the latest entry after nearestOnPath() is called below

    // ── GPS indicator
    const acc = geoPos.coords.accuracy;
    if (fromTest) {
      setGpsStatus('test', `${posLL.lat.toFixed(5)}, ${posLL.lng.toFixed(5)}`);
    } else {
      const gpsState = acc <= 25 ? 'high' : 'low';
      setGpsStatus(gpsState, `${posLL.lat.toFixed(5)}, ${posLL.lng.toFixed(5)}  ±${Math.round(acc)}\u202fm`);
    }

    // ── Position marker on map
    if (!MapView.drivePosMarker) {
      const icon = L.divIcon({
        className: '', html: '<div class="pos-marker"></div>',
        iconSize: [20, 20], iconAnchor: [10, 10],
      });
      MapView.drivePosMarker = L.marker(posLL, { icon, zIndexOffset: 1000 }).addTo(MapView.map);
    } else {
      MapView.drivePosMarker.setLatLng(posLL);
    }

    // ── Geometry
    const positionInfo = Geometry.getPathPositionInfo(posLL, trip.waypoints);
    if (!positionInfo) return;
    driveState.lastPositionInfo = positionInfo;

    // Record distAlong in the latest history entry so computeRouteSpeed() can use it
    driveState.gpsHistory[driveState.gpsHistory.length - 1].distAlong = positionInfo.distAlong;

    // Nearest-point marker
    if (!MapView.driveNearestMarker) {
      MapView.driveNearestMarker = L.circleMarker(positionInfo.nearestLatLng, {
        radius: 5, color: '#f59e0b', fillColor: '#fbbf24', fillOpacity: 1, weight: 2,
      }).addTo(MapView.map);
    } else {
      MapView.driveNearestMarker.setLatLng(positionInfo.nearestLatLng);
    }

    // ── Speed
    const speedMs       = computeSpeed();       // true GPS speed in m/s (for display)
    const routeSpeedMs  = computeRouteSpeed();  // speed along the route polyline in m/s (for ETA)
    const speedKmh = speedMs !== null ? speedMs * 3.6 : null;

    // ── Progress stats
    const pct       = positionInfo.totalDist > 0 ? (positionInfo.distAlong / positionInfo.totalDist) * 100 : 0;
    const remaining = positionInfo.totalDist - positionInfo.distAlong;

    $('#progress-card').removeClass('hidden');
    $('#stat-progress').text(Format.fmtDist(positionInfo.distAlong));
    $('#stat-remaining').text(Format.fmtDist(remaining));
    $('#stat-total').text(Format.fmtDist(positionInfo.totalDist));
    $('#stat-speed').text(speedKmh !== null ? `${Math.round(speedKmh)}\u202fkm/h` : '—');
    $('#progress-bar').css('width', pct.toFixed(1) + '%');

    // ── Upcoming waypoints (up to 3)
    renderUpcomingWaypoints(trip, positionInfo, routeSpeedMs);

    // ── Metro line
    Metro.renderMetroLine(trip, positionInfo, driveState.segData);

    // ── Metro vertical
    Metro.renderMetroVertical(trip, positionInfo, driveState.segData);
  }

  /**
   * Simulates a GPS position update from a map click in test mode.
   * Constructs a synthetic position object and forwards it to onGpsUpdate.
   */
  function onTestPositionClick(latlng) {
    if (!driveState || !driveState.testMode) return;
    onGpsUpdate({
      coords: {
        latitude: latlng.lat, longitude: latlng.lng, accuracy: 0,
        altitude: null, altitudeAccuracy: null, heading: null, speed: null,
      },
    }, true);
  }

  return {
    computeRouteSpeed,
    setGpsStatus,
    get driveState() { return driveState; },
    set driveState(value) { driveState = value; },
    get driveFullscreen() { return driveFullscreen; },
    set driveFullscreen(value) { driveFullscreen = value; },
    get driveNativeFullscreen() { return driveNativeFullscreen; },
    set driveNativeFullscreen(value) { driveNativeFullscreen = value; },
    get WAYPOINT_PROXIMITY_THRESHOLD() { return WAYPOINT_PROXIMITY_THRESHOLD; },
    get MIN_SPEED_FOR_ETA_MPS() { return MIN_SPEED_FOR_ETA_MPS; },
    startDrive,
    exitDriveFullscreen,
    enterDriveFullscreen,
    stopDrive,
    onTestPositionClick,
  };
})();

// Metro
const Metro = (() => {
  /** @type {'proportional'|'even'|'smart'} */
  let metroMode = 'proportional';

  let metroZoom = 1;

  let metroPan = 0;

  let metroVScrollPaused = false;

  /** Minimum horizontal pixel span between two waypoints before a distance label is drawn. */
  const MIN_LABEL_WIDTH_PX = 24;

  /** Metres within which the vertical metro shows "● here" instead of a distance for a waypoint. */
  const WAYPOINT_HERE_THRESHOLD = 50;

  /** Pixels from the top of the vertical metro scroll box to keep the position marker below when auto-scrolling. */
  const METRO_V_SCROLL_OFFSET_PX = 32;

  /**
   * Collapse unnamed intermediate waypoints and compute all visual layout data
   * needed by the metro builders for the given spacing mode.
   *
   * Only named waypoints and the two endpoints are "visible"; segments between
   * adjacent visible waypoints are merged so unnamed stops are truly invisible.
   *
   * Returns null when fewer than 2 visible waypoints are found (degenerate trip).
   *
   * @param {'proportional'|'even'|'smart'} mode
   * @param {Waypoint[]} wps
   * @param {number[]}   segDists — per-segment distances from SegData
   * @returns {{ visIdx: number[], visWps: Waypoint[], numVisible: number,
   *             collSegDists: number[], collCumDist: number[],
   *             fractions: number[] } | null}
   */
  function computeMetroLayout(mode, wps, segDists, info = null) {
    const n      = wps.length;
    const visIdx = wps.reduce((acc, wp, i) => {
      if (wp.name || i === 0 || i === n - 1) acc.push(i);
      return acc;
    }, []);
    const visWps = visIdx.map(i => wps[i]);
    const numVisible     = visWps.length;
    if (numVisible < 2) return null;

    // Collapsed segment distances: sum original segments between adjacent visible wps
    const collSegDists = [];
    for (let vi = 0; vi < numVisible - 1; vi++) {
      let dist = 0;
      for (let oi = visIdx[vi]; oi < visIdx[vi + 1]; oi++) dist += segDists[oi];
      collSegDists.push(dist);
    }
    const collTotalDist = collSegDists.reduce((s, d) => s + d, 0);

    // Cumulative normalised distances [0 … 1] — proportional baseline
    const collCumDistNorm = [0];
    for (let vi = 0; vi < numVisible - 1; vi++) {
      collCumDistNorm.push(collCumDistNorm[vi] + (collTotalDist > 0 ? collSegDists[vi] / collTotalDist : 1 / (numVisible - 1)));
    }

    // Cumulative distances (metres) to each visible waypoint
    const collCumDist = collCumDistNorm.map(f => f * collTotalDist);

    // Visual fractions for the selected spacing mode
    let fractions;
    if (mode === 'proportional') {
      fractions = collCumDistNorm;
    } else if (mode === 'even') {
      fractions = collCumDistNorm.map((_, vi) => vi / (numVisible - 1));
    } else if (mode === 'smart') {
      // 'smart': power-scale so max/min visual ratio ≤ 2
      const nonZero = collSegDists.filter(d => d > 0);
      if (nonZero.length === 0) {
        fractions = collCumDistNorm.map((_, vi) => vi / (numVisible - 1));
      } else {
        const dMin  = Math.min(...nonZero);
        const dMax  = Math.max(...collSegDists);
        const ratio = dMax / dMin;
        let scaled;
        if (ratio <= 2) {
          scaled = collSegDists.slice();
        } else {
          const alpha = Math.log(2) / Math.log(ratio);
          scaled = collSegDists.map(d => d > 0 ? Math.pow(d, alpha) : 0);
        }
        const total = scaled.reduce((s, d) => s + d, 0);
        const fracs = [0];
        for (let i = 0; i < scaled.length; i++) {
          fracs.push(fracs[i] + scaled[i] / total);
        }
        fractions = fracs;
      }
    } else {
      throw new Error(`Invalid metro mode: ${mode}`);
    }

    function computeProgressFrac(posInfo) {
      if (!posInfo) return null;
      if (mode === 'proportional') {
        return posInfo.totalDist > 0 ? posInfo.distAlong / posInfo.totalDist : 0;
      }
      let vi = 0;
      while (vi < numVisible - 2 && collCumDist[vi + 1] <= posInfo.distAlong) vi++;
      const segLen = collCumDist[vi + 1] - collCumDist[vi];
      const t = segLen > 0 ? Math.min(1, (posInfo.distAlong - collCumDist[vi]) / segLen) : 0;
      return fractions[vi] + (fractions[vi + 1] - fractions[vi]) * t;
    }

    const progressFrac = computeProgressFrac(info);

    return { visIdx, visWps, numVisible, collSegDists, collCumDist, fractions, progressFrac };
  }

  function metroLabel(name) {
    return name.length > 12 ? name.slice(0, 11) + '…' : name;
  }

  function buildMetroLineSvg(layout, positionInfo, { svgWidth = 280, endLabelWidth = 80, zoom = 1, pan = 0 } = {}) {
    const { visIdx, visWps, numVisible: nv, collSegDists, collCumDist, fractions, progressFrac } = layout;

    // ── Layout constants ───────────────────────────────────────
    const SVG_W   = svgWidth;
    const PAD_H   = 14;
    const PAD_R   = Math.max(PAD_H, Math.ceil((endLabelWidth + 12) / Math.SQRT2 + 2));
    const TRACK_W = SVG_W - PAD_H - PAD_R;
    const TRACK_Y = 80;
    const DOT_R   = 7 * (1 + (zoom - 1) / 8);
    const SVG_H   = 106;  // total SVG height
    const DIST_LABEL_Y = TRACK_Y + 7 + 13; // y for inter-segment distance labels
    const zoomX = x => PAD_H + (x - PAD_H) * zoom - pan * TRACK_W;

    // Has a visible waypoint been passed?
    function isPassed(vi) {
      return positionInfo !== null && collCumDist[vi] <= positionInfo.distAlong + Drive.WAYPOINT_PROXIMITY_THRESHOLD;
    }

    // ── Build SVG ─────────────────────────────────────────────
    const NS   = 'http://www.w3.org/2000/svg';

    function el(tag, attrs, text) {
      const e = document.createElementNS(NS, tag);
      Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
      if (text !== undefined) e.textContent = text;
      return e;
    }

    const svg = el('svg', {
      width: '100%', viewBox: `0 0 ${SVG_W} ${SVG_H}`,
      'data-track-start': PAD_H, 'data-track-width': TRACK_W,
      style: 'display:block; overflow:visible',
    });

    // ── Background track ──
    svg.appendChild(el('line', {
      x1: zoomX(PAD_H), y1: TRACK_Y, x2: zoomX(PAD_H + TRACK_W), y2: TRACK_Y,
      stroke: '#cbd5e1', 'stroke-width': 5, 'stroke-linecap': 'round',
    }));

    // ── Completed portion ──
    if (progressFrac !== null) {
      svg.appendChild(el('line', {
        x1: zoomX(PAD_H), y1: TRACK_Y,
        x2: zoomX(PAD_H + TRACK_W * progressFrac), y2: TRACK_Y,
        stroke: '#2563eb', 'stroke-width': 5, 'stroke-linecap': 'round',
      }));
    }

    // ── Inter-segment distance labels ──
    // Shows the combined distance of each collapsed segment.
    for (let vi = 0; vi < nv - 1; vi++) {
      const x1 = zoomX(PAD_H + TRACK_W * fractions[vi]);
      const x2 = zoomX(PAD_H + TRACK_W * fractions[vi + 1]);
      const mx = (x1 + x2) / 2;
      // Only draw if there's reasonable horizontal room
      if (x2 - x1 > MIN_LABEL_WIDTH_PX) {
        svg.appendChild(el('text', {
          x: mx, y: DIST_LABEL_Y + 2,
          'text-anchor': 'middle', 'font-size': 8,
          fill: '#94a3b8', 'font-family': 'system-ui,sans-serif',
        }, Format.fmtDist(collSegDists[vi])));
      }
    }

    // ── Waypoint dots + labels (only visible / named waypoints) ──
    fractions.forEach((frac, vi) => {
      const cx     = zoomX(PAD_H + TRACK_W * frac);
      const passed = isPassed(vi);

      // Dot
      svg.appendChild(el('circle', {
        cx, cy: TRACK_Y, r: DOT_R,
        fill:         passed ? '#93c5fd' : '#fff',
        stroke:       passed ? '#2563eb' : '#94a3b8',
        'stroke-width': 2.5,
      }));

      // The bottom-left corner of each label touches the top of its dot.
      if (visWps[vi].name) {
        const labelY = TRACK_Y - DOT_R;
        const label  = metroLabel(visWps[vi].name);

        svg.appendChild(el('text', {
          x: cx, y: labelY,
          transform: `rotate(-45 ${cx} ${labelY})`,
          'text-anchor': 'start', 'dominant-baseline': 'text-after-edge', 'font-size': 9.5,
          fill: passed ? '#2563eb' : '#64748b',
          'font-weight': passed ? '600' : '400',
          'font-family': 'system-ui,sans-serif',
        }, label));
      }
    });

    // ── Position indicator (filled circle + blinking ring) ──
    if (progressFrac !== null) {
      const px = zoomX(PAD_H + TRACK_W * progressFrac);

      // Ring
      svg.appendChild(el('circle', {
        cx: px, cy: TRACK_Y, r: DOT_R + 5,
        fill: 'none', stroke: '#f59e0b', 'stroke-width': 2, opacity: 0.5,
      }));

      // Filled dot
      svg.appendChild(el('circle', {
        cx: px, cy: TRACK_Y, r: DOT_R - 1,
        fill: '#f59e0b', stroke: '#fff', 'stroke-width': 2,
      }));

      // Small "you are here" label
      /*
      svg.appendChild(el('text', {
        x: px, y: TRACK_Y - DOT_R - 9,
        'text-anchor': 'middle', 'font-size': 8.5,
        fill: '#b45309', 'font-weight': '600',
        'font-family': 'system-ui,sans-serif',
      }, '▼ you'));
      */
    }

    return svg;
  }

  /**
   * Renders an SVG "metro-line" style progress strip into #metro-line-container.
   *
   * @param {Trip}          trip
   * @param {PathPositionInfo|null} info     — null if no GPS fix yet
   * @param {SegData}       segData
   */
  function renderMetroLine(trip, info, segData) {
    const $container = $('#metro-line-container');

    if (!trip || trip.waypoints.length < 2) {
      $container.empty();
      return;
    }

    const layout = computeMetroLayout(metroMode, trip.waypoints, segData.segDists, info);
    if (!layout) { $container.empty(); return; }

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context.font = '600 9.5px system-ui, sans-serif';
    const lastName = layout.visWps[layout.visWps.length - 1].name;
    const endLabelWidth = lastName ? context.measureText(metroLabel(lastName)).width : 0;
    const container = $container[0];
    const width = container.clientWidth;
    const height = container.clientHeight - 8;
    const svgWidth = Drive.driveFullscreen && width > 0 && height > 0
      ? Math.max(280, 106 * width / height)
      : 280;

    $container.empty().append(buildMetroLineSvg(layout, info, {
      svgWidth, endLabelWidth, zoom: metroZoom, pan: metroPan,
    }));
    $container.toggleClass('metro-zoomed', metroZoom > 1);
  }

  function setMetroZoom(zoom, oldAnchor, newAnchor = oldAnchor) {
    const nextZoom = Math.max(1, Math.min(5, zoom));
    metroPan = Math.max(0, Math.min(nextZoom - 1,
      (metroPan + oldAnchor) * nextZoom / metroZoom - newAnchor));
    metroZoom = nextZoom;
  }

  function panMetro(delta) {
    metroPan = Math.max(0, Math.min(metroZoom - 1, metroPan - delta));
  }

  function initMetroGestures(container) {
    const pointers = new Map();
    const anchor = clientX => {
      const svg = container.querySelector('svg');
      const rect = svg.getBoundingClientRect();
      const svgX = (clientX - rect.left) / rect.width * svg.viewBox.baseVal.width;
      return (svgX - Number(svg.getAttribute('data-track-start'))) /
        Number(svg.getAttribute('data-track-width'));
    };
    const redraw = () => {
      if (!Drive.driveState) return;
      const trip = Trips.trips.find(t => t.id === Drive.driveState.tripId);
      renderMetroLine(trip, Drive.driveState.lastPositionInfo, Drive.driveState.segData);
    };
    container.addEventListener('wheel', event => {
      if (!Drive.driveState || !container.querySelector('svg')) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? container.clientHeight : 1);
      setMetroZoom(metroZoom * Math.exp(-delta * 0.002), anchor(event.clientX));
      redraw();
    }, { passive: false });
    container.addEventListener('pointerdown', event => {
      if (!Drive.driveState || !container.querySelector('svg') || (event.pointerType === 'mouse' && event.button !== 0)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      container.setPointerCapture(event.pointerId);
    });
    container.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      const before = [...pointers.values()];
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const after = [...pointers.values()];
      if (before.length === 1) {
        panMetro(anchor(after[0].x) - anchor(before[0].x));
      } else if (before.length === 2) {
        const distance = points => Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
        const previousDistance = distance(before);
        if (previousDistance > 0) {
          setMetroZoom(metroZoom * distance(after) / previousDistance,
            anchor((before[0].x + before[1].x) / 2),
            anchor((after[0].x + after[1].x) / 2));
        }
      }
      redraw();
    });
    const endPointer = event => pointers.delete(event.pointerId);
    container.addEventListener('pointerup', endPointer);
    container.addEventListener('pointercancel', endPointer);
    container.addEventListener('lostpointercapture', endPointer);
  }

  function refreshMetroLine() {
    if (!Drive.driveState) return;
    const trip = Trips.trips.find(t => t.id === Drive.driveState.tripId);
    renderMetroLine(trip, Drive.driveState.lastPositionInfo, Drive.driveState.segData);
    renderMetroVertical(trip, Drive.driveState.lastPositionInfo, Drive.driveState.segData);
  }

  /**
   * Build and return the vertical metro SVG element (track, waypoint dots,
   * position marker) for the given pre-computed layout and (optional) position info.
   * Pure DOM function – no jQuery dependency.
   *
   * @param {object}                layout       — result of computeMetroLayout
   * @param {PathPositionInfo|null} positionInfo — null if no GPS fix yet
   * @returns {{ svg: SVGElement, dotY: number[], SVG_H: number, posY: number|null,
   *             collCumDist: number[], visIdx: number[], visWps: Waypoint[] }}
   */
  function buildMetroVerticalSvg(layout, positionInfo) {
    const { visIdx, visWps, numVisible: nv, collCumDist, fractions, progressFrac } = layout;


    // ── Layout constants ───────────────────────────────────────
    // SVG_W must match the CSS .mv-info-div { left: 36px } value.
    const SVG_W   = 36;   // width of the SVG track column (px)
    const TRACK_X = 18;   // x of the vertical track centre within the SVG
    const PAD_V   = 24;   // vertical padding at top and bottom (px)
    const DOT_R   = 7;    // radius of waypoint dots
    const STEP_PX = 52;   // pixels per waypoint slot in even-spacing mode

    const TRACK_H = (nv - 1) * STEP_PX;
    const SVG_H   = PAD_V + TRACK_H + PAD_V;

    const dotY = fractions.map(f => PAD_V + f * TRACK_H);

    const posY = progressFrac !== null ? PAD_V + progressFrac * TRACK_H : null;

    // Has visible waypoint vi been passed?
    function isPassed(vi) {
      return positionInfo !== null && collCumDist[vi] <= positionInfo.distAlong + Drive.WAYPOINT_PROXIMITY_THRESHOLD;
    }

    // ── Build SVG ─────────────────────────────────────────────
    const NS = 'http://www.w3.org/2000/svg';

    function el(tag, attrs, text) {
      const e = document.createElementNS(NS, tag);
      Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
      if (text !== undefined) e.textContent = text;
      return e;
    }

    const svg = el('svg', {
      width:  SVG_W,
      height: SVG_H,
      style:  'display:block; position:absolute; top:0; left:0; overflow:visible;',
    });

    // Background track
    svg.appendChild(el('line', {
      x1: TRACK_X, y1: PAD_V,
      x2: TRACK_X, y2: PAD_V + TRACK_H,
      stroke: '#cbd5e1', 'stroke-width': 4, 'stroke-linecap': 'round',
    }));

    // Completed portion
    if (posY !== null) {
      svg.appendChild(el('line', {
        x1: TRACK_X, y1: PAD_V,
        x2: TRACK_X, y2: posY,
        stroke: '#2563eb', 'stroke-width': 4, 'stroke-linecap': 'round',
      }));
    }

    // Waypoint dots (only visible / named waypoints – unnamed stops are hidden)
    visWps.forEach((wp, vi) => {
      const cy     = dotY[vi];
      const passed = isPassed(vi);

      svg.appendChild(el('circle', {
        cx: TRACK_X, cy, r: DOT_R,
        fill:           passed ? '#93c5fd' : '#fff',
        stroke:         passed ? '#2563eb' : '#94a3b8',
        'stroke-width': 2.5,
      }));
    });

    // Position marker – ring + filled dot (same style as horizontal metro)
    if (posY !== null) {
      svg.appendChild(el('circle', {
        cx: TRACK_X, cy: posY, r: DOT_R + 5,
        fill: 'none', stroke: '#f59e0b', 'stroke-width': 2, opacity: 0.5,
      }));
      svg.appendChild(el('circle', {
        cx: TRACK_X, cy: posY, r: DOT_R - 1,
        fill: '#f59e0b', stroke: '#fff', 'stroke-width': 2,
      }));
    }

    return { svg, dotY, SVG_H, posY, collCumDist, visIdx, visWps };
  }

  /**
   * Renders the vertical metro-line overview into #metro-v-inner.
   *
   * An SVG draws the vertical track, waypoint dots, and the position marker.
   * Waypoint text (name, distance, ETA, description) lives in HTML divs that
   * are absolutely positioned so their vertical centre aligns with the
   * corresponding dot in the SVG.
   *
   * Spacing follows the same proportional / even logic as the horizontal metro
   * (controlled by the shared metroMode flag):
   *   – proportional: dot y-positions mirror real inter-waypoint distances
   *   – even: dots are equally spaced regardless of distance
   *
   * @param {Trip}          trip
   * @param {PathPositionInfo|null} info     — null if no GPS fix yet
   * @param {SegData}       segData
   */
  function renderMetroVertical(trip, info, segData) {
    const $section = $('#metro-v-section');
    const $inner   = $('#metro-v-inner');

    if (!trip || trip.waypoints.length < 2) {
      $section.addClass('hidden');
      return;
    }

    const layout = computeMetroLayout(metroMode, trip.waypoints, segData.segDists, info);
    if (!layout) { $section.addClass('hidden'); return; }

    const { svg, dotY, SVG_H, posY, collCumDist, visIdx, visWps } = buildMetroVerticalSvg(layout, info);

    // ── Assemble: SVG + absolutely-positioned info divs ───────
    $inner.empty().css('height', SVG_H + 'px');
    $inner.append(svg);

    const n            = trip.waypoints.length;
    const routeSpeedMs = Drive.computeRouteSpeed();

    // Info div for each visible waypoint, centred on its dot.
    // visWps / visIdx are indexed by the visual index vi, matching dotY and collCumDist.
    visWps.forEach((wp, vi) => {
      const origIdx    = visIdx[vi];
      const isFirst    = origIdx === 0;
      const isLast     = origIdx === n - 1;
      const $div = $('<div class="mv-info-div">').css('top', dotY[vi] + 'px');
      const displayName = wp.name || (isFirst ? 'Start' : 'Destination');
      const $labelGroup = $('<div class="mv-label-group">');
      $labelGroup.append($('<span class="mv-name">').text(displayName));
      if (wp.desc) {
        $labelGroup.append($('<span class="mv-desc">').text(wp.desc));
      }
      $div.append($labelGroup);

      const $statGroup = $('<div class="mv-stat-group">');
      if (info) {
        const dist = collCumDist[vi] - info.distAlong;
        if (dist > WAYPOINT_HERE_THRESHOLD) {
          $statGroup.append($('<span class="mv-dist">').text('in ' + Format.fmtDist(dist)));
          if (routeSpeedMs !== null && routeSpeedMs > Drive.MIN_SPEED_FOR_ETA_MPS) {
            const etaStr = Format.fmtEta(dist / routeSpeedMs);
            if (etaStr) $statGroup.append($('<span class="mv-eta">').text('ETA: ' + etaStr));
          }
        } else if (dist > -WAYPOINT_HERE_THRESHOLD) {
          //$statGroup.append($('<span class="mv-dist here">').text('● here'));
        }
      } else {
        if (collCumDist[vi] > 0) {
          $statGroup.append($('<span class="mv-dist">').text(Format.fmtDist(collCumDist[vi]) + ' from start'));
        }
      }
      $div.append($statGroup);

      $inner.append($div);
    });

    // "You are here" label aligned to the position dot
    /*
    if (posY !== null) {
      $inner.append(
        $('<div class="mv-info-div">').css('top', posY + 'px')
          .append($('<span class="mv-you-label">').text('▶ you are here')),
      );
    }
    */

    $section.removeClass('hidden');

    // ── Auto-scroll: keep position marker near the top of the visible area ──
    if (posY !== null && !metroVScrollPaused) {
      const scrollEl = document.getElementById('metro-v-scroll');
      if (scrollEl) {
        scrollEl.scrollTop = Math.max(0, posY - METRO_V_SCROLL_OFFSET_PX);
      }
    }
  }

  return {
    get metroMode() { return metroMode; },
    set metroMode(value) { metroMode = value; },
    get metroZoom() { return metroZoom; },
    set metroZoom(value) { metroZoom = value; },
    get metroPan() { return metroPan; },
    set metroPan(value) { metroPan = value; },
    get metroVScrollPaused() { return metroVScrollPaused; },
    set metroVScrollPaused(value) { metroVScrollPaused = value; },
    computeMetroLayout,
    buildMetroLineSvg,
    renderMetroLine,
    initMetroGestures,
    refreshMetroLine,
    buildMetroVerticalSvg,
    renderMetroVertical,
  };
})();

// ImportFlow
const ImportFlow = (() => {
  /**
   * Check the current URL for a ?trip= parameter.  If found, decode the trip
   * and open the import-confirmation modal so the user can decide what to do.
   */
  function importTripFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const encoded = params.get('trip');
    if (!encoded) return;

    const data = ImportExport.decodeTripFromParam(encoded);
    if (!data || typeof data.name !== 'string' || !data.name.trim() ||
        !Array.isArray(data.waypoints) || data.waypoints.length === 0) {
      alert('Could not read the trip from the URL – the link may be invalid or corrupted.');
      return;
    }

    return confirmImport(data);
  }

  function confirmImport(data) {
    const n = data.waypoints.length;
    const existing = Trips.trips.find(t => t.name === data.name);
    const renamedTo = ImportExport.uniqueTripName(data.name);
    $('#import-modal').data('pendingImport', { data, existing, renamedTo });

    if (existing) {
      $('#import-modal-desc').html(
        `A trip named "${data.name}" (${n} waypoint${n !== 1 ? 's' : ''}) already exists in your list.<br>The imported trip has the same name and ${n} waypoint${n !== 1 ? 's' : ''}.`
      );
      $('#import-modal-add').hide();
      $('#import-modal-overwrite').show().text(`Overwrite "${existing.name}"`);
      $('#import-modal-rename').show().text(`Import as "${renamedTo}"`);
    } else {
      $('#import-modal-desc').text(
        `Import trip "${data.name}" with ${n} waypoint${n !== 1 ? 's' : ''}?`
      );
      $('#import-modal-add').show();
      $('#import-modal-overwrite').hide();
      $('#import-modal-rename').hide();
    }

    $('#import-modal').removeClass('hidden');
  }

  return {
    importTripFromUrl,
    confirmImport,
  };
})();

$(function () {
  Format.loadAppVersion();

  // ── Mode tabs ──────────────────────────────────────────────
  $('#btn-edit-mode').on('click', () => {
    if (Drive.driveState) Drive.stopDrive();
    Trips.mode = 'edit';
    $('#btn-edit-mode').addClass('active');
    $('#btn-drive-mode').removeClass('active');
    $('#edit-panel').removeClass('hidden');
    $('#drive-panel').addClass('hidden');
    Trips.activateSelectedTrip();
  });

  $('#btn-drive-mode').on('click', () => {
    if (Drive.driveState) return; // already driving
    Trips.mode = 'drive';
    $('#btn-drive-mode').addClass('active');
    $('#btn-edit-mode').removeClass('active');
    $('#drive-panel').removeClass('hidden');
    $('#edit-panel').addClass('hidden');
    MapView.clearEditLayers();
    Trips.activateSelectedTrip();
  });

  // ── Edit — new trip ────────────────────────────────────────
  $('#btn-new-trip').on('click', () => {
    ++Trips.selectionVersion;
    const trip = { id: Format.uid(), name: 'New Trip', waypoints: [] };
    Trips.trips.push(trip);
    Storage.saveTrip(trip);
    Trips.populateTripSelector();
    // Switch to edit mode for the new trip
    if (Drive.driveState) Drive.stopDrive();
    Trips.mode = 'edit';
    $('#btn-edit-mode').addClass('active');
    $('#btn-drive-mode').removeClass('active');
    $('#edit-panel').removeClass('hidden');
    $('#drive-panel').addClass('hidden');
    MapView.syncMapPlacement();
    Editor.openTripEdit(trip.id);
  });

  // ── Edit — export trip ────────────────────────────────────
  /**
   * Open the share modal for the currently-edited trip, populated with both
   * the compact share URL and the plain-text compact JSON, plus a QR code.
   */
  $('#btn-export-trip').on('click', ()=>{
    const trip = Editor.getEditTrip();
    if (!trip) return;
    const url = ImportExport.encodeURL(trip);
    const text = ImportExport.encodeTrip(trip);
    $('#share-url-input').val(url);
    $('#share-url-note').toggleClass('hidden', url.length <= 2000);
    $('#share-text-input').val(text);
    
    // Generate QR code with adaptive sizing for large URLs (up to 2KB)
    $('#qr-code').empty(); // Clear previous QR code
    new QRCode(document.getElementById('qr-code'), {
      text: url,
      width: 400,
      height: 400,
      colorDark: '#000000',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.H
    });
    // clicking the QR code should open the code in fullscreen for easier scanning
    $('#qr-code').off('click').on('click', function() {
      const qrWindow = window.open('', '_blank');
      // make a new hi-res qr code
      new QRCode(qrWindow.document.body, {
        text: url,
        width: 900,
        height: 900,
        colorDark: '#000000',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.H
      });
    });
    
    $('#share-modal').removeClass('hidden');
  })

  // ── Share modal ───────────────────────────────────────────
  function copyWithFeedback($btn, text, label, $target) {
    if (window.isSecureContext && navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        $btn.text('Copied!');
        setTimeout(() => $btn.text(label), 2000);
      }).catch(() => {
        if ($target) $target[0].select();
      });
    } else {
      if ($target) $target[0].select();
    }
  }

  $('#btn-copy-url').on('click', function () {
    copyWithFeedback($(this), $('#share-url-input').val(), 'Copy', $('#share-url-input'));
  });

  $('#btn-copy-text').on('click', function () {
    copyWithFeedback($(this), $('#share-text-input').val(), '📋 Copy text', $('#share-text-input'));
  });

  $('#share-modal-close').on('click', () => $('#share-modal').addClass('hidden'));

  $('#share-modal').on('click', function (e) {
    if ($(e.target).is('#share-modal')) $('#share-modal').addClass('hidden');
  });

  // ── Import from text ──────────────────────────────────────
  $('#btn-import-text').on('click', () => {
    $('#import-text-input').val('');
    $('#import-text-modal').removeClass('hidden');
  });

  $('#btn-import-text-go').on('click', () => {
    const text = $('#import-text-input').val().trim();
    if (!text) return;
    const data = ImportExport.decodeTripFromText(text);
    if (!data || typeof data.name !== 'string' || !data.name.trim() ||
        !Array.isArray(data.waypoints) || data.waypoints.length === 0) {
      alert('Could not read the trip from the text – the data may be invalid or corrupted.');
      return;
    }
    $('#import-text-modal').addClass('hidden');

    ImportFlow.confirmImport(data);
  });

  $('#btn-import-text-cancel').on('click', () => $('#import-text-modal').addClass('hidden'));

  $('#import-text-modal').on('click', function (e) {
    if ($(e.target).is('#import-text-modal')) $('#import-text-modal').addClass('hidden');
  });

  // ── Import modal ──────────────────────────────────────────
  const $modal = $('#import-modal');
  $('#import-modal-add').on('click', () => {
    if (!$modal.data('pendingImport')) return;
    ImportExport.doImport($modal.data('pendingImport').data, null);
  });

  $('#import-modal-overwrite').on('click', () => {
    const pending = $modal.data('pendingImport');
    if (!pending || !pending.existing) return;
    ImportExport.doImport(pending.data, pending.existing.id);
  });

  $('#import-modal-rename').on('click', () => {
    const pending = $modal.data('pendingImport');
    if (!pending) return;
    pending.data.name = pending.renamedTo;
    ImportExport.doImport(pending.data, null);
  });

  $('#import-modal-cancel').on('click', () => {
    $modal.removeData('pendingImport');
    $('#import-modal').addClass('hidden');
  });

  // Click outside the import modal box to dismiss
  $('#import-modal').on('click', function (e) {
    if ($(e.target).is('#import-modal')) {
      $modal.removeData('pendingImport');
      $('#import-modal').addClass('hidden');
    }
  });

  // ── Edit — delete ─────────────────────────────────────────
  $('#btn-delete-trip').on('click', async () => {
    if (!Editor.editTripId) return;
    if (!confirm('Delete this trip and all its waypoints?')) return;
    const id = Editor.editTripId;
    ++Trips.selectionVersion;
    try {
      await Storage.deleteTrip(id);
    } catch (e) {
      Storage.reportStorageError('Deleting trip failed', e);
      return;
    }
    Trips.trips = Trips.trips.filter(t => t.id !== id);
    Editor.closeTripEdit();
    // Clear selector since the trip is now gone
    $('#trip-selector').val('');
  });

  // ── Edit — duplicate trip ─────────────────────────────────
  $('#btn-duplicate-trip').on('click', Editor.duplicateTripUI);

  // ── Edit — reverse waypoints ──────────────────────────────
  $('#btn-reverse-trip').on('click', Editor.reverseTripInPlace);

  // ── Edit — trip name ───────────────────────────────────────
  $('#trip-name-input').on('input', function () {
    const trip = Editor.getEditTrip();
    if (!trip) return;
    trip.name = $(this).val().trim();
    Storage.saveTrip(trip);
    Trips.populateTripSelector();
    // Restore selection after repopulating
    $('#trip-selector').val(Editor.editTripId);
  });

  // ── Edit — click map to add waypoint ──────────────────────
  MapView.map.on('click', e => {
    // In drive test mode, a click repositions the simulated GPS location
    if (Trips.mode === 'drive' && Drive.driveState && Drive.driveState.testMode) {
      Drive.onTestPositionClick(e.latlng);
      return;
    }
    if (Trips.mode !== 'edit' || !Editor.editTripId) return;
    const trip = Editor.getEditTrip();
    if (!trip) return;
    const wp = { id: Format.uid(), lat: e.latlng.lat, lng: e.latlng.lng, name: '', desc: '' };
    Editor.snapshotEditTrip();
    trip.waypoints.push(wp);
    Storage.saveTrip(trip);
    Editor.renderWaypointList();
    MapView.renderEditMap(false); // don't rezoom when adding a new waypoint
    //openWaypointModal(wp.id);
  });

  // ── Waypoint modal ────────────────────────────────────────
  $('#wp-modal-save').on('click',   Editor.saveWaypointModal);
  $('#wp-modal-cancel').on('click', Editor.closeWaypointModal);
  $('#wp-modal-delete').on('click', Editor.deleteWaypointInModal);

  // Click outside modal box to dismiss
  $('#wp-modal').on('click', function (e) {
    if ($(e.target).is('#wp-modal')) Editor.closeWaypointModal();
  });

  // ── Drive ─────────────────────────────────────────────────
  $('#trip-selector').on('change', Trips.activateSelectedTrip);

  $('#btn-drive-fullscreen').on('click', () => {
    if (Drive.driveFullscreen) Drive.exitDriveFullscreen();
    else Drive.enterDriveFullscreen();
  });
  Metro.initMetroGestures(document.getElementById('metro-line-container'));
  $(window).on('resize', () => {
    if (Drive.driveFullscreen) requestAnimationFrame(Metro.refreshMetroLine);
  });
  new ResizeObserver(() => {
    if (!Drive.driveFullscreen || !Drive.driveState) return;
    const trip = Trips.trips.find(t => t.id === Drive.driveState.tripId);
    Metro.renderMetroLine(trip, Drive.driveState.lastPositionInfo, Drive.driveState.segData);
  }).observe(document.getElementById('metro-line-container'));
  $(document).on('fullscreenchange', () => {
    if (Drive.driveNativeFullscreen && !document.fullscreenElement) {
      Drive.driveNativeFullscreen = false;
      if (Drive.driveFullscreen) Drive.exitDriveFullscreen();
    }
  });
  $(document).on('keydown', event => {
    if (event.key === 'Escape' && Drive.driveFullscreen && !document.fullscreenElement) {
      Drive.exitDriveFullscreen();
    }
  });

  // ── Drive — test mode ─────────────────────────────────────
  $('#btn-test-mode').on('click', function () {
    if (!Drive.driveState) return;
    Drive.driveState.testMode = !Drive.driveState.testMode;
    if (Drive.driveState.testMode) {
      $(this).addClass('active').attr('title', 'Test mode: on');
      Drive.setGpsStatus('pending', 'Click the map to set a test position…');
    } else {
      $(this).removeClass('active').attr('title', 'Test mode: off');
      Drive.setGpsStatus('pending', 'Acquiring GPS…');
    }
  });

  // ── Metro spacing toggle ──────────────────────────────────
  $('#btn-metro-proportional').on('click', function () {
    if (Metro.metroMode === 'proportional') return;
    Metro.metroMode = 'proportional';
    $(this).addClass('active');
    $('#btn-metro-even, #btn-metro-smart').removeClass('active');
    Metro.refreshMetroLine();
  });

  $('#btn-metro-even').on('click', function () {
    if (Metro.metroMode === 'even') return;
    Metro.metroMode = 'even';
    $(this).addClass('active');
    $('#btn-metro-proportional, #btn-metro-smart').removeClass('active');
    Metro.refreshMetroLine();
  });

  $('#btn-metro-smart').on('click', function () {
    if (Metro.metroMode === 'smart') return;
    Metro.metroMode = 'smart';
    $(this).addClass('active');
    $('#btn-metro-proportional, #btn-metro-even').removeClass('active');
    Metro.refreshMetroLine();
  });

  // ── Metro vertical — pause auto-scroll while the user touches/drags ──
  // Namespaced so the document handler can be clearly identified (though it is
  // only ever registered once since this block runs once on DOMContentLoaded).
  $('#metro-v-scroll').on('mousedown.metroV touchstart.metroV', () => { Metro.metroVScrollPaused = true; });
  $(document).on('mouseup.metroV touchend.metroV', () => { Metro.metroVScrollPaused = false; });

  // ── Undo (Ctrl+Z) / Redo (Ctrl+Shift+Z) ──────────────────
  $(document).on('keydown', function (e) {
    if (!e.ctrlKey && !e.metaKey) return;
    if (e.key !== 'z' && e.key !== 'Z') return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (Trips.mode !== 'edit') return;
    e.preventDefault();
    if (e.shiftKey) {
      Editor.redoEdit();
    } else {
      Editor.undoEdit();
    }
  });

  // ── Undo / redo toolbar buttons ───────────────────────────
  $('#btn-undo').on('click', Editor.undoEdit);
  $('#btn-redo').on('click', Editor.redoEdit);
  Editor.updateUndoRedoButtons();

  // ── Initialise ────────────────────────────────────────────
  // ── Login ─────────────────────────────────────────────────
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
    ImportFlow.importTripFromUrl();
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
      ImportFlow.importTripFromUrl();
    } catch (e) {
      $('#login-error').text('Cannot use device storage: ' + e.message);
    }
  }

  async function doLogin() {
    const name = $('#login-username').val().trim();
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
      await Promise.all([...Storage.saveTimers.keys()].map(Storage.flushTripSave));
      await Promise.all([...Storage.tripRequests.values()]);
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
});

// ═══════════════════════════════════════════
// MODULE EXPORT (Node.js / CommonJS)
// ═══════════════════════════════════════════

if (typeof module !== 'undefined') {
  module.exports = {
    fmtDist: Format.fmtDist,
    fmtEta: Format.fmtEta,
    loadAppVersion: Format.loadAppVersion,
    decodeCompactTrip: ImportExport.decodeCompactTrip,
    encodeTripCompact: ImportExport.encodeTripCompact,
    encodeTripForUrl:  ImportExport.encodeTripForUrl,
    encodeTripV3:      ImportExport.encodeTrip,
    decodeTripFromParam: ImportExport.decodeTripFromParam,
    decodeTripFromText: ImportExport.decodeTripFromText,
    computeSegmentDistances: Geometry.computeSegmentDistances,
    computeMetroLayout: Metro.computeMetroLayout,
    buildMetroLineSvg: Metro.buildMetroLineSvg,
    buildMetroVerticalSvg: Metro.buildMetroVerticalSvg,
    duplicateTrip: Trips.duplicateTrip,
    loadTrips: Storage.loadTrips,
    loadTrip: Storage.loadTrip,
    saveTrip: Storage.saveTrip,
    flushTripSave: Storage.flushTripSave,
    deleteTrip: Storage.deleteTrip,
    importLocalTrips: Storage.importLocalTrips,
    get deviceOnly()        { return Storage.deviceOnly; },
    set deviceOnly(v)       { Storage.deviceOnly = v; },
    snapshotEditTrip: Editor.snapshotEditTrip,
    undoEdit: Editor.undoEdit,
    redoEdit: Editor.redoEdit,
    getEditTrip: Editor.getEditTrip,
    get editTripId()        { return Editor.editTripId; },
    set editTripId(v)       { Editor.editTripId = v; },
    get editUndoHistory()   { return Editor.editUndoHistory; },
    set editUndoHistory(v)  { Editor.editUndoHistory = v; },
    get editRedoHistory()   { return Editor.editRedoHistory; },
    set editRedoHistory(v)  { Editor.editRedoHistory = v; },
    get trips()             { return Trips.trips; },
    set trips(v)            { Trips.trips = v; },
    get EDIT_UNDO_LIMIT()   { return Editor.EDIT_UNDO_LIMIT; },
  };
}
