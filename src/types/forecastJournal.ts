/**
 * Type definitions for the Forecast Journal, Auto-Verification, and Local Model Bias Tracker.
 */

export interface UserForecastInput {
  highF: number;
  lowF: number;
  precipExpected: boolean;
  precipIn?: number;
  windMph?: number;
  reasoning?: string;
}

export interface ForecastBenchmarks {
  nwsHighF?: number;
  nwsLowF?: number;
  gfsHighF?: number;
  gfsLowF?: number;
  ecmwfHighF?: number;
  ecmwfLowF?: number;
}

export interface ObservedOutcome {
  highF: number;
  lowF: number;
  precipIn: number;
  verifiedAt: string;
}

export interface ForecastErrors {
  userHighErr?: number;
  userLowErr?: number;
  userPrecipHit?: boolean;
  nwsHighErr?: number;
  nwsLowErr?: number;
  gfsHighErr?: number;
  gfsLowErr?: number;
  ecmwfHighErr?: number;
  ecmwfLowErr?: number;
}

export interface ForecastJournalEntry {
  id: string;
  createdAt: string;
  location: {
    latitude: number;
    longitude: number;
    name?: string;
  };
  targetDate: string; // YYYY-MM-DD
  userForecast: UserForecastInput;
  benchmarks?: ForecastBenchmarks;
  observed?: ObservedOutcome;
  errors?: ForecastErrors;
}

export interface ModelBiasSummary {
  model: string;
  sampleCount: number;
  highBiasF: number | null;
  lowBiasF: number | null;
  highMaeF: number | null;
  lowMaeF: number | null;
}

export interface VerificationSummary {
  totalEntries: number;
  verifiedCount: number;
  newlyVerifiedCount: number;
  pendingCount: number;
  entries: ForecastJournalEntry[];
  scoreboard: ModelBiasSummary[];
}
