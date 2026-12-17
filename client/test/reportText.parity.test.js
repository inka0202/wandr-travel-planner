// The report texts are a copy of the server's (it makes the PDF). Change both sides together.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../src/lib/reportText.js';
import * as server from '../../server/src/utils/reportText.js';

const plain = (texts) =>
  Object.fromEntries(
    Object.entries(texts).map(([key, value]) => [
      key,
      typeof value === 'function' ? value('[a]', '[b]') : value,
    ]),
  );

describe('reportText parity with the server', () => {
  it('the same texts', () => {
    assert.deepEqual(plain(client.REPORT_TEXT), plain(server.REPORT_TEXT));
    assert.equal(client.RANGE_SEPARATOR, server.RANGE_SEPARATOR);
  });

  it('the same dates and bucket labels', () => {
    const days = ['2026-01-01', '2026-02-28', '2026-12-16', '2027-03-31'];
    for (const day of days) assert.equal(client.formatDay(day), server.formatDay(day));
    for (const [from, to] of [
      ['2026-11-17', '2026-12-16'],
      ['2025-12-17', '2026-12-16'],
      ['2026-12-16', '2026-12-16'],
    ]) {
      assert.equal(client.formatPeriod(from, to), server.formatPeriod(from, to));
    }
    assert.equal(client.formatMonth('2027-01'), server.formatMonth('2027-01'));
    const buckets = [
      [{ from: '2026-02-01', to: '2026-02-28' }, 'month'],
      [{ from: '2026-12-01', to: '2026-12-16' }, 'month'],
      [{ from: '2026-12-07', to: '2026-12-13' }, 'week'],
      [{ from: '2026-12-07', to: '2026-12-07' }, 'day'],
    ];
    for (const [bucket, grouping] of buckets) {
      assert.equal(client.bucketLabel(bucket, grouping), server.bucketLabel(bucket, grouping));
    }
  });
});
