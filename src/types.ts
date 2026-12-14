export interface Waypoint {
  id?: string;
  lat: number;
  lng: number;
  name: string;
  desc: string;
}

export interface Trip {
  id?: string;
  name: string;
  waypoints: Waypoint[];
}

export interface SegmentData {
  segDists: number[];
  cumDist: number[];
  totalDist: number;
}

export interface PathPositionInfo extends SegmentData {
  position: L.LatLng;
  nearestLatLng: L.LatLng;
  distAlong: number;
  segIdx: number;
  segT: number;
  distFromPath: number;
  upcomingIndices: number[];
}
