import WeatherCard from '@/components/weather/WeatherCard';
import ForecastStrip from '@/components/weather/ForecastStrip';
import WeatherAttribution from '@/components/weather/WeatherAttribution';
import { MESSAGES } from '@/lib/messages';

export function ForecastArea({ state, weather }) {
  if (state !== 'forecast') {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-card">
        <p className="text-navy-500">{state === 'passed' ? MESSAGES.M40a : MESSAGES.M40}</p>
      </div>
    );
  }
  if (weather.error) {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-card">
        <p className="text-red-700">{MESSAGES.M36}</p>
      </div>
    );
  }
  // No data and no error yet: the request starts one render after the trip arrives.
  if (weather.isLoading || !weather.data) {
    return <div className="h-40 animate-pulse rounded-2xl bg-white p-6 shadow-card" />;
  }
  return (
    <>
      <WeatherCard data={weather.data} />
      <ForecastStrip daily={weather.data.daily} />
      <WeatherAttribution />
    </>
  );
}
