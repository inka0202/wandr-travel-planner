import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  showsTermsModal,
  normalizeDisplayName,
  displayNameChanged,
  deleteOutcome,
  deleteTexts,
} from '../src/lib/account.js';
import { MESSAGES as M } from '../src/lib/messages.js';

const failed = (code) => ({ response: { data: { error: { code, message: 'DEV NOTE' } } } });

describe('showsTermsModal', () => {
  it('only for a logged-in user who still needs the terms, and never on /privacy', () => {
    const needs = { needsTerms: true };
    assert.equal(showsTermsModal(needs, '/'), true);
    assert.equal(showsTermsModal(needs, '/trips/1'), true);
    assert.equal(showsTermsModal(needs, '/privacy'), false);
    assert.equal(showsTermsModal({ needsTerms: false }, '/'), false);
    assert.equal(showsTermsModal(null, '/'), false);
  });
});

describe('display name', () => {
  it('is trimmed, and empty or spaces only means no name', () => {
    assert.equal(normalizeDisplayName('  Ana  '), 'Ana');
    for (const value of ['', '   ', null, undefined]) {
      assert.equal(normalizeDisplayName(value), null, String(value));
    }
  });

  it('Save is enabled only for a real change', () => {
    assert.equal(displayNameChanged('Ana', 'Ana'), false);
    assert.equal(displayNameChanged('Ana', ' Ana '), false);
    assert.equal(displayNameChanged(null, '  '), false);
    assert.equal(displayNameChanged(undefined, ''), false);
    assert.equal(displayNameChanged('Ana', 'Anna'), true);
    assert.equal(displayNameChanged('Ana', ''), true);
    assert.equal(displayNameChanged(null, 'Ana'), true);
  });
});

describe('deleteOutcome', () => {
  it('deleted: log out and say so on the home page', () => {
    assert.deepEqual(deleteOutcome(null), { logout: true, notice: M.ACCOUNT_DELETED });
  });

  it('incomplete: still log out, with the "closed, but not fully removed" text', () => {
    assert.deepEqual(deleteOutcome(failed('ACCOUNT_DELETION_INCOMPLETE')), {
      logout: true,
      notice: M.ACCOUNT_DELETION_INCOMPLETE,
    });
  });

  it('no answer: the result is unknown, so log out and show M43', () => {
    assert.deepEqual(deleteOutcome(new TypeError('Network Error')), {
      logout: true,
      notice: M.M43,
    });
  });

  it('nothing deleted: stay logged in, the dialog shows why', () => {
    const cases = [
      ['WRONG_PASSWORD', M.WRONG_PASSWORD],
      ['RATE_LIMITED', M.WRONG_PASSWORD_RATE_LIMITED],
      ['INTERNAL', M.M43],
    ];
    for (const [code, message] of cases) {
      assert.deepEqual(deleteOutcome(failed(code)), { logout: false, message }, code);
    }
  });
});

describe('deleteTexts', () => {
  const user = { accountType: 'user' };
  it('Plus (also past due): M31a with the shared trips, then the usual text', () => {
    assert.deepEqual(deleteTexts(user, 'plus', 2), [M.M31a(2), M.DELETE_TEXT_USER]);
    assert.deepEqual(deleteTexts(user, 'plus'), [M.M31a(0), M.DELETE_TEXT_USER]);
    assert.match(M.M31a(0), /including 0 shared trips/);
  });

  it('Free and unverified: the usual text; Partner: the Partner text', () => {
    assert.deepEqual(deleteTexts(user, 'free'), [M.DELETE_TEXT_USER]);
    assert.deepEqual(deleteTexts(user, 'unverified'), [M.DELETE_TEXT_USER]);
    assert.deepEqual(deleteTexts({ accountType: 'partner' }, 'partner'), [M.DELETE_TEXT_PARTNER]);
  });
});
