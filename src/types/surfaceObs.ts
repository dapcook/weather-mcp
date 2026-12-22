/**
 * Type definitions for Regional & Upwind Surface Observations (METAR / ASOS)
 */

export interface SurfaceStationObs {
  stationId: string;
  name: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  bearingDeg: number;
  timestamp: string;
  tempF: number | null;
  dewpointF: number | null;
  windDirDeg: number | null;
  windSpeedKt: number | null;
  windGustKt: number | null;
  pressureHpa: number | null;
  textDescription?: string;
}

export interface UpwindComparison {
  upwindBearingDeg: number;
  localTempF: number | null;
  upwindTempF: number | null;
  tempDiffF: number | null;
  localDewpointF: number | null;
  upwindDewpointF: number | null;
  dewpointDiffF: number | null;
  summary: string;
}

export interface SurfaceObsResponse {
  location: {
    latitude: number;
    longitude: number;
  };
  stations: SurfaceStationObs[];
  upwind?: UpwindComparison;
  generatedAt: string;
}
