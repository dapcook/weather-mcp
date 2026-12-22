import axios, { type AxiosInstance } from 'axios';
import type {
  EnsembleDaySummary,
  EnsembleForecastResponse,
  EnsembleModelId,
  QuantileRange,
} from '../types/ensemble.js';
import { Cache } from '../utils/cache.js';
import { CacheConfig } from '../config/cache.js';
import { validateLatitude, validateLongitude } from '../utils/validation.js';
import { DataNotFoundError, ServiceUnavailableError } from '../errors/ApiError.js';

const ENSEMBLE_MODELS: Record<EnsembleModelId, { apiModel: string; label: string }> = {
  gfs: { apiModel: 'gfs_seamless', label: 'NOAA GEFS (Global Ensemble)' },
  ecmwf: { apiModel: 'ecmwf_ifs025', label: 'ECMWF ENS (European Ensemble)' },
  icon: { apiModel: 'icon_seamless', label: 'DWD ICON-EPS' },
  gem: { apiModel: 'gem_global', label: 'CMC GEPS (Canadian Ensemble)' },
};

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function summarizeQuantiles(values: number[], decimals = 1): QuantileRange | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const factor = 10 ** decimals;
  const r = (v: number) => Math.round(v * factor) / factor;
  return {
    min: r(sorted[0]),
    p10: r(quantile(sorted, 0.1)),
    p25: r(quantile(sorted, 0.25)),
    median: r(quantile(sorted, 0.5)),
    p75: r(quantile(sorted, 0.75)),
    p90: r(quantile(sorted, 0.9)),
    max: r(sorted[sorted.length - 1]),
  };
}

export class EnsembleService {
  private readonly client: AxiosInstance;
  private readonly cache: Cache;

  constructor(options: { baseURL?: string; timeout?: number } = {}) {
    this.client = axios.create({
      baseURL: options.baseURL ?? 'https://ensemble-api.open-meteo.com/v1',
      timeout: options.timeout ?? 15000,
    });
    this.cache = new Cache(CacheConfig.maxSize);
  }

  async getEnsembleForecast(
    latitude: number,
    longitude: number,
    days = 7,
    model: EnsembleModelId = 'gfs'
  ): Promise<EnsembleForecastResponse> {
    validateLatitude(latitude);
    validateLongitude(longitude);

    const clampedDays = Math.max(1, Math.min(14, Math.round(days)));
    const meta = ENSEMBLE_MODELS[model] ?? ENSEMBLE_MODELS.gfs;
    const cacheKey = Cache.generateKey(
      'ensemble',
      latitude.toFixed(2),
      longitude.toFixed(2),
      clampedDays,
      model
    );

    let data: Record<string, unknown> | undefined;
    if (CacheConfig.enabled) {
      data = this.cache.get(cacheKey) as Record<string, unknown> | undefined;
    }

    if (!data) {
      try {
        const res = await this.client.get<Record<string, unknown>>('/ensemble', {
          params: {
            latitude: latitude.toFixed(4),
            longitude: longitude.toFixed(4),
            daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum',
            models: meta.apiModel,
            forecast_days: clampedDays,
            timezone: 'auto',
          },
        });
        data = res.data;
        if (CacheConfig.enabled) {
          this.cache.set(cacheKey, data, CacheConfig.ttl.forecast);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown Ensemble API error';
        throw new ServiceUnavailableError('OpenMeteo', `Failed to fetch ensemble forecast: ${msg}`);
      }
    }

    const daily = data.daily as Record<string, unknown> | undefined;
    const dates = (daily?.time as string[] | undefined) ?? [];
    if (!daily || dates.length === 0) {
      throw new DataNotFoundError('OpenMeteo', 'No ensemble forecast data available for this location');
    }

    const extractMemberSeries = (prefix: string): number[][] => {
      const keys = Object.keys(daily).filter(
        (k) => k === prefix || k.startsWith(`${prefix}_member`)
      );
      return keys
        .map((k) => daily[k])
        .filter((arr): arr is Array<number | null> => Array.isArray(arr))
        .map((arr) => arr.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN)));
    };

    const maxTSeries = extractMemberSeries('temperature_2m_max');
    const minTSeries = extractMemberSeries('temperature_2m_min');
    const precipSeries = extractMemberSeries('precipitation_sum');
    const snowSeries = extractMemberSeries('snowfall_sum');

    const memberCount = Math.max(maxTSeries.length, minTSeries.length, precipSeries.length, 1);

    const summaries: EnsembleDaySummary[] = dates.map((date, dayIdx) => {
      const cToF = (c: number) => (c * 9) / 5 + 32;
      const hiVals = maxTSeries
        .map((s) => s[dayIdx])
        .filter((v) => Number.isFinite(v))
        .map(cToF);
      const loVals = minTSeries
        .map((s) => s[dayIdx])
        .filter((v) => Number.isFinite(v))
        .map(cToF);
      const pValsIn = precipSeries
        .map((s) => s[dayIdx])
        .filter((v) => Number.isFinite(v))
        .map((mm) => mm / 25.4);
      const sValsIn = snowSeries
        .map((s) => s[dayIdx])
        .filter((v) => Number.isFinite(v))
        .map((cm) => cm / 2.54);

      const pQ = summarizeQuantiles(pValsIn, 2);
      const sQ = summarizeQuantiles(sValsIn, 1);

      return {
        date,
        memberCount: Math.max(hiVals.length, pValsIn.length, 1),
        highF: summarizeQuantiles(hiVals, 0),
        lowF: summarizeQuantiles(loVals, 0),
        precipIn:
          pQ && pValsIn.length > 0
            ? {
                p10: pQ.p10,
                median: pQ.median,
                p90: pQ.p90,
                max: pQ.max,
                probAnyPct: Math.round((pValsIn.filter((v) => v >= 0.01).length / pValsIn.length) * 100),
                probQuarterInPct: Math.round((pValsIn.filter((v) => v >= 0.25).length / pValsIn.length) * 100),
              }
            : null,
        snowIn:
          sQ && sValsIn.length > 0 && sQ.max >= 0.1
            ? {
                p10: sQ.p10,
                median: sQ.median,
                p90: sQ.p90,
                max: sQ.max,
                probAnyPct: Math.round((sValsIn.filter((v) => v >= 0.1).length / sValsIn.length) * 100),
                probTwoInPct: Math.round((sValsIn.filter((v) => v >= 2.0).length / sValsIn.length) * 100),
              }
            : null,
      };
    });

    return {
      model: {
        id: model,
        label: meta.label,
        apiModel: meta.apiModel,
        memberCount,
      },
      location: {
        latitude: typeof data.latitude === 'number' ? data.latitude : latitude,
        longitude: typeof data.longitude === 'number' ? data.longitude : longitude,
        timezone: typeof data.timezone === 'string' ? data.timezone : 'UTC',
      },
      days: summaries,
      generatedAt: new Date().toISOString(),
    };
  }
}
