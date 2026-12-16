import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser } from './helpers/users.js';
import User from '../src/models/User.js';
import Rating from '../src/models/Rating.js';
import CacheEntry from '../src/models/CacheEntry.js';
import { BURST, LIMITS } from '../src/config/plans.js';

const ctx = await startTestApp();
const nextIp = ipFactory(26);

after(() => ctx.stop());
afterEach(async () => {
  mock.restoreAll();
  assertNoRealFetch();
  await ctx.clearDb();
});

let emailNo = 0;
const newUser = async ({ verified = true, fields } = {}) => {
  const res = await registerUser(ctx.api(nextIp()), {
    email: `rater${++emailNo}@example.com`,
    verified,
  });
  assert.equal(res.status, 201);
  if (fields) await User.updateOne({ _id: res.body.user._id }, { $set: fields });
  const auth = `Bearer ${res.body.token}`;
  const ip = nextIp();
  return {
    id: res.body.user._id,
    get: (url) => ctx.api(ip).get(url).set('Authorization', auth),
    post: (url, body) => ctx.api(ip).post(url).set('Authorization', auth).send(body),
    del: (url) => ctx.api(ip).delete(url).set('Authorization', auth),
  };
};

const guest = (ip = nextIp()) => ({
  get: (url) => ctx.api(ip).get(url),
  post: (url, body) => ctx.api(ip).post(url).send(body),
  del: (url) => ctx.api(ip).delete(url),
});

const rate = (user, xid, rating, review) =>
  user.post('/api/ratings', { xid, rating, ...(review !== undefined && { review }) });
const codeOf = (res) => res.body.error?.code;

const seed = (xid, stars, extra = {}) =>
  Rating.create(
    stars.map((rating) => ({ user: new mongoose.Types.ObjectId(), xid, rating, ...extra })),
  );

describe('POST /ratings: who can rate', () => {
  it('guest → 401; unverified → EMAIL_NOT_VERIFIED; Partner → PARTNER_NO_RATINGS', async () => {
    assert.equal((await rate(guest(), 'N1', 5)).status, 401);
    assert.equal((await guest().del('/api/ratings/N1')).status, 401);

    const unverified = await newUser({ verified: false });
    const res = await rate(unverified, 'N1', 5);
    assert.equal(res.status, 403);
    assert.equal(codeOf(res), 'EMAIL_NOT_VERIFIED');

    const partner = await newUser({ fields: { accountType: 'partner' } });
    for (const res of [await rate(partner, 'N1', 5), await partner.del('/api/ratings/N1')]) {
      assert.equal(res.status, 403);
      assert.equal(codeOf(res), 'PARTNER_NO_RATINGS');
    }
    assert.equal(await Rating.countDocuments(), 0);
  });

  it('Free, Plus and admin accounts rate the same way', async () => {
    const users = [
      await newUser(),
      await newUser({ fields: { 'stripe.status': 'active' } }),
      await newUser({ fields: { isAdmin: true } }),
    ];
    for (const user of users) assert.equal((await rate(user, 'N1', 4)).status, 200);
    assert.equal(await Rating.countDocuments({ xid: 'N1' }), 3);
  });
});

describe('POST /ratings and DELETE /ratings/:xid', () => {
  it('creates, then replaces the one rating; returns the own rating and the new summary', async () => {
    await seed('N1', [2]);
    const user = await newUser();

    const created = await rate(user, 'N1', 5, '  Lovely views  ');
    assert.equal(created.status, 200, JSON.stringify(created.body));
    assert.deepEqual(
      { ...created.body.mine, createdAt: undefined },
      { rating: 5, review: 'Lovely views', createdAt: undefined, edited: false },
    );
    assert.deepEqual(created.body.summary, { average: 3.5, count: 2, mine: 5 });

    const replaced = await rate(user, 'N1', 3);
    assert.equal(replaced.body.mine.review, null, 'no review replaces the old one');
    assert.equal(replaced.body.mine.edited, true);
    assert.deepEqual(replaced.body.summary, { average: 2.5, count: 2, mine: 3 });
    assert.equal(await Rating.countDocuments({ user: user.id }), 1);
  });

  it('"(edited)" only when the stars or the text change', async () => {
    const user = await newUser();
    await rate(user, 'N1', 4, 'Nice');
    assert.equal((await rate(user, 'N1', 4, ' Nice ')).body.mine.edited, false);
    assert.equal((await Rating.findOne({ user: user.id }).lean()).editedAt, null);

    const before = await Rating.findOne({ user: user.id }).lean();
    assert.equal((await rate(user, 'N1', 4, 'Very nice')).body.mine.edited, true);
    const after = await Rating.findOne({ user: user.id }).lean();
    assert.ok(after.editedAt instanceof Date);
    assert.deepEqual(after.createdAt, before.createdAt, 'the first date stays');
    assert.equal(String(after._id), String(before._id), 'an edit keeps its place in the list');
  });

  it('delete removes stars and review together; deleting again is fine', async () => {
    await seed('N1', [4]);
    const user = await newUser();
    await rate(user, 'N1', 1, 'Closed');

    const res = await user.del('/api/ratings/N1');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.summary, { average: 4, count: 1, mine: null });
    assert.equal(await Rating.countDocuments({ user: user.id }), 0);

    const again = await user.del('/api/ratings/N1');
    assert.equal(again.status, 200);
  });

  it('deleting the last rating → no ratings', async () => {
    const user = await newUser();
    await rate(user, 'N9', 5);
    const res = await user.del('/api/ratings/N9');
    assert.deepEqual(res.body.summary, { average: null, count: 0, mine: null });
  });

  it('two saves at once still leave one rating', async () => {
    const user = await newUser();
    const results = await Promise.all([rate(user, 'N1', 2), rate(user, 'N1', 5)]);
    for (const res of results) assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(await Rating.countDocuments({ user: user.id, xid: 'N1' }), 1);
  });

  it('a review is stored as text, never read as an expression', async () => {
    const user = await newUser();
    const res = await rate(user, 'N1', 4, '$rating');
    assert.equal(res.body.mine.review, '$rating');
    assert.equal((await Rating.findOne({ user: user.id }).lean()).review, '$rating');
  });
});

