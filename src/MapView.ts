import { Format } from './Format';
import { Storage } from './Storage';
import { Trips } from './Trips';
import { Geometry } from './Geometry';
import { Editor } from './Editor';
import { Drive } from './Drive';
import { MAX_WAYPOINTS, TripLimits } from './TripLimits';

export const MapView = (() => {
  const map = L.map('map').setView([51.505, -0.09], 5);

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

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
        if (trip.waypoints.length >= MAX_WAYPOINTS) {
          TripLimits.showWaypointLimit();
          return;
        }
        TripLimits.clearMessage();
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

  mobileMq.addEventListener('change', syncMapPlacement);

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
