import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createServer, type Server } from 'http';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { ForecastJournalService } from '../../src/services/forecastJournal.js';
import { handleLogForecast, handleVerifyForecasts } from '../../src/handlers/forecastJournalHandler.js';
import { EnsembleService } from '../../src/services/ensemble.js';
import { handleGetEnsembleForecast } from '../../src/handlers/ensembleHandler.js';
import { SurfaceObsService } from '../../src/services/surfaceObs.js';
import { handleGetSurfaceObservations } from '../../src/handlers/surfaceObsHandler.js';
import { SpcOutlooksService, pointInGeoJsonGeometry } from '../../src/services/spcOutlooks.js';
import { handleGetSpcOutlooks } from '../../src/handlers/spcOutlooksHandler.js';
import { handleGetForecastBriefing } from '../../src/handlers/forecastBriefingHandler.js';
import { NOAAService } from '../../src/services/noaa.js';
import { OpenMeteoService } from '../../src/services/openmeteo.js';
import { SoundingService } from '../../src/services/sounding.js';

describe('Forecast Journal & Auto-Verification', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'weather-journal-test-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('logs a user forecast and verifies it against mocked historical observations', async () => {
    const mockOpenMeteo = {
      getHistoricalWeather: async () => ({
        daily: {
          time: ['2026-12-20'],
          temperature_2m_max: [10], // 50°F
          temperature_2m_min: [0],  // 32°F
          precipitation_sum: [5.08], // 0.20 in
        },
      }),
    } as unknown as OpenMeteoService;

    const svc = new ForecastJournalService({
      dataDir: tempDir,
      openMeteoService: mockOpenMeteo,
    });

    const logRes = await handleLogForecast(
      {
        latitude: 39.0115,
        longitude: -94.2106,
        location_name: 'Home',
        target_date: '2026-12-20',
        high_f: 53,
        low_f: 30,
        precip_expected: true,
        reasoning: 'Warm advection ahead of front',
        capture_benchmarks: false,
      },
      svc
    );
    expect(logRes.content[0].text).toContain('# Forecast Logged');
    expect(logRes.content[0].text).toContain('53°F');

    const verifyRes = await handleVerifyForecasts({}, svc);
    expect(verifyRes.content[0].text).toContain('1 verified (1 newly graded)');
    expect(verifyRes.content[0].text).toContain('Your Forecast');
    expect(verifyRes.content[0].text).toContain('+3.0°F'); // 53 - 50
    expect(verifyRes.content[0].text).toContain('-2.0°F'); // 30 - 32
  });
});

