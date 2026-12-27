import { Format } from './Format';
import { Storage } from './Storage';
import { Editor } from './Editor';
import { MapView } from './MapView';
import { Drive } from './Drive';
import { MAX_TRIPS, MAX_WAYPOINTS } from './TripLimits';
import type { Trip } from './types';

export const Trips = (() => {
  /**
   * Create an exact copy of a trip with fresh IDs for each waypoint.
   * Returns a new { name, waypoints } object. Does NOT modify the original trip.
   *
   * @param {{ name: string, waypoints: Waypoint[] }} trip
   * @param {string} newName — name for the new trip
   * @returns {{ name: string, waypoints: Waypoint[] }}
   */
  function duplicateTrip(trip: Trip, newName: string): Trip {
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
    $('#trip-limit-status').text(`${trips.length} / ${MAX_TRIPS} routes · up to ${MAX_WAYPOINTS} waypoints per route`);
    $('#btn-new-trip')
      .prop('disabled', trips.length >= MAX_TRIPS)
      .attr('title', trips.length >= MAX_TRIPS ? `Route limit reached (${MAX_TRIPS})` : 'Create a new route');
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
