import type { RaobStation, SoundingIndices, SoundingLevel } from '../types/sounding.js';
import { calculateDistance } from './distance.js';

/**
 * Standard US & North American NWS upper-air radiosonde (RAOB) launch sites.
 */
export const RAOB_STATIONS: readonly RaobStation[] = [
  { id: 'KTOP', name: 'Topeka', state: 'KS', latitude: 39.07, longitude: -95.62 },
  { id: 'KOAX', name: 'Omaha / Valley', state: 'NE', latitude: 41.32, longitude: -96.37 },
  { id: 'KSGF', name: 'Springfield', state: 'MO', latitude: 37.23, longitude: -93.40 },
  { id: 'KDVN', name: 'Davenport / Quad Cities', state: 'IA', latitude: 41.61, longitude: -90.58 },
  { id: 'KILX', name: 'Lincoln', state: 'IL', latitude: 40.15, longitude: -89.34 },
  { id: 'KDDC', name: 'Dodge City', state: 'KS', latitude: 37.77, longitude: -99.97 },
  { id: 'KAMA', name: 'Amarillo', state: 'TX', latitude: 35.23, longitude: -101.71 },
  { id: 'KOUN', name: 'Norman', state: 'OK', latitude: 35.18, longitude: -97.44 },
  { id: 'KLZK', name: 'North Little Rock', state: 'AR', latitude: 34.83, longitude: -92.26 },
  { id: 'KSHV', name: 'Shreveport', state: 'LA', latitude: 32.45, longitude: -93.84 },
  { id: 'KBNA', name: 'Nashville', state: 'TN', latitude: 36.25, longitude: -86.56 },
  { id: 'KMPX', name: 'Chanhassen / Twin Cities', state: 'MN', latitude: 44.85, longitude: -93.56 },
  { id: 'KINL', name: 'International Falls', state: 'MN', latitude: 48.57, longitude: -93.38 },
  { id: 'KGRB', name: 'Green Bay', state: 'WI', latitude: 44.48, longitude: -88.13 },
  { id: 'KDTX', name: 'Detroit / White Lake', state: 'MI', latitude: 42.70, longitude: -83.47 },
  { id: 'KAPX', name: 'Gaylord', state: 'MI', latitude: 44.91, longitude: -84.72 },
  { id: 'KILN', name: 'Wilmington', state: 'OH', latitude: 39.42, longitude: -83.82 },
  { id: 'KPIT', name: 'Pittsburgh', state: 'PA', latitude: 40.53, longitude: -80.22 },
  { id: 'KBUF', name: 'Buffalo', state: 'NY', latitude: 42.94, longitude: -78.74 },
  { id: 'KALB', name: 'Albany', state: 'NY', latitude: 42.75, longitude: -73.80 },
  { id: 'KOKX', name: 'Upton / Long Island', state: 'NY', latitude: 40.87, longitude: -72.86 },
  { id: 'KCHH', name: 'Chatham', state: 'MA', latitude: 41.67, longitude: -69.96 },
  { id: 'KGYX', name: 'Gray / Portland', state: 'ME', latitude: 43.89, longitude: -70.26 },
  { id: 'KCAR', name: 'Caribou', state: 'ME', latitude: 46.87, longitude: -68.02 },
  { id: 'KIAD', name: 'Sterling / Dulles', state: 'VA', latitude: 38.98, longitude: -77.49 },
  { id: 'KRNK', name: 'Blacksburg', state: 'VA', latitude: 37.21, longitude: -80.41 },
  { id: 'KGSO', name: 'Greensboro', state: 'NC', latitude: 36.08, longitude: -79.95 },
  { id: 'KMHX', name: 'Morehead City', state: 'NC', latitude: 34.78, longitude: -76.88 },
  { id: 'KCHS', name: 'Charleston', state: 'SC', latitude: 32.90, longitude: -80.03 },
  { id: 'KFFC', name: 'Peachtree City / Atlanta', state: 'GA', latitude: 33.36, longitude: -84.57 },
  { id: 'KBMX', name: 'Shelby County / Birmingham', state: 'AL', latitude: 33.17, longitude: -86.77 },
  { id: 'KJAN', name: 'Jackson', state: 'MS', latitude: 32.32, longitude: -90.08 },
  { id: 'KLIX', name: 'Slidell / New Orleans', state: 'LA', latitude: 30.34, longitude: -89.83 },
  { id: 'KLCH', name: 'Lake Charles', state: 'LA', latitude: 30.12, longitude: -93.22 },
  { id: 'KJAX', name: 'Jacksonville', state: 'FL', latitude: 30.48, longitude: -81.70 },
  { id: 'KTBW', name: 'Tampa Bay / Ruskin', state: 'FL', latitude: 27.70, longitude: -82.40 },
  { id: 'KMFL', name: 'Miami', state: 'FL', latitude: 25.75, longitude: -80.38 },
  { id: 'KEYW', name: 'Key West', state: 'FL', latitude: 24.55, longitude: -81.75 },
  { id: 'KTLH', name: 'Tallahassee', state: 'FL', latitude: 30.40, longitude: -84.35 },
  { id: 'KFWD', name: 'Fort Worth', state: 'TX', latitude: 32.83, longitude: -97.30 },
  { id: 'KEWX', name: 'New Braunfels / Austin', state: 'TX', latitude: 29.70, longitude: -98.03 },
  { id: 'KCRP', name: 'Corpus Christi', state: 'TX', latitude: 27.77, longitude: -97.50 },
  { id: 'KBRO', name: 'Brownsville', state: 'TX', latitude: 25.91, longitude: -97.42 },
  { id: 'KDRT', name: 'Del Rio', state: 'TX', latitude: 29.37, longitude: -100.92 },
  { id: 'KMAF', name: 'Midland', state: 'TX', latitude: 31.94, longitude: -102.19 },
  { id: 'KEPZ', name: 'Santa Teresa / El Paso', state: 'NM', latitude: 31.87, longitude: -106.70 },
  { id: 'KABQ', name: 'Albuquerque', state: 'NM', latitude: 35.04, longitude: -106.62 },
  { id: 'KDNR', name: 'Denver', state: 'CO', latitude: 39.77, longitude: -104.88 },
  { id: 'KGJT', name: 'Grand Junction', state: 'CO', latitude: 39.12, longitude: -108.53 },
  { id: 'KLBF', name: 'North Platte', state: 'NE', latitude: 41.13, longitude: -100.68 },
  { id: 'KRAP', name: 'Rapid City', state: 'SD', latitude: 44.07, longitude: -103.21 },
  { id: 'KABR', name: 'Aberdeen', state: 'SD', latitude: 45.45, longitude: -98.41 },
  { id: 'KBIS', name: 'Bismarck', state: 'ND', latitude: 46.77, longitude: -100.76 },
  { id: 'KGGW', name: 'Glasgow', state: 'MT', latitude: 48.21, longitude: -106.62 },
  { id: 'KTFX', name: 'Great Falls', state: 'MT', latitude: 47.46, longitude: -111.38 },
  { id: 'KRIW', name: 'Riverton', state: 'WY', latitude: 43.06, longitude: -108.48 },
  { id: 'KSLC', name: 'Salt Lake City', state: 'UT', latitude: 40.77, longitude: -111.97 },
  { id: 'KTUS', name: 'Tucson', state: 'AZ', latitude: 32.23, longitude: -110.96 },
  { id: 'KFGZ', name: 'Flagstaff / Bellemont', state: 'AZ', latitude: 35.23, longitude: -111.82 },
  { id: 'KVEF', name: 'Las Vegas', state: 'NV', latitude: 36.05, longitude: -115.18 },
  { id: 'KLKN', name: 'Elko', state: 'NV', latitude: 40.87, longitude: -115.73 },
  { id: 'KREV', name: 'Reno', state: 'NV', latitude: 39.57, longitude: -119.80 },
  { id: 'KNKX', name: 'San Diego / Miramar', state: 'CA', latitude: 32.87, longitude: -117.15 },
  { id: 'KVBG', name: 'Vandenberg', state: 'CA', latitude: 34.75, longitude: -120.57 },
  { id: 'KOAK', name: 'Oakland', state: 'CA', latitude: 37.73, longitude: -122.22 },
  { id: 'KMFR', name: 'Medford', state: 'OR', latitude: 42.37, longitude: -122.87 },
  { id: 'KSLE', name: 'Salem', state: 'OR', latitude: 44.91, longitude: -123.00 },
  { id: 'KBOI', name: 'Boise', state: 'ID', latitude: 43.57, longitude: -116.22 },
  { id: 'KOTX', name: 'Spokane', state: 'WA', latitude: 47.68, longitude: -117.63 },
  { id: 'KUIL', name: 'Quillayute', state: 'WA', latitude: 47.94, longitude: -124.56 },
  { id: 'PANC', name: 'Anchorage', state: 'AK', latitude: 61.16, longitude: -150.02 },
  { id: 'PAFA', name: 'Fairbanks', state: 'AK', latitude: 64.81, longitude: -147.88 },
  { id: 'PHTO', name: 'Hilo', state: 'HI', latitude: 19.72, longitude: -155.05 },
  { id: 'PHLI', name: 'Lihue', state: 'HI', latitude: 21.98, longitude: -159.35 },
  { id: 'TJSJ', name: 'San Juan', state: 'PR', latitude: 18.43, longitude: -66.00 },
];

