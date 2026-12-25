import { useState, type FormEvent } from 'react';
import {
  Cloud,
  CloudRain,
  CloudSnow,
  Compass,
  Droplets,
  Gauge,
  RefreshCw,
  Search,
  Sun,
  Wind,
} from 'lucide-react';
import type { PanelId, PanelState, WeatherSnapshot } from '../../shared/types';
import { HudPanel } from './HudPanel';

interface WeatherGeoPanelProps {
  weather: WeatherSnapshot | null;
  loading: boolean;
  error: string | null;
  state: PanelState;
  onStateChange: (panel: PanelId, nextState: PanelState) => void;
  onRefreshCurrent: () => void;
  onSearchCity: (city: string) => void;
}

function renderConditionIcon(code: number) {
  if (code >= 71 && code <= 86) {
    return <CloudSnow className="h-6 w-6 text-cyan-200" />;
  }
  if (code >= 51 && code <= 67) {
    return <CloudRain className="h-6 w-6 text-sky-300" />;
  }
  if (code === 0 || code === 1) {
    return <Sun className="h-6 w-6 text-amber-300" />;
  }
  return <Cloud className="h-6 w-6 text-cyan-300" />;
}

export function WeatherGeoPanel({
  weather,
  loading,
  error,
  state,
  onStateChange,
  onRefreshCurrent,
  onSearchCity,
}: WeatherGeoPanelProps) {
  const [cityInput, setCityInput] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = cityInput.trim();
    if (!trimmed) return;
    onSearchCity(trimmed);
    setCityInput('');
  };

  return (
    <HudPanel
      id="weather"
      title="Weather & Geolocation"
      subtitle={weather ? weather.locationName : 'Atmospheric scan ready'}
      state={state}
      onStateChange={onStateChange}
      headerExtra={
        <button
          type="button"
          onClick={onRefreshCurrent}
          disabled={loading}
          aria-label="Refresh weather and geolocation"
          className="flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-cyan-500/15 hover:text-cyan-200 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      }
    >
      {error && (
        <p className="mb-3 rounded border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
          {error}
        </p>
      )}

      {loading && !weather ? (
        <div className="py-6 text-center font-mono text-xs text-cyan-300/80">
          Acquiring GPS coordinates and atmospheric telemetry...
        </div>
      ) : weather ? (
        <div>
          <div className="flex items-start justify-between gap-3 border-b border-cyan-400/15 pb-3">
            <div>
              <div className="flex items-baseline gap-1 font-mono tabular-nums">
                <span className="text-3xl font-semibold text-cyan-100 hud-glow-cyan">
                  {weather.temperatureC.toFixed(1)}
                </span>
                <span className="text-sm text-cyan-300/80">°C</span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-cyan-200">
                {weather.conditionLabel}
              </p>
              <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                Feels {weather.apparentTemperatureC.toFixed(1)}°C ·{' '}
                {weather.source === 'geolocation'
                  ? 'GPS Live'
                  : weather.source === 'manual'
                    ? 'City Lookup'
                    : 'Fallback'}
              </p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-md border border-cyan-400/25 bg-cyan-500/10">
              {renderConditionIcon(weather.weatherCode)}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
            <div className="rounded bg-slate-950/60 px-2 py-1.5">
              <div className="flex items-center gap-1 text-slate-400">
                <Droplets className="h-3 w-3 text-cyan-400/80" />
                <span>Hum</span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-cyan-100">
                {weather.humidityPercent}%
              </p>
            </div>

            <div className="rounded bg-slate-950/60 px-2 py-1.5">
              <div className="flex items-center gap-1 text-slate-400">
                <Wind className="h-3 w-3 text-cyan-400/80" />
                <span>Wind</span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-cyan-100">
                {weather.windSpeedKmh} km/h
              </p>
            </div>

            <div className="rounded bg-slate-950/60 px-2 py-1.5">
              <div className="flex items-center gap-1 text-slate-400">
                <Gauge className="h-3 w-3 text-cyan-400/80" />
                <span>Press</span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-cyan-100">
                {weather.pressureHpa !== null ? `${weather.pressureHpa}` : '—'}
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
            <Compass className="h-3.5 w-3.5 hud-accent-text opacity-80 shrink-0" />
            <span className="truncate">
              {Math.abs(weather.latitude).toFixed(4)}° {weather.latitude >= 0 ? 'N' : 'S'},{' '}
              {Math.abs(weather.longitude).toFixed(4)}° {weather.longitude >= 0 ? 'E' : 'W'}
            </span>
          </div>
        </div>
      ) : (
        <p className="py-3 text-xs text-slate-400">
          No weather reading yet. Refresh location or enter a city below.
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <label className="sr-only" htmlFor="weather-city-input">
          Lookup city weather
        </label>
        <input
          id="weather-city-input"
          type="text"
          value={cityInput}
          onChange={(e) => setCityInput(e.target.value)}
          placeholder="Search city..."
          className="min-w-0 flex-1 rounded border border-cyan-400/20 bg-slate-950/70 px-2.5 py-1.5 text-xs text-cyan-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Lookup city weather"
          className="inline-flex h-7 items-center justify-center rounded border border-cyan-400/35 bg-cyan-500/15 px-2.5 text-cyan-100 transition-colors hover:bg-cyan-500/25 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
        >
          <Search className="h-3.5 w-3.5" />
        </button>
      </form>
    </HudPanel>
  );
}
