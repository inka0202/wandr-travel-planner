import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { tripShared } from '../src/emails/tripShared.js';

const data = (overrides = {}) => ({
  ownerName: 'Anna',
  title: 'Weekend in Gdansk',
  startDate: new Date('2027-06-01T00:00:00Z'),
  endDate: new Date('2027-06-03T00:00:00Z'),
  role: 'editor',
  link: 'https://wandr.test/trips/abc',
  ...overrides,
});

describe('tripShared email', () => {
  it('has the agreed subject, body, dates and button', () => {
    const { subject, text, html } = tripShared(data());
    assert.equal(subject, 'Anna shared "Weekend in Gdansk" with you');
    assert.ok(text.includes('Anna added you to "Weekend in Gdansk" on Wandr as an editor.'));
    assert.ok(text.includes('Jun 1, 2027 – Jun 3, 2027'));
    assert.ok(text.includes('You can leave this trip at any time from the trip page.'));
    assert.ok(html.includes('<a href="https://wandr.test/trips/abc">Open trip</a>'));
  });

  it('says viewer for a viewer', () => {
    assert.ok(tripShared(data({ role: 'viewer' })).text.includes('on Wandr as a viewer.'));
  });

  it('an owner without a name is "A Wandr user"', () => {
    const { subject, text } = tripShared(data({ ownerName: null }));
    assert.equal(subject, 'A Wandr user shared "Weekend in Gdansk" with you');
    assert.ok(text.startsWith('A Wandr user added you'));
  });

  it('escapes names and titles in HTML', () => {
    const { html } = tripShared(data({ ownerName: '<b>Eve</b>', title: '"><script>x</script>' }));
    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<b>Eve'));
    assert.ok(html.includes('&lt;b&gt;Eve&lt;/b&gt;'));
  });
});
