/**
 * Weather auto-fill for the New outfit form. Open-Meteo is called straight from the browser
 * (no key, CORS open); only the saved city's rounded coordinates are sent.
 * Never throws: with no city, offline or on any error the form keeps working by hand.
 */
import type { Weather } from './db';

/** Where the chip lines are drawn. One place, so they're easy to tune after using it. */
export const THRESHOLDS = {
  /** Rain at this chance of rain (%) or more… */
  rainChance: 50,
  /** …when the feels-like high is above this (°F). Colder and wet (snow, freezing rain) counts as Cold. */
  rainAbove: 45,
  /** Hot at a feels-like high of this or more (°F). */
  hot: 80,
  /** Cold at a feels-like high of this or less (°F). */
  cold: 50,
};

/** Today's forecast for a city, in °F and %. */
export interface Forecast {
  /** The city's local date, YYYY-MM-DD. */
  date: string;
  /** Feels-like high and low. */
  high: number;
  low: number;
  /** Chance of rain (precipitation of any kind), 0–100. */
  rain: number;
  /** WMO weather code. */
  code: number;
}

export interface City {
  /** "Boston" */
  name: string;
  /** "Boston, Massachusetts, US" */
  label: string;
  /** Rounded to 2 decimals (about 1 km), which is all a forecast needs. */
  lat: number;
  lon: number;
  timezone: string;
}

/** The chip a forecast stands for. */
export function weatherChip(f: Pick<Forecast, 'high' | 'rain'>): Weather {
  const t = THRESHOLDS;
  if (f.rain >= t.rainChance && f.high > t.rainAbove) return 'rain';
  if (f.high >= t.hot) return 'hot';
  if (f.high <= t.cold) return 'cold';
  return 'mild';
}

const CHIP_LABEL: Record<Weather, string> = { hot: 'Hot', mild: 'Mild', cold: 'Cold', rain: 'Rain' };

/** "Boston today: feels like 38–25°F, 2% rain → Cold" */
export function weatherLine(city: Pick<City, 'name'>, f: Forecast): string {
  return `${city.name} today: feels like ${Math.round(f.high)}–${Math.round(f.low)}°F, ${Math.round(f.rain)}% rain → ${CHIP_LABEL[weatherChip(f)]}`;
}

// ── Storage and network, injectable for tests ──

export interface Deps {
  fetch: typeof fetch;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  now: () => number;
  online: () => boolean;
}

/** Fills in the browser's own fetch, localStorage, clock and online flag for anything not passed. */
const withDefaults = (d: Partial<Deps>): Deps => ({
  fetch: d.fetch ?? ((...a) => fetch(...a)),
  storage: d.storage ?? localStorage,
  now: d.now ?? Date.now,
  online: d.online ?? (() => navigator.onLine),
});

const CITY_KEY = 'vc-city';
const CACHE_KEY = 'vc-forecast';
export const CACHE_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 8_000;

