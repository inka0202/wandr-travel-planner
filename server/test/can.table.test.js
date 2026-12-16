import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { can, assertCan, ACTIONS } from '../src/access/can.js';

// Expected results, written by hand from the permission tables (not derived
// from can()). A field left out matches any value. Each combination must match
// exactly one row.
const MEMBERS = ['owner', 'editor', 'viewer'];
const COLLABORATORS = ['editor', 'viewer'];
const OUTSIDERS = ['link', 'none'];

const ownerOnly = (action) => [
  { action, role: 'owner', expect: 'ok' },
  { action, role: COLLABORATORS, expect: 'NOT_TRIP_OWNER' },
  { action, role: OUTSIDERS, expect: 'TRIP_NOT_FOUND' },
];

const plusMembersOnly = (action) => [
  { action, role: MEMBERS, actorPlan: 'plus', expect: 'ok' },
  { action, role: MEMBERS, actorPlan: 'free', expect: 'PLUS_REQUIRED' },
  { action, role: OUTSIDERS, expect: 'TRIP_NOT_FOUND' },
];

const anyMember = (action) => [
  { action, role: MEMBERS, expect: 'ok' },
  { action, role: OUTSIDERS, expect: 'TRIP_NOT_FOUND' },
];

const ROWS = [
  ...anyMember('view'),

  { action: 'edit', role: 'owner', state: 'editable', expect: 'ok' },
  { action: 'edit', role: 'owner', state: 'frozen', expect: 'TRIP_OVER_FREE_LIMIT' },
  { action: 'edit', role: 'editor', ownerPlan: 'plus', expect: 'ok' },
  { action: 'edit', role: 'editor', ownerPlan: 'free', expect: 'TRIP_FROZEN' },
  { action: 'edit', role: 'viewer', expect: 'TRIP_VIEWER_READ_ONLY' },
  { action: 'edit', role: OUTSIDERS, expect: 'TRIP_NOT_FOUND' },

  ...ownerOnly('delete'),

  { action: 'share', role: 'owner', ownerPlan: 'plus', expect: 'ok' },
  { action: 'share', role: 'owner', ownerPlan: 'free', shared: true, expect: 'SHARING_FROZEN' },
  { action: 'share', role: 'owner', ownerPlan: 'free', shared: false, expect: 'PLUS_REQUIRED' },
  { action: 'share', role: COLLABORATORS, expect: 'NOT_TRIP_OWNER' },
  { action: 'share', role: OUTSIDERS, expect: 'TRIP_NOT_FOUND' },

  ...ownerOnly('removeMember'),
  ...ownerOnly('revokeLink'),

  { action: 'leave', role: 'owner', expect: 'OWNER_CANNOT_LEAVE' },
  { action: 'leave', role: COLLABORATORS, expect: 'ok' },
  { action: 'leave', role: OUTSIDERS, expect: 'TRIP_NOT_FOUND' },

  ...anyMember('readChat'),
  ...anyMember('readAI'),

  { action: 'sendChat', role: MEMBERS, ownerPlan: 'plus', expect: 'ok' },
  { action: 'sendChat', role: MEMBERS, ownerPlan: 'free', expect: 'CHAT_READ_ONLY' },
  { action: 'sendChat', role: OUTSIDERS, expect: 'TRIP_NOT_FOUND' },

  { action: 'sendAI', role: 'viewer', expect: 'AI_EDITORS_WITH_PLUS_ONLY' },
  { action: 'sendAI', role: 'editor', actorPlan: 'free', expect: 'AI_EDITORS_WITH_PLUS_ONLY' },
  {
    action: 'sendAI',
    role: 'editor',
    actorPlan: 'plus',
    ownerPlan: 'plus',
    origin: 'ai',
    expect: 'ok',
  },
  {
    action: 'sendAI',
    role: 'editor',
    actorPlan: 'plus',
    ownerPlan: 'plus',
    origin: 'manual',
    expect: 'AI_TRIP_REQUIRED',
  },
  { action: 'sendAI', role: 'editor', actorPlan: 'plus', ownerPlan: 'free', expect: 'TRIP_FROZEN' },
  { action: 'sendAI', role: 'owner', ownerPlan: 'plus', origin: 'ai', expect: 'ok' },
  {
    action: 'sendAI',
    role: 'owner',
    ownerPlan: 'plus',
    origin: 'manual',
    expect: 'AI_TRIP_REQUIRED',
  },
  {
    action: 'sendAI',
    role: 'owner',
    ownerPlan: 'free',
    state: 'frozen',
    expect: 'TRIP_OVER_FREE_LIMIT',
  },
  {
    action: 'sendAI',
    role: 'owner',
    ownerPlan: 'free',
    state: 'editable',
    origin: 'ai',
    expect: 'ok',
  },
  {
    action: 'sendAI',
    role: 'owner',
    ownerPlan: 'free',
    state: 'editable',
    origin: 'manual',
    expect: 'AI_FREE_SCOPE',
  },
  { action: 'sendAI', role: OUTSIDERS, expect: 'TRIP_NOT_FOUND' },

  { action: 'makeAi', role: 'owner', origin: 'ai', expect: 'ALREADY_AI_TRIP' },
  { action: 'makeAi', role: 'owner', origin: 'manual', state: 'editable', expect: 'ok' },
  {
    action: 'makeAi',
    role: 'owner',
    origin: 'manual',
    state: 'frozen',
    expect: 'TRIP_OVER_FREE_LIMIT',
  },
  { action: 'makeAi', role: COLLABORATORS, expect: 'NOT_TRIP_OWNER' },
  { action: 'makeAi', role: OUTSIDERS, expect: 'TRIP_NOT_FOUND' },

  { action: 'copy', role: 'link', actorPlan: ['free', 'plus'], expect: 'ok' },
  { action: 'copy', role: 'link', actorPlan: 'unverified', expect: 'EMAIL_NOT_VERIFIED' },
  { action: 'copy', role: 'link', actorPlan: 'partner', expect: 'PARTNER_NO_TRIPS' },
  { action: 'copy', role: MEMBERS, expect: 'COPY_NOT_ALLOWED' },
  { action: 'copy', role: 'none', expect: 'TRIP_NOT_FOUND' },

  { action: 'toggleAlerts', role: 'owner', ownerPlan: 'plus', expect: 'ok' },
  { action: 'toggleAlerts', role: 'owner', ownerPlan: 'free', expect: 'PLUS_REQUIRED' },
  { action: 'toggleAlerts', role: COLLABORATORS, expect: 'NOT_TRIP_OWNER' },
  { action: 'toggleAlerts', role: OUTSIDERS, expect: 'TRIP_NOT_FOUND' },

  ...plusMembersOnly('fileInFolder'),
  ...plusMembersOnly('compare'),
];

