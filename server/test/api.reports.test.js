import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, assertNoRealFetch, ipFactory, ALLOWED_ORIGIN } from './helpers/testApp.js';
import { registerUser, brevoAccepted, PASSWORD } from './helpers/users.js';
import User from '../src/models/User.js';
import SearchDaily from '../src/models/SearchDaily.js';
import { BURST, LIMITS } from '../src/config/plans.js';
import { addDays } from '../src/utils/report.js';
import { yesterday } from '../src/services/reportService.js';

const ctx = await startTestApp();
const nextIp = ipFactory(33);

after(() => ctx.stop());
afterEach(async () => {
  mock.restoreAll();
  assertNoRealFetch();
  await ctx.clearDb();
});

const codeOf = (res) => [res.status, res.body.error?.code];
let emailNo = 0;
const nextEmail = () => `partner${++emailNo}@example.com`;

const registerPartner = async (body, ip = nextIp()) => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => brevoAccepted());
  try {
    const res = await ctx
      .api(ip)
      .post('/api/auth/register-partner')
      .send({
        organisationName: 'Wrocław Tourist Office',
        email: nextEmail(),
        password: PASSWORD,
        termsAccepted: true,
        ...body,
      });
    return { res, emails: fetchMock.mock.callCount() };
  } finally {
    fetchMock.mock.restore();
  }
};

const as = (token, ip = nextIp()) => ({
  get: (url) => ctx.api(ip).get(url).set('Authorization', `Bearer ${token}`),
  patch: (url, body) => ctx.api(ip).patch(url).set('Authorization', `Bearer ${token}`).send(body),
});

const newPartner = async ({ verified = true, organisationName } = {}) => {
  const { res } = await registerPartner(organisationName ? { organisationName } : {});
  assert.equal(res.status, 201);
  if (verified) {
    await User.updateOne({ _id: res.body.user._id }, { $set: { emailVerifiedAt: new Date() } });
  }
  return as(res.body.token);
};

const newUser = async ({ verified = true, fields } = {}) => {
  const res = await registerUser(ctx.api(nextIp()), { email: nextEmail(), verified });
  if (fields) await User.updateOne({ _id: res.body.user._id }, { $set: fields });
  return as(res.body.token);
};

const Y = yesterday();
const daysAgo = (n) => addDays(Y, -n);
const query = (params = {}) =>
  `/api/reports?${new URLSearchParams({
    place: '3081368',
    name: 'Wrocław',
    region: 'Lower Silesia',
    country: 'Poland',
    from: daysAgo(6),
    to: Y,
    ...params,
  })}`;

const seed = (rows) =>
  SearchDaily.insertMany(
    rows.map(([day, count, travelMonth = '2027-01', placeKey = 'om:3081368']) => ({
      day,
      count,
      travelMonth,
      placeKey,
    })),
  );

const binary = (req) =>
  req.buffer(true).parse((res, done) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => done(null, Buffer.concat(chunks)));
  });

describe('POST /auth/register-partner', () => {
  it('creates an unverified Partner and sends the verification email', async () => {
    const { res, emails } = await registerPartner({
      organisationName: '  Wrocław Tourist Office ',
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.accountType, 'partner');
    assert.equal(res.body.user.organisationName, 'Wrocław Tourist Office');
    assert.equal(res.body.user.emailVerified, false);
    assert.equal(res.body.user.displayName, null);
    assert.equal(res.body.emailSent, true);
    assert.equal(emails, 1);
    const user = await User.findById(res.body.user._id).lean();
    assert.ok(user.termsAcceptedAt);
  });

  it('organisation name: required, 2–100 characters, no control characters', async () => {
    const max = LIMITS.organisationNameMaxChars;
    for (const organisationName of [
      undefined,
      null,
      '',
      ' ',
      'A',
      'x'.repeat(max + 1),
      'A\nB',
      42,
    ]) {
      const { res } = await registerPartner({ organisationName });
      assert.deepEqual(codeOf(res), [400, 'VALIDATION_ERROR'], JSON.stringify(organisationName));
    }
    assert.equal((await registerPartner({ organisationName: 'x'.repeat(max) })).res.status, 201);
    assert.equal((await registerPartner({ organisationName: 'Ab' })).res.status, 201);
  });

  it('needs the terms box and a valid password, like user sign-up', async () => {
    assert.equal((await registerPartner({ termsAccepted: false })).res.status, 400);
    assert.equal((await registerPartner({ password: 'short' })).res.status, 400);
  });

  it('an email with any account, user or Partner, is taken (EMAIL_EXISTS)', async () => {
    const email = nextEmail();
    await registerUser(ctx.api(nextIp()), { email });
    assert.deepEqual(codeOf((await registerPartner({ email })).res), [409, 'EMAIL_EXISTS']);

    const other = nextEmail();
    assert.equal((await registerPartner({ email: other })).res.status, 201);
    const asUser = await registerUser(ctx.api(nextIp()), { email: other });
    assert.deepEqual(codeOf(asUser), [409, 'EMAIL_EXISTS']);
  });

  it('shares the register limiter with user sign-up', async () => {
    const ip = nextIp();
    for (let i = 0; i < BURST.register.limit; i++) {
      await registerUser(ctx.api(ip), { email: nextEmail() });
    }
    assert.deepEqual(codeOf((await registerPartner({}, ip)).res), [429, 'RATE_LIMITED']);
  });
});

describe('PATCH /account organisationName', () => {
  it('a Partner can change it with the sign-up rules, never clear it', async () => {
    const partner = await newPartner();
    const res = await partner.patch('/api/account', { organisationName: ' Visit Wrocław ' });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.organisationName, 'Visit Wrocław');
    for (const organisationName of [
      null,
      '',
      'A',
      'x'.repeat(LIMITS.organisationNameMaxChars + 1),
    ]) {
      const bad = await partner.patch('/api/account', { organisationName });
      assert.deepEqual(codeOf(bad), [400, 'VALIDATION_ERROR'], String(organisationName));
    }
  });

  it('a user cannot set one', async () => {
    const user = await newUser();
    const res = await user.patch('/api/account', { organisationName: 'Not a partner' });
    assert.deepEqual(codeOf(res), [400, 'VALIDATION_ERROR']);
  });
});

