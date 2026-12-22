import axios, { type AxiosInstance } from 'axios';
import type { SpcDayOutlook, SpcOutlooksResponse } from '../types/spcOutlooks.js';
import { Cache } from '../utils/cache.js';
import { CacheConfig } from '../config/cache.js';
import { validateLatitude, validateLongitude } from '../utils/validation.js';
import { ServiceUnavailableError } from '../errors/ApiError.js';

interface GeoJsonFeature {
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  } | null;
  properties: {
    DN?: number;
    LABEL?: string;
    LABEL2?: string;
    VALID_ISO?: string;
    EXPIRE_ISO?: string;
    FORECASTER?: string;
  };
}

interface GeoJsonCollection {
  features: GeoJsonFeature[];
}

function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygonCoords(lon: number, lat: number, rings: number[][][]): boolean {
  if (rings.length === 0 || !pointInRing(lon, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lon, lat, rings[i])) return false;
  }
  return true;
}

export function pointInGeoJsonGeometry(
  lon: number,
  lat: number,
  geometry: GeoJsonFeature['geometry']
): boolean {
  if (!geometry) return false;
  if (geometry.type === 'Polygon') {
    return pointInPolygonCoords(lon, lat, geometry.coordinates as number[][][]);
  }
  if (geometry.type === 'MultiPolygon') {
    return (geometry.coordinates as number[][][][]).some((poly) =>
      pointInPolygonCoords(lon, lat, poly)
    );
  }
  return false;
}

export class SpcOutlooksService {
  private readonly client: AxiosInstance;
  private readonly cache: Cache;

  constructor(options: { baseURL?: string; timeout?: number } = {}) {
    this.client = axios.create({
      baseURL: options.baseURL ?? 'https://www.spc.noaa.gov/products/outlook',
      timeout: options.timeout ?? 12000,
    });
    this.cache = new Cache(CacheConfig.maxSize);
  }

  private async fetchDayGeoJson(day: 1 | 2 | 3): Promise<GeoJsonCollection> {
    const cacheKey = Cache.generateKey('spc-cat', `day${day}`);
    if (CacheConfig.enabled) {
      const cached = this.cache.get(cacheKey);
      if (cached) return cached as GeoJsonCollection;
    }

    try {
      const res = await this.client.get<GeoJsonCollection>(`/day${day}otlk_cat.nolyr.geojson`);
      if (CacheConfig.enabled) {
        this.cache.set(cacheKey, res.data, 1800000); // 30 minutes
      }
      return res.data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown SPC error';
      throw new ServiceUnavailableError('NOAA', `Failed to fetch SPC Day ${day} outlook: ${msg}`);
    }
  }

  async getOutlooks(latitude: number, longitude: number): Promise<SpcOutlooksResponse> {
    validateLatitude(latitude);
    validateLongitude(longitude);

    const days: Array<1 | 2 | 3> = [1, 2, 3];
    const collections = await Promise.all(days.map((d) => this.fetchDayGeoJson(d)));

    const outlooks: SpcDayOutlook[] = days.map((day, idx) => {
      const features = collections[idx].features ?? [];
      let best: SpcDayOutlook = {
        day,
        riskCode: 'NONE',
        riskLabel: 'No Thunderstorms Forecast',
        riskLevel: 0,
      };

      for (const f of features) {
        if (!pointInGeoJsonGeometry(longitude, latitude, f.geometry)) continue;
        const dn = typeof f.properties?.DN === 'number' ? f.properties.DN : 1;
        if (dn > best.riskLevel) {
          best = {
            day,
            riskCode: f.properties?.LABEL || 'TSTM',
            riskLabel: f.properties?.LABEL2 || f.properties?.LABEL || 'Thunderstorm Risk',
            riskLevel: dn,
            validFrom: f.properties?.VALID_ISO,
            validUntil: f.properties?.EXPIRE_ISO,
            forecaster: f.properties?.FORECASTER,
          };
        }
      }
      return best;
    });

    const highest = [...outlooks].sort((a, b) => b.riskLevel - a.riskLevel)[0];
    const summary =
      highest.riskLevel <= 0
        ? 'No thunderstorms or severe weather outlooks for your location over Days 1–3.'
        : `Highest Day 1–3 SPC Outlook: **Day ${highest.day} — ${highest.riskLabel} (${highest.riskCode})**.`;

    return {
      location: { latitude, longitude },
      outlooks,
      summary,
      generatedAt: new Date().toISOString(),
    };
  }
}
