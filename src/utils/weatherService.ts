import { describeWeatherCode } from '../../shared/jarvisCore';
import type { WeatherSnapshot } from '../../shared/types';

interface OpenMeteoForecastResponse {
  current?: {
    temperature_2m?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    wind_speed_10m?: number;
    pressure_msl?: number;
    weather_code?: number;
    is_day?: number;
  };
}

interface OpenMeteoGeocodeResponse {
  results?: Array<{
    name: string;
    admin1?: string;
    country_code?: string;
    latitude: number;
    longitude: number;
  }>;
}

export async function fetchWeatherByCoords(
  latitude: number,
  longitude: number,
  locationName: string,
  source: WeatherSnapshot['source']
): Promise<WeatherSnapshot> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(latitude.toFixed(4))}` +
    `&longitude=${encodeURIComponent(longitude.toFixed(4))}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,pressure_msl,weather_code,is_day' +
    '&temperature_unit=celsius&wind_speed_unit=kmh&timezone=auto';

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Weather telemetry failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as OpenMeteoForecastResponse;
  const current = data.current;
  if (!current || typeof current.temperature_2m !== 'number') {
    throw new Error('Weather service returned incomplete atmospheric data.');
  }

  const code = typeof current.weather_code === 'number' ? current.weather_code : 0;

  return {
    locationName,
    latitude,
    longitude,
    temperatureC: Math.round(current.temperature_2m * 10) / 10,
    apparentTemperatureC:
      typeof current.apparent_temperature === 'number'
        ? Math.round(current.apparent_temperature * 10) / 10
        : Math.round(current.temperature_2m * 10) / 10,
    humidityPercent:
      typeof current.relative_humidity_2m === 'number'
        ? Math.round(current.relative_humidity_2m)
        : 0,
    windSpeedKmh:
      typeof current.wind_speed_10m === 'number'
        ? Math.round(current.wind_speed_10m * 10) / 10
        : 0,
    pressureHpa:
      typeof current.pressure_msl === 'number' ? Math.round(current.pressure_msl) : null,
    conditionLabel: describeWeatherCode(code),
    weatherCode: code,
    isDay: current.is_day !== 0,
    updatedAt: new Date().toISOString(),
    source,
  };
}

export async function fetchWeatherByCity(cityQuery: string): Promise<WeatherSnapshot> {
  const geoUrl =
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityQuery.trim())}` +
    '&count=1&language=en&format=json';

  const res = await fetch(geoUrl);
  if (!res.ok) {
    throw new Error(`Location lookup failed (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as OpenMeteoGeocodeResponse;
  const match = data.results?.[0];
  if (!match) {
    throw new Error(`No coordinates found for "${cityQuery}".`);
  }
  const labelParts = [match.name, match.admin1 || match.country_code].filter(Boolean);
  return fetchWeatherByCoords(
    match.latitude,
    match.longitude,
    labelParts.join(', '),
    'manual'
  );
}

export async function resolveBrowserLocationAndWeather(): Promise<WeatherSnapshot> {
  if ('geolocation' in navigator) {
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 6500,
          maximumAge: 300_000,
        });
      });

      const { latitude, longitude } = position.coords;
      return await fetchWeatherByCoords(
        latitude,
        longitude,
        'Local Coordinates',
        'geolocation'
      );
    } catch {
      // Fall back gracefully if permission is denied or unavailable.
    }
  }

  return fetchWeatherByCoords(34.0259, -118.7798, 'Malibu, CA (Fallback)', 'fallback');
}
