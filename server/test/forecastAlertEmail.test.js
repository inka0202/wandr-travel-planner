import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { forecastAlert } from '../src/emails/forecastAlert.js';

const trip = (overrides = {}) => ({
  title: 'Weekend in Gdansk',
  startDate: new Date('2027-06-01T00:00:00Z'),
  endDate: new Date('2027-06-03T00:00:00Z'),
  text: 'Forecast update: rain is now expected on Tue, Jun 1.',
  link: 'https://wandr.test/trips/abc',
  ...overrides,
});

const FOOTER =
  "You're getting this because forecast alerts are on for these trips and notifications are off on your devices. To stop them, turn off Forecast alerts on the trip page.";

describe('forecastAlert email', () => {
  it('one trip: its title in the subject, dates, text, button and footer', () => {
    const { subject, text, html } = forecastAlert({ trips: [trip()] });
    assert.equal(subject, 'Forecast update for "Weekend in Gdansk"');
    assert.ok(text.includes('Weekend in Gdansk\nJun 1, 2027 – Jun 3, 2027\n'));
    assert.ok(text.includes('Forecast update: rain is now expected on Tue, Jun 1.'));
    assert.ok(text.includes('Open trip: https://wandr.test/trips/abc'));
    assert.ok(text.includes(FOOTER));
    assert.ok(html.includes('<a href="https://wandr.test/trips/abc">Open trip</a>'));
  });

  it('several trips: the count in the subject', () => {
    const { subject } = forecastAlert({ trips: [trip(), trip({ title: 'Paris' })] });
    assert.equal(subject, 'Forecast updates for 2 of your trips');
  });

  it("escapes the user's trip title in HTML", () => {
    const { html } = forecastAlert({ trips: [trip({ title: '<b>Rome</b> & co' })] });
    assert.ok(html.includes('&lt;b&gt;Rome&lt;/b&gt; &amp; co'));
    assert.ok(!html.includes('<b>Rome'));
  });
});
