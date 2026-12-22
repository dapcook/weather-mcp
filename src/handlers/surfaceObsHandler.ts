/**
 * Handler for get_surface_observations tool (Regional & Upwind METAR/ASOS Observations)
 */

import { SurfaceObsService } from '../services/surfaceObs.js';
import { validateCoordinates } from '../utils/validation.js';

interface SurfaceObsArgs {
  latitude?: number;
  longitude?: number;
  max_stations?: number;
  upwind_distance_km?: number;
}

export async function handleGetSurfaceObservations(
  args: unknown,
  surfaceObsService: SurfaceObsService
): Promise<{ content: Array<{ type: string; text: string }> }> {
  const { latitude, longitude } = validateCoordinates(args);
  const raw = (args as SurfaceObsArgs) || {};

  const res = await surfaceObsService.getRegionalObservations(latitude, longitude, {
    maxStations: typeof raw.max_stations === 'number' ? raw.max_stations : undefined,
    upwindDistanceKm: typeof raw.upwind_distance_km === 'number' ? raw.upwind_distance_km : undefined,
  });

  const lines: string[] = [];
  lines.push('# Regional & Upwind Surface Observations');
  lines.push('');
  lines.push(`**Center:** ${latitude.toFixed(4)}, ${longitude.toFixed(4)} · **Stations Reported:** ${res.stations.length}`);
  lines.push('');

  if (res.upwind) {
    lines.push('## Upwind Air Mass Check');
    lines.push('');
    lines.push(res.upwind.summary);
    lines.push('');
  }

  if (res.stations.length === 0) {
    lines.push('*No nearby surface observation stations found.*');
  } else {
    lines.push('## Station Observations');
    lines.push('');
    lines.push('| Station | Dist / Bearing | Temp / Dewpoint | Wind | Pressure | Sky |');
    lines.push('|---|---:|---:|---:|---:|---|');
    for (const s of res.stations) {
      const tStr = s.tempF !== null ? `${s.tempF}°F` : '—';
      const tdStr = s.dewpointF !== null ? `${s.dewpointF}°F` : '—';
      const wStr =
        s.windSpeedKt !== null && s.windDirDeg !== null
          ? `${String(s.windDirDeg).padStart(3, '0')}° @ ${s.windSpeedKt} kt${s.windGustKt ? ` (G${s.windGustKt})` : ''}`
          : 'Calm/VRB';
      const pStr = s.pressureHpa !== null ? `${s.pressureHpa} hPa` : '—';
      lines.push(
        `| **${s.stationId}** (${s.name}) | ${s.distanceKm} km @ ${s.bearingDeg}° | ${tStr} / ${tdStr} | ${wStr} | ${pStr} | ${s.textDescription || '—'} |`
      );
    }
  }

  lines.push('');
  lines.push('---');
  lines.push(`*Source: NOAA NWS Surface Stations · Generated: ${res.generatedAt}*`);

  return {
    content: [{ type: 'text', text: lines.join('\n') }],
  };
}