/**
 * Find the nearest NWS upper-air weather balloon launch site to (latitude, longitude).
 */
export function findNearestRaobStation(
  latitude: number,
  longitude: number
): RaobStation & { distanceKm: number } {
  let best = RAOB_STATIONS[0];
  let bestDist = Infinity;
  for (const st of RAOB_STATIONS) {
    const d = calculateDistance(latitude, longitude, st.latitude, st.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = st;
    }
  }
  return { ...best, distanceKm: Math.round(bestDist) };
}

/**
 * Magnus formula to compute dewpoint (°C) from air temperature (°C) and relative humidity (%).
 */
export function dewpointFromTempAndRh(tempC: number, rhPct: number): number {
  const rh = Math.max(1, Math.min(100, rhPct));
  const a = 17.625;
  const b = 243.04;
  const gamma = Math.log(rh / 100) + (a * tempC) / (b + tempC);
  return Math.round(((b * gamma) / (a - gamma)) * 10) / 10;
}

function windToUV(speedKt: number, dirDeg: number): [number, number] {
  // Meteorological wind direction is blowing FROM dirDeg
  const rad = (dirDeg * Math.PI) / 180;
  return [-speedKt * Math.sin(rad), -speedKt * Math.cos(rad)];
}

function uvToMag(u: number, v: number): number {
  return Math.sqrt(u * u + v * v);
}

