import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { homedir } from 'os';
import { randomUUID } from 'crypto';
import type {
  ForecastBenchmarks,
  ForecastErrors,
  ForecastJournalEntry,
  ModelBiasSummary,
  UserForecastInput,
  VerificationSummary,
} from '../types/forecastJournal.js';
import type { OpenMeteoService } from './openmeteo.js';
import type { NOAAService } from './noaa.js';
import { logger } from '../utils/logger.js';

export class ForecastJournalService {
  private readonly filePath: string;
  private readonly openMeteoService?: OpenMeteoService;
  private readonly noaaService?: NOAAService;

  constructor(options: {
    dataDir?: string;
    filePath?: string;
    openMeteoService?: OpenMeteoService;
    noaaService?: NOAAService;
  } = {}) {
    const baseDir = options.dataDir ?? join(homedir(), '.weather-mcp');
    this.filePath = options.filePath ?? join(baseDir, 'forecast-journal.json');
    this.openMeteoService = options.openMeteoService;
    this.noaaService = options.noaaService;
  }

  private readEntries(): ForecastJournalEntry[] {
    if (!existsSync(this.filePath)) return [];
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ForecastJournalEntry[]) : [];
    } catch (err) {
      logger.warn('Failed to read forecast journal; starting empty', {
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    }
  }

  private writeEntries(entries: ForecastJournalEntry[]): void {
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(entries, null, 2), { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, this.filePath);
  }

  private async captureBenchmarks(
    latitude: number,
    longitude: number,
    targetDate: string
  ): Promise<ForecastBenchmarks> {
    const benchmarks: ForecastBenchmarks = {};

    if (this.noaaService) {
      try {
        const pt = await this.noaaService.getPointData(latitude, longitude);
        const fc = await this.noaaService.getForecast(
          pt.properties.gridId,
          pt.properties.gridX,
          pt.properties.gridY
        );
        for (const p of fc.properties.periods) {
          const pDate = p.startTime.slice(0, 10);
          if (pDate !== targetDate) continue;
          const tempF =
            p.temperatureUnit === 'C'
              ? Math.round((p.temperature * 9) / 5 + 32)
              : p.temperature;
          if (p.isDaytime && benchmarks.nwsHighF === undefined) {
            benchmarks.nwsHighF = tempF;
          } else if (!p.isDaytime && benchmarks.nwsLowF === undefined) {
            benchmarks.nwsLowF = tempF;
          }
        }
      } catch {
        // Non-US or NOAA temporarily unavailable; ignore
      }
    }

    if (this.openMeteoService) {
      const fetchModel = async (
        model: 'gfs_global' | 'ecmwf_ifs'
      ): Promise<{ hi?: number; lo?: number }> => {
        try {
          const fc = await this.openMeteoService!.getForecast(latitude, longitude, 7, false, model);
          const idx = fc.daily?.time?.indexOf(targetDate) ?? -1;
          if (idx >= 0 && fc.daily) {
            const hiC = fc.daily.temperature_2m_max?.[idx];
            const loC = fc.daily.temperature_2m_min?.[idx];
            return {
              hi: typeof hiC === 'number' ? Math.round((hiC * 9) / 5 + 32) : undefined,
              lo: typeof loC === 'number' ? Math.round((loC * 9) / 5 + 32) : undefined,
            };
          }
        } catch {
          // Ignore individual model errors
        }
        return {};
      };

      const [gfs, ecmwf] = await Promise.all([
        fetchModel('gfs_global'),
        fetchModel('ecmwf_ifs'),
      ]);
      if (gfs.hi !== undefined) benchmarks.gfsHighF = gfs.hi;
      if (gfs.lo !== undefined) benchmarks.gfsLowF = gfs.lo;
      if (ecmwf.hi !== undefined) benchmarks.ecmwfHighF = ecmwf.hi;
      if (ecmwf.lo !== undefined) benchmarks.ecmwfLowF = ecmwf.lo;
    }

    return benchmarks;
  }

  async logForecast(params: {
    latitude: number;
    longitude: number;
    locationName?: string;
    targetDate: string;
    userForecast: UserForecastInput;
    captureBenchmarks?: boolean;
  }): Promise<ForecastJournalEntry> {
    const entries = this.readEntries();
    const benchmarks =
      params.captureBenchmarks !== false
        ? await this.captureBenchmarks(params.latitude, params.longitude, params.targetDate)
        : undefined;

    const entry: ForecastJournalEntry = {
      id: randomUUID().slice(0, 8),
      createdAt: new Date().toISOString(),
      location: {
        latitude: Number(params.latitude.toFixed(4)),
        longitude: Number(params.longitude.toFixed(4)),
        name: params.locationName,
      },
      targetDate: params.targetDate,
      userForecast: params.userForecast,
      benchmarks: benchmarks && Object.keys(benchmarks).length > 0 ? benchmarks : undefined,
    };

    entries.push(entry);
    this.writeEntries(entries);
    return entry;
  }

  listEntries(): ForecastJournalEntry[] {
    return this.readEntries();
  }

  async verifyForecasts(options: { targetDate?: string } = {}): Promise<VerificationSummary> {
    const entries = this.readEntries();
    // Use yesterday UTC as the latest safely verifiable complete day
    const cutoffDate = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
    let newlyVerifiedCount = 0;

    if (this.openMeteoService) {
      for (const entry of entries) {
        if (entry.observed) continue;
        if (options.targetDate && entry.targetDate !== options.targetDate) continue;
        if (entry.targetDate > cutoffDate) continue;

        try {
          const hist = await this.openMeteoService.getHistoricalWeather(
            entry.location.latitude,
            entry.location.longitude,
            entry.targetDate,
            entry.targetDate
          );
          const hiC = hist.daily?.temperature_2m_max?.[0];
          const loC = hist.daily?.temperature_2m_min?.[0];
          const precipMm = hist.daily?.precipitation_sum?.[0] ?? 0;

          if (typeof hiC === 'number' && typeof loC === 'number') {
            const obsHighF = Math.round(((hiC * 9) / 5 + 32) * 10) / 10;
            const obsLowF = Math.round(((loC * 9) / 5 + 32) * 10) / 10;
            const obsPrecipIn = Math.round((precipMm / 25.4) * 100) / 100;

            entry.observed = {
              highF: obsHighF,
              lowF: obsLowF,
              precipIn: obsPrecipIn,
              verifiedAt: new Date().toISOString(),
            };

            const errors: ForecastErrors = {
              userHighErr: Math.round((entry.userForecast.highF - obsHighF) * 10) / 10,
              userLowErr: Math.round((entry.userForecast.lowF - obsLowF) * 10) / 10,
              userPrecipHit: entry.userForecast.precipExpected === (obsPrecipIn >= 0.01),
            };
            if (entry.benchmarks?.nwsHighF !== undefined) {
              errors.nwsHighErr = Math.round((entry.benchmarks.nwsHighF - obsHighF) * 10) / 10;
            }
            if (entry.benchmarks?.nwsLowF !== undefined) {
              errors.nwsLowErr = Math.round((entry.benchmarks.nwsLowF - obsLowF) * 10) / 10;
            }
            if (entry.benchmarks?.gfsHighF !== undefined) {
              errors.gfsHighErr = Math.round((entry.benchmarks.gfsHighF - obsHighF) * 10) / 10;
            }
            if (entry.benchmarks?.gfsLowF !== undefined) {
              errors.gfsLowErr = Math.round((entry.benchmarks.gfsLowF - obsLowF) * 10) / 10;
            }
            if (entry.benchmarks?.ecmwfHighF !== undefined) {
              errors.ecmwfHighErr = Math.round((entry.benchmarks.ecmwfHighF - obsHighF) * 10) / 10;
            }
            if (entry.benchmarks?.ecmwfLowF !== undefined) {
              errors.ecmwfLowErr = Math.round((entry.benchmarks.ecmwfLowF - obsLowF) * 10) / 10;
            }
            entry.errors = errors;
            newlyVerifiedCount++;
          }
        } catch (err) {
          logger.warn('Could not verify forecast entry yet', {
            id: entry.id,
            targetDate: entry.targetDate,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      if (newlyVerifiedCount > 0) {
        this.writeEntries(entries);
      }
    }

    const verified = entries.filter((e) => e.observed && e.errors);
    const summarize = (
      label: string,
      hiKey: keyof ForecastErrors,
      loKey: keyof ForecastErrors
    ): ModelBiasSummary => {
      const hiVals = verified
        .map((e) => e.errors?.[hiKey])
        .filter((v): v is number => typeof v === 'number');
      const loVals = verified
        .map((e) => e.errors?.[loKey])
        .filter((v): v is number => typeof v === 'number');
      const avg = (arr: number[]) =>
        arr.length ? Math.round((arr.reduce((s, x) => s + x, 0) / arr.length) * 10) / 10 : null;
      const mae = (arr: number[]) =>
        arr.length ? Math.round((arr.reduce((s, x) => s + Math.abs(x), 0) / arr.length) * 10) / 10 : null;

      return {
        model: label,
        sampleCount: Math.max(hiVals.length, loVals.length),
        highBiasF: avg(hiVals),
        lowBiasF: avg(loVals),
        highMaeF: mae(hiVals),
        lowMaeF: mae(loVals),
      };
    };

    const scoreboard = [
      summarize('Your Forecast', 'userHighErr', 'userLowErr'),
      summarize('NOAA NWS', 'nwsHighErr', 'nwsLowErr'),
      summarize('NOAA GFS', 'gfsHighErr', 'gfsLowErr'),
      summarize('ECMWF IFS', 'ecmwfHighErr', 'ecmwfLowErr'),
    ].filter((s) => s.sampleCount > 0);

    return {
      totalEntries: entries.length,
      verifiedCount: verified.length,
      newlyVerifiedCount,
      pendingCount: entries.length - verified.length,
      entries,
      scoreboard,
    };
  }
}
