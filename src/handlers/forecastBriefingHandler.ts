/**
 * Handler for get_forecast_briefing tool:
 * Top-down Forecaster's Morning Briefing combining surface/upwind obs,
 * alerts/SPC outlooks, sounding stability/shear, ensemble spread, and NWS key messages.
 */

import { NOAAService } from '../services/noaa.js';
import { SurfaceObsService } from '../services/surfaceObs.js';
import { SpcOutlooksService } from '../services/spcOutlooks.js';
import { SoundingService } from '../services/sounding.js';
import { EnsembleService } from '../services/ensemble.js';
import { validateCoordinates } from '../utils/validation.js';

export interface BriefingDeps {
  noaaService: NOAAService;
  surfaceObsService: SurfaceObsService;
  spcService: SpcOutlooksService;
  soundingService: SoundingService;
  ensembleService: EnsembleService;
}

export async function handleGetForecastBriefing(
  args: unknown,
  deps: BriefingDeps
): Promise<{ content: Array<{ type: string; text: string }> }> {
  const { latitude, longitude } = validateCoordinates(args);

  const [obsRes, alertsRes, spcRes, soundingRes, ensRes, afdRes] = await Promise.allSettled([
    deps.surfaceObsService.getRegionalObservations(latitude, longitude, { maxStations: 5 }),
    deps.noaaService.getAlerts(latitude, longitude, true),
    deps.spcService.getOutlooks(latitude, longitude),
    deps.soundingService.getModelSounding(latitude, longitude),
    deps.ensembleService.getEnsembleForecast(latitude, longitude, 3, 'gfs'),
    deps.noaaService.getForecastDiscussion(latitude, longitude),
  ]);

  const lines: string[] = [];
  lines.push('# Forecaster’s Briefing');
  lines.push('');
  lines.push(`**Location:** ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`);
  lines.push('');

  // 1. Surface & Upwind
  lines.push('## 1. Current & Upwind Surface');
  lines.push('');
  if (obsRes.status === 'fulfilled' && obsRes.value.stations.length > 0) {
    const local = obsRes.value.stations[0];
    lines.push(
      `- **Nearest Station (${local.stationId}):** ${local.tempF ?? '—'}°F (Dewpoint ${local.dewpointF ?? '—'}°F), Wind ${local.windDirDeg ?? '—'}° @ ${local.windSpeedKt ?? 0} kt, Pressure ${local.pressureHpa ?? '—'} hPa`
    );
    if (obsRes.value.upwind) {
      lines.push(`- **Upwind Check:** ${obsRes.value.upwind.summary}`);
    }
  } else {
    lines.push('- *Surface station data unavailable for this coordinate.*');
  }
  lines.push('');

  // 2. Hazards & SPC
  lines.push('## 2. Active Alerts & SPC Outlooks');
  lines.push('');
  if (alertsRes.status === 'fulfilled') {
    const alerts = alertsRes.value.features ?? [];
    if (alerts.length === 0) {
      lines.push('- **NWS Alerts:** None active.');
    } else {
      for (const a of alerts.slice(0, 3)) {
        lines.push(`- ⚠️ **${a.properties.event}** (${a.properties.severity}): ${a.properties.headline || ''}`);
      }
    }
  }
  if (spcRes.status === 'fulfilled') {
    lines.push(`- **SPC Day 1–3:** ${spcRes.value.summary}`);
  }
  lines.push('');

  // 3. Sounding Cues
  lines.push('## 3. Vertical Atmosphere (Sounding Cues)');
  lines.push('');
  if (soundingRes.status === 'fulfilled') {
    const notes = soundingRes.value.interpretation;
    if (notes.length > 0) {
      for (const n of notes) lines.push(`- ${n}`);
    } else {
      lines.push('- *Quiet/benign vertical profile.*');
    }
  } else {
    lines.push('- *Sounding data unavailable.*');
  }
  lines.push('');

  // 4. Ensemble Confidence (Next 3 Days)
  lines.push('## 4. 3-Day Ensemble Spread & Confidence (GEFS)');
  lines.push('');
  if (ensRes.status === 'fulfilled') {
    lines.push('| Date | High Med (10–90th) | Low Med (10–90th) | Rain Chance |');
    lines.push('|---|---:|---:|---:|');
    for (const d of ensRes.value.days) {
      const hi = d.highF ? `${d.highF.median}° (${d.highF.p10}–${d.highF.p90}°)` : '—';
      const lo = d.lowF ? `${d.lowF.median}° (${d.lowF.p10}–${d.lowF.p90}°)` : '—';
      const p = d.precipIn ? `${d.precipIn.probAnyPct}%` : '—';
      lines.push(`| ${d.date} | ${hi} | ${lo} | ${p} |`);
    }
  } else {
    lines.push('- *Ensemble spread unavailable.*');
  }
  lines.push('');

  // 5. NWS Key Messages
  if (afdRes.status === 'fulfilled' && afdRes.value.sections.length > 0) {
    const km =
      afdRes.value.sections.find((s) => s.id.includes('key_messages')) ||
      afdRes.value.sections[0];
    lines.push(`## 5. NWS ${afdRes.value.wfo} — ${km.title}`);
    lines.push('');
    lines.push(km.content);
    lines.push('');
  }

  lines.push('---');
  lines.push(`*Briefing generated: ${new Date().toISOString()}*`);

  return {
    content: [{ type: 'text', text: lines.join('\n') }],
  };
}
