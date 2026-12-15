import { ImportExport } from './ImportExport';
import { Format } from './Format';
import { Storage } from './Storage';
import { Trips } from './Trips';
import { Geometry } from './Geometry';
import { Editor } from './Editor';
import { Metro } from './Metro';
import { App } from './App';
import { ImportFlow } from './ImportFlow';

$(App.initialize);

const api = {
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
    importFromHash: ImportFlow.importTripFromHash,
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

export default api;
