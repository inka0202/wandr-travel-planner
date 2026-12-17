// WMO Weather interpretation codes → human-readable text
// https://open-meteo.com/en/docs#weathervariables
// The browser has a copy of WMO_CODES in client/src/lib/openMeteo.js (decision 0003).
// Keep this file pure (no env, no npm imports): client/test/openMeteo.parity.test.js
// imports it by relative path, outside the server package.

export const WMO_CODES = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  56: 'Light freezing drizzle',
  57: 'Dense freezing drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snowfall',
  73: 'Moderate snowfall',
  75: 'Heavy snowfall',
  77: 'Snow grains',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Slight snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

export const SNOW_CODES = Object.freeze([71, 73, 75, 77, 85, 86]);
export const STORM_CODES = Object.freeze([95, 96, 99]);

export const wmoCodeToText = (code) => WMO_CODES[code] ?? 'Unknown';