/**
 * Linearly interpolate a sounding variable by height AGL (meters).
 */
function interpolateAtHeight(
  levels: SoundingLevel[],
  surfaceHeightM: number,
  targetAglM: number
): { tempC: number | null; u: number | null; v: number | null } {
  const targetMsl = surfaceHeightM + targetAglM;
  const withH = levels.filter((l) => l.heightM !== null && l.heightM >= surfaceHeightM - 50);
  if (withH.length === 0) return { tempC: null, u: null, v: null };

  let lower: SoundingLevel | null = null;
  let upper: SoundingLevel | null = null;

  for (const lvl of withH) {
    if ((lvl.heightM as number) <= targetMsl) {
      lower = lvl;
    } else if (upper === null) {
      upper = lvl;
      break;
    }
  }

  if (!lower && upper) {
    const uv =
      upper.windSpeedKt !== null && upper.windDirDeg !== null
        ? windToUV(upper.windSpeedKt, upper.windDirDeg)
        : [null, null];
    return { tempC: upper.tempC, u: uv[0], v: uv[1] };
  }
  if (lower && !upper) {
    const uv =
      lower.windSpeedKt !== null && lower.windDirDeg !== null
        ? windToUV(lower.windSpeedKt, lower.windDirDeg)
        : [null, null];
    return { tempC: lower.tempC, u: uv[0], v: uv[1] };
  }
  if (!lower || !upper) return { tempC: null, u: null, v: null };

  const h0 = lower.heightM as number;
  const h1 = upper.heightM as number;
  const t = h1 === h0 ? 0 : (targetMsl - h0) / (h1 - h0);

  const tempC =
    lower.tempC !== null && upper.tempC !== null
      ? lower.tempC + t * (upper.tempC - lower.tempC)
      : null;

  let u: number | null = null;
  let v: number | null = null;
  if (
    lower.windSpeedKt !== null &&
    lower.windDirDeg !== null &&
    upper.windSpeedKt !== null &&
    upper.windDirDeg !== null
  ) {
    const [u0, v0] = windToUV(lower.windSpeedKt, lower.windDirDeg);
    const [u1, v1] = windToUV(upper.windSpeedKt, upper.windDirDeg);
    u = u0 + t * (u1 - u0);
    v = v0 + t * (v1 - v0);
  }
  return { tempC, u, v };
}

