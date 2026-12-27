import { ImportExport } from './ImportExport';
import { Format } from './Format';
import { Storage } from './Storage';
import { Trips } from './Trips';
import { Editor } from './Editor';
import { MapView } from './MapView';
import { Drive } from './Drive';
import { Metro } from './Metro';
import { ImportFlow } from './ImportFlow';
import { Session } from './Session';
import { Settings } from './Settings';
import { Notify } from './Notify';
import { ScreenWakeLock } from './ScreenWakeLock';
import { MAX_TRIPS, MAX_WAYPOINTS, TripLimits } from './TripLimits';

export const App = (() => {
  function bindTripControls() {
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
      if (Trips.trips.length >= MAX_TRIPS) {
        TripLimits.showTripLimit();
        return;
      }
      TripLimits.clearMessage();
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

  }

  function bindSharingControls() {
    // ── Edit — export trip ────────────────────────────────────
    /**
     * Open the share modal for the currently-edited trip, populated with both
     * the compact share URL and the plain-text compact JSON, plus a QR code.
     */
    $('#btn-export-trip').on('click', async () => {
      const trip = Editor.getEditTrip();
      if (!trip) return;
      try { await Storage.flushTripSave(trip.id); }
      catch (e) { Storage.reportStorageError('Saving trip failed', e); return; }
      const url = ImportExport.shareLink(trip, Storage.deviceOnly);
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
      const text = ($('#import-text-input').val() as string).trim();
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

  }

  function bindEditorControls() {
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
      trip.name = ($(this).val() as string).trim();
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
      if (trip.waypoints.length >= MAX_WAYPOINTS) {
        TripLimits.showWaypointLimit();
        return;
      }
      TripLimits.clearMessage();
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

  }

  function bindDriveControls() {
    // ── Drive ─────────────────────────────────────────────────
    $('#trip-selector').on('change', Trips.activateSelectedTrip);

    $('#btn-drive-fullscreen').on('click', () => {
      if (Drive.driveFullscreen) Drive.exitDriveFullscreen();
      else Drive.enterDriveFullscreen();
    });
    $('#btn-keep-awake').on('click', () => {
      if (Settings.current.keepAwake && Drive.driveFullscreen && !ScreenWakeLock.isHeld()) {
        ScreenWakeLock.retry();
        return;
      }
      void Settings.set({ keepAwake: !Settings.current.keepAwake });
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

  }

  function bindHistoryControls() {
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
  }

  function initialize() {
    Format.loadAppVersion();
    ScreenWakeLock.initialize();
    Settings.initialize();
    Notify.initialize();
    bindTripControls();
    bindSharingControls();
    bindEditorControls();
    bindDriveControls();
    bindHistoryControls();
    Session.initialize();
  }

  return { initialize };
})();
