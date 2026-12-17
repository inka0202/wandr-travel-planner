import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

// Only these may import the Trip model, so every trip lookup goes through access/.
// accountService only removes a deleted user from trips' members (architecture §13.3).
const ALLOWED = [
  'access/',
  'services/tripService.js',
  'services/sharingService.js',
  'services/accountService.js',
  'models/Trip.js',
];

const sourceFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });

describe('Trip model guard', () => {
  it('only access/, tripService, sharingService and accountService import or query the Trip model', () => {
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

describe('Message model guard', () => {
  it('only chatService imports or queries the Message model', () => {
    const offenders = sourceFiles(src)
      .map((file) => path.relative(src, file).split(path.sep).join('/'))
      .filter((rel) => !['services/chatService.js', 'models/Message.js'].includes(rel))
      .filter((rel) =>
        /models\/Message\.js|\bMessage\.(find|update|delete|count|aggregate|create|insert|exists|bulkWrite)/.test(
          fs.readFileSync(path.join(src, rel), 'utf8'),
        ),
      );
    assert.deepEqual(offenders, []);
  });
});

describe('AiMessage model guard', () => {
  it('only aiService imports or queries the AiMessage model', () => {
    const offenders = sourceFiles(src)
      .map((file) => path.relative(src, file).split(path.sep).join('/'))
      .filter((rel) => !['services/aiService.js', 'models/AiMessage.js'].includes(rel))
      .filter((rel) =>
        /models\/AiMessage\.js|\bAiMessage\.(find|update|delete|count|aggregate|create|insert|exists|bulkWrite)/.test(
          fs.readFileSync(path.join(src, rel), 'utf8'),
        ),
      );
    assert.deepEqual(offenders, []);
  });
});

describe('Gemini guard', () => {
  it('only geminiProvider calls Gemini, and only aiAssistant uses geminiProvider', () => {
    const offenders = sourceFiles(src)
      .map((file) => path.relative(src, file).split(path.sep).join('/'))
      .filter((rel) => {
        const code = fs.readFileSync(path.join(src, rel), 'utf8');
        if (rel !== 'services/geminiProvider.js' && /generativelanguage\.googleapis/.test(code))
          return true;
        return rel !== 'services/aiAssistant.js' && /geminiProvider\.js/.test(code);
      });
    assert.deepEqual(offenders, []);
  });
});

describe('Rating model guard', () => {
  it('only ratingService imports or queries the Rating model', () => {
    const offenders = sourceFiles(src)
      .map((file) => path.relative(src, file).split(path.sep).join('/'))
      .filter((rel) => !['services/ratingService.js', 'models/Rating.js'].includes(rel))
      .filter((rel) =>
        /models\/Rating\.js|\bRating\.(find|update|delete|count|aggregate|create|insert|exists|bulkWrite)/.test(
          fs.readFileSync(path.join(src, rel), 'utf8'),
        ),
      );
    assert.deepEqual(offenders, []);
  });
});

describe('Folder model guard', () => {
  it('only folderService imports or queries the Folder model', () => {
    const offenders = sourceFiles(src)
      .map((file) => path.relative(src, file).split(path.sep).join('/'))
      .filter((rel) => !['services/folderService.js', 'models/Folder.js'].includes(rel))
      .filter((rel) =>
        /models\/Folder\.js|\bFolder\.(find|update|delete|count|aggregate|create|insert|exists|bulkWrite)/.test(
          fs.readFileSync(path.join(src, rel), 'utf8'),
        ),
      );
    assert.deepEqual(offenders, []);
  });
});

describe('Push subscription guard', () => {
  it('only pushService reads or writes pushSubscriptions', () => {
    const offenders = sourceFiles(src)
      .map((file) => path.relative(src, file).split(path.sep).join('/'))
      .filter((rel) => !['services/pushService.js', 'models/User.js'].includes(rel))
      .filter((rel) => /\bpushSubscriptions\b/.test(fs.readFileSync(path.join(src, rel), 'utf8')));
    assert.deepEqual(offenders, []);
  });
});

describe('Web push guard', () => {
  it('only pushProvider uses web-push, and only pushService uses pushProvider', () => {
    const files = sourceFiles(src).map((file) => [
      path.relative(src, file).split(path.sep).join('/'),
      fs.readFileSync(file, 'utf8'),
    ]);
    const webPush = files.filter(([, code]) => /from 'web-push'/.test(code)).map(([rel]) => rel);
    const provider = files
      .filter(([rel, code]) => rel !== 'services/pushProvider.js' && /pushProvider/.test(code))
      .map(([rel]) => rel);
    assert.deepEqual(webPush, ['services/pushProvider.js']);
    assert.deepEqual(provider, ['services/pushService.js']);
  });
});
