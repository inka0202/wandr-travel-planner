import { describe, it, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import User from '../src/models/User.js';
import { BURST } from '../src/config/plans.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { registerUser, PASSWORD } from './helpers/users.js';

const ctx = await startTestApp();
const nextIp = ipFactory(15);

after(() => ctx.stop());
afterEach(() => assertNoRealFetch());

const NEW_PASSWORD = 'a-brand-new-password';

let emailNo = 0;
const newUser = async ({ verified = true } = {}) => {
  const email = `change${++emailNo}@example.com`;
  const res = await registerUser(ctx.api(nextIp()), { email, verified });
  assert.equal(res.status, 201);
  return { email, id: res.body.user._id, auth: `Bearer ${res.body.token}` };
};

const change = (auth, body, ip = nextIp()) =>
  ctx.api(ip).post('/api/account/password').set('Authorization', auth).send(body);
const me = (auth) => ctx.api(nextIp()).get('/api/auth/me').set('Authorization', auth);
const login = (email, password, ip = nextIp()) =>
  ctx.api(ip).post('/api/auth/login').send({ email, password });
const tokenVersion = async (id) => (await User.findById(id).lean()).tokenVersion;

describe('POST /api/account/password', () => {
  it('a wrong current password is 400 WRONG_PASSWORD, never 401, and changes nothing', async () => {
    const { email, id, auth } = await newUser();
    const res = await change(auth, {
      currentPassword: 'not-my-password',
      newPassword: NEW_PASSWORD,
    });
    assert.deepEqual([res.status, res.body.error.code], [400, 'WRONG_PASSWORD']);
    assert.equal(await tokenVersion(id), 0);
    assert.equal((await me(auth)).status, 200);
    assert.equal((await login(email, PASSWORD)).status, 200);
  });

  it('wrong current passwords and failed logins share the login limiter', async () => {
    const { email, auth } = await newUser();
    const ip = nextIp();
    const half = BURST.login.limit / 2;
    for (let i = 1; i <= half; i++) {
      const res = await change(auth, { currentPassword: 'wrong', newPassword: NEW_PASSWORD }, ip);
      assert.equal(res.status, 400, `wrong current #${i}`);
      assert.equal((await login(email, 'wrong', ip)).status, 401, `failed login #${i}`);
    }
    const blocked = await change(
      auth,
      { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
      ip,
    );
    assert.deepEqual([blocked.status, blocked.body.error.code], [429, 'RATE_LIMITED']);
    assert.equal((await login(email, PASSWORD, ip)).status, 429, 'login is blocked too');
  });

  it("a bad token is 401 and doesn't use up password attempts", async () => {
    const { auth } = await newUser();
    const ip = nextIp();
    for (let i = 1; i <= BURST.login.limit + 2; i++) {
      const res = await change(
        'Bearer not-a-token',
        { currentPassword: 'x', newPassword: NEW_PASSWORD },
        ip,
      );
      assert.equal(res.status, 401, `bad token #${i}`);
    }
    const res = await change(auth, { currentPassword: 'wrong', newPassword: NEW_PASSWORD }, ip);
    assert.equal(res.body.error.code, 'WRONG_PASSWORD');
  });

  it('returns a new working token; the old one and other sessions are logged out', async () => {
    const { email, id, auth } = await newUser();
    const otherDevice = `Bearer ${(await login(email, PASSWORD)).body.token}`;

    const res = await change(auth, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['token']);
    assert.equal(await tokenVersion(id), 1);

    assert.equal((await me(`Bearer ${res.body.token}`)).status, 200);
    for (const old of [auth, otherDevice]) {
      const res401 = await me(old);
      assert.deepEqual([res401.status, res401.body.error.code], [401, 'INVALID_TOKEN']);
    }
    assert.equal((await login(email, NEW_PASSWORD)).status, 200);
    assert.equal((await login(email, PASSWORD)).status, 401);
  });

  it('the same password again still logs out the other sessions', async () => {
    const { email, id, auth } = await newUser();
    const res = await change(auth, { currentPassword: PASSWORD, newPassword: PASSWORD });
    assert.equal(res.status, 200);
    assert.equal(await tokenVersion(id), 1);
    assert.equal((await me(auth)).status, 401);
    assert.equal((await login(email, PASSWORD)).status, 200);
  });

  it('an unverified account can change its password', async () => {
    const { auth } = await newUser({ verified: false });
    const res = await change(auth, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    assert.equal(res.status, 200);
  });

  it('a new password of 7 or 129 characters, or missing fields, is 400 VALIDATION_ERROR', async () => {
    const { id, auth } = await newUser();
    for (const body of [
      { currentPassword: PASSWORD, newPassword: 'x'.repeat(7) },
      { currentPassword: PASSWORD, newPassword: 'x'.repeat(129) },
      { currentPassword: PASSWORD },
      { newPassword: NEW_PASSWORD },
      { currentPassword: 12345678, newPassword: NEW_PASSWORD },
    ]) {
      const res = await change(auth, body);
      assert.deepEqual(
        [res.status, res.body.error.code],
        [400, 'VALIDATION_ERROR'],
        JSON.stringify(body),
      );
    }
    assert.equal(await tokenVersion(id), 0);
    for (const length of [8, 128]) {
      const fresh = await newUser();
      const ok = await change(fresh.auth, {
        currentPassword: PASSWORD,
        newPassword: 'x'.repeat(length),
      });
      assert.equal(ok.status, 200, `${length} characters`);
    }
  });
});
