import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import {
  customError,
  landingPath,
  organisationNameError,
  periodKind,
  placeLine,
  presetPeriod,
  readReportQuery,
  reportQueryString,
} from '../src/lib/reports.js';
import { MESSAGES as M } from '../src/lib/messages.js';

const ZONES = ['UTC', 'Europe/Warsaw', 'America/Los_Angeles', 'Pacific/Kiritimati'];
const originalTz = process.env.TZ;
after(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const range = { firstDay: '2026-11-01', lastDay: '2026-12-16' };
const MAX = 366;

for (const zone of ZONES) {
  describe(`report periods in TZ=${zone}`, () => {
    it('presets end yesterday and are cut to the first data day', () => {
      process.env.TZ = zone;
      assert.deepEqual(presetPeriod(7, range), { from: '2026-12-10', to: '2026-12-16' });
      assert.deepEqual(presetPeriod(30, range), { from: '2026-11-17', to: '2026-12-16' });
      assert.deepEqual(presetPeriod(90, range), { from: '2026-11-01', to: '2026-12-16' });
      assert.deepEqual(presetPeriod(30, { firstDay: null, lastDay: '2026-03-31' }), {
        from: '2026-03-02',
        to: '2026-03-31',
      });
    });

    it('a period from the address finds its radio', () => {
      process.env.TZ = zone;
      assert.equal(periodKind({ from: '2026-12-10', to: '2026-12-16' }, range), 7);
      assert.equal(periodKind({ from: '2026-11-01', to: '2026-12-16' }, range), 90);
      assert.equal(periodKind({ from: '2026-11-05', to: '2026-12-16' }, range), 'custom');
    });
  });
}

describe('customError', () => {
  it('M94c, M94b, M94a, M45 and M94 in that order', () => {
    assert.equal(customError({ from: '', to: '2026-12-10' }, range, MAX), M.M94c);
    assert.equal(customError({ from: '2026-12-01', to: '2026-02-30' }, range, MAX), M.M94c);
    assert.equal(customError({ from: '2026-12-01', to: '2026-12-17' }, range, MAX), M.M94b);
    assert.equal(
      customError({ from: '2026-10-31', to: '2026-12-01' }, range, MAX),
      M.M94a('Nov 1, 2026'),
    );
    assert.equal(customError({ from: '2026-12-10', to: '2026-12-01' }, range, MAX), M.M45);
    const open = { firstDay: '2025-01-01', lastDay: '2026-12-16' };
    assert.equal(customError({ from: '2025-12-15', to: '2026-12-16' }, open, MAX), M.M94);
    assert.equal(customError({ from: '2025-12-16', to: '2026-12-16' }, open, MAX), null);
  });
});

describe('the report address', () => {
  const q = {
    place: '3081368',
    name: 'Wrocław',
    region: 'Lower Silesia',
    country: 'Poland',
    from: '2026-11-17',
    to: '2026-12-16',
  };

  it('writes and reads back the same report', () => {
    const params = new URLSearchParams(reportQueryString(q));
    assert.deepEqual(readReportQuery(params), q);
    const noRegion = new URLSearchParams(reportQueryString({ ...q, region: null }));
    assert.deepEqual(readReportQuery(noRegion), { ...q, region: null });
  });

  it('anything invalid gives null (the empty form)', () => {
    for (const change of [
      { place: 'abc' },
      { place: '' },
      { name: '' },
      { name: '  ' },
      { name: 'x'.repeat(101) },
      { country: 'x'.repeat(101) },
      { from: '2026-02-30' },
      { to: 'yesterday' },
      { from: '2026-12-16', to: '2026-12-01' },
    ]) {
      const params = new URLSearchParams({ ...q, ...change });
      assert.equal(readReportQuery(params), null, JSON.stringify(change));
    }
    assert.equal(readReportQuery(new URLSearchParams('')), null);
  });

  it('place line skips what geocoding left out', () => {
    assert.equal(placeLine(q), 'Wrocław, Lower Silesia, Poland');
    assert.equal(placeLine({ name: 'Monaco', region: null, country: 'Monaco' }), 'Monaco, Monaco');
  });
});

describe('organisationNameError and landingPath', () => {
  const fixed = { organisationNameMinChars: 2, organisationNameMaxChars: 100 };

  it('M98 when empty or too short, M98a over the limit from the server', () => {
    assert.equal(organisationNameError('', fixed), M.M98);
    assert.equal(organisationNameError('  A ', fixed), M.M98);
    assert.equal(organisationNameError('x'.repeat(101), fixed), M.M98a(100));
    assert.equal(organisationNameError('Visit Wrocław', fixed), null);
    // Limits not loaded yet: only the empty check; the server checks the rest.
    assert.equal(organisationNameError('', undefined), M.M98);
    assert.equal(organisationNameError('x'.repeat(500), undefined), null);
  });

  it('Partners land on /reports, everyone else on /trips', () => {
    assert.equal(landingPath({ accountType: 'partner' }), '/reports');
    assert.equal(landingPath({ accountType: 'user' }), '/trips');
    assert.equal(landingPath(undefined), '/trips');
  });
});
