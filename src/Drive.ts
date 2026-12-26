import { Format } from './Format';
import { Trips } from './Trips';
import { Geometry } from './Geometry';
import { MapView } from './MapView';
import { Metro } from './Metro';
import { Notify } from './Notify';
import { Settings } from './Settings';
import { ScreenWakeLock } from './ScreenWakeLock';

export const Drive = (() => {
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
    ScreenWakeLock.setFullscreen(false);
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
    ScreenWakeLock.setFullscreen(true);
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
    ScreenWakeLock.setFullscreen(false);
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

  const APPROACH_SECONDS = 60;

  /** Alerts once per named waypoint when it is within a minute away and we are getting closer. */
  function checkApproach(trip, positionInfo, routeSpeedMs) {
    const idx = positionInfo.upcomingIndices.find(i => trip.waypoints[i].name);
    if (idx === undefined) { driveState.approachIdx = null; return; }
    const dist = positionInfo.cumDist[idx] - positionInfo.distAlong;
    const closing = driveState.approachIdx === idx && driveState.approachDist > dist;
    driveState.approachIdx = idx;
    driveState.approachDist = dist;
    const alerted = driveState.alerted || (driveState.alerted = new Set());
    if (alerted.has(idx) || !closing || Settings.current.notifyMode === 'none') return;
    if (routeSpeedMs === null || routeSpeedMs <= MIN_SPEED_FOR_ETA_MPS) return;
    const eta = dist / routeSpeedMs;
    if (eta > APPROACH_SECONDS) return;
    alerted.add(idx);
    Notify.approaching(
      trip.waypoints[idx].name,
      Format.fmtDist(dist),
      Format.fmtEta(eta) || '< 1 min',
      Settings.current.notifyMode,
    );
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

    // ── Waypoint approach alert
    checkApproach(trip, positionInfo, routeSpeedMs);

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
