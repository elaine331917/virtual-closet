import { describe, expect, it } from 'vitest';
import { CACHE_MS, getCity, searchCities, setCity, todaysWeather, weatherChip, weatherLine, type City, type Deps } from './weather';

const f = (high: number, rain = 0, low = high - 10) => ({ date: '2026-12-11', high, low, rain, code: 0 });

describe('weatherChip', () => {
  it('is Rain at 50% or more when the feels-like high is above 45°F', () => {
    expect(weatherChip(f(60, 50))).toBe('rain');
    expect(weatherChip(f(46, 90))).toBe('rain');
    expect(weatherChip(f(85, 70))).toBe('rain');
    expect(weatherChip(f(60, 49))).toBe('mild');
  });

  it('counts cold and wet (feels-like 45°F or less) as Cold, so a jacket is added', () => {
    expect(weatherChip(f(45, 80))).toBe('cold');
    expect(weatherChip(f(30, 100))).toBe('cold');
  });

  it('is Hot at 80°F or more, Cold at 50°F or less, Mild in between', () => {
    expect(weatherChip(f(80))).toBe('hot');
    expect(weatherChip(f(79.9))).toBe('mild');
    expect(weatherChip(f(50.1))).toBe('mild');
    expect(weatherChip(f(50))).toBe('cold');
    expect(weatherChip(f(-5))).toBe('cold');
  });

  it('writes the form line with rounded numbers', () => {
    expect(weatherLine({ name: 'Boston' }, { date: '2026-12-11', high: 37.6, low: 24.9, rain: 2, code: 3 })).toBe(
      'Boston today: feels like 38–25°F, 2% rain → Cold',
    );
  });
});

// ── Cache and fallbacks ──

const boston: City = { name: 'Boston', label: 'Boston, Massachusetts, US', lat: 42.36, lon: -71.06, timezone: 'America/New_York' };
// 11 Dec 2026, 15:00 in Boston.
const NOON = Date.UTC(2026, 11, 11, 20, 0);

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

const forecastBody = (high = 37.6, low = 24.9, rain: number | null = 2, date = '2026-12-11') => ({
  daily: {
    time: [date],
    apparent_temperature_max: [high],
    apparent_temperature_min: [low],
    precipitation_probability_max: [rain],
    weather_code: [3],
  },
});

