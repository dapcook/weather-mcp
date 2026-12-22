/**
 * Type definitions for Atmospheric Soundings (Skew-T Log-P & Hodograph)
 * Supports both forecasted model soundings (Open-Meteo pressure levels)
 * and observed radiosonde/weather balloon soundings (IEM RAOB).
 */

export type SoundingSource = 'model' | 'observed';

export type SoundingModelId =
  | 'auto'
  | 'ecmwf'
  | 'gfs'
  | 'hrrr'
  | 'nam'
  | 'icon'
  | 'gem';

export interface SoundingLevel {
  /** Pressure in hPa / mb */
  pressureHpa: number;
  /** Geopotential / geometric height in meters MSL */
  heightM: number | null;
  /** Air temperature in °C */
  tempC: number | null;
  /** Dewpoint temperature in °C */
  dewpointC: number | null;
  /** Wind direction in degrees (blowing FROM, 0–360) */
  windDirDeg: number | null;
  /** Wind speed in knots */
  windSpeedKt: number | null;
}

export interface SoundingIndices {
  /** Surface-based CAPE (J/kg) */
  capeJkg: number | null;
  /** Convective Inhibition / "Cap" (J/kg, typically negative or 0) */
  cinJkg: number | null;
  /** Lifted Index (°C) */
  liftedIndex: number | null;
  /** Lifted Condensation Level / approximate cloud base (m AGL) */
  lclM: number | null;
  /** Freezing level (0°C isotherm) height (m MSL) */
  freezingLevelM: number | null;
  /** 700–500 hPa environmental lapse rate (°C/km) */
  lapseRate700_500: number | null;
  /** 0–3 km environmental lapse rate (°C/km) */
  lapseRate0_3Km: number | null;
  /** 0–1 km bulk wind shear magnitude (knots) */
  shear0_1KmKt: number | null;
  /** 0–6 km bulk wind shear magnitude (knots) */
  shear0_6KmKt: number | null;
  /** 0–1 km Storm-Relative Helicity (m^2/s^2) */
  srh0_1Km: number | null;
  /** 0–3 km Storm-Relative Helicity (m^2/s^2) */
  srh0_3Km: number | null;
  /** Precipitable Water (inches) */
  pwatIn: number | null;
  /** Warm nose aloft (>0°C layer above a sub-freezing surface layer) */
  warmNoseDetected: boolean;
}

export interface RaobStation {
  id: string;
  name: string;
  state: string;
  latitude: number;
  longitude: number;
}

export interface SoundingResponse {
  source: SoundingSource;
  sourceLabel: string;
  modelId?: SoundingModelId;
  station?: RaobStation & { distanceKm: number };
  location: {
    latitude: number;
    longitude: number;
    timezone: string;
    elevationM?: number;
  };
  validTime: string;
  availableTimes?: string[];
  levels: SoundingLevel[];
  indices: SoundingIndices;
  interpretation: string[];
  generatedAt: string;
}
