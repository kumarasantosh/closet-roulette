// Weather from Open-Meteo (free, no key) reduced to the engine's inputs (spec §10.1).
import type { DayWeather } from './types';
import { addDays, today } from './dates';

const OUT_START = 8;
const OUT_END = 20;

type Hourly = {
  time: string[];
  temperature_2m: number[];
  apparent_temperature: number[];
  precipitation_probability: number[];
  wind_speed_10m: number[];
  weather_code: number[];
  uv_index: number[];
};

export function conditionFor(code: number): DayWeather['condition'] {
  if (code >= 95) return 'thunder';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 2) return 'cloudy';
  return 'clear';
}

export async function fetchForecast(lat: number, lon: number): Promise<Record<string, DayWeather>> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}` +
    `&hourly=temperature_2m,apparent_temperature,precipitation_probability,wind_speed_10m,weather_code,uv_index` +
    `&timezone=auto&forecast_days=7`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`weather ${res.status}`);
    const json = (await res.json()) as { hourly: Hourly };
    return reduceHourly(json.hourly);
  } finally {
    clearTimeout(timer);
  }
}

function reduceHourly(h: Hourly): Record<string, DayWeather> {
  const byDay: Record<string, number[]> = {};
  h.time.forEach((t, i) => {
    const d = t.slice(0, 10);
    (byDay[d] ??= []).push(i);
  });
  const nowHour = new Date().getHours();
  const todayStr = today();
  const out: Record<string, DayWeather> = {};
  for (const [date, idx] of Object.entries(byDay)) {
    const hourOf = (i: number) => Number(h.time[i].slice(11, 13));
    const win = idx.filter((i) => hourOf(i) >= OUT_START && hourOf(i) < OUT_END);
    const pick = (arr: number[], ids: number[]) => ids.map((i) => arr[i] ?? 0);
    const feelsW = pick(h.apparent_temperature, win);
    const temps = pick(h.temperature_2m, idx);
    // Weight the middle of the day a little more (commute + lunch exposure).
    const weights = win.map((i) => (hourOf(i) >= 8 && hourOf(i) <= 10) || (hourOf(i) >= 17 && hourOf(i) <= 19) ? 1.4 : 1);
    const feels = feelsW.reduce((s, v, k) => s + v * weights[k], 0) / Math.max(1, weights.reduce((a, b) => a + b, 0));
    const codes = pick(h.weather_code, win);
    const worst = codes.reduce((a, b) => (severity(b) > severity(a) ? b : a), codes[0] ?? 0);
    const nowIdx = idx.find((i) => hourOf(i) === nowHour) ?? idx[Math.floor(idx.length / 2)];
    let coldFromHour: number | undefined;
    const peak = Math.max(...feelsW);
    for (const i of win) {
      if (hourOf(i) >= 14 && (h.apparent_temperature[i] ?? 0) <= peak - 5) {
        coldFromHour = hourOf(i);
        break;
      }
    }
    const rainFrom = win.find((i) => (h.precipitation_probability[i] ?? 0) >= 50);
    out[date] = {
      date,
      tNow: Math.round(date === todayStr ? h.temperature_2m[nowIdx] : Math.max(...temps)),
      tMin: Math.round(Math.min(...temps)),
      tMax: Math.round(Math.max(...temps)),
      feels: Math.round(feels),
      feelsMin: Math.round(Math.min(...feelsW)),
      feelsMax: Math.round(Math.max(...feelsW)),
      wind: Math.round(Math.max(...pick(h.wind_speed_10m, win))),
      rain: Math.round(Math.max(...pick(h.precipitation_probability, win))),
      uv: Math.round(Math.max(...pick(h.uv_index, win))),
      code: worst,
      condition: conditionFor(worst),
      isNight: date === todayStr && (nowHour >= 20 || nowHour < 6),
      coldFromHour,
      rainFromHour: rainFrom != null ? hourOf(rainFrom) : undefined,
      source: 'live',
    };
  }
  return out;
}

function severity(code: number) {
  const c = conditionFor(code);
  return { clear: 0, cloudy: 1, fog: 2, rain: 3, snow: 4, thunder: 5 }[c];
}

/** A plausible mild day, used when there's no location or network ("Couldn't read the sky"). */
export function fallbackWeek(): Record<string, DayWeather> {
  const base = today();
  const out: Record<string, DayWeather> = {};
  const pattern = [
    [17, 12, 22, 14, 10, 18, 3, 'cloudy'],
    [19, 13, 23, 12, 20, 15, 2, 'clear'],
    [14, 10, 17, 22, 70, 9, 1, 'rain'],
    [12, 8, 15, 28, 30, 6, 2, 'cloudy'],
    [21, 15, 25, 8, 5, 20, 5, 'clear'],
    [23, 17, 27, 6, 10, 24, 6, 'clear'],
    [16, 11, 19, 18, 40, 13, 3, 'cloudy'],
  ] as const;
  for (let i = -7; i < 7; i++) {
    const d = addDays(base, i);
    const [t, mn, mx, wind, rain, feels, uv, cond] = pattern[(i + 70) % 7];
    out[d] = {
      date: d, tNow: t, tMin: mn, tMax: mx, feels, feelsMin: feels - 4, feelsMax: feels + 3,
      wind, rain, uv, code: cond === 'rain' ? 61 : cond === 'cloudy' ? 3 : 0, condition: cond,
      isNight: false, coldFromHour: mx - mn >= 7 ? 17 : undefined, rainFromHour: rain >= 50 ? 15 : undefined,
      source: 'fallback',
    };
  }
  return out;
}

export function windWord(kmh: number) {
  if (kmh >= 35) return 'blustery';
  if (kmh >= 20) return 'breezy';
  if (kmh >= 10) return 'a light breeze';
  return 'still';
}

export function toUnits(c: number, units: 'metric' | 'imperial') {
  return units === 'imperial' ? Math.round(c * 1.8 + 32) : Math.round(c);
}
