import axios, { type AxiosInstance } from 'axios';
import type {
  SoundingLevel,
  SoundingModelId,
  SoundingResponse,
  SoundingSource,
} from '../types/sounding.js';
import { Cache } from '../utils/cache.js';
import { CacheConfig } from '../config/cache.js';
import { validateLatitude, validateLongitude } from '../utils/validation.js';
import { DataNotFoundError, ServiceUnavailableError } from '../errors/ApiError.js';
import {
  computeSoundingIndices,
  dewpointFromTempAndRh,
  findNearestRaobStation,
  interpretSounding,
  RAOB_STATIONS,
} from '../utils/sounding.js';

export const SOUNDING_PRESSURE_LEVELS = [
  1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200,
] as const;

const MODEL_MAP: Record<SoundingModelId, { openMeteoModel?: string; label: string }> = {
  auto: { label: 'Open-Meteo Best Match' },
  ecmwf: { openMeteoModel: 'ecmwf_ifs', label: 'ECMWF IFS' },
  gfs: { openMeteoModel: 'gfs_seamless', label: 'NOAA GFS' },
  hrrr: { openMeteoModel: 'ncep_hrrr_conus', label: 'NOAA HRRR (3km CONUS)' },
  nam: { openMeteoModel: 'ncep_nam_conus', label: 'NOAA NAM (CONUS)' },
  icon: { openMeteoModel: 'icon_seamless', label: 'DWD ICON' },
  gem: { openMeteoModel: 'gem_seamless', label: 'CMC GEM' },
};

export interface SoundingServiceConfig {
  forecastURL?: string;
  raobBaseURL?: string;
  timeout?: number;
}

interface IemRaobLevel {
  pres: number | null;
  hght: number | null;
  tmpc: number | null;
  dwpc: number | null;
  drct: number | null;
  sknt: number | null;
}

interface IemRaobResponse {
  profiles?: Array<{
    station: string;
    valid: string;
    profile: IemRaobLevel[];
  }>;
}

export class SoundingService {
  private readonly forecastClient: AxiosInstance;
  private readonly raobClient: AxiosInstance;
  private readonly cache: Cache;

  constructor(config: SoundingServiceConfig = {}) {
    const timeout = config.timeout ?? 15000;
    this.forecastClient = axios.create({
      baseURL: config.forecastURL ?? 'https://api.open-meteo.com/v1',
      timeout,
    });
    this.raobClient = axios.create({
      baseURL: config.raobBaseURL ?? 'https://mesonet.agron.iastate.edu',
      timeout,
    });
    this.cache = new Cache(CacheConfig.maxSize);
  }

  async getSounding(params: {
    latitude: number;
    longitude: number;
    source?: SoundingSource;
    model?: SoundingModelId;
    time?: string;
    station?: string;
  }): Promise<SoundingResponse> {
    validateLatitude(params.latitude);
    validateLongitude(params.longitude);

    const source = params.source ?? 'model';
    if (source === 'observed') {
      return this.getObservedSounding(
        params.latitude,
        params.longitude,
        params.time,
        params.station
      );
    }
    return this.getModelSounding(
      params.latitude,
      params.longitude,
      params.time,
      params.model ?? 'auto'
    );
  }

