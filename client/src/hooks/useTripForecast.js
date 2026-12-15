import { useFetch } from '@/hooks/useFetch';
import { getWeather } from '@/api/weather';
import { forecastState } from '@/lib/tripView';

export function useTripForecast(trip) {
  const state = trip ? forecastState(trip) : null;
  const weather = useFetch(
    () =>
      getWeather({
        lat: trip.destination.latitude,
        lng: trip.destination.longitude,
        tz: 'auto',
      }),
    [trip?.destination.latitude, trip?.destination.longitude],
    { skip: state !== 'forecast' },
  );
  return { state, weather };
}
