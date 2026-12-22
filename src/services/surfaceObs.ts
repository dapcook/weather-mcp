import type { NOAAService } from './noaa.js';
import type {
  SurfaceObsResponse,
  SurfaceStationObs,
  UpwindComparison,
} from '../types/surfaceObs.js';
import { calculateDistance } from '../utils/distance.js';
import { validateLatitude, validateLongitude } from '../utils/validation.js';

function bearingDegrees(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
}

function destinationPoint(
  lat: number,
  lon: number,
  bearingDeg: number,
  distanceKm: number
): { latitude: number; longitude: number } {
  const R = 6371;
  const d = distanceKm / R;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lon * Math.PI) / 180;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng)
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
    );
  return {
    latitude: (lat2 * 180) / Math.PI,
    longitude: (lon2 * 180) / Math.PI,
  };
}

function cToF(c: number | null | undefined): number | null {
  if (typeof c !== 'number' || !Number.isFinite(c)) return null;
  return Math.round(((c * 9) / 5 + 32) * 10) / 10;
}

function msOrKmhToKt(value: number | null | undefined, unitCode?: string): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (unitCode?.includes('km_h')) return Math.round(value * 0.539957);
  if (unitCode?.includes('m_s')) return Math.round(value * 1.94384);
  return Math.round(value);
}

export class SurfaceObsService {
  constructor(private readonly noaaService: NOAAService) {}

  async getRegionalObservations(
    latitude: number,
    longitude: number,
    options: { maxStations?: number; upwindDistanceKm?: number } = {}
  ): Promise<SurfaceObsResponse> {
    validateLatitude(latitude);
    validateLongitude(longitude);

    const maxStations = Math.max(3, Math.min(12, options.maxStations ?? 8));
    const upwindDist = Math.max(50, Math.min(350, options.upwindDistanceKm ?? 160));

    const stationList = await this.noaaService.getStations(latitude, longitude);
    const features = stationList.features ?? [];

    // Spatially thin stations so they are at least 20 km apart after the closest 2
    const picked: typeof features = [];
    for (const f of features) {
      if (picked.length >= maxStations) break;
      const coords = f.geometry?.coordinates;
      if (!coords) continue;
      const [sLon, sLat] = coords;
      const tooClose =
        picked.length >= 2 &&
        picked.some((p) => {
          const pc = p.geometry?.coordinates;
          return pc ? calculateDistance(sLat, sLon, pc[1], pc[0]) < 20 : false;
        });
      if (!tooClose) picked.push(f);
    }

    const fetchStationObs = async (
      f: (typeof features)[number]
    ): Promise<SurfaceStationObs | null> => {
      try {
        const coords = f.geometry?.coordinates;
        if (!coords) return null;
        const obs = await this.noaaService.getLatestObservation(f.properties.stationIdentifier);
        const p = obs.properties;
        const [sLon, sLat] = coords;
        return {
          stationId: f.properties.stationIdentifier,
          name: f.properties.name,
          latitude: sLat,
          longitude: sLon,
          distanceKm: Math.round(calculateDistance(latitude, longitude, sLat, sLon)),
          bearingDeg: bearingDegrees(latitude, longitude, sLat, sLon),
          timestamp: p.timestamp,
          tempF: cToF(p.temperature?.value),
          dewpointF: cToF(p.dewpoint?.value),
          windDirDeg:
            typeof p.windDirection?.value === 'number' ? Math.round(p.windDirection.value) : null,
          windSpeedKt: msOrKmhToKt(p.windSpeed?.value, p.windSpeed?.unitCode),
          windGustKt: msOrKmhToKt(p.windGust?.value, p.windGust?.unitCode),
          pressureHpa:
            typeof p.barometricPressure?.value === 'number'
              ? Math.round(p.barometricPressure.value / 100)
              : null,
          textDescription: p.textDescription || undefined,
        };
      } catch {
        return null;
      }
    };

    const results = (await Promise.all(picked.map(fetchStationObs))).filter(
      (s): s is SurfaceStationObs => s !== null
    );

    // Upwind probe based on the closest station's wind direction
    let upwind: UpwindComparison | undefined;
    const local = results[0];
    if (local && local.windDirDeg !== null && (local.windSpeedKt ?? 0) >= 3) {
      try {
        const probe = destinationPoint(latitude, longitude, local.windDirDeg, upwindDist);
        const upList = await this.noaaService.getStations(probe.latitude, probe.longitude);
        const upFeature = upList.features?.[0];
        if (upFeature && !results.some((r) => r.stationId === upFeature.properties.stationIdentifier)) {
          const upObs = await fetchStationObs(upFeature);
          if (upObs) {
            results.push(upObs);
            const tempDiff =
              local.tempF !== null && upObs.tempF !== null
                ? Math.round((upObs.tempF - local.tempF) * 10) / 10
                : null;
            const tdDiff =
              local.dewpointF !== null && upObs.dewpointF !== null
                ? Math.round((upObs.dewpointF - local.dewpointF) * 10) / 10
                : null;

            const parts: string[] = [];
            parts.push(
              `Surface wind is from ${local.windDirDeg}° (${local.windSpeedKt ?? 0} kt). Upwind at ${upObs.stationId} (${upObs.name}, ${upObs.distanceKm} km away):`
            );
            if (tempDiff !== null) {
              if (tempDiff <= -4) {
                parts.push(
                  `air is ${Math.abs(tempDiff).toFixed(1)}°F colder (${upObs.tempF}°F vs ${local.tempF}°F) — cold air advection moving toward you.`
                );
              } else if (tempDiff >= 4) {
                parts.push(
                  `air is ${tempDiff.toFixed(1)}°F warmer (${upObs.tempF}°F vs ${local.tempF}°F) — warm air advection moving toward you.`
                );
              } else {
                parts.push(`temperatures are similar (${upObs.tempF}°F vs ${local.tempF}°F).`);
              }
            }
            if (tdDiff !== null && Math.abs(tdDiff) >= 4) {
              parts.push(
                tdDiff > 0
                  ? `Dewpoint is ${tdDiff.toFixed(1)}°F higher upwind (moisture increasing).`
                  : `Dewpoint is ${Math.abs(tdDiff).toFixed(1)}°F lower upwind (drier air approaching).`
              );
            }

            upwind = {
              upwindBearingDeg: local.windDirDeg,
              localTempF: local.tempF,
              upwindTempF: upObs.tempF,
              tempDiffF: tempDiff,
              localDewpointF: local.dewpointF,
              upwindDewpointF: upObs.dewpointF,
              dewpointDiffF: tdDiff,
              summary: parts.join(' '),
            };
          }
        }
      } catch {
        // Ignore upwind probe errors (e.g. ocean/border)
      }
    }

    return {
      location: { latitude, longitude },
      stations: results,
      upwind,
      generatedAt: new Date().toISOString(),
    };
  }
}
