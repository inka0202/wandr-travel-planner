import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

const ALLOWED = ['services/billingService.js', 'services/stripeClient.js'];

const sourceFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });

describe('Stripe guard', () => {
  it('only billingService and stripeClient import the Stripe SDK or the client', () => {
    const offenders = [];
    for (const file of sourceFiles(src)) {
      const rel = path.relative(src, file).split(path.sep).join('/');
      if (ALLOWED.includes(rel)) continue;
      const code = fs.readFileSync(file, 'utf8');
      if (/from ['"]stripe['"]|stripeClient\.js/.test(code)) offenders.push(rel);
    }
    assert.deepEqual(offenders, []);
  });
});
