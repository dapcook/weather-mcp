import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createServer, type Server } from 'http';
import {
  computeSoundingIndices,
  dewpointFromTempAndRh,
  findNearestRaobStation,
  interpretSounding,
} from '../../src/utils/sounding.js';
import { SoundingService } from '../../src/services/sounding.js';
import { handleGetSounding } from '../../src/handlers/soundingHandler.js';
import { DataNotFoundError, ValidationError } from '../../src/errors/ApiError.js';

describe('sounding utilities', () => {
  it('computes dewpoint from temperature and relative humidity', () => {
    expect(dewpointFromTempAndRh(20, 100)).toBe(20);
    const td = dewpointFromTempAndRh(25, 50);
    expect(td).toBeGreaterThan(13.5);
    expect(td).toBeLessThan(14.2);
  });

  it('finds nearest RAOB station to Kansas City', () => {
    const st = findNearestRaobStation(39.0115, -94.2106);
    expect(st.id).toBe('KTOP');
    expect(st.distanceKm).toBeGreaterThan(100);
    expect(st.distanceKm).toBeLessThan(140);
  });

  it('computes LCL, freezing level, lapse rate, bulk shear, and PWAT', () => {
    const levels = [
      { pressureHpa: 980, heightM: 250, tempC: 24, dewpointC: 18, windDirDeg: 170, windSpeedKt: 12 },
      { pressureHpa: 850, heightM: 1500, tempC: 16, dewpointC: 12, windDirDeg: 210, windSpeedKt: 30 },
      { pressureHpa: 700, heightM: 3100, tempC: 5, dewpointC: -2, windDirDeg: 240, windSpeedKt: 40 },
      { pressureHpa: 500, heightM: 5700, tempC: -15, dewpointC: -25, windDirDeg: 260, windSpeedKt: 55 },
      { pressureHpa: 300, heightM: 9300, tempC: -42, dewpointC: -55, windDirDeg: 270, windSpeedKt: 75 },
    ];
    const idx = computeSoundingIndices(levels, { capeJkg: 1800, cinJkg: -45 });
    expect(idx.lclM).toBe(750);
    expect(idx.freezingLevelM).toBeGreaterThan(3100);
    expect(idx.freezingLevelM).toBeLessThan(5700);
    expect(idx.lapseRate700_500).toBe(7.7);
    expect(idx.shear0_6KmKt).toBeGreaterThan(40);
    expect(idx.pwatIn).toBeGreaterThan(0.8);
    expect(idx.warmNoseDetected).toBe(false);

    const notes = interpretSounding(idx);
    expect(notes.some((n) => n.includes('Moderate instability'))).toBe(true);
    expect(notes.some((n) => n.includes('Strong deep-layer wind shear'))).toBe(true);
  });

  it('detects warm nose when sub-freezing surface has above-freezing layer aloft', () => {
    const levels = [
      { pressureHpa: 990, heightM: 200, tempC: -2, dewpointC: -3, windDirDeg: 40, windSpeedKt: 10 },
      { pressureHpa: 850, heightM: 1450, tempC: 3, dewpointC: 2, windDirDeg: 180, windSpeedKt: 35 },
      { pressureHpa: 700, heightM: 3000, tempC: -6, dewpointC: -8, windDirDeg: 230, windSpeedKt: 45 },
    ];
    const idx = computeSoundingIndices(levels);
    expect(idx.warmNoseDetected).toBe(true);
    expect(interpretSounding(idx).some((n) => n.includes('Warm nose'))).toBe(true);
  });
});

describe('SoundingService & handleGetSounding', () => {
  let server: Server;
  let baseUrl = '';
  let emptyRaob = false;

  beforeEach(async () => {
    emptyRaob = false;
    server = createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      const url = req.url || '';
      if (url.startsWith('/forecast')) {
        res.end(JSON.stringify({
          latitude: 39.01,
          longitude: -94.21,
          elevation: 250,
          timezone: 'America/Chicago',
          hourly: {
            time: ['2026-12-22T12:00', '2026-12-22T15:00'],
            temperature_2m: [18, 22],
            dewpoint_2m: [12, 14],
            surface_pressure: [985, 983],
            wind_speed_10m: [10, 14],
            wind_direction_10m: [180, 190],
            cape: [500, 1500],
            convective_inhibition: [-40, -15],
            lifted_index: [-2, -5],
            freezing_level_height: [3600, 3800],
            temperature_850hPa: [12, 14],
            relative_humidity_850hPa: [70, 65],
            wind_speed_850hPa: [28, 32],
            wind_direction_850hPa: [210, 215],
            geopotential_height_850hPa: [1500, 1510],
            temperature_500hPa: [-16, -15],
            relative_humidity_500hPa: [40, 45],
            wind_speed_500hPa: [52, 55],
            wind_direction_500hPa: [255, 260],
            geopotential_height_500hPa: [5700, 5710],
          },
        }));
        return;
      }
      if (url.startsWith('/json/raob.py')) {
        res.end(JSON.stringify({
          profiles: emptyRaob
            ? []
            : [
                {
                  station: 'KTOP',
                  valid: '2026-12-22T12:00:00Z',
                  profile: [
                    { pres: 965, hght: 270, tmpc: 16.2, dwpc: 13.1, drct: 190, sknt: 18 },
                    { pres: 850, hght: 1480, tmpc: 10.5, dwpc: 7.2, drct: 220, sknt: 38 },
                    { pres: 700, hght: 3050, tmpc: 1.0, dwpc: -5.0, drct: 245, sknt: 46 },
                    { pres: 500, hght: 5650, tmpc: -17.0, dwpc: -28.0, drct: 260, sknt: 62 },
                  ],
                },
              ],
        }));
        return;
      }
      res.statusCode = 404;
      res.end('{}');
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('fetches model sounding and formats MCP markdown output', async () => {
    const svc = new SoundingService({ forecastURL: baseUrl, raobBaseURL: baseUrl });
    const res = await handleGetSounding(
      { latitude: 39.0115, longitude: -94.2106, source: 'model', model: 'gfs', time: '2026-12-22T15:00' },
      svc
    );
    expect(res.content[0].text).toContain('NOAA GFS Forecast Sounding');
    expect(res.content[0].text).toContain('1500 J/kg');
    expect(res.content[0].text).toContain('500 hPa');
  });

  it('fetches observed RAOB sounding for nearest weather balloon', async () => {
    const svc = new SoundingService({ forecastURL: baseUrl, raobBaseURL: baseUrl });
    const res = await handleGetSounding(
      { latitude: 39.0115, longitude: -94.2106, source: 'observed' },
      svc
    );
    expect(res.content[0].text).toContain('Observed Weather Balloon (KTOP)');
    expect(res.content[0].text).toContain('KTOP — Topeka, KS');
  });

  it('throws DataNotFoundError when no RAOB profiles exist and ValidationError on invalid source', async () => {
    emptyRaob = true;
    const svc = new SoundingService({ forecastURL: baseUrl, raobBaseURL: baseUrl });
    await expect(
      handleGetSounding({ latitude: 39.0115, longitude: -94.2106, source: 'observed' }, svc)
    ).rejects.toThrow(DataNotFoundError);

    await expect(
      handleGetSounding({ latitude: 39.0115, longitude: -94.2106, source: 'invalid' }, svc)
    ).rejects.toThrow(ValidationError);
  });
});
