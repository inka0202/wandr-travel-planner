import { useState } from 'react';
import { geocodeCity } from '@/api/geocode';
import { Button } from '@/components/ui/Button';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { placeLine } from '@/lib/reports';

// Geocoding runs on Find, not on every keystroke: each lookup uses the shared budget.
export function CityPicker({ city, onPick }) {
  const [text, setText] = useState(city ? placeLine(city) : '');
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  const find = async (event) => {
    event.preventDefault();
    const query = text.trim();
    if (!query) return;
    setPending(true);
    setError(null);
    setResults(null);
    try {
      const found = (await geocodeCity(query)).filter((r) => r.placeId);
      setResults(found);
      if (!found.length) setError(MESSAGES.M38(query));
    } catch (err) {
      setError(errorMessage(err, { on: 'search', destination: query }));
    } finally {
      setPending(false);
    }
  };

  const pick = (result) => {
    const picked = {
      place: result.placeId,
      name: result.name,
      region: result.admin1 ?? null,
      country: result.country ?? null,
    };
    setText(placeLine(picked));
    setResults(null);
    onPick(picked);
  };

  return (
    <div>
      <form onSubmit={find} className="flex flex-col gap-2 sm:flex-row sm:items-end" noValidate>
        <div className="flex-1 space-y-1.5">
          <label htmlFor="report-city" className="block text-sm font-medium text-navy-700">
            {MESSAGES.CITY}
          </label>
          <input
            id="report-city"
            type="search"
            autoComplete="off"
            placeholder={MESSAGES.CITY_PLACEHOLDER}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="block w-full rounded-lg border-navy-200 shadow-soft focus:border-orange-600 focus:ring-orange-600"
          />
        </div>
        <Button type="submit" variant="secondary" className="min-h-11" disabled={pending}>
          {pending ? MESSAGES.LOADING : MESSAGES.CITY_SEARCH}
        </Button>
      </form>

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {results?.length > 0 && (
        <fieldset className="mt-3 rounded-lg border border-navy-100 p-2">
          <legend className="sr-only">{MESSAGES.CITY}</legend>
          {results.map((result) => (
            <label
              key={result.placeId}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-cream"
            >
              <input
                type="radio"
                name="report-city-result"
                className="text-orange-600 focus:ring-orange-600"
                onChange={() => pick(result)}
              />
              <span className="text-navy-900">
                {placeLine({ name: result.name, region: result.admin1, country: result.country })}
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
