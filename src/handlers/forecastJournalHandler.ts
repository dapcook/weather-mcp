/**
 * Handlers for Forecast Journal & Auto-Verification tools:
 * - log_forecast
 * - verify_forecasts
 */

import { ForecastJournalService } from '../services/forecastJournal.js';
import { validateCoordinates, validateOptionalBoolean } from '../utils/validation.js';
import { ValidationError } from '../errors/ApiError.js';

interface LogForecastArgs {
  latitude?: number;
  longitude?: number;
  location_name?: string;
  target_date?: string;
  high_f?: number;
  low_f?: number;
  precip_expected?: boolean;
  precip_in?: number;
  wind_mph?: number;
  reasoning?: string;
  capture_benchmarks?: boolean;
}

export async function handleLogForecast(
  args: unknown,
  journalService: ForecastJournalService
): Promise<{ content: Array<{ type: string; text: string }> }> {
  const { latitude, longitude } = validateCoordinates(args);
  const raw = (args as LogForecastArgs) || {};

  if (!raw.target_date || !/^\d{4}-\d{2}-\d{2}$/.test(raw.target_date)) {
    throw new ValidationError(
      'target_date must be a valid YYYY-MM-DD date string',
      'target_date',
      raw.target_date
    );
  }
  if (typeof raw.high_f !== 'number' || !Number.isFinite(raw.high_f)) {
    throw new ValidationError('high_f must be a valid number (°F)', 'high_f', raw.high_f);
  }
  if (typeof raw.low_f !== 'number' || !Number.isFinite(raw.low_f)) {
    throw new ValidationError('low_f must be a valid number (°F)', 'low_f', raw.low_f);
  }

  const precipExpected = validateOptionalBoolean(raw.precip_expected, 'precip_expected', false);
  const captureBenchmarks = validateOptionalBoolean(raw.capture_benchmarks, 'capture_benchmarks', true);

  const entry = await journalService.logForecast({
    latitude,
    longitude,
    locationName: typeof raw.location_name === 'string' ? raw.location_name : undefined,
    targetDate: raw.target_date,
    userForecast: {
      highF: raw.high_f,
      lowF: raw.low_f,
      precipExpected,
      precipIn: typeof raw.precip_in === 'number' ? raw.precip_in : undefined,
      windMph: typeof raw.wind_mph === 'number' ? raw.wind_mph : undefined,
      reasoning: typeof raw.reasoning === 'string' ? raw.reasoning.trim() : undefined,
    },
    captureBenchmarks,
  });

  const lines: string[] = [];
  lines.push(`# Forecast Logged (\`${entry.id}\`)`);
  lines.push('');
  lines.push(`**Target Date:** ${entry.targetDate}`);
  lines.push(
    `**Location:** ${entry.location.name ? `${entry.location.name} (${entry.location.latitude}, ${entry.location.longitude})` : `${entry.location.latitude}, ${entry.location.longitude}`}`
  );
  lines.push(`**Your Forecast:** High **${entry.userForecast.highF}°F** / Low **${entry.userForecast.lowF}°F** · Precip: **${entry.userForecast.precipExpected ? 'Yes' : 'No'}**${entry.userForecast.precipIn !== undefined ? ` (${entry.userForecast.precipIn} in)` : ''}`);
  if (entry.userForecast.reasoning) {
    lines.push(`**Reasoning:** ${entry.userForecast.reasoning}`);
  }
  if (entry.benchmarks) {
    lines.push('');
    lines.push('**Model Benchmarks Captured (for later comparison):**');
    if (entry.benchmarks.nwsHighF !== undefined || entry.benchmarks.nwsLowF !== undefined) {
      lines.push(`- NOAA NWS: ${entry.benchmarks.nwsHighF ?? '—'}°F / ${entry.benchmarks.nwsLowF ?? '—'}°F`);
    }
    if (entry.benchmarks.gfsHighF !== undefined || entry.benchmarks.gfsLowF !== undefined) {
      lines.push(`- NOAA GFS: ${entry.benchmarks.gfsHighF ?? '—'}°F / ${entry.benchmarks.gfsLowF ?? '—'}°F`);
    }
    if (entry.benchmarks.ecmwfHighF !== undefined || entry.benchmarks.ecmwfLowF !== undefined) {
      lines.push(`- ECMWF IFS: ${entry.benchmarks.ecmwfHighF ?? '—'}°F / ${entry.benchmarks.ecmwfLowF ?? '—'}°F`);
    }
  }
  lines.push('');
  lines.push('*Run `verify_forecasts` after the target date passes to score your forecast against actual observations.*');

  return {
    content: [{ type: 'text', text: lines.join('\n') }],
  };
}

export async function handleVerifyForecasts(
  args: unknown,
  journalService: ForecastJournalService
): Promise<{ content: Array<{ type: string; text: string }> }> {
  const raw = (args as { target_date?: string }) || {};
  if (raw.target_date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(raw.target_date)) {
    throw new ValidationError('target_date must be YYYY-MM-DD', 'target_date', raw.target_date);
  }

  const summary = await journalService.verifyForecasts({ targetDate: raw.target_date });

  const lines: string[] = [];
  lines.push('# Forecast Journal & Model Bias Verification');
  lines.push('');
  lines.push(
    `**Entries:** ${summary.totalEntries} total · ${summary.verifiedCount} verified (${summary.newlyVerifiedCount} newly graded) · ${summary.pendingCount} pending`
  );
  lines.push('');

  if (summary.scoreboard.length > 0) {
    lines.push('## Accuracy & Bias Scoreboard');
    lines.push('');
    lines.push('| Forecaster / Model | Days | High Bias | Low Bias | High MAE | Low MAE |');
    lines.push('|---|---:|---:|---:|---:|---:|');
    const fmtBias = (v: number | null) => (v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}°F`);
    const fmtMae = (v: number | null) => (v === null ? '—' : `${v.toFixed(1)}°F`);
    for (const row of summary.scoreboard) {
      lines.push(
        `| ${row.model} | ${row.sampleCount} | ${fmtBias(row.highBiasF)} | ${fmtBias(row.lowBiasF)} | ${fmtMae(row.highMaeF)} | ${fmtMae(row.lowMaeF)} |`
      );
    }
    lines.push('');
  }

  if (summary.entries.length === 0) {
    lines.push('*No forecasts logged yet. Use `log_forecast` to record your first prediction!*');
  } else {
    lines.push('## Recent Forecasts');
    lines.push('');
    const recent = [...summary.entries].reverse().slice(0, 10);
    for (const e of recent) {
      const obsStr = e.observed
        ? `Observed: **${e.observed.highF}°F / ${e.observed.lowF}°F** (${e.observed.precipIn} in) · Your Err: ${e.errors?.userHighErr !== undefined ? `${e.errors.userHighErr >= 0 ? '+' : ''}${e.errors.userHighErr}°` : '—'} / ${e.errors?.userLowErr !== undefined ? `${e.errors.userLowErr >= 0 ? '+' : ''}${e.errors.userLowErr}°` : '—'}`
        : '*Pending verification*';
      lines.push(
        `- **${e.targetDate}** (\`${e.id}\`) — Forecast: ${e.userForecast.highF}°F / ${e.userForecast.lowF}°F · ${obsStr}`
      );
    }
  }

  return {
    content: [{ type: 'text', text: lines.join('\n') }],
  };
}