/** A fetch that answers with `body` and records every URL. */
function fakeFetch(body: unknown = forecastBody(), status = 200) {
  const urls: string[] = [];
  const fetch = (async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof globalThis.fetch;
  return { urls, fetch };
}

function setup(opts: { city?: City | null; online?: boolean; body?: unknown; status?: number } = {}) {
  const storage = memoryStorage();
  const net = fakeFetch(opts.body, opts.status);
  let now = NOON;
  let online = opts.online ?? true;
  const deps: Deps = { fetch: net.fetch, storage, now: () => now, online: () => online };
  if (opts.city !== null) setCity(opts.city ?? boston, deps);
  return {
    deps,
    urls: net.urls,
    storage,
    later: (ms: number) => (now += ms),
    goOffline: () => (online = false),
  };
}

describe('todaysWeather', () => {
  it('without a city, does nothing and makes no call', async () => {
    const t = setup({ city: null });
    expect(await todaysWeather(t.deps)).toMatchObject({ ok: false, reason: 'no-city' });
    expect(t.urls).toEqual([]);
  });

  it('asks Open-Meteo for today’s feels-like, rain chance and code in °F', async () => {
    const t = setup();
    const r = await todaysWeather(t.deps);
    expect(r).toMatchObject({ ok: true, chip: 'cold', cached: false, line: 'Boston today: feels like 38–25°F, 2% rain → Cold' });
    expect(t.urls).toHaveLength(1);
    const url = new URL(t.urls[0]);
    expect(url.origin).toBe('https://api.open-meteo.com');
    expect(url.searchParams.get('latitude')).toBe('42.36');
    expect(url.searchParams.get('longitude')).toBe('-71.06');
    expect(url.searchParams.get('daily')).toBe(
      'apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,weather_code',
    );
    expect(url.searchParams.get('temperature_unit')).toBe('fahrenheit');
    expect(url.searchParams.get('timezone')).toBe('auto');
  });

  it('uses the cache for an hour, then asks again', async () => {
    const t = setup();
    await todaysWeather(t.deps);
    t.later(CACHE_MS - 1);
    expect(await todaysWeather(t.deps)).toMatchObject({ ok: true, cached: true });
    expect(t.urls).toHaveLength(1);
    t.later(1);
    expect(await todaysWeather(t.deps)).toMatchObject({ ok: true, cached: false });
    expect(t.urls).toHaveLength(2);
  });

  it('uses a fresh cache offline', async () => {
    const t = setup();
    await todaysWeather(t.deps);
    t.goOffline();
    expect(await todaysWeather(t.deps)).toMatchObject({ ok: true, chip: 'cold', cached: true });
  });

  it('drops the cache when the city changes', async () => {
    const t = setup();
    await todaysWeather(t.deps);
    setCity({ name: 'Miami', label: 'Miami, Florida, US', lat: 25.77, lon: -80.19, timezone: 'America/New_York' }, t.deps);
    const r = await todaysWeather(t.deps);
    expect(r).toMatchObject({ ok: true, cached: false });
    expect(t.urls).toHaveLength(2);
    expect(t.urls[1]).toContain('latitude=25.77');
  });

  it('drops a cached forecast from yesterday (in the city’s time zone), even within the hour', async () => {
    // Fetched at 23:30 on the 10th (Boston time); it's now 00:15 on the 11th.
    const t = setup();
    t.later(-(14 * 60 + 45) * 60 * 1000);
    t.storage.setItem(
      'vc-forecast',
      JSON.stringify({ key: '42.36,-71.06', fetchedAt: t.deps.now() - 45 * 60 * 1000, forecast: { ...f(40), date: '2026-12-10' } }),
    );
    expect(await todaysWeather(t.deps)).toMatchObject({ ok: true, cached: false });
    expect(t.urls).toHaveLength(1);
  });

  it('offline with no cache: says so and makes no call', async () => {
    const t = setup({ online: false });
    expect(await todaysWeather(t.deps)).toMatchObject({ ok: false, reason: 'offline', city: boston });
    expect(t.urls).toEqual([]);
  });

  it('falls back on a server error, a broken reply, or a network failure, and caches nothing', async () => {
    for (const t of [setup({ status: 500 }), setup({ body: { daily: {} } }), setup({ body: 'nope' })]) {
      expect(await todaysWeather(t.deps)).toMatchObject({ ok: false, reason: 'error' });
      expect(t.storage.getItem('vc-forecast')).toBeNull();
    }
    const t = setup();
    t.deps.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    expect(await todaysWeather(t.deps)).toMatchObject({ ok: false, reason: 'error' });
  });

  it('treats a missing rain chance as 0%', async () => {
    const t = setup({ body: forecastBody(65, 50, null) });
    expect(await todaysWeather(t.deps)).toMatchObject({ ok: true, chip: 'mild', forecast: { rain: 0 } });
  });

  it('ignores a corrupt saved city or cache', async () => {
    const t = setup();
    t.storage.setItem('vc-forecast', '{oops');
    expect(await todaysWeather(t.deps)).toMatchObject({ ok: true, cached: false });
    t.storage.setItem('vc-city', '{oops');
    expect(getCity(t.deps)).toBeNull();
    expect(await todaysWeather(t.deps)).toMatchObject({ ok: false, reason: 'no-city' });
  });
});

describe('searchCities', () => {
  const geo = {
    results: [
      { name: 'Boston', latitude: 42.35843, longitude: -71.05977, admin1: 'Massachusetts', country_code: 'US', timezone: 'America/New_York' },
      { name: 'Boston', latitude: 52.97633, longitude: -0.02664, admin1: 'England', country_code: 'GB', timezone: 'Europe/London' },
      { name: 'Singapore', latitude: 1.28967, longitude: 103.85007, admin1: 'Singapore', country_code: 'SG', timezone: 'Asia/Singapore' },
    ],
  };

  it('labels matches as "City, Region, CC" and rounds coordinates to 2 decimals', async () => {
    const { deps, urls } = setup({ body: geo });
    const r = await searchCities(' Boston ', deps);
    expect(r).toEqual({
      ok: true,
      cities: [
        { name: 'Boston', label: 'Boston, Massachusetts, US', lat: 42.36, lon: -71.06, timezone: 'America/New_York' },
        { name: 'Boston', label: 'Boston, England, GB', lat: 52.98, lon: -0.03, timezone: 'Europe/London' },
        { name: 'Singapore', label: 'Singapore, SG', lat: 1.29, lon: 103.85, timezone: 'Asia/Singapore' },
      ],
    });
    const url = new URL(urls[0]);
    expect(url.origin).toBe('https://geocoding-api.open-meteo.com');
    expect(url.searchParams.get('name')).toBe('Boston');
    expect(url.searchParams.get('count')).toBe('5');
  });

  it('returns no matches for an unknown place or a 1-letter query', async () => {
    const t = setup({ body: {} });
    expect(await searchCities('Xyzzyville', t.deps)).toEqual({ ok: true, cities: [] });
    expect(await searchCities('B', t.deps)).toEqual({ ok: true, cities: [] });
    expect(t.urls).toHaveLength(1);
  });

  it('says so offline or on an error', async () => {
    expect(await searchCities('Boston', setup({ online: false }).deps)).toMatchObject({ ok: false });
    expect(await searchCities('Boston', setup({ status: 500 }).deps)).toMatchObject({ ok: false });
  });

  it('saving a city clears the old forecast', () => {
    const t = setup();
    t.storage.setItem('vc-forecast', '{}');
    setCity(boston, t.deps);
    expect(getCity(t.deps)).toEqual(boston);
    expect(t.storage.getItem('vc-forecast')).toBeNull();
  });
});