describe('EnsembleService & handleGetEnsembleForecast', () => {
  let server: Server;
  let baseUrl = '';

  beforeEach(async () => {
    server = createServer((_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        latitude: 39.0,
        longitude: -94.25,
        timezone: 'America/Chicago',
        daily: {
          time: ['2026-12-22', '2026-12-23'],
          temperature_2m_max: [10, 12],
          temperature_2m_max_member01: [8, 11],
          temperature_2m_max_member02: [12, 15],
          temperature_2m_min: [0, 2],
          temperature_2m_min_member01: [-1, 1],
          temperature_2m_min_member02: [1, 3],
          precipitation_sum: [0, 10.16],
          precipitation_sum_member01: [0, 5.08],
          precipitation_sum_member02: [2.54, 12.7],
          snowfall_sum: [0, 2.54],
          snowfall_sum_member01: [0, 5.08],
          snowfall_sum_member02: [0, 0],
        },
      }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('computes ensemble quantiles and rain/snow probabilities', async () => {
    const svc = new EnsembleService({ baseURL: baseUrl });
    const res = await handleGetEnsembleForecast(
      { latitude: 39.0115, longitude: -94.2106, days: 2, model: 'gfs' },
      svc
    );
    expect(res.content[0].text).toContain('NOAA GEFS');
    expect(res.content[0].text).toContain('3 members');
    expect(res.content[0].text).toContain('100%'); // Day 2 rain across all 3 members
    expect(res.content[0].text).toContain('Snowfall Probabilities');
  });
});

describe('SurfaceObsService & Upwind Analysis', () => {
  let server: Server;
  let baseUrl = '';

  beforeEach(async () => {
    server = createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      const url = req.url || '';
      if (url.startsWith('/points/39.0115,-94.2106/stations')) {
        res.end(JSON.stringify({
          features: [
            {
              geometry: { coordinates: [-94.21, 39.01] },
              properties: { stationIdentifier: 'KMKC', name: 'Kansas City Downtown' },
            },
          ],
        }));
        return;
      }
      if (url.startsWith('/points/') && url.endsWith('/stations')) {
        res.end(JSON.stringify({
          features: [
            {
              geometry: { coordinates: [-95.9, 41.3] },
              properties: { stationIdentifier: 'KOMA', name: 'Omaha Eppley' },
            },
          ],
        }));
        return;
      }
      if (url.includes('/stations/KMKC/observations/latest')) {
        res.end(JSON.stringify({
          properties: {
            timestamp: '2026-12-22T16:00:00Z',
            temperature: { value: 10 }, // 50°F
            dewpoint: { value: 4 },
            windDirection: { value: 315 }, // NW wind
            windSpeed: { value: 20, unitCode: 'wmoUnit:km_h-1' },
            barometricPressure: { value: 101600 },
            textDescription: 'Mostly Cloudy',
          },
        }));
        return;
      }
      if (url.includes('/stations/KOMA/observations/latest')) {
        res.end(JSON.stringify({
          properties: {
            timestamp: '2026-12-22T16:00:00Z',
            temperature: { value: 0 }, // 32°F -> 18°F colder upwind!
            dewpoint: { value: -4 },
            windDirection: { value: 320 },
            windSpeed: { value: 25, unitCode: 'wmoUnit:km_h-1' },
            barometricPressure: { value: 102200 },
            textDescription: 'Clear',
          },
        }));
        return;
      }
      res.statusCode = 404;
      res.end('{}');
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('fetches regional stations and detects upwind cold air advection', async () => {
    const noaa = new NOAAService({ baseURL: baseUrl });
    const svc = new SurfaceObsService(noaa);
    const res = await handleGetSurfaceObservations({ latitude: 39.0115, longitude: -94.2106 }, svc);
    expect(res.content[0].text).toContain('KMKC');
    expect(res.content[0].text).toContain('KOMA');
    expect(res.content[0].text).toContain('cold air advection');
  });
});

describe('SpcOutlooksService & Forecaster Briefing', () => {
  it('checks GeoJSON polygon containment accurately', () => {
    const poly = {
      type: 'Polygon' as const,
      coordinates: [[[-96, 38], [-92, 38], [-92, 41], [-96, 41], [-96, 38]]],
    };
    expect(pointInGeoJsonGeometry(-94.2, 39.0, poly)).toBe(true);
    expect(pointInGeoJsonGeometry(-80.0, 39.0, poly)).toBe(false);
  });

  it('matches highest SPC risk category for a point across Days 1-3', async () => {
    const server = createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      const day = req.url?.includes('day1') ? 1 : req.url?.includes('day2') ? 2 : 3;
      res.end(JSON.stringify({
        type: 'FeatureCollection',
        features: day === 1
          ? [
              {
                geometry: { type: 'Polygon', coordinates: [[[-96, 38], [-92, 38], [-92, 41], [-96, 41], [-96, 38]]] },
                properties: { DN: 4, LABEL: 'SLGT', LABEL2: 'Slight Risk', EXPIRE_ISO: '2026-12-23T12:00:00Z' },
              },
            ]
          : [],
      }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const baseUrl = addr && typeof addr === 'object' ? `http://127.0.0.1:${addr.port}` : '';

    try {
      const spc = new SpcOutlooksService({ baseURL: baseUrl });
      const res = await handleGetSpcOutlooks({ latitude: 39.0115, longitude: -94.2106 }, spc);
      expect(res.content[0].text).toContain('Day 1 — Slight Risk (SLGT)');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('assembles Forecaster Briefing gracefully even when some sub-services fail', async () => {
    const deps = {
      noaaService: {
        getAlerts: async () => ({ features: [] }),
        getForecastDiscussion: async () => { throw new Error('offline'); },
      } as unknown as NOAAService,
      surfaceObsService: {
        getRegionalObservations: async () => ({
          location: { latitude: 39, longitude: -94 },
          stations: [
            {
              stationId: 'KMKC',
              name: 'KC Downtown',
              latitude: 39,
              longitude: -94,
              distanceKm: 5,
              bearingDeg: 270,
              timestamp: '2026-12-22T16:00:00Z',
              tempF: 50,
              dewpointF: 42,
              windDirDeg: 180,
              windSpeedKt: 10,
              windGustKt: null,
              pressureHpa: 1015,
            },
          ],
          generatedAt: new Date().toISOString(),
        }),
      } as unknown as SurfaceObsService,
      spcService: {
        getOutlooks: async () => ({
          location: { latitude: 39, longitude: -94 },
          outlooks: [],
          summary: 'No thunderstorms or severe weather outlooks for your location over Days 1–3.',
          generatedAt: new Date().toISOString(),
        }),
      } as unknown as SpcOutlooksService,
      soundingService: {
        getModelSounding: async () => ({
          interpretation: ['Low instability (CAPE 50 J/kg): atmosphere is stable; strong thunderstorms are unlikely.'],
        }),
      } as unknown as SoundingService,
      ensembleService: {
        getEnsembleForecast: async () => ({
          days: [{ date: '2026-12-22', highF: { median: 52, p10: 48, p90: 55 }, lowF: { median: 34, p10: 30, p90: 37 }, precipIn: { probAnyPct: 10 } }],
        }),
      } as unknown as EnsembleService,
    };

    const res = await handleGetForecastBriefing({ latitude: 39.0115, longitude: -94.2106 }, deps);
    expect(res.content[0].text).toContain('# Forecaster’s Briefing');
    expect(res.content[0].text).toContain('KMKC');
    expect(res.content[0].text).toContain('CAPE 50 J/kg');
    expect(res.content[0].text).toContain('52° (48–55°)');
  });
});
