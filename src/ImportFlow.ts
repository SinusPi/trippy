import { ImportExport } from './ImportExport';
import { Trips } from './Trips';
import { Storage } from './Storage';
import { Editor } from './Editor';
import { Format } from './Format';
import { MAX_TRIPS, MAX_WAYPOINTS, TripLimits } from './TripLimits';

export const ImportFlow = (() => {
  const isEncodedTrip = (v: string) => v.startsWith('v3;') || v.startsWith('v2_');

  /**
   * Handle a share link: #trip=VALUE (or legacy ?trip=VALUE). VALUE is either the id
   * of a stored trip or a self-contained encoded trip (v3;… / v2_… / legacy base64).
   * Either way the trip is copied into the current user's trips.
   */
  let linkBusy = false;
  async function importTripFromLink() {
    const hash = window.location.hash.match(/^#trip=([^&]+)/);
    const query = new URLSearchParams(window.location.search).get('trip');
    const value = hash ? decodeURIComponent(hash[1]) : query;
    if (!value || linkBusy) return;
    linkBusy = true;
    history.replaceState({}, '', window.location.pathname);
    try {
      let src;
      if (isEncodedTrip(value) || !hash) {
        src = ImportExport.decodeTripFromParam(value);
        if (!src || typeof src.name !== 'string' || !src.name.trim() ||
            !Array.isArray(src.waypoints) || src.waypoints.length === 0) {
          throw new Error('the link may be invalid or corrupted.');
        }
      } else {
        src = await Storage.fetchSharedTrip(value);
      }
      if (!TripLimits.validateImport(src.waypoints.length, true, Trips.trips.length)) {
        throw new Error(src.waypoints.length > MAX_WAYPOINTS
          ? `a route can have up to ${MAX_WAYPOINTS} waypoints.`
          : `you can have up to ${MAX_TRIPS} routes. Delete one before importing another.`);
      }
      const copy = Trips.duplicateTrip(src, ImportExport.uniqueTripName(String(src.name || 'Shared trip')));
      const trip = { id: Format.uid(), ...copy };
      Trips.trips.push(trip);
      Storage.saveTrip(trip);
      Trips.populateTripSelector();
      Editor.renderTripList();
      $('#trip-selector').val(trip.id);
      Trips.activateSelectedTrip();
    } catch (e) {
      alert('Could not import the shared trip: ' + e.message);
    } finally {
      linkBusy = false;
    }
  }

  function confirmImport(data) {
    const n = data.waypoints.length;
    const existing = Trips.trips.find(t => t.name === data.name);
    if (!TripLimits.validateImport(n, !existing, Trips.trips.length)) {
      alert(n > MAX_WAYPOINTS
        ? `A route can have up to ${MAX_WAYPOINTS} waypoints.`
        : `You can have up to ${MAX_TRIPS} routes. Delete a route to import another.`);
      return;
    }
    const renamedTo = ImportExport.uniqueTripName(data.name);
    $('#import-modal').data('pendingImport', { data, existing, renamedTo });

    if (existing) {
      $('#import-modal-desc').text(
        `A trip named "${data.name}" (${n} waypoint${n !== 1 ? 's' : ''}) already exists in your list. The imported trip has the same name and ${n} waypoint${n !== 1 ? 's' : ''}.`
      );
      $('#import-modal-add').hide();
      $('#import-modal-overwrite').show().text(`Overwrite "${existing.name}"`);
      $('#import-modal-rename').show().text(`Import as "${renamedTo}"`);
      $('#import-modal-rename').prop('disabled', Trips.trips.length >= MAX_TRIPS);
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
    importTripFromLink,
    confirmImport,
  };
})();