describe('/me and /plans send the limits', () => {
  it('fixed limits for the sign-up and reports pages', async () => {
    const partner = await newPartner();
    const me = await partner.get('/api/auth/me');
    assert.equal(me.body.plan.key, 'partner');
    assert.equal(me.body.plan.limits.searchesPerDay, 0);
    assert.equal(me.body.plan.fixed.organisationNameMaxChars, LIMITS.organisationNameMaxChars);
    assert.deepEqual(me.body.plan.fixed.reports, LIMITS.reports);
  });
});

describe('GET /reports: who can see reports', () => {
  it('guest 401; unverified Partner EMAIL_NOT_VERIFIED; users and admins PARTNER_ONLY', async () => {
    for (const url of [query(), '/api/reports/range']) {
      assert.equal((await ctx.api(nextIp()).get(url)).status, 401);
      const unverified = await newPartner({ verified: false });
      assert.deepEqual(codeOf(await unverified.get(url)), [403, 'EMAIL_NOT_VERIFIED']);
      for (const fields of [undefined, { isAdmin: true }, { 'stripe.status': 'active' }]) {
        const user = await newUser({ fields });
        assert.deepEqual(codeOf(await user.get(url)), [403, 'PARTNER_ONLY']);
      }
      const unverifiedUser = await newUser({ verified: false });
      assert.deepEqual(codeOf(await unverifiedUser.get(url)), [403, 'PARTNER_ONLY']);
    }
  });

  it('a Partner gets the report', async () => {
    const partner = await newPartner();
    assert.equal((await partner.get(query())).status, 200);
  });
});

describe('GET /reports/range', () => {
  it('first logged day (null without data) and yesterday', async () => {
    const partner = await newPartner();
    assert.deepEqual((await partner.get('/api/reports/range')).body, {
      firstDay: null,
      lastDay: Y,
    });
    await seed([
      [daysAgo(3), 1, '2027-01', 'om:1'],
      [daysAgo(9), 1, '2027-01', 'll:52.23,21.01'],
    ]);
    assert.deepEqual((await partner.get('/api/reports/range')).body, {
      firstDay: daysAgo(9),
      lastDay: Y,
    });
  });
});

describe('GET /reports: validation', () => {
  it('bad input → 400 VALIDATION_ERROR', async () => {
    const partner = await newPartner();
    const bad = [
      { place: 'abc' },
      { place: '1234567890123' },
      { name: '' },
      { name: 'x'.repeat(101) },
      { name: 'Wro\nclaw' },
      { country: 'x'.repeat(101) },
      { from: '2026-02-30' },
      { from: '20261201' },
      { to: addDays(Y, 1) },
      { from: Y, to: daysAgo(1) },
      { from: daysAgo(LIMITS.reports.maxDays) },
      { format: 'xlsx' },
    ];
    for (const params of bad) {
      assert.deepEqual(
        codeOf(await partner.get(query(params))),
        [400, 'VALIDATION_ERROR'],
        JSON.stringify(params),
      );
    }
    const noName = `/api/reports?place=1&from=${daysAgo(6)}&to=${Y}`;
    assert.deepEqual(codeOf(await partner.get(noName)), [400, 'VALIDATION_ERROR']);
    assert.equal(
      (await partner.get(query({ from: daysAgo(LIMITS.reports.maxDays - 1) }))).status,
      200,
    );
  });

  it('the reports limiter counts per Partner account', async () => {
    const partner = await newPartner();
    for (let i = 0; i < BURST.reports.limit; i++) {
      assert.equal((await partner.get('/api/reports/range')).status, 200);
    }
    assert.deepEqual(codeOf(await partner.get('/api/reports/range')), [429, 'RATE_LIMITED']);
    const other = await newPartner();
    assert.equal((await other.get('/api/reports/range')).status, 200);
  });
});

