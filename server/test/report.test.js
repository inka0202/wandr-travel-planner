import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildReport,
  checkReportPeriod,
  citySlug,
  csvCell,
  daysBetween,
  groupingFor,
  reportFileName,
} from '../src/utils/report.js';
import { REPORT_TEXT, bucketLabel, formatPeriod, formatMonth } from '../src/utils/reportText.js';
import { yesterday } from '../src/services/reportService.js';

const ZONES = ['UTC', 'Europe/Warsaw', 'America/Los_Angeles', 'Pacific/Kiritimati'];
const originalTz = process.env.TZ;
after(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const row = (day, count, travelMonth = '2027-01') => ({ day, travelMonth, count });

for (const zone of ZONES) {
  describe(`report days in TZ=${zone}`, () => {
    it('periods across both daylight-saving changes have every day once', () => {
      process.env.TZ = zone;
      const march = daysBetween('2026-03-27', '2026-04-02');
      assert.deepEqual(march, [
        '2026-03-27',
        '2026-03-28',
        '2026-03-29',
        '2026-03-30',
        '2026-03-31',
        '2026-04-01',
        '2026-04-02',
      ]);
      const october = daysBetween('2026-10-24', '2026-10-26');
      assert.deepEqual(october, ['2026-10-24', '2026-10-25', '2026-10-26']);
      assert.equal(daysBetween('2026-01-01', '2026-12-31').length, 365);
    });

    it('yesterday is the Warsaw day before today', () => {
      process.env.TZ = zone;
      // 23:30 UTC on Dec 17 is already Dec 18 in Warsaw.
      assert.equal(yesterday(new Date('2026-12-17T23:30:00Z')), '2026-12-17');
      assert.equal(yesterday(new Date('2026-12-17T10:00:00Z')), '2026-12-16');
      assert.equal(yesterday(new Date('2027-01-01T00:30:00Z')), '2026-12-31');
    });
  });
}

describe('checkReportPeriod', () => {
  const Y = '2026-12-16';
  it('accepts up to maxDays ending yesterday', () => {
    assert.equal(checkReportPeriod('2025-12-16', Y, Y), null); // 366 days
    assert.equal(checkReportPeriod(Y, Y, Y), null);
  });
  it('refuses today, a reversed range and 367 days', () => {
    assert.match(checkReportPeriod('2026-12-01', '2026-12-17', Y), /yesterday/);
    assert.match(checkReportPeriod('2026-12-10', '2026-12-01', Y), /after/);
    assert.match(checkReportPeriod('2025-12-15', Y, Y), /366/);
  });
});

describe('buildReport', () => {
  it('chooses the grouping by length: day ≤ 31, week ≤ 92, month above', () => {
    assert.deepEqual([1, 31, 32, 92, 93, 366].map(groupingFor), [
      'day',
      'day',
      'week',
      'week',
      'month',
      'month',
    ]);
  });

  it('fills empty days with 0; summary with the earliest busiest day', () => {
    const r = buildReport({
      from: '2026-12-01',
      to: '2026-12-05',
      rows: [row('2026-12-02', 3), row('2026-12-04', 2), row('2026-12-04', 1, '-')],
    });
    assert.deepEqual(
      r.days.map((d) => d.count),
      [0, 3, 0, 3, 0],
    );
    assert.deepEqual(r.summary, {
      total: 6,
      dailyAverage: 1.2,
      busiestDay: { day: '2026-12-02', count: 3 },
    });
    assert.equal(r.grouping, 'day');
    assert.equal(r.overTime.length, 5);
  });

  it('weeks run Monday to Sunday and are cut by the period', () => {
    // Wed Dec 2 2026 → Fri Jan 15 2027: 45 days.
    const r = buildReport({
      from: '2026-12-02',
      to: '2027-01-15',
      rows: [row('2026-12-06', 2), row('2026-12-07', 5), row('2027-01-15', 1)],
    });
    assert.equal(r.grouping, 'week');
    assert.deepEqual(r.overTime[0], { from: '2026-12-02', to: '2026-12-06', count: 2 });
    assert.deepEqual(r.overTime[1], { from: '2026-12-07', to: '2026-12-13', count: 5 });
    assert.deepEqual(r.overTime.at(-1), { from: '2027-01-11', to: '2027-01-15', count: 1 });
    assert.equal(
      r.overTime.reduce((s, b) => s + b.count, 0),
      r.summary.total,
    );
  });

  it('months are calendar months cut by the period', () => {
    const r = buildReport({ from: '2026-01-15', to: '2026-12-16', rows: [row('2026-02-28', 4)] });
    assert.equal(r.grouping, 'month');
    assert.equal(r.overTime.length, 12);
    assert.deepEqual(r.overTime[0], { from: '2026-01-15', to: '2026-01-31', count: 0 });
    assert.deepEqual(r.overTime[1], { from: '2026-02-01', to: '2026-02-28', count: 4 });
    assert.deepEqual(r.overTime.at(-1), { from: '2026-12-01', to: '2026-12-16', count: 0 });
  });

  it('travel months: oldest first, No dates last, shares of all searches', () => {
    const r = buildReport({
      from: '2026-12-01',
      to: '2026-12-02',
      rows: [
        row('2026-12-01', 1, '2027-03'),
        row('2026-12-01', 1, '-'),
        row('2026-12-02', 1, '2027-01'),
      ],
    });
    assert.deepEqual(r.travelMonths, [
      { month: '2027-01', count: 1, share: 33 },
      { month: '2027-03', count: 1, share: 33 },
      { month: null, count: 1, share: 33 },
    ]);
    const sum = r.travelMonths.reduce((s, m) => s + m.share, 0);
    assert.ok(Math.abs(sum - 100) <= 1, String(sum));
  });

  it('no searches: zeros, no busiest day, no travel months', () => {
    const r = buildReport({ from: '2026-12-01', to: '2026-12-07', rows: [] });
    assert.deepEqual(r.summary, { total: 0, dailyAverage: 0, busiestDay: null });
    assert.deepEqual(r.travelMonths, []);
    assert.equal(r.days.length, 7);
  });
});

describe('labels', () => {
  it('formats periods, months and cut buckets', () => {
    assert.equal(formatPeriod('2026-11-17', '2026-12-16'), 'Nov 17 – Dec 16, 2026');
    assert.equal(formatPeriod('2025-12-17', '2026-12-16'), 'Dec 17, 2025 – Dec 16, 2026');
    assert.equal(formatMonth('2027-01'), 'Jan 2027');
    assert.equal(bucketLabel({ from: '2026-02-01', to: '2026-02-28' }, 'month'), 'Feb 2026');
    assert.equal(
      bucketLabel({ from: '2026-12-01', to: '2026-12-16' }, 'month'),
      'Dec 1 – Dec 16, 2026',
    );
    assert.equal(
      bucketLabel({ from: '2026-12-07', to: '2026-12-13' }, 'week'),
      'Dec 7 – Dec 13, 2026',
    );
    assert.equal(bucketLabel({ from: '2026-12-07', to: '2026-12-07' }, 'day'), 'Dec 7, 2026');
  });
});

describe('files', () => {
  it('slugs cities to lower-case ASCII', () => {
    assert.equal(citySlug('Wrocław'), 'wroclaw');
    assert.equal(citySlug('Łódź'), 'lodz');
    assert.equal(citySlug('São Paulo'), 'sao-paulo');
    assert.equal(citySlug('København / Øst'), 'kobenhavn-ost');
    assert.equal(citySlug('東京'), 'city');
    assert.equal(
      reportFileName({ name: 'Kraków', from: '2026-11-17', to: '2026-12-16' }, 'csv'),
      'wandr-report-krakow-2026-11-17-2026-12-16.csv',
    );
  });

  it('CSV cells: formula prefixes escaped, quotes and commas quoted', () => {
    assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
    assert.equal(csvCell('+1'), "'+1");
    assert.equal(csvCell('-1'), "'-1");
    assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(csvCell('\tx'), "'\tx");
    assert.equal(csvCell('Washington, D.C.'), '"Washington, D.C."');
    assert.equal(csvCell('Wrocław'), 'Wrocław');
    assert.equal(csvCell(12), '12');
  });
});

describe('PDF texts match the architecture doc word for word', () => {
  it('every label, M97 and the note', () => {
    const doc = fs.readFileSync(new URL('../../docs/architecture.md', import.meta.url), 'utf8');
    const section = doc.slice(doc.indexOf('### 6.22'), doc.indexOf('## 7. Architecture decisions'));
    const texts = [
      ...Object.values(REPORT_TEXT).flatMap((v) =>
        typeof v === 'string' ? [v] : typeof v === 'object' ? Object.values(v) : [],
      ),
      REPORT_TEXT.PREPARED('[organisation name]'),
      REPORT_TEXT.GENERATED('[date]'),
      REPORT_TEXT.DATA_FROM('[date]'),
      REPORT_TEXT.M97('[city]'),
    ];
    for (const text of texts) assert.ok(section.includes(text), text);
  });
});