describe('validation', () => {
  for (const [label, rating] of [
    ['0 stars', 0],
    ['6 stars', 6],
    ['2.5 stars', 2.5],
    ['stars as text', '4'],
    ['no stars', undefined],
  ]) {
    it(`${label} → RATING_STARS_INVALID`, async () => {
      const user = await newUser();
      const res = await user.post('/api/ratings', { xid: 'N1', rating, review: 'Good' });
      assert.equal(res.status, 400);
      assert.equal(codeOf(res), 'RATING_STARS_INVALID');
    });
  }

  it(`a review over ${LIMITS.reviewMaxChars} characters → REVIEW_TOO_LONG; spaces don't count`, async () => {
    const user = await newUser();
    const tooLong = await rate(user, 'N1', 3, 'a'.repeat(LIMITS.reviewMaxChars + 1));
    assert.equal(tooLong.status, 400);
    assert.equal(codeOf(tooLong), 'REVIEW_TOO_LONG');

    const fits = await rate(user, 'N1', 3, `  ${'a'.repeat(LIMITS.reviewMaxChars)}  `);
    assert.equal(fits.status, 200);
    assert.equal(fits.body.mine.review.length, LIMITS.reviewMaxChars);
  });

  it('a review of only spaces is saved as no review', async () => {
    const user = await newUser();
    const res = await rate(user, 'N1', 3, '   \n ');
    assert.equal(res.body.mine.review, null);
    assert.equal((await Rating.findOne({ user: user.id }).lean()).review, undefined);
  });

  it('a bad xid or a review that is not text → VALIDATION_ERROR', async () => {
    const user = await newUser();
    for (const body of [
      { xid: 'N 1', rating: 3 },
      { xid: 'x'.repeat(65), rating: 3 },
      { rating: 3 },
      { xid: 'N1', rating: 3, review: { $gt: '' } },
    ]) {
      const res = await user.post('/api/ratings', body);
      assert.equal(codeOf(res), 'VALIDATION_ERROR', JSON.stringify(body));
    }
    assert.equal(codeOf(await user.del('/api/ratings/N%201')), 'VALIDATION_ERROR');
  });
});

