/**
 * Handler for get_ensemble_forecast tool (Ensemble Spread & Uncertainty Plumes)
 */

import { EnsembleService } from '../services/ensemble.js';
import type { EnsembleModelId } from '../types/ensemble.js';
import { validateCoordinates } from '../utils/validation.js';
import { ValidationError } from '../errors/ApiError.js';

interface EnsembleArgs {
  latitude?: number;
  longitude?: number;
  days?: number;
  model?: string;
}

const VALID_MODELS: EnsembleModelId[] = ['gfs', 'ecmwf', 'icon', 'gem'];

export async function handleGetEnsembleForecast(
  args: unknown,
  ensembleService: EnsembleService
): Promise<{ content: Array<{ type: string; text: string }> }> {
  const { latitude, longitude } = validateCoordinates(args);
  const raw = (args as EnsembleArgs) || {};

  const days = raw.days !== undefined ? Number(raw.days) : 7;
  if (!Number.isFinite(days) || days < 1 || days > 14) {
    throw new ValidationError('days must be between 1 and 14', 'days', raw.days);
  }

  const model = (raw.model ?? 'gfs').toLowerCase() as EnsembleModelId;
  if (!VALID_MODELS.includes(model)) {
    throw new ValidationError(
      `Invalid ensemble model "${raw.model}". Must be one of: ${VALID_MODELS.join(', ')}`,
      'model',
      raw.model
    );
  }

  const res = await ensembleService.getEnsembleForecast(latitude, longitude, days, model);

  const lines: string[] = [];
  lines.push(`# Ensemble Forecast Spread (${res.model.label})`);
  lines.push('');
  lines.push(`**Location:** ${res.location.latitude.toFixed(2)}, ${res.location.longitude.toFixed(2)} (${res.location.timezone})`);
  lines.push(`**Ensemble Members:** ${res.model.memberCount} members · **Horizon:** ${res.days.length} days`);
  lines.push('');
  lines.push('*Low spread (narrow 10th–90th range) = high confidence. Wide spread = low confidence / competing scenarios.*');
  lines.push('');
  lines.push('| Date | High (°F) Med (10–90th) | Low (°F) Med (10–90th) | Rain Chance (≥0.01") | Precip (in) Med / 90th |');
  lines.push('|---|---:|---:|---:|---:|');

  for (const d of res.days) {
    const hi = d.highF ? `**${d.highF.median}°** (${d.highF.p10}–${d.highF.p90}°)` : '—';
    const lo = d.lowF ? `**${d.lowF.median}°** (${d.lowF.p10}–${d.lowF.p90}°)` : '—';
    const prob = d.precipIn ? `${d.precipIn.probAnyPct}% (≥0.25": ${d.precipIn.probQuarterInPct}%)` : '—';
    const pAmt = d.precipIn ? `${d.precipIn.median.toFixed(2)} / ${d.precipIn.p90.toFixed(2)}` : '—';
    lines.push(`| ${d.date} | ${hi} | ${lo} | ${prob} | ${pAmt} |`);
  }

  const snowDays = res.days.filter((d) => d.snowIn);
  if (snowDays.length > 0) {
    lines.push('');
    lines.push('## Snowfall Probabilities');
    lines.push('');
    lines.push('| Date | Any Snow (≥0.1") | ≥2.0" Chance | Median / 90th / Max (in) |');
    lines.push('|---|---:|---:|---:|');
    for (const d of snowDays) {
      const s = d.snowIn!;
      lines.push(`| ${d.date} | ${s.probAnyPct}% | ${s.probTwoInPct}% | ${s.median} / ${s.p90} / ${s.max} |`);
    }
  }

  lines.push('');
  lines.push('---');
  lines.push(`*Source: Open-Meteo Ensemble API (${res.model.apiModel}) · Generated: ${res.generatedAt}*`);

  return {
    content: [{ type: 'text', text: lines.join('\n') }],
  };
}
