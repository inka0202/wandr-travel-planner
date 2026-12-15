import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  inviteError,
  memberCount,
  memberName,
  panelState,
  roleLabel,
  shareUrl,
} from '../src/lib/sharing.js';
import { MESSAGES as M } from '../src/lib/messages.js';

describe('panelState', () => {
  it('open for a Plus owner, frozen for a shared trip without Plus, else upgrade', () => {
    assert.equal(panelState({ canShare: true, shareDeniedCode: null }), 'open');
    assert.equal(panelState({ canShare: false, shareDeniedCode: 'SHARING_FROZEN' }), 'frozen');
    assert.equal(panelState({ canShare: false, shareDeniedCode: 'PLUS_REQUIRED' }), 'upgrade');
    assert.equal(panelState(undefined), 'upgrade');
  });
});

describe('inviteError', () => {
  it('M57 for empty, malformed or too long addresses, before any request', () => {
    for (const email of ['', '   ', 'anna', 'anna@mail', '@mail.com', `${'a'.repeat(250)}@b.com`]) {
      assert.equal(inviteError(email), M.M57, email);
    }
  });

  it('accepts a valid address, also with spaces and capitals', () => {
    assert.equal(inviteError('anna@mail.com'), null);
    assert.equal(inviteError('  Anna@Mail.com '), null);
  });
});

describe('member labels', () => {
  it('"A Wandr user" without a name', () => {
    assert.equal(memberName({ name: 'Anna' }), 'Anna');
    assert.equal(memberName({ name: null }), M.OWNER_NO_NAME);
  });

  it('role labels', () => {
    assert.deepEqual(['owner', 'editor', 'viewer'].map(roleLabel), [
      M.ROLE_OWNER,
      M.ROLE_EDITOR,
      M.ROLE_VIEWER,
    ]);
  });
});

describe('shareUrl', () => {
  it('builds the link page address on this site', () => {
    assert.equal(shareUrl('https://wandr.app', 'abc_-1'), 'https://wandr.app/shared/abc_-1');
  });
});

describe('memberCount', () => {
  it('uses memberCount, else the member list', () => {
    assert.equal(memberCount({ memberCount: 3, members: [{}] }), 3);
    assert.equal(memberCount({ members: [{}, {}] }), 2);
    assert.equal(memberCount({}), 1);
  });
});
