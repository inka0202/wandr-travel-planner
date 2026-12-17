import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { downloadReport } from '@/api/reports';
import { MESSAGES } from '@/lib/messages';
import {
  REPORT_TEXT as T,
  bucketLabel,
  formatDay,
  formatMonth,
  formatPeriod,
} from '@/lib/reportText';
import { placeLine } from '@/lib/reports';

const SEARCHES_BY = {
  day: MESSAGES.SEARCHES_BY_DAY,
  week: MESSAGES.SEARCHES_BY_WEEK,
  month: MESSAGES.SEARCHES_BY_MONTH,
};

function BarChart({ items, summary }) {
  const max = Math.max(...items.map((i) => i.count), 1);
  return (
    <figure role="img" aria-label={summary} className="mt-4">
      <div className="flex h-40 items-end gap-px border-b border-navy-100" aria-hidden="true">
        {items.map((item, i) => (
          <div key={i} className="flex h-full min-w-0 flex-1 items-end justify-center">
            <div
              className="w-full max-w-9 rounded-t-sm bg-orange-600"
              style={{ height: `${(item.count / max) * 100}%` }}
            />
          </div>
        ))}
      </div>
    </figure>
  );
}

function Table({ headers, rows }) {
  return (
    <div className="mt-4 max-h-96 overflow-auto rounded-lg border border-navy-100">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-cream text-navy-700">
          <tr>
            {headers.map((h, i) => (
              <th key={h} scope="col" className={`px-3 py-2 ${i ? 'text-right' : 'text-left'}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells) => (
            <tr key={cells[0]} className="border-t border-navy-100">
              {cells.map((cell, i) => (
                <td
                  key={i}
                  className={`whitespace-nowrap px-3 py-1.5 text-navy-900 ${i ? 'text-right' : ''}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Downloads({ query }) {
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);

  const download = async (format) => {
    setPending(format);
    setError(null);
    try {
      await downloadReport(query, format);
    } catch (err) {
      setError(err?.response ? MESSAGES.M96 : MESSAGES.CONNECTION_ERROR);
    } finally {
      setPending(null);
    }
  };

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row">
        {[
          ['pdf', MESSAGES.DOWNLOAD_PDF],
          ['csv', MESSAGES.DOWNLOAD_CSV],
        ].map(([format, label]) => (
          <Button
            key={format}
            variant="secondary"
            className="min-h-11 w-full sm:w-auto"
            disabled={pending !== null}
            onClick={() => download(format)}
          >
            {pending === format ? MESSAGES.PREPARING : label}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function ReportView({ report, query }) {
  const { summary, grouping } = report;
  const period = formatPeriod(report.from, report.to);
  const busiest = summary.busiestDay
    ? `${formatDay(summary.busiestDay.day)} (${summary.busiestDay.count})`
    : '—';

  return (
    <section className="space-y-8 rounded-2xl bg-white p-6 shadow-card sm:p-8">
      <div>
        <h2 className="break-words font-serif text-2xl text-navy-900">{placeLine(query)}</h2>
        <p className="mt-1 text-navy-600">{period}</p>
        {report.firstDay && (
          <p className="text-navy-600">{T.DATA_FROM(formatDay(report.firstDay))}</p>
        )}
      </div>

      <dl className="grid gap-4 sm:grid-cols-3">
        {[
          [T.TOTAL, summary.total],
          [T.AVERAGE, summary.dailyAverage.toFixed(1)],
          [T.BUSIEST, busiest],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-cream p-4">
            <dt className="text-sm text-navy-600">{label}</dt>
            <dd className="mt-1 text-xl font-medium text-navy-900">{value}</dd>
          </div>
        ))}
      </dl>

      {summary.total === 0 ? (
        <p role="status" className="text-navy-800">
          {MESSAGES.M97(query.name)}
        </p>
      ) : (
        <>
          <div>
            <h3 className="font-serif text-xl text-navy-900">{T.OVER_TIME}</h3>
            <p className="text-sm text-navy-600">{T.GROUPING[grouping]}</p>
            <BarChart
              items={report.overTime}
              summary={MESSAGES.CHART_SUMMARY(SEARCHES_BY[grouping], period, summary.total)}
            />
            <Table
              headers={[T.BUCKET_HEADER[grouping], T.SEARCHES]}
              rows={report.overTime.map((b) => [bucketLabel(b, grouping), b.count])}
            />
          </div>

          <div>
            <h3 className="font-serif text-xl text-navy-900">{T.PLAN_TO_GO}</h3>
            <BarChart
              items={report.travelMonths}
              summary={MESSAGES.CHART_SUMMARY(
                MESSAGES.SEARCHES_BY_TRAVEL_MONTH,
                period,
                summary.total,
              )}
            />
            <Table
              headers={[T.TRAVEL_MONTH, T.SEARCHES, T.SHARE]}
              rows={report.travelMonths.map((m) => [
                m.month ? formatMonth(m.month) : T.NO_DATES,
                m.count,
                `${m.share}%`,
              ])}
            />
          </div>
        </>
      )}

      <p className="text-sm text-navy-600">{T.NOTE}</p>
      <Downloads query={query} />
    </section>
  );
}
