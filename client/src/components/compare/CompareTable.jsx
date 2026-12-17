import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { best, comfortDistance, placesText, weightedRating } from '@/lib/compare';
import { fmtRange } from '@/lib/dates';
import { ratingAlt, ratingLine } from '@/lib/ratings';
import { roleLabel } from '@/lib/sharing';
import { MESSAGES } from '@/lib/messages';

const NOTE = { later: MESSAGES.M40, passed: MESSAGES.M40a, error: MESSAGES.M36 };

function ColumnHeader({ trip, onRemove }) {
  const remove = onRemove && (
    <Button
      variant="ghost"
      size="sm"
      className="min-h-11"
      aria-label={MESSAGES.REMOVE_FROM_COMPARISON}
      onClick={() => onRemove(trip._id)}
    >
      {MESSAGES.REMOVE}
    </Button>
  );
  if (trip.gone) {
    return (
      <th scope="col" className="min-w-40 p-4 align-top font-normal">
        <p className="text-navy-700">{MESSAGES.M21}</p>
        {remove && <div className="mt-2">{remove}</div>}
      </th>
    );
  }
  const { name, country } = trip.destination;
  return (
    <th scope="col" className="min-w-40 p-4 text-left align-top font-normal">
      <span className="line-clamp-2 font-serif text-lg text-navy-900">{trip.title || name}</span>
      <span className="block text-xs text-navy-700">
        {[name, country].filter(Boolean).join(', ')}
      </span>
      <span className="block text-xs text-navy-700">{fmtRange(trip.startDate, trip.endDate)}</span>
      {trip.role !== 'owner' && (
        <span className="block text-xs font-medium text-navy-700">
          {MESSAGES.SHARED_BY(trip.ownerName || MESSAGES.OWNER_NO_NAME)} · {roleLabel(trip.role)}
        </span>
      )}
      <span className="mt-2 flex flex-wrap gap-1">
        <Link
          to={`/trips/${trip._id}`}
          className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'min-h-11' })}
        >
          {MESSAGES.OPEN_TRIP}
        </Link>
        {remove}
      </span>
    </th>
  );
}

function Cell({ isBest, children }) {
  return (
    <td className={clsx('p-4 align-top', isBest && 'bg-orange-50')}>
      {children}
      {isBest && (
        <span className="ml-2 inline-block rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
          {MESSAGES.BEST}
        </span>
      )}
    </td>
  );
}

function weatherContent(cell, value) {
  if (cell.state === 'loading') {
    return <span className="block h-5 w-20 animate-pulse rounded bg-navy-100" />;
  }
  if (cell.state !== 'forecast') {
    return (
      <span className={cell.state === 'error' ? 'text-red-700' : 'text-navy-700'}>
        {NOTE[cell.state]}
      </span>
    );
  }
  return (
    <>
      {value}
      {cell.days < cell.total && (
        <span className="block text-xs text-navy-700">
          {MESSAGES.FORECAST_PART(cell.days, cell.total)}
        </span>
      )}
    </>
  );
}

// columns: the trips in order; weather: one weatherCell per column (null for a gone trip).
export function CompareTable({ columns, weather, comfort, onRemove }) {
  const forecast = (i) => (weather[i]?.state === 'forecast' ? weather[i] : null);
  const averages = columns.map((t) => (t.gone ? null : weightedRating(t.ratings)));

  const rows = [
    {
      name: MESSAGES.ROW_TEMPERATURE,
      hint: MESSAGES.COMPARE_COMFORT(comfort.min, comfort.max),
      values: columns.map((_, i) => forecast(i) && comfortDistance(forecast(i).high, comfort)),
      render: (t, i) =>
        weatherContent(
          weather[i],
          <>
            <span aria-hidden="true">{MESSAGES.TEMP_CELL(weather[i].high, weather[i].low)}</span>
            <span className="sr-only">{MESSAGES.TEMP_LABEL(weather[i].high, weather[i].low)}</span>
          </>,
        ),
    },
    {
      name: MESSAGES.ROW_RAIN,
      values: columns.map((_, i) => forecast(i)?.rain ?? null),
      render: (t, i) => weatherContent(weather[i], MESSAGES.RAIN_CELL(weather[i].rain)),
    },
    {
      name: MESSAGES.ROW_WIND,
      values: columns.map((_, i) => forecast(i)?.wind ?? null),
      render: (t, i) => weatherContent(weather[i], MESSAGES.WIND_CELL(weather[i].wind)),
    },
    {
      name: MESSAGES.ROW_ATTRACTIONS,
      higher: true,
      values: columns.map((t) => (t.gone ? null : t.attractionCount)),
      render: (t) => placesText(t.attractionCount),
    },
    {
      name: MESSAGES.ROW_RATING,
      higher: true,
      values: averages,
      render: (t, i) => {
        if (averages[i] == null) return MESSAGES.NO_RATINGS;
        const summary = { average: averages[i], count: t.ratings.count };
        return (
          <>
            <span aria-hidden="true">{ratingLine(summary)}</span>
            <span className="sr-only">{ratingAlt(summary)}</span>
            <span className="block text-xs text-navy-700">
              {MESSAGES.RATED_PLACES(t.ratings.ratedPlaces, t.attractionCount)}
            </span>
          </>
        );
      },
    },
  ];

  return (
    <div className="relative overflow-x-auto rounded-2xl bg-white shadow-card">
      <table className="w-full border-collapse text-left text-sm text-navy-900">
        <caption className="sr-only">{MESSAGES.COMPARE_TRIPS}</caption>
        <thead>
          <tr>
            <td className="sticky left-0 z-10 w-28 bg-white sm:w-44" />
            {columns.map((trip) => (
              <ColumnHeader key={trip._id} trip={trip} onRemove={onRemove} />
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const winners = best(row.values, { higher: row.higher });
            return (
              <tr key={row.name} className="border-t border-navy-100">
                <th
                  scope="row"
                  className="sticky left-0 z-10 w-28 bg-white p-4 align-top font-medium sm:w-44"
                >
                  {row.name}
                  {row.hint && (
                    <span className="block text-xs font-normal text-navy-700">{row.hint}</span>
                  )}
                </th>
                {columns.map((trip, i) =>
                  trip.gone ? (
                    <td key={trip._id} />
                  ) : (
                    <Cell key={trip._id} isBest={winners.has(i)}>
                      {row.render(trip, i)}
                    </Cell>
                  ),
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
