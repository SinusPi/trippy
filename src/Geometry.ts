import { Drive } from './Drive';
import type { PathPositionInfo, SegmentData, Waypoint } from './types';

export const Geometry = (() => {
  /**
   * Compute per-segment distances (metres) and cumulative distances for a
   * sequence of waypoints.  Uses turf.js for geospatial accuracy.
   *
   * @param {Waypoint[]} waypoints
   * @returns {SegData}
   */
  function computeSegmentDistances(waypoints: Waypoint[]): SegmentData {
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
  function getPathPositionInfo(posLatLng: L.LatLng, waypoints: Waypoint[]): PathPositionInfo | null {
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
