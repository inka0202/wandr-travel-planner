import { describe, it, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, ipFactory } from './helpers/testApp.js';

const ctx = await startTestApp({ nodeEnv: 'production' });
const nextIp = ipFactory(34);

after(() => ctx.stop());

const logged = async (send) => {
  const lines = [];
  const write = mock.method(process.stdout, 'write', (chunk) => {
    lines.push(String(chunk));
    return true;
  });
  try {
    await send();
    // morgan writes once the response has finished.
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    write.mock.restore();
  }
  // The test runner writes to stdout too; keep morgan's line only.
  return lines.find((l) => /^(GET|POST|PATCH|DELETE) /.test(l)) ?? '';
};

describe('production request log', () => {
  it('method, path, status and time only: no query, IP or user agent', async () => {
    const ip = nextIp();
    const line = await logged(() =>
      ctx.api(ip).get('/api/public/trips/secret-token-123?utm=x').set('User-Agent', 'probe-agent'),
    );
    assert.match(line, /^GET \/api\/public\/trips\/:token 404 [\d.]+ ms\n$/);
    for (const leak of ['secret-token-123', 'utm', ip, 'probe-agent']) {
      assert.ok(!line.includes(leak), leak);
    }
  });
});
