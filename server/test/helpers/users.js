import { mock } from 'node:test';
import User from '../../src/models/User.js';

export const PASSWORD = 'correct-horse-battery';

export const brevoAccepted = () =>
  new Response(JSON.stringify({ messageId: '<1@brevo>' }), {
    status: 201,
    headers: { 'content-type': 'application/json' },
  });

/**
 * Registers through the API with Brevo stubbed. Returns the response; on 201 the user is
 * verified unless `verified: false`.
 * @param {object} api  ctx.api(ip)
 * @param {object} body  at least `email`; password and termsAccepted have defaults
 */
export const registerUser = async (api, { verified = true, ...body }) => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => brevoAccepted());
  let res;
  try {
    res = await api
      .post('/api/auth/register')
      .send({ password: PASSWORD, termsAccepted: true, ...body });
  } finally {
    fetchMock.mock.restore();
  }
  if (res.status === 201 && verified) {
    await User.updateOne({ _id: res.body.user._id }, { $set: { emailVerifiedAt: new Date() } });
  }
  return res;
};
