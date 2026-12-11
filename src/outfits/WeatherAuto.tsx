import { useEffect, useId, useState } from 'react';
import type { Weather } from '../db';
import { getCity, searchCities, setCity, todaysWeather, type City, type WeatherResult } from '../weather';

/**
 * Under the Weather chips: today's forecast line for the saved city, and the link to set or change the city.
 * Calls `onChip` once a forecast arrives (from the 1-hour cache or Open-Meteo); `fresh` is true when the
 * user just picked a city, so its chip should win over one they tapped.
 */
export default function WeatherAuto({ onChip }: { onChip: (chip: Weather, fresh: boolean) => void }) {
  const [city, setSaved] = useState<City | null>(() => getCity());
  const [wx, setWx] = useState<WeatherResult | null>(null);
  const [picking, setPicking] = useState(false);
  /** Bumps when a city is picked, so the forecast reloads and its chip is applied. */
  const [picked, setPicked] = useState(0);

  useEffect(() => {
    if (!city) return;
    let live = true;
    setWx(null);
    void todaysWeather().then((r) => {
      if (!live) return;
      setWx(r);
      if (r.ok) onChip(r.chip, picked > 0);
    });
    return () => {
      live = false;
    };
    // onChip changes every render; only the city (and a new pick) should reload the forecast.
  }, [city, picked]);

  if (picking)
    return (
      <CitySearch
        onCancel={() => setPicking(false)}
        onPick={(c) => {
          setCity(c);
          setSaved(c);
          setPicked((n) => n + 1);
          setPicking(false);
        }}
      />
    );

  return (
    <div className="weather-auto">
      {city && (
        <p className="muted small" role="status">
          {!wx ? `Checking ${city.name} weather…` : wx.ok ? wx.line : wx.message}
        </p>
      )}
      <button type="button" className="text-button start" onClick={() => setPicking(true)}>
        {city ? `${city.name} · Change` : 'Set your city'}
      </button>
    </div>
  );
}

function CitySearch({ onPick, onCancel }: { onPick: (c: City) => void; onCancel: () => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<City[] | null>(null);
  const [error, setError] = useState('');
  const labelId = useId();

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) {
      setError('Type at least 2 letters.');
      setResults(null);
      return;
    }
    setBusy(true);
    setError('');
    const r = await searchCities(q);
    setBusy(false);
    if (r.ok) setResults(r.cities);
    else {
      setResults(null);
      setError(r.message);
    }
  }

  return (
    <div className="city-search">
      <form className="stack tight" onSubmit={search} role="search" aria-labelledby={labelId}>
        <label id={labelId} htmlFor={`${labelId}-q`} className="small muted">
          Your city, for today’s weather. Only its rough location is sent to Open-Meteo.
        </label>
        <div className="row">
          <input
            id={`${labelId}-q`}
            className="input"
            type="search"
            enterKeyHint="search"
            autoComplete="address-level2"
            placeholder="e.g. Boston"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
          />
          <button className="button secondary" disabled={busy}>
            {busy ? 'Searching…' : 'Search'}
          </button>
        </div>
      </form>
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      {results && results.length === 0 && (
        <p className="muted small" role="status">
          No places found. Check the spelling, or try a nearby bigger city.
        </p>
      )}
      {results && results.length > 0 && (
        <ul className="city-results" aria-label="Matching places">
          {results.map((c) => (
            <li key={`${c.lat},${c.lon}`}>
              <button type="button" onClick={() => onPick(c)}>
                {c.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="text-button start" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