/**
 * Compute thermodynamic, wind shear, helicity, and precipitation-type indices from sounding levels.
 */
export function computeSoundingIndices(
  rawLevels: SoundingLevel[],
  overrides?: Partial<Pick<SoundingIndices, 'capeJkg' | 'cinJkg' | 'liftedIndex' | 'freezingLevelM'>>
): SoundingIndices {
  // Sort surface (highest pressure) -> aloft (lowest pressure)
  const levels = [...rawLevels].sort((a, b) => b.pressureHpa - a.pressureHpa);

  const validSurface = levels.find(
    (l) => l.heightM !== null && l.tempC !== null
  );
  const surfaceHeightM = validSurface?.heightM ?? 0;

  // LCL via Espy's approximation: ~125 m AGL per °C of dewpoint depression
  let lclM: number | null = null;
  if (validSurface && validSurface.tempC !== null && validSurface.dewpointC !== null) {
    lclM = Math.max(0, Math.round(125 * (validSurface.tempC - validSurface.dewpointC)));
  }

  // Freezing level (0°C): find lowest crossing from >=0°C to <0°C
  let freezingLevelM: number | null = overrides?.freezingLevelM ?? null;
  if (freezingLevelM === null) {
    for (let i = 0; i < levels.length - 1; i++) {
      const a = levels[i];
      const b = levels[i + 1];
      if (
        a.tempC !== null &&
        b.tempC !== null &&
        a.heightM !== null &&
        b.heightM !== null &&
        a.tempC >= 0 &&
        b.tempC < 0
      ) {
        const frac = a.tempC / (a.tempC - b.tempC);
        freezingLevelM = Math.round(a.heightM + frac * (b.heightM - a.heightM));
        break;
      }
    }
    if (freezingLevelM === null && validSurface && validSurface.tempC !== null && validSurface.tempC < 0) {
      freezingLevelM = Math.round(surfaceHeightM);
    }
  }

  // Warm nose detection: sub-freezing near surface, but >0°C layer aloft
  let warmNoseDetected = false;
  if (validSurface && validSurface.tempC !== null && validSurface.tempC <= 0.5) {
    warmNoseDetected = levels.some(
      (l) => l.pressureHpa < validSurface.pressureHpa && l.pressureHpa >= 500 && l.tempC !== null && l.tempC > 0.5
    );
  }

  // 700-500 hPa lapse rate (°C/km)
  let lapseRate700_500: number | null = null;
  const lvl700 = levels.find((l) => Math.abs(l.pressureHpa - 700) <= 5 && l.tempC !== null && l.heightM !== null);
  const lvl500 = levels.find((l) => Math.abs(l.pressureHpa - 500) <= 5 && l.tempC !== null && l.heightM !== null);
  if (lvl700 && lvl500 && lvl700.tempC !== null && lvl500.tempC !== null && lvl700.heightM !== null && lvl500.heightM !== null) {
    const dzKm = (lvl500.heightM - lvl700.heightM) / 1000;
    if (dzKm > 0.5) {
      lapseRate700_500 = Math.round(((lvl700.tempC - lvl500.tempC) / dzKm) * 10) / 10;
    }
  }

  // 0-3 km lapse rate (°C/km)
  let lapseRate0_3Km: number | null = null;
  const at3Km = interpolateAtHeight(levels, surfaceHeightM, 3000);
  if (validSurface?.tempC !== null && validSurface?.tempC !== undefined && at3Km.tempC !== null) {
    lapseRate0_3Km = Math.round(((validSurface.tempC - at3Km.tempC) / 3) * 10) / 10;
  }

  // Wind shear (0-1 km and 0-6 km bulk shear in knots)
  const w0 = interpolateAtHeight(levels, surfaceHeightM, 10);
  const w1 = interpolateAtHeight(levels, surfaceHeightM, 1000);
  const w6 = interpolateAtHeight(levels, surfaceHeightM, 6000);

  const shear0_1KmKt =
    w0.u !== null && w0.v !== null && w1.u !== null && w1.v !== null
      ? Math.round(uvToMag(w1.u - w0.u, w1.v - w0.v))
      : null;

  const shear0_6KmKt =
    w0.u !== null && w0.v !== null && w6.u !== null && w6.v !== null
      ? Math.round(uvToMag(w6.u - w0.u, w6.v - w0.v))
      : null;

  // Approximate Storm-Relative Helicity (0-1 km and 0-3 km) using Bunkers-style mean wind + right-mover offset
  let srh0_1Km: number | null = null;
  let srh0_3Km: number | null = null;
  const windLevels = levels.filter(
    (l) => l.heightM !== null && l.windSpeedKt !== null && l.windDirDeg !== null && (l.heightM as number) >= surfaceHeightM
  );
  if (windLevels.length >= 4 && w0.u !== null && w0.v !== null && w6.u !== null && w6.v !== null) {
    // Convert kt to m/s (1 kt = 0.514444 m/s) for standard m^2/s^2 SRH units
    const KT_TO_MS = 0.514444;
    const meanSamples: Array<[number, number]> = [];
    for (let h = 0; h <= 6000; h += 500) {
      const sample = interpolateAtHeight(levels, surfaceHeightM, h);
      if (sample.u !== null && sample.v !== null) {
        meanSamples.push([sample.u * KT_TO_MS, sample.v * KT_TO_MS]);
      }
    }
    if (meanSamples.length >= 3) {
      const meanU = meanSamples.reduce((s, p) => s + p[0], 0) / meanSamples.length;
      const meanV = meanSamples.reduce((s, p) => s + p[1], 0) / meanSamples.length;
      const shearU = (w6.u - w0.u) * KT_TO_MS;
      const shearV = (w6.v - w0.v) * KT_TO_MS;
      const shearMag = Math.max(0.1, uvToMag(shearU, shearV));
      // Bunkers right-moving storm offset: 7.5 m/s perpendicular to the right of the 0-6 km shear vector
      const stormU = meanU + (7.5 * shearV) / shearMag;
      const stormV = meanV - (7.5 * shearU) / shearMag;

      const calcSrh = (topM: number): number => {
        const pts: Array<[number, number]> = [];
        for (let h = 0; h <= topM; h += 250) {
          const s = interpolateAtHeight(levels, surfaceHeightM, h);
          if (s.u !== null && s.v !== null) {
            pts.push([s.u * KT_TO_MS, s.v * KT_TO_MS]);
          }
        }
        let sum = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const [u1, v1] = pts[i];
          const [u2, v2] = pts[i + 1];
          sum += (u2 - stormU) * (v1 - stormV) - (u1 - stormU) * (v2 - stormV);
        }
        return Math.round(sum);
      };

      srh0_1Km = calcSrh(1000);
      srh0_3Km = calcSrh(3000);
    }
  }

  // Precipitable Water (PWAT) in inches using mixing ratio integration from surface to 200 hPa
  let pwatIn: number | null = null;
  const moistLevels = levels.filter((l) => l.dewpointC !== null && l.pressureHpa >= 200);
  if (moistLevels.length >= 3) {
    let pwatMm = 0;
    const mixingRatio = (tdC: number, pHpa: number): number => {
      const es = 6.112 * Math.exp((17.67 * tdC) / (tdC + 243.5));
      return (0.622 * es) / Math.max(1, pHpa - es);
    };
    for (let i = 0; i < moistLevels.length - 1; i++) {
      const a = moistLevels[i];
      const b = moistLevels[i + 1];
      const wA = mixingRatio(a.dewpointC as number, a.pressureHpa);
      const wB = mixingRatio(b.dewpointC as number, b.pressureHpa);
      const dpPa = (a.pressureHpa - b.pressureHpa) * 100;
      if (dpPa > 0) {
        // 1 / (rho_w * g) = 1 / 9806.65 -> mm
        pwatMm += (0.5 * (wA + wB) * dpPa) / 9.80665;
      }
    }
    pwatIn = Math.round((pwatMm / 25.4) * 100) / 100;
  }

  return {
    capeJkg: overrides?.capeJkg ?? null,
    cinJkg: overrides?.cinJkg ?? null,
    liftedIndex: overrides?.liftedIndex ?? null,
    lclM,
    freezingLevelM,
    lapseRate700_500,
    lapseRate0_3Km,
    shear0_1KmKt,
    shear0_6KmKt,
    srh0_1Km,
    srh0_3Km,
    pwatIn,
    warmNoseDetected,
  };
}

