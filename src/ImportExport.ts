import { Format } from './Format';
import { Storage } from './Storage';
import { Trips } from './Trips';
import { Editor } from './Editor';

export const ImportExport = (() => {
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
    let end = base64EncodedTrip.length;
    while (end > 0 && base64EncodedTrip[end - 1] === '=') end--;
    return base64EncodedTrip.slice(0, end).replace(/\+/g, '-').replace(/\//g, '_').replace(/ /g,"+");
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
    shareLink: (trip) => window.location.origin + window.location.pathname + '#trip=' + encodeURIComponent(trip.id),
    uniqueTripName,
    sanitizeWaypoint,
    doImport,
  };
})();
