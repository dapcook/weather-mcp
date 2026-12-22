/**
 * Type definitions for NOAA Storm Prediction Center (SPC) Convective Outlooks
 */

export interface SpcDayOutlook {
  day: 1 | 2 | 3;
  riskCode: string; // e.g. 'NONE', 'TSTM', 'MRGL', 'SLGT', 'ENH', 'MDT', 'HIGH'
  riskLabel: string; // e.g. 'No Thunderstorms Forecast', 'Marginal Risk', 'Slight Risk'
  riskLevel: number; // 0 (none) to 8 (high)
  validFrom?: string;
  validUntil?: string;
  forecaster?: string;
}

export interface SpcOutlooksResponse {
  location: {
    latitude: number;
    longitude: number;
  };
  outlooks: SpcDayOutlook[];
  summary: string;
  generatedAt: string;
}