  async getModelSounding(
    latitude: number,
    longitude: number,
    timeIso?: string,
    model: SoundingModelId = 'auto'
  ): Promise<SoundingResponse> {
    validateLatitude(latitude);
    validateLongitude(longitude);

    const modelMeta = MODEL_MAP[model] ?? MODEL_MAP.auto;
    const cacheKey = Cache.generateKey(
      'sounding-model',
      latitude.toFixed(2),
      longitude.toFixed(2),
      model
    );

    let data: Record<string, unknown> | undefined;
    if (CacheConfig.enabled) {
      data = this.cache.get(cacheKey) as Record<string, unknown> | undefined;
    }

    if (!data) {
      const levelVars: string[] = [];
      for (const p of SOUNDING_PRESSURE_LEVELS) {
        levelVars.push(
          `temperature_${p}hPa`,
          `relative_humidity_${p}hPa`,
          `wind_speed_${p}hPa`,
          `wind_direction_${p}hPa`,
          `geopotential_height_${p}hPa`
        );
      }
      const surfaceVars = [
        'temperature_2m',
        'dewpoint_2m',
        'surface_pressure',
        'wind_speed_10m',
        'wind_direction_10m',
        'cape',
        'convective_inhibition',
        'lifted_index',
        'freezing_level_height',
      ];

      const query: Record<string, string | number> = {
        latitude: latitude.toFixed(4),
        longitude: longitude.toFixed(4),
        hourly: [...surfaceVars, ...levelVars].join(','),
        wind_speed_unit: 'kn',
        forecast_days: 2,
        timezone: 'auto',
      };
      if (modelMeta.openMeteoModel) {
        query.models = modelMeta.openMeteoModel;
      }

      try {
        const res = await this.forecastClient.get<Record<string, unknown>>('/forecast', {
          params: query,
        });
        data = res.data;
        if (CacheConfig.enabled) {
          this.cache.set(cacheKey, data, CacheConfig.ttl.forecast);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown Open-Meteo error';
        throw new ServiceUnavailableError('OpenMeteo', `Failed to fetch model sounding: ${msg}`);
      }
    }

    const hourly = data.hourly as Record<string, Array<number | string | null>> | undefined;
    const times = (hourly?.time as string[] | undefined) ?? [];
    if (!hourly || times.length === 0) {
      throw new DataNotFoundError('OpenMeteo', 'No hourly sounding profile returned for this location');
    }

    // Pick requested time or closest hour to now
    let idx = 0;
    if (timeIso) {
      const exactIdx = times.indexOf(timeIso);
      if (exactIdx >= 0) {
        idx = exactIdx;
      } else {
        const targetMs = Date.parse(timeIso);
        if (Number.isFinite(targetMs)) {
          let bestDiff = Infinity;
          times.forEach((t, i) => {
            const diff = Math.abs(Date.parse(t) - targetMs);
            if (diff < bestDiff) {
              bestDiff = diff;
              idx = i;
            }
          });
        }
      }
    } else {
      const nowMs = Date.now();
      let bestDiff = Infinity;
      times.forEach((t, i) => {
        const diff = Math.abs(Date.parse(t) - nowMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          idx = i;
        }
      });
    }

    const numAt = (key: string): number | null => {
      const arr = hourly[key];
      if (!arr) return null;
      const v = arr[idx];
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    };

    const elevationM = typeof data.elevation === 'number' ? data.elevation : 0;
    const levels: SoundingLevel[] = [];

    const sfcP = numAt('surface_pressure');
    const sfcT = numAt('temperature_2m');
    const sfcTd = numAt('dewpoint_2m');
    const sfcWs = numAt('wind_speed_10m');
    const sfcWd = numAt('wind_direction_10m');
    if (sfcP !== null && sfcT !== null) {
      levels.push({
        pressureHpa: Math.round(sfcP),
        heightM: Math.round(elevationM),
        tempC: Math.round(sfcT * 10) / 10,
        dewpointC: sfcTd !== null ? Math.round(sfcTd * 10) / 10 : null,
        windDirDeg: sfcWd !== null ? Math.round(sfcWd) : null,
        windSpeedKt: sfcWs !== null ? Math.round(sfcWs) : null,
      });
    }

    for (const p of SOUNDING_PRESSURE_LEVELS) {
      if (sfcP !== null && p >= sfcP - 5) continue; // skip underground pressure levels
      const t = numAt(`temperature_${p}hPa`);
      const rh = numAt(`relative_humidity_${p}hPa`);
      const h = numAt(`geopotential_height_${p}hPa`);
      const ws = numAt(`wind_speed_${p}hPa`);
      const wd = numAt(`wind_direction_${p}hPa`);
      if (t === null && h === null && ws === null) continue;

      levels.push({
        pressureHpa: p,
        heightM: h !== null ? Math.round(h) : null,
        tempC: t !== null ? Math.round(t * 10) / 10 : null,
        dewpointC: t !== null && rh !== null ? dewpointFromTempAndRh(t, rh) : null,
        windDirDeg: wd !== null ? Math.round(wd) : null,
        windSpeedKt: ws !== null ? Math.round(ws) : null,
      });
    }

    levels.sort((a, b) => b.pressureHpa - a.pressureHpa);

    const indices = computeSoundingIndices(levels, {
      capeJkg: numAt('cape'),
      cinJkg: numAt('convective_inhibition'),
      liftedIndex: numAt('lifted_index'),
      freezingLevelM: numAt('freezing_level_height'),
    });

    return {
      source: 'model',
      sourceLabel: `${modelMeta.label} Forecast Sounding`,
      modelId: model,
      location: {
        latitude: typeof data.latitude === 'number' ? data.latitude : latitude,
        longitude: typeof data.longitude === 'number' ? data.longitude : longitude,
        timezone: typeof data.timezone === 'string' ? data.timezone : 'UTC',
        elevationM: Math.round(elevationM),
      },
      validTime: times[idx],
      availableTimes: times,
      levels,
      indices,
      interpretation: interpretSounding(indices),
      generatedAt: new Date().toISOString(),
    };
  }

  async getObservedSounding(
    latitude: number,
    longitude: number,
    timestampIso?: string,
    explicitStation?: string
  ): Promise<SoundingResponse> {
    validateLatitude(latitude);
    validateLongitude(longitude);

    let station = findNearestRaobStation(latitude, longitude);
    if (explicitStation) {
      const upper = explicitStation.trim().toUpperCase();
      const matched = RAOB_STATIONS.find((s) => s.id === upper);
      if (matched) {
        station = { ...matched, distanceKm: station.id === matched.id ? station.distanceKm : 0 };
      } else {
        station = { id: upper, name: upper, state: '', latitude, longitude, distanceKm: 0 };
      }
    }

    const formatTs = (d: Date): string => {
      const yyyy = d.getUTCFullYear();
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const hh = d.getUTCHours() >= 12 ? '12' : '00';
      return `${yyyy}${mm}${dd}${hh}00`;
    };

    const candidates: string[] = [];
    if (timestampIso) {
      const parsed = new Date(timestampIso);
      if (!Number.isNaN(parsed.getTime())) {
        candidates.push(formatTs(parsed));
      }
    }
    if (candidates.length === 0) {
      const now = new Date();
      candidates.push(formatTs(now));
      const prev = new Date(now.getTime() - 12 * 3600 * 1000);
      candidates.push(formatTs(prev));
      const prev2 = new Date(now.getTime() - 24 * 3600 * 1000);
      candidates.push(formatTs(prev2));
    }

    let profileData: { station: string; valid: string; profile: IemRaobLevel[] } | null = null;

    for (const ts of candidates) {
      const cacheKey = Cache.generateKey('sounding-raob', station.id, ts);
      let raw = CacheConfig.enabled
        ? (this.cache.get(cacheKey) as IemRaobResponse | undefined)
        : undefined;

      if (!raw) {
        try {
          const res = await this.raobClient.get<IemRaobResponse>('/json/raob.py', {
            params: { ts, station: station.id },
          });
          raw = res.data;
          if (CacheConfig.enabled && raw.profiles && raw.profiles.length > 0) {
            this.cache.set(cacheKey, raw, 3600000); // 1h cache for observed RAOB
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unknown IEM RAOB error';
          throw new ServiceUnavailableError('NOAA', `Failed to fetch observed RAOB sounding: ${msg}`);
        }
      }

      if (raw.profiles && raw.profiles.length > 0 && raw.profiles[0].profile.length > 0) {
        profileData = raw.profiles[0];
        break;
      }
    }

    if (!profileData) {
      throw new DataNotFoundError(
        'NOAA',
        `No recent observed weather balloon sounding found for ${station.id} (${station.name})`
      );
    }

    const levels: SoundingLevel[] = profileData.profile
      .filter((l) => l.pres !== null && (l.tmpc !== null || l.sknt !== null))
      .map((l) => ({
        pressureHpa: Math.round((l.pres as number) * 10) / 10,
        heightM: l.hght !== null ? Math.round(l.hght) : null,
        tempC: l.tmpc !== null ? Math.round(l.tmpc * 10) / 10 : null,
        dewpointC: l.dwpc !== null ? Math.round(l.dwpc * 10) / 10 : null,
        windDirDeg: l.drct !== null ? Math.round(l.drct) : null,
        windSpeedKt: l.sknt !== null ? Math.round(l.sknt) : null,
      }))
      .sort((a, b) => b.pressureHpa - a.pressureHpa);

    const indices = computeSoundingIndices(levels);

    return {
      source: 'observed',
      sourceLabel: `Observed Weather Balloon (${station.id})`,
      station,
      location: {
        latitude: station.latitude,
        longitude: station.longitude,
        timezone: 'UTC',
        elevationM: levels[0]?.heightM ?? undefined,
      },
      validTime: profileData.valid,
      levels,
      indices,
      interpretation: interpretSounding(indices),
      generatedAt: new Date().toISOString(),
    };
  }
}
