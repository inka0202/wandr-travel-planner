import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { getReport, getReportRange } from '@/api/reports';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { ResendVerification } from '@/components/auth/ResendVerification';
import { CityPicker } from '@/components/reports/CityPicker';
import { ReportView } from '@/components/reports/ReportView';
import { MESSAGES } from '@/lib/messages';
import {
  DEFAULT_PRESET,
  PRESETS,
  customError,
  periodKind,
  presetPeriod,
  readReportQuery,
  reportQueryString,
} from '@/lib/reports';

const codeOf = (err) => err?.response?.data?.error?.code;

function Notice({ children }) {
  return <div className="rounded-2xl bg-white p-8 text-navy-800 shadow-card">{children}</div>;
}

function LoadError({ error, retry }) {
  if (!error.response) return <p role="alert">{MESSAGES.CONNECTION_ERROR}</p>;
  if (codeOf(error) === 'RATE_LIMITED') return <p role="alert">{MESSAGES.RATE_LIMITED}</p>;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <p>{MESSAGES.M95}</p>
      <Button variant="secondary" className="min-h-11" onClick={retry}>
        {MESSAGES.TRY_AGAIN}
      </Button>
    </div>
  );
}

function PeriodPicker({ kind, setKind, custom, setCustom, range, error }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-navy-700">{MESSAGES.PERIOD}</legend>
      <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-4">
        {[...PRESETS, 'custom'].map((option) => (
          <label key={option} className="flex min-h-11 cursor-pointer items-center gap-2">
            <input
              type="radio"
              name="report-period"
              checked={kind === option}
              onChange={() => setKind(option)}
              className="text-orange-600 focus:ring-orange-600"
            />
            <span className="text-navy-900">
              {option === 'custom' ? MESSAGES.CUSTOM : MESSAGES.LAST_DAYS(option)}
            </span>
          </label>
        ))}
      </div>
      {kind === 'custom' && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {[
            ['from', MESSAGES.FROM],
            ['to', MESSAGES.TO],
          ].map(([key, label]) => (
            <div key={key} className="space-y-1.5">
              <label htmlFor={`report-${key}`} className="block text-sm font-medium text-navy-700">
                {label}
              </label>
              <input
                id={`report-${key}`}
                type="date"
                min={range.firstDay ?? undefined}
                max={range.lastDay}
                value={custom[key]}
                onChange={(event) => setCustom({ ...custom, [key]: event.target.value })}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'report-period-error' : undefined}
                className="block w-full rounded-lg border-navy-200 shadow-soft focus:border-orange-600 focus:ring-orange-600"
              />
            </div>
          ))}
          {error && (
            <p id="report-period-error" role="alert" className="text-sm text-red-700 sm:col-span-2">
              {error}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}

function Reports({ range, maxDays }) {
  const [params, setParams] = useSearchParams();
  const query = readReportQuery(params);
  const [city, setCity] = useState(query);
  const [kind, setKind] = useState(query ? periodKind(query, range) : DEFAULT_PRESET);
  const [custom, setCustom] = useState({ from: query?.from ?? '', to: query?.to ?? '' });

  const report = useFetch(() => getReport(query), [params.toString()], { skip: !query });
  const badAddress = codeOf(report.error) === 'VALIDATION_ERROR';
  // The server refused the address: show the empty form.
  useEffect(() => {
    if (badAddress) setParams({}, { replace: true });
  }, [badAddress, setParams]);

  const periodError = kind === 'custom' ? customError(custom, range, maxDays) : null;
  const show = (event) => {
    event.preventDefault();
    if (!city || periodError) return;
    const period = kind === 'custom' ? custom : presetPeriod(kind, range);
    setParams(reportQueryString({ ...city, ...period }));
  };

  return (
    <>
      <section className="space-y-6 rounded-2xl bg-white p-6 shadow-card sm:p-8">
        <CityPicker city={city} onPick={setCity} />
        <form onSubmit={show} className="space-y-6" noValidate>
          <PeriodPicker
            kind={kind}
            setKind={setKind}
            custom={custom}
            setCustom={setCustom}
            range={range}
            error={periodError}
          />
          <Button
            type="submit"
            variant="primary"
            className="min-h-11 w-full sm:w-auto"
            disabled={!city || Boolean(periodError) || report.isLoading}
          >
            {report.isLoading ? MESSAGES.LOADING : MESSAGES.SHOW_REPORT}
          </Button>
        </form>
      </section>

      {!query && <p className="text-navy-700">{MESSAGES.CHOOSE_CITY}</p>}
      {query && report.error && !badAddress && (
        <Notice>
          <LoadError error={report.error} retry={report.refetch} />
        </Notice>
      )}
      {query && report.data && <ReportView report={report.data} query={query} />}
    </>
  );
}

export default function ReportsPage() {
  const { user, plan } = useAuth();
  const [params] = useSearchParams();
  const partner = user.accountType === 'partner';
  const ready = partner && user.emailVerified;
  const range = useFetch(getReportRange, [], { skip: !ready });

  let body;
  if (!partner) {
    body = (
      <Notice>
        <p className="mb-6">{MESSAGES.M92}</p>
        <Link to="/trips" className={buttonClasses({ variant: 'primary' })}>
          {MESSAGES.GO_TO_MY_TRIPS}
        </Link>
      </Notice>
    );
  } else if (!user.emailVerified) {
    body = (
      <Notice>
        <p className="mb-4">{MESSAGES.M91}</p>
        <ResendVerification />
      </Notice>
    );
  } else if (range.error) {
    body = (
      <Notice>
        <LoadError error={range.error} retry={range.refetch} />
      </Notice>
    );
  } else if (!range.data || !plan) {
    body = <p className="text-navy-700">{MESSAGES.LOADING}</p>;
  } else {
    // Remounts on Back and Forward, so the form always matches the address.
    body = (
      <Reports key={params.toString()} range={range.data} maxDays={plan.fixed.reports.maxDays} />
    );
  }

  return (
    <div className="container max-w-4xl space-y-6 py-12">
      <div>
        <h1 className="font-serif text-4xl text-navy-900">{MESSAGES.REPORTS_TITLE}</h1>
        <p className="mt-2 text-navy-600">{MESSAGES.REPORTS_SUBTITLE}</p>
      </div>
      {body}
    </div>
  );
}
