import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { alertHints, keyBytes, needsExplainer, pushState, switchState } from '../src/lib/alerts.js';

const push = (fields) =>
  pushState({
    supported: true,
    permission: 'default',
    subscribed: false,
    installMode: 'none',
    ...fields,
  });

const alerts = (fields) => ({
  enabled: true,
  canToggle: true,
  deniedCode: null,
  window: 'checking',
  ...fields,
});

describe('pushState', () => {
  it('iOS Safari must install first, whatever else is true', () => {
    assert.equal(push({ installMode: 'ios', supported: false }), 'install');
  });

  it('no push support, denied, not asked, allowed with and without a subscription', () => {
    assert.equal(push({ supported: false }), 'none');
    assert.equal(push({ permission: 'denied' }), 'blocked');
    assert.equal(push({}), 'ask');
    assert.equal(push({ permission: 'granted' }), 'granted');
    assert.equal(push({ permission: 'granted', subscribed: true }), 'works');
  });

  it('the explainer only while the browser can still ask', () => {
    assert.deepEqual(
      ['ask', 'granted', 'blocked', 'none', 'install', 'works'].filter(needsExplainer),
      ['ask'],
    );
  });
});

describe('switchState', () => {
  it('hidden for non-owners, ended after the trip, locked without Plus', () => {
    assert.equal(switchState(null), 'hidden');
    assert.equal(switchState(alerts({ window: 'ended', canToggle: false })), 'ended');
    assert.equal(switchState(alerts({ canToggle: false, deniedCode: 'PLUS_REQUIRED' })), 'locked');
    assert.equal(switchState(alerts({})), 'on');
    assert.equal(switchState(alerts({ enabled: false })), 'off');
  });
});

describe('alertHints (spec §5.1)', () => {
  it('Plus, off: the explanation', () => {
    assert.deepEqual(alertHints(alerts({ enabled: false }), 'ask'), ['ALERTS_HINT_OFF']);
  });

  it('Plus, on: M88 when push works here, M85 on iOS Safari, else M84', () => {
    assert.deepEqual(alertHints(alerts({}), 'works'), ['M88']);
    assert.deepEqual(alertHints(alerts({}), 'install'), ['M85']);
    for (const state of ['ask', 'granted', 'blocked', 'none']) {
      assert.deepEqual(alertHints(alerts({}), state), ['M84'], state);
    }
  });

  it('a trip more than 6 days ahead adds M89', () => {
    assert.deepEqual(alertHints(alerts({ window: 'before' }), 'works'), ['M88', 'M89']);
  });

  it('Free: M87 only when alerts were on before the downgrade; ended and hidden say nothing', () => {
    const locked = { canToggle: false, deniedCode: 'PLUS_REQUIRED' };
    assert.deepEqual(alertHints(alerts(locked), 'works'), ['M87']);
    assert.deepEqual(alertHints(alerts({ ...locked, enabled: false }), 'works'), []);
    assert.deepEqual(alertHints(alerts({ window: 'ended' }), 'works'), []);
    assert.deepEqual(alertHints(null, 'works'), []);
  });
});

describe('keyBytes', () => {
  it('decodes an unpadded base64url VAPID key to its 65 bytes', () => {
    const bytes = Uint8Array.from({ length: 65 }, (_, i) => (i * 37 + 251) % 256);
    const key = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    assert.deepEqual(keyBytes(key), bytes);
  });
});
