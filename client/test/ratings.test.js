import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cardRating,
  ratingAlt,
  rateAction,
  ratingLabel,
  ratingLine,
  reviewCounter,
  reviewDate,
  sortByRating,
  starsLabel,
} from '../src/lib/ratings.js';

describe('ratingLine and ratingLabel', () => {
  it('one decimal, "1 rating" for one, "No ratings yet" when unrated', () => {
    assert.equal(ratingLine({ average: 4.3, count: 12 }), '★ 4.3 · 12 ratings');
    assert.equal(ratingLine({ average: 4, count: 1 }), '★ 4.0 · 1 rating');
    assert.equal(ratingLine({ average: null, count: 0 }), 'No ratings yet');
    assert.equal(ratingLine(null), 'No ratings yet');
    assert.equal(
      ratingLabel({ average: 4.3, count: 12 }),
      'Rated 4.3 out of 5 from 12 ratings. Show reviews',
    );
    assert.equal(
      ratingLabel({ average: 5, count: 1 }),
      'Rated 5.0 out of 5 from 1 rating. Show reviews',
    );
    assert.equal(ratingLabel(undefined), 'No ratings yet. Show reviews');
    assert.equal(ratingAlt({ average: 4.25, count: 3 }), 'Rated 4.3 out of 5 from 3 ratings');
    assert.equal(ratingAlt({ average: 2, count: 1 }), 'Rated 2.0 out of 5 from 1 rating');
    assert.equal(ratingAlt(null), 'No ratings yet');
  });

  it('AI cards: the line, or nothing when unrated', () => {
    assert.equal(cardRating({ average: 4.6, count: 12 }), '★ 4.6 · 12 ratings');
    assert.equal(cardRating({ average: null, count: 0 }), null);
    assert.equal(cardRating(undefined), null);
  });

  it('star labels', () => {
    assert.deepEqual([1, 2, 5].map(starsLabel), ['1 star', '2 stars', '5 stars']);
  });
});

describe('sortByRating', () => {
  const places = [
    { xid: 'A', r: null },
    { xid: 'B', r: { average: 4.5, count: 2 } },
    { xid: 'C', r: { average: 4.5, count: 10 } },
    { xid: 'D', r: { average: 0, count: 0 } },
    { xid: 'E', r: { average: 5, count: 1 } },
    { xid: 'F', r: null },
  ];
  const ratingOf = (p) => p.r;

  it('average high to low, then more ratings first, unrated last in default order', () => {
    assert.deepEqual(
      sortByRating(places, ratingOf).map((p) => p.xid),
      ['E', 'C', 'B', 'A', 'D', 'F'],
    );
  });

  it('pinned places stay on top in their own order', () => {
    const pinned = (p) => p.xid === 'F' || p.xid === 'A';
    assert.deepEqual(
      sortByRating(places, ratingOf, { pinned }).map((p) => p.xid),
      ['A', 'F', 'E', 'C', 'B', 'D'],
    );
  });

  it('does not change the list it was given', () => {
    const copy = [...places];
    sortByRating(places, ratingOf);
    assert.deepEqual(places, copy);
  });
});

describe('reviewCounter', () => {
  const fixed = { reviewMaxChars: 500, reviewCounterFromChars: 450 };

  it('shown from 450 characters, over after 500; spaces at the ends do not count', () => {
    assert.deepEqual(reviewCounter('a'.repeat(449), fixed), {
      length: 449,
      shown: false,
      over: false,
    });
    assert.deepEqual(reviewCounter('a'.repeat(450), fixed), {
      length: 450,
      shown: true,
      over: false,
    });
    assert.deepEqual(reviewCounter('a'.repeat(500), fixed), {
      length: 500,
      shown: true,
      over: false,
    });
    assert.deepEqual(reviewCounter('a'.repeat(501), fixed), {
      length: 501,
      shown: true,
      over: true,
    });
    assert.equal(reviewCounter(`  ${'a'.repeat(500)}  `, fixed).over, false);
  });
});

describe('rateAction', () => {
  it('guest → login, unverified → verify, Partner → none, Free/Plus/admin → rate', () => {
    assert.equal(rateAction(null), 'login');
    assert.equal(rateAction({ emailVerified: false, accountType: 'user' }), 'verify');
    assert.equal(rateAction({ emailVerified: true, accountType: 'partner' }), 'none');
    assert.equal(rateAction({ emailVerified: true, accountType: 'user' }), 'rate');
    assert.equal(rateAction({ emailVerified: true, accountType: 'user', isAdmin: true }), 'rate');
  });
});

describe('reviewDate', () => {
  it('en-US in the device time zone', () => {
    const local = new Date(2026, 11, 14, 23, 30);
    assert.equal(reviewDate(local.toISOString()), 'Dec 14, 2026');
  });
});