function readJson<T>(storage: Deps['storage'], key: string): T | null {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function getCity(deps: Partial<Deps> = {}): City | null {
  const c = readJson<City>(deps.storage ?? localStorage, CITY_KEY);
  return c && typeof c.lat === 'number' && typeof c.lon === 'number' && c.name ? c : null;
}

export function setCity(city: City, deps: Partial<Deps> = {}) {
  const storage = deps.storage ?? localStorage;
  storage.setItem(CITY_KEY, JSON.stringify(city));
  storage.removeItem(CACHE_KEY);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export type CitySearch = { ok: true; cities: City[] } | { ok: false; message: string };

/** Up to 5 places matching what was typed, via Open-Meteo geocoding. */
export async function searchCities(query: string, deps: Partial<Deps> = {}): Promise<CitySearch> {
  const d = withDefaults(deps);
  const q = query.trim();
  if (q.length < 2) return { ok: true, cities: [] };
  if (!d.online()) return { ok: false, message: 'You’re offline. Try again once you’re connected.' };
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`;
    const res = await d.fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(String(res.status));
    const body = (await res.json()) as { results?: Record<string, unknown>[] };
    const cities = (body.results ?? [])
      .filter((r) => typeof r.latitude === 'number' && typeof r.longitude === 'number' && typeof r.name === 'string')
      .slice(0, 5)
      .map((r): City => {
        const name = r.name as string;
        const region = typeof r.admin1 === 'string' && r.admin1 !== name ? r.admin1 : '';
        const country = typeof r.country_code === 'string' ? r.country_code : '';
        return {
          name,
          label: [name, region, country].filter(Boolean).join(', '),
          lat: round2(r.latitude as number),
          lon: round2(r.longitude as number),
          timezone: typeof r.timezone === 'string' ? r.timezone : 'auto',
        };
      });
    return { ok: true, cities };
  } catch {
    return { ok: false, message: 'City search isn’t working right now. Try again later.' };
  }
}

export type WeatherResult =
  | { ok: true; city: City; forecast: Forecast; chip: Weather; line: string; cached: boolean }
  | { ok: false; reason: 'no-city' | 'offline' | 'error'; city: City | null; message: string };

interface Cached {
  key: string;
  fetchedAt: number;
  forecast: Forecast;
}

const cityKey = (c: City) => `${c.lat},${c.lon}`;

/** The city's local date as YYYY-MM-DD (en-CA formats dates that way). */
function localDate(now: number, timezone: string): string | null {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return null;
  }
}

/** A cached forecast younger than an hour, for this city, for the city's today. */
function fromCache(d: Deps, city: City): Forecast | null {
  const c = readJson<Cached>(d.storage, CACHE_KEY);
  if (!c || c.key !== cityKey(city)) return null;
  const age = d.now() - c.fetchedAt;
  if (age < 0 || age >= CACHE_MS) return null;
  const today = localDate(d.now(), city.timezone);
  if (today && c.forecast.date !== today) return null;
  return c.forecast;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Today's weather for the saved city: from the 1-hour cache, else from Open-Meteo. */
export async function todaysWeather(deps: Partial<Deps> = {}): Promise<WeatherResult> {
  const d = withDefaults(deps);
  const city = getCity(d);
  if (!city) return { ok: false, reason: 'no-city', city: null, message: '' };
  const ok = (forecast: Forecast, cached: boolean): WeatherResult => ({
    ok: true,
    city,
    forecast,
    chip: weatherChip(forecast),
    line: weatherLine(city, forecast),
    cached,
  });

  const hit = fromCache(d, city);
  if (hit) return ok(hit, true);
  if (!d.online()) return { ok: false, reason: 'offline', city, message: 'You’re offline, so pick the weather yourself.' };

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}` +
      '&daily=apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,weather_code' +
      '&temperature_unit=fahrenheit&timezone=auto&forecast_days=1';
    const res = await d.fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(String(res.status));
    const body = (await res.json()) as { daily?: Record<string, unknown[]> };
    const day = body.daily ?? {};
    const high = num(day.apparent_temperature_max?.[0]);
    const low = num(day.apparent_temperature_min?.[0]);
    const date = day.time?.[0];
    if (high === null || low === null || typeof date !== 'string') throw new Error('bad forecast');
    const forecast: Forecast = {
      date,
      high,
      low,
      // Some places have no rain chance in the model: treat it as none.
      rain: num(day.precipitation_probability_max?.[0]) ?? 0,
      code: num(day.weather_code?.[0]) ?? 0,
    };
    try {
      d.storage.setItem(CACHE_KEY, JSON.stringify({ key: cityKey(city), fetchedAt: d.now(), forecast } satisfies Cached));
    } catch {
      // Storage full or blocked: still use today's answer.
    }
    return ok(forecast, false);
  } catch {
    return { ok: false, reason: 'error', city, message: 'Couldn’t get the weather, so pick it yourself.' };
  }
}