// Only combinations that can exist: an owner is the actor, so both plans are
// the same; members are verified users; a Plus owner's trips are never frozen;
// "shared" (collaborators or a link) only varies for the owner.
const combinations = () => {
  const out = [];
  for (const role of [...MEMBERS, ...OUTSIDERS]) {
    for (const ownerPlan of ['free', 'plus']) {
      const actorPlans =
        role === 'owner'
          ? [ownerPlan]
          : COLLABORATORS.includes(role)
            ? ['free', 'plus']
            : ['unverified', 'free', 'plus', 'partner'];
      for (const actorPlan of actorPlans) {
        for (const state of ownerPlan === 'plus' ? ['editable'] : ['editable', 'frozen']) {
          for (const origin of ['manual', 'ai']) {
            for (const shared of role === 'owner' ? [false, true] : [role !== 'none']) {
              out.push({ role, ownerPlan, actorPlan, state, origin, shared });
            }
          }
        }
      }
    }
  }
  return out;
};

const matches = (row, combo) =>
  Object.entries(combo).every(([key, value]) => {
    const want = row[key];
    if (want === undefined) return true;
    return Array.isArray(want) ? want.includes(value) : want === value;
  });

const contextFor = ({ role, ownerPlan, actorPlan, state, origin, shared }) => ({
  role,
  actor: { _id: 'actor' },
  actorPlan,
  ownerPlan,
  trip:
    role === 'none'
      ? null
      : {
          origin,
          members: shared && role === 'owner' ? [{}, {}] : [{}],
          shareLink: shared && role === 'link' ? { token: 't' } : null,
        },
  ownerTripEditable: async () => state === 'editable',
});

describe('can(): table test', () => {
  it('every action has rows', () => {
    const covered = new Set(ROWS.map((r) => r.action));
    assert.deepEqual([...covered].sort(), [...ACTIONS].sort());
  });

  for (const action of ACTIONS) {
    it(`${action}: every combination matches exactly one row and can() agrees`, async () => {
      for (const combo of combinations()) {
        const hits = ROWS.filter((r) => r.action === action && matches(r, combo));
        const label = `${action} ${JSON.stringify(combo)}`;
        assert.equal(hits.length, 1, `${label}: ${hits.length} rows`);

        const result = await can(contextFor(combo), action);
        const got = result.ok ? 'ok' : result.code;
        assert.equal(got, hits[0].expect, label);
        if (!result.ok) {
          assert.equal(result.status, got === 'TRIP_NOT_FOUND' ? 404 : 403, label);
        }
      }
    });
  }
});

describe('can() and assertCan()', () => {
  const owner = contextFor({
    role: 'owner',
    ownerPlan: 'free',
    actorPlan: 'free',
    state: 'editable',
    origin: 'manual',
    shared: false,
  });

  it('rejects an unknown action', async () => {
    await assert.rejects(can(owner, 'teleport'), /Unknown trip action/);
  });

  it('assertCan passes when allowed and throws the denial as an ApiError', async () => {
    await assertCan(owner, 'edit');
    await assert.rejects(assertCan(owner, 'share'), { statusCode: 403, code: 'PLUS_REQUIRED' });
    await assert.rejects(assertCan({ ...owner, role: 'none', trip: null }, 'view'), {
      statusCode: 404,
      code: 'TRIP_NOT_FOUND',
    });
  });

  it('never denies with 401', async () => {
    for (const action of ACTIONS) {
      for (const combo of combinations()) {
        const result = await can(contextFor(combo), action);
        assert.notEqual(result.status, 401);
      }
    }
  });
});
