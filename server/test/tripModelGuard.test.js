import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

// Only these may import the Trip model, so every trip lookup goes through access/.
const ALLOWED = ['access/', 'services/tripService.js', 'models/Trip.js'];

const sourceFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });

describe('Trip model guard', () => {
  it('only access/ and tripService import or query the Trip model', () => {
    const offenders = [];
    for (const file of sourceFiles(src)) {
      const rel = path.relative(src, file).split(path.sep).join('/');
      if (ALLOWED.some((allowed) => rel.startsWith(allowed))) continue;
      const code = fs.readFileSync(file, 'utf8');
      if (
        /models\/Trip\.js|\bTrip\.(find|update|delete|count|aggregate|create|insert|bulkWrite|replace)/.test(
          code,
        )
      ) {
        offenders.push(rel);
      }
    }
    assert.deepEqual(offenders, []);
  });
});