describe('GET /reports: numbers', () => {
  it('JSON: only this place, empty days as 0, start moved up to the first data day', async () => {
    const partner = await newPartner();
    await seed([
      [daysAgo(4), 3, '2027-02'],
      [daysAgo(4), 1, '-'],
      [daysAgo(2), 2, '2027-01'],
      [daysAgo(2), 9, '2027-01', 'om:999'],
      [daysAgo(1), 5, '2027-01', 'll:51.11,17.03'],
    ]);
    const res = await partner.get(query({ from: daysAgo(20) }));
    assert.equal(res.status, 200);
    const { report } = res.body;
    assert.equal(report.from, daysAgo(4));
    assert.equal(report.to, Y);
    assert.equal(report.firstDay, daysAgo(4));
    assert.equal(report.grouping, 'day');
    assert.deepEqual(
      report.overTime.map((b) => b.count),
      [4, 0, 2, 0, 0],
    );
    assert.deepEqual(report.summary, {
      total: 6,
      dailyAverage: 1.2,
      busiestDay: { day: daysAgo(4), count: 4 },
    });
    assert.deepEqual(report.travelMonths, [
      { month: '2027-01', count: 2, share: 33 },
      { month: '2027-02', count: 3, share: 50 },
      { month: null, count: 1, share: 17 },
    ]);
    assert.equal(report.days, undefined);
  });

  it('a city never searched: zeros, no travel months', async () => {
    const partner = await newPartner();
    await seed([[daysAgo(30), 1, '2027-01', 'om:1']]);
    const { report } = (await partner.get(query())).body;
    assert.equal(report.summary.total, 0);
    assert.equal(report.summary.busiestDay, null);
    assert.deepEqual(report.travelMonths, []);
    assert.equal(report.overTime.length, 7);
  });
});

describe('GET /reports: exports', () => {
  it('CSV: BOM, one row per day, travel months, escaped labels, file name', async () => {
    const partner = await newPartner();
    await seed([
      [daysAgo(40), 1, '2027-01', 'om:1'],
      [daysAgo(3), 2, '2027-01'],
      [daysAgo(3), 1, '-'],
    ]);
    const res = await partner.get(
      query({ name: '=Wrocław', country: '+48', format: 'csv', from: daysAgo(35) }),
    );
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /^text\/csv; charset=utf-8/);
    assert.equal(
      res.headers['content-disposition'],
      `attachment; filename="wandr-report-wroclaw-${daysAgo(35)}-${Y}.csv"`,
    );
    assert.ok(res.text.startsWith('\uFEFFcity,country,section,period,searches\r\n'));
    const lines = res.text.slice(1).trimEnd().split('\r\n');
    const byDay = lines.filter((l) => l.includes(',searches_by_day,'));
    assert.equal(byDay.length, 36); // weekly on screen, daily in the file
    assert.ok(lines.includes(`'=Wrocław,'+48,searches_by_day,${daysAgo(3)},3`));
    assert.ok(lines.includes(`'=Wrocław,'+48,travel_month,2027-01,2`));
    assert.ok(lines.includes(`'=Wrocław,'+48,travel_month,none,1`));

    const json = (await partner.get(query({ from: daysAgo(35) }))).body.report;
    const csvTotal = byDay.reduce((s, l) => s + Number(l.split(',').at(-1)), 0);
    assert.equal(csvTotal, json.summary.total);
    assert.equal(json.grouping, 'week');
  });

  it('PDF: a PDF with the file name; the browser can read the name', async () => {
    const partner = await newPartner({ organisationName: 'Wrocław Tourist Office' });
    await seed([[daysAgo(3), 2, '2027-01']]);
    const res = await binary(partner.get(query({ format: 'pdf' })).set('Origin', ALLOWED_ORIGIN));
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'application/pdf');
    assert.equal(res.headers['access-control-expose-headers'], 'Content-Disposition');
    assert.match(res.headers['content-disposition'], /wandr-report-wroclaw-.*\.pdf"$/);
    assert.equal(res.body.subarray(0, 5).toString(), '%PDF-');
    assert.ok(res.body.length > 1000);
  });

  it('PDF and CSV for a city with no searches still work', async () => {
    const partner = await newPartner();
    const pdf = await binary(partner.get(query({ format: 'pdf' })));
    assert.equal(pdf.status, 200);
    const csv = await partner.get(query({ format: 'csv' }));
    assert.equal(csv.status, 200);
    assert.ok(!csv.text.includes('travel_month'));
  });
});