describe('GET /ratings: the reviews panel', () => {
  it('own rating apart, others with text only, newest first, 20 a page', async () => {
    const user = await newUser();
    await rate(user, 'N1', 5, 'Mine');
    await seed('N1', [3, 3]); // stars only: counted, not listed
    const authors = [];
    for (let i = 0; i < LIMITS.reviewsPageSize + 2; i++) {
      const author = await User.create({
        email: `author${i}@example.com`,
        passwordHash: 'x',
        emailVerifiedAt: new Date(),
        displayName: i === 0 ? undefined : `Author ${i}`,
      });
      authors.push(author);
      await Rating.create({ user: author._id, xid: 'N1', rating: 4, review: `Review ${i}` });
    }

    const first = await user.get('/api/ratings?xid=N1');
    assert.equal(first.status, 200);
    assert.equal(first.body.own.review, 'Mine');
    assert.equal(first.body.summary.count, LIMITS.reviewsPageSize + 5);
    assert.equal(first.body.summary.mine, 5);
    assert.equal(first.body.reviews.length, LIMITS.reviewsPageSize);
    assert.equal(first.body.hasMore, true);
    assert.equal(first.body.reviews[0].review, `Review ${LIMITS.reviewsPageSize + 1}`);
    assert.ok(!first.body.reviews.some((r) => r.review === 'Mine'));

    const before = first.body.reviews.at(-1).id;
    const second = await user.get(`/api/ratings?xid=N1&before=${before}`);
    assert.deepEqual(
      second.body.reviews.map((r) => [r.name, r.review]),
      [
        ['Author 1', 'Review 1'],
        [null, 'Review 0'],
      ],
    );
    assert.equal(second.body.hasMore, false);

    const text = JSON.stringify([first.body, second.body]);
    for (const author of authors) {
      assert.ok(!text.includes(author.email), 'no emails');
      assert.ok(!text.includes(String(author._id)), 'no user ids');
    }
  });

  it('a guest sees the reviews without an own rating; empty place → empty list', async () => {
    await seed('N1', [5], { review: 'Great' });
    const res = await guest().get('/api/ratings?xid=N1');
    assert.equal(res.status, 200);
    assert.equal(res.body.own, null);
    assert.equal(res.body.reviews.length, 1);
    assert.equal(res.body.reviews[0].edited, false);

    const empty = await guest().get('/api/ratings?xid=N2');
    assert.deepEqual(
      { ...empty.body },
      { own: null, reviews: [], hasMore: false, summary: { average: null, count: 0, mine: null } },
    );
  });

  it('a bad xid or cursor → VALIDATION_ERROR', async () => {
    for (const url of ['/api/ratings', '/api/ratings?xid=a,b', '/api/ratings?xid=N1&before=x']) {
      assert.equal(codeOf(await guest().get(url)), 'VALIDATION_ERROR', url);
    }
  });
});

describe('GET /ratings/summary', () => {
  it('averages to one decimal, unrated left out, own stars only when logged in', async () => {
    await seed('N1', [5, 4, 4]);
    await seed('N2', [1]);
    const user = await newUser();
    await rate(user, 'N2', 2);

    const asGuest = await guest().get('/api/ratings/summary?xids=N1,N2,N3,N1');
    assert.equal(asGuest.status, 200);
    assert.deepEqual(asGuest.body.summaries, {
      N1: { average: 4.3, count: 3, mine: null },
      N2: { average: 1.5, count: 2, mine: null },
    });

    const asUser = await user.get('/api/ratings/summary?xids=N1,N2');
    assert.equal(asUser.body.summaries.N2.mine, 2);
  });

  it(`up to ${LIMITS.attractionsPerTrip} xids; odd ones are skipped, not refused`, async () => {
    await seed('N1', [3]);
    const many = Array.from({ length: LIMITS.attractionsPerTrip + 1 }, (_, i) => `N${i}`);
    assert.equal(
      codeOf(await guest().get(`/api/ratings/summary?xids=${many.join(',')}`)),
      'VALIDATION_ERROR',
    );
    assert.equal(codeOf(await guest().get('/api/ratings/summary')), 'VALIDATION_ERROR');

    const odd = await guest().get(`/api/ratings/summary?xids=${encodeURIComponent('N1,a b,$x')}`);
    assert.equal(odd.status, 200);
    assert.deepEqual(Object.keys(odd.body.summaries), ['N1']);
  });

  it(`reads are limited to ${BURST.ratings.limit} per IP`, async () => {
    const ip = nextIp();
    for (let i = 0; i < BURST.ratings.limit; i++) {
      assert.equal((await guest(ip).get('/api/ratings/summary?xids=N1')).status, 200);
    }
    const res = await guest(ip).get('/api/ratings?xid=N1');
    assert.equal(res.status, 429);
    assert.equal(codeOf(res), 'RATE_LIMITED');
  });
});

describe('/attractions', () => {
  const json = (data) =>
    new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  const OTM = [
    { xid: 'N1', name: 'Old Town', kinds: 'historic', point: { lat: 52.25, lon: 21.01 }, dist: 1 },
    { xid: 'N2', name: 'Park', kinds: 'parks', point: { lat: 52.26, lon: 21.02 }, dist: 2 },
  ];
  const search = '/api/attractions?lat=52.23&lng=21.01';

  it('each item carries its rating; a new rating shows in the next response, not from the cache', async () => {
    mock.method(globalThis, 'fetch', async () => json(OTM));
    await seed('N1', [4]);
    const user = await newUser();

    const first = await user.get(search);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.deepEqual(
      first.body.attractions.map((a) => [a.xid, a.rating]),
      [
        ['N1', { average: 4, count: 1, mine: null }],
        ['N2', null],
      ],
    );

    await rate(user, 'N2', 5);
    const second = await user.get(search);
    assert.deepEqual(second.body.attractions[1].rating, { average: 5, count: 1, mine: 5 });
    assert.equal(globalThis.fetch.mock.callCount(), 1, 'second search was a cache hit');

    const cached = await CacheEntry.find().lean();
    assert.ok(cached.length > 0);
    assert.ok(!JSON.stringify(cached).includes('"rating"'), 'the cache holds no ratings');
  });
});
