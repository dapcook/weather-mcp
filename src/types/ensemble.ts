/**
 * Type definitions for Ensemble Forecast Spread & Plumes (GEFS / ECMWF ENS)
 */

export type EnsembleModelId = 'gfs' | 'ecmwf' | 'icon' | 'gem';

export interface QuantileRange {
  min: number;
  p10: number;
  p25: number;
  median: number;
  p75: number;
  p90: number;
  max: number;
}

export interface EnsembleDaySummary {
  date: string;
  memberCount: number;
  highF: QuantileRange | null;
  lowF: QuantileRange | null;
  precipIn: {
    p10: number;
    median: number;
    p90: number;
    max: number;
    probAnyPct: number;
    probQuarterInPct: number;
  } | null;
  snowIn: {
    p10: number;
    median: number;
    p90: number;
    max: number;
    probAnyPct: number;
    probTwoInPct: number;
  } | null;
}

export interface EnsembleForecastResponse {
  model: {
    id: EnsembleModelId;
    label: string;
    apiModel: string;
    memberCount: number;
  };
  location: {
    latitude: number;
    longitude: number;
    timezone: string;
  };
  days: EnsembleDaySummary[];
  generatedAt: string;
}
