import { ImportExport } from './ImportExport';
import { Trips } from './Trips';

export const ImportFlow = (() => {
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
      $('#import-modal-desc').text(
        `A trip named "${data.name}" (${n} waypoint${n !== 1 ? 's' : ''}) already exists in your list. The imported trip has the same name and ${n} waypoint${n !== 1 ? 's' : ''}.`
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