/**
 * Generate plain-English novice forecaster takeaways from sounding indices.
 */
export function interpretSounding(indices: SoundingIndices): string[] {
  const notes: string[] = [];

  if (indices.capeJkg !== null) {
    const cape = Math.round(indices.capeJkg);
    if (cape < 100) {
      notes.push(`Low instability (CAPE ${cape} J/kg): atmosphere is stable; strong thunderstorms are unlikely.`);
    } else if (cape < 1000) {
      notes.push(`Weak-to-moderate instability (CAPE ${cape} J/kg): enough buoyancy for general showers or embedded storms.`);
    } else if (cape < 2500) {
      notes.push(`Moderate instability (CAPE ${cape} J/kg): solid thunderstorm fuel if a trigger lifts air.`);
    } else {
      notes.push(`Strong instability (CAPE ${cape} J/kg): explosive updraft potential if storms initiate.`);
    }
  }

  if (indices.cinJkg !== null && indices.cinJkg < -25) {
    const cin = Math.round(indices.cinJkg);
    if (cin < -100) {
      notes.push(`Strong cap (CIN ${cin} J/kg): a warm layer aloft is suppressing storms unless strong heating or a front breaks it.`);
    } else {
      notes.push(`Moderate cap (CIN ${cin} J/kg): storms need daytime heating or frontal lift to get started.`);
    }
  }

  if (indices.shear0_6KmKt !== null) {
    const sh = indices.shear0_6KmKt;
    if (sh >= 40) {
      notes.push(`Strong deep-layer wind shear (0–6 km: ${sh} kt): favors organized, long-lived storms / supercells if storms form.`);
    } else if (sh >= 25) {
      notes.push(`Moderate wind shear (0–6 km: ${sh} kt): supports multicell clusters or brief strong gusts.`);
    } else {
      notes.push(`Weak deep-layer shear (0–6 km: ${sh} kt): any storms would tend to be short-lived pulse storms.`);
    }
  }

  if (indices.srh0_1Km !== null && indices.srh0_1Km >= 150) {
    notes.push(`Elevated low-level turning (0–1 km SRH ${indices.srh0_1Km} m²/s²): winds veer strongly with height, adding rotational potential.`);
  }

  if (indices.lapseRate700_500 !== null && indices.lapseRate700_500 >= 7.0) {
    notes.push(`Steep mid-level lapse rates (700–500 mb: ${indices.lapseRate700_500}°C/km): supports vigorous updrafts and hail potential.`);
  }

  if (indices.freezingLevelM !== null) {
    const ft = Math.round(indices.freezingLevelM * 3.28084);
    if (indices.warmNoseDetected) {
      notes.push(`Warm nose detected aloft above sub-freezing surface air — watch for freezing rain or sleet risk.`);
    } else {
      notes.push(`Freezing level (0°C) is near ${ft.toLocaleString()} ft (${indices.freezingLevelM} m) MSL.`);
    }
  }

  if (indices.pwatIn !== null) {
    if (indices.pwatIn >= 1.5) {
      notes.push(`High atmospheric moisture (PWAT ${indices.pwatIn.toFixed(2)} in): heavy downpours are possible.`);
    } else if (indices.pwatIn <= 0.4) {
      notes.push(`Very dry column (PWAT ${indices.pwatIn.toFixed(2)} in): airmass holds minimal moisture.`);
    }
  }

  return notes;
}
