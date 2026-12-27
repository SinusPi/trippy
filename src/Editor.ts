import { ImportExport } from './ImportExport';
import { Format } from './Format';
import { Storage } from './Storage';
import { Trips } from './Trips';
import { MapView } from './MapView';
import { MAX_TRIPS, TripLimits } from './TripLimits';

export const Editor = (() => {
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
    if (Trips.trips.length >= MAX_TRIPS) {
      TripLimits.showTripLimit();
      return;
    }
    TripLimits.clearMessage();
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
    wp.name = ($('#wp-name-input').val() as string).trim();
    wp.desc = ($('#wp-desc-input').val() as string).trim();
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
