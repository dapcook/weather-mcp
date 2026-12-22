/**
 * Handler for get_sounding tool (Atmospheric Sounding / Skew-T Profile)
 */

import { SoundingService } from '../services/sounding.js';
import type { SoundingModelId, SoundingSource } from '../types/sounding.js';
import { validateCoordinates } from '../utils/validation.js';
import { ValidationError } from '../errors/ApiError.js';

interface SoundingArgs {
  latitude?: number;
  longitude?: number;
  source?: string;
  model?: string;
  time?: string;
  station?: string;
}

const VALID_SOURCES: SoundingSource[] = ['model', 'observed'];
const VALID_MODELS: SoundingModelId[] = ['auto', 'ecmwf', 'gfs', 'hrrr', 'nam', 'icon', 'gem'];

export async function handleGetSounding(
  args: unknown,
  soundingService: SoundingService
): Promise<{ content: Array<{ type: string; text: string }> }> {
  const { latitude, longitude } = validateCoordinates(args);
  const raw = (args as SoundingArgs) || {};

  const source: SoundingSource = (raw.source ?? 'model').toLowerCase() as SoundingSource;
  if (!VALID_SOURCES.includes(source)) {
    throw new ValidationError(
      `Invalid source "${raw.source}". Must be one of: ${VALID_SOURCES.join(', ')}`,
      'source',
      raw.source
    );
  }

  const model: SoundingModelId = (raw.model ?? 'auto').toLowerCase() as SoundingModelId;
  if (!VALID_MODELS.includes(model)) {
    throw new ValidationError(
      `Invalid model "${raw.model}". Must be one of: ${VALID_MODELS.join(', ')}`,
      'model',
      raw.model
    );
  }

  const res = await soundingService.getSounding({
    latitude,
    longitude,
    source,
    model,
    time: raw.time,
    station: raw.station,
  });

  const idx = res.indices;
  const lines: string[] = [];
  lines.push(`# Atmospheric Sounding (${res.sourceLabel})`);
  lines.push('');
  lines.push(`**Valid Time:** ${res.validTime} (${res.location.timezone})`);
  if (res.station) {
    lines.push(
      `**Upper-Air Station:** ${res.station.id} — ${res.station.name}${res.station.state ? `, ${res.station.state}` : ''} (${res.station.distanceKm} km away)`
    );
  } else {
    lines.push(`**Location:** ${res.location.latitude.toFixed(4)}, ${res.location.longitude.toFixed(4)}`);
  }
  lines.push('');

  lines.push('## Key Thermodynamic & Wind Shear Indices');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('|---|---:|');
  if (idx.capeJkg !== null) lines.push(`| CAPE (Instability) | ${Math.round(idx.capeJkg)} J/kg |`);
  if (idx.cinJkg !== null) lines.push(`| CIN (Cap) | ${Math.round(idx.cinJkg)} J/kg |`);
  if (idx.liftedIndex !== null) lines.push(`| Lifted Index | ${idx.liftedIndex.toFixed(1)} °C |`);
  if (idx.lclM !== null) lines.push(`| LCL (Est. Cloud Base) | ${idx.lclM} m (${Math.round(idx.lclM * 3.28084).toLocaleString()} ft) AGL |`);
  if (idx.freezingLevelM !== null) {
    lines.push(`| Freezing Level (0°C) | ${idx.freezingLevelM} m (${Math.round(idx.freezingLevelM * 3.28084).toLocaleString()} ft) MSL |`);
  }
  if (idx.lapseRate700_500 !== null) lines.push(`| 700–500 mb Lapse Rate | ${idx.lapseRate700_500} °C/km |`);
  if (idx.lapseRate0_3Km !== null) lines.push(`| 0–3 km Lapse Rate | ${idx.lapseRate0_3Km} °C/km |`);
  if (idx.shear0_1KmKt !== null) lines.push(`| 0–1 km Bulk Shear | ${idx.shear0_1KmKt} kt |`);
  if (idx.shear0_6KmKt !== null) lines.push(`| 0–6 km Bulk Shear | ${idx.shear0_6KmKt} kt |`);
  if (idx.srh0_1Km !== null) lines.push(`| 0–1 km SRH | ${idx.srh0_1Km} m²/s² |`);
  if (idx.srh0_3Km !== null) lines.push(`| 0–3 km SRH | ${idx.srh0_3Km} m²/s² |`);
  if (idx.pwatIn !== null) lines.push(`| Precipitable Water (PWAT) | ${idx.pwatIn.toFixed(2)} in |`);
  lines.push('');

  if (res.interpretation.length > 0) {
    lines.push('## What This Sounding Means');
    lines.push('');
    for (const note of res.interpretation) {
      lines.push(`- ${note}`);
    }
    lines.push('');
  }

  // Sample up to ~20 representative levels so RAOB balloons (which can have 100+ levels) stay readable
  const step = res.levels.length > 25 ? Math.ceil(res.levels.length / 22) : 1;
  const sampled = res.levels.filter((_, i) => i === 0 || i === res.levels.length - 1 || i % step === 0);

  lines.push('## Vertical Profile');
  lines.push('');
  lines.push('| Pressure | Height (m) | Temp (°C / °F) | Dewpoint (°C / °F) | Wind |');
  lines.push('|---:|---:|---:|---:|---:|');
  for (const l of sampled) {
    const tStr = l.tempC !== null ? `${l.tempC.toFixed(1)}° / ${Math.round((l.tempC * 9) / 5 + 32)}°` : '—';
    const tdStr = l.dewpointC !== null ? `${l.dewpointC.toFixed(1)}° / ${Math.round((l.dewpointC * 9) / 5 + 32)}°` : '—';
    const wStr = l.windSpeedKt !== null && l.windDirDeg !== null ? `${String(l.windDirDeg).padStart(3, '0')}° @ ${l.windSpeedKt} kt` : '—';
    lines.push(`| ${l.pressureHpa} hPa | ${l.heightM ?? '—'} | ${tStr} | ${tdStr} | ${wStr} |`);
  }
  lines.push('');
  lines.push('---');
  lines.push(`*Generated: ${res.generatedAt}*`);

  return {
    content: [{ type: 'text', text: lines.join('\n') }],
  };
}
