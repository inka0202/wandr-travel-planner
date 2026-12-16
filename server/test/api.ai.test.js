import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Trip from '../src/models/Trip.js';
import Rating from '../src/models/Rating.js';
import User from '../src/models/User.js';
import Usage from '../src/models/Usage.js';
import AiMessage from '../src/models/AiMessage.js';
import { BURST, LIMITS, PLANS } from '../src/config/plans.js';
import { dayKey, PACIFIC, WARSAW } from '../src/utils/days.js';
import { startTestApp, assertNoRealFetch, ipFactory, TEST_GEMINI } from './helpers/testApp.js';
import { chatHelpers, nextEvent } from './helpers/chat.js';
import { PASSWORD } from './helpers/users.js';
import { reply, stubAi } from './helpers/gemini.js';

const ctx = await startTestApp({ sockets: true });
const nextIp = ipFactory(25);
const { newUser, plusUser, dbTrip, sharedTrip, joined, closeAll } = chatHelpers(ctx, nextIp, 'ai');

after(() => ctx.stop());
afterEach(() => {
  closeAll();
  mock.restoreAll();
  assertNoRealFetch();
});

const DAY = 24 * 60 * 60 * 1000;
const isoDay = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

const tripBody = (extra = {}) => ({
  destination: { name: 'Gdansk', country: 'Poland', latitude: 54.35, longitude: 18.65 },
  startDate: isoDay(3),
  endDate: isoDay(5),
  ...extra,
});

const send = (user, tripId, { text = 'Plan 2 days here', ...extra } = {}) =>
  user.post(`/api/trips/${tripId}/ai/messages`, {
    text,
    clientId: crypto.randomUUID(),
    forecast: null,
    ...extra,
  });

const freeAiTrip = async (user = null) => {
  const owner = user ?? (await newUser());
  const res = await owner.post('/api/trips', tripBody({ origin: 'ai' }));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { owner, tripId: res.body.trip._id };
};

const used = async (user) => (await user.get('/api/auth/me')).body.usage.aiMessagesToday;
const geminiSpent = async () =>
  (await Usage.findById(`budget:gemini:${dayKey(PACIFIC)}`).lean())?.count ?? 0;
const setUsage = (id, count) =>
  Usage.updateOne(
    { _id: id },
    { $set: { count, expiresAt: new Date(Date.now() + DAY) } },
    { upsert: true },
  );
const codeOf = (res) => res.body.error?.code;
const asAiTrip = async (trip) => {
  await Trip.updateOne({ _id: trip._id }, { $set: { origin: 'ai' } });
  return trip;
};
const sharedAiTrip = async () => {
  const shared = await sharedTrip();
  await asAiTrip(shared.trip);
  return shared;
};
const quiet = () => mock.method(console, 'warn', () => {});

describe('POST /trips with origin', () => {
  it('"Plan with AI" saves an AI trip and takes the Free AI slot; copy is refused', async () => {
    const owner = await newUser();
    const { tripId } = await freeAiTrip(owner);
    assert.equal((await Trip.findById(tripId).lean()).origin, 'ai');
    assert.equal((await User.findById(owner.id).lean()).ownedTrips.ai, 1);

    const second = await owner.post('/api/trips', tripBody({ origin: 'ai' }));
    assert.equal(codeOf(second), 'TRIP_LIMIT_AI');
    const copy = await owner.post('/api/trips', tripBody({ origin: 'copy' }));
    assert.equal(copy.status, 400);
  });
});

describe('POST /trips/:id/ai/messages: a conversation', () => {
  it('looks up places, proposes only real ones and stores the pair (3 Gemini requests)', async () => {
    const { owner, tripId } = await freeAiTrip();
    const spentBefore = await geminiSpent();
    const sent = stubAi({
      replies: [
        reply.call('searchAttractions', { kind: 'museums' }),
        reply.call(
          'proposeAttractions',
          { xids: ['N2', 'N1', 'MADE-UP', 'N2'] },
          { signature: 's2' },
        ),
        reply.text('Day 1: **Old Town**. Day 2: the museum.'),
      ],
    });

    const res = await send(owner, tripId);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const [question, answer] = res.body.messages;
    assert.equal(question.role, 'user');
    assert.equal(question.text, 'Plan 2 days here');
    assert.equal(question.author.status, 'member');
    assert.equal(answer.role, 'assistant');
    assert.equal(answer.author, null);
    assert.equal(answer.text, 'Day 1: **Old Town**. Day 2: the museum.');
    assert.deepEqual(
      answer.suggestions.map((s) => [s.xid, s.name, s.kind]),
      [
        ['N2', 'Maritime Museum', 'museums'],
        ['N1', 'Old Town', 'historic'],
      ],
    );
    assert.equal(res.body.state.remainingToday, PLANS.free.aiMessagesPerDay - 1);
    assert.equal(res.body.state.canSend, true);

    assert.deepEqual(sent.unexpected, []);
    assert.equal(sent.gemini.length, 3);
    assert.equal(sent.otm, 1, 'one lookup per message');
    assert.equal((await geminiSpent()) - spentBefore, 3, 'each request counts');
    assert.equal(await used(owner), 1);
    const me = (await owner.get('/api/auth/me')).body;
    assert.equal(me.usage.searchesToday, 0, 'AI lookups never count as searches');

    const [first, second] = sent.gemini;
    assert.ok(first.url.endsWith(`/models/${TEST_GEMINI.model}:generateContent`));
    assert.ok(!first.url.includes(TEST_GEMINI.key));
    assert.equal(first.headers['x-goog-api-key'], TEST_GEMINI.key);
    assert.deepEqual(
      first.body.tools[0].functionDeclarations.map((t) => t.name),
      ['searchAttractions', 'getRatings', 'proposeAttractions'],
    );
    assert.equal(first.body.toolConfig.functionCallingConfig.mode, 'AUTO');
    const echoed = second.body.contents.at(-2);
    assert.equal(echoed.role, 'model');
    assert.equal(echoed.parts[0].thoughtSignature, 'sig-1');
    const toolTurn = second.body.contents.at(-1);
    assert.equal(toolTurn.parts[0].functionResponse.name, 'searchAttractions');
    assert.deepEqual(
      toolTurn.parts[0].functionResponse.response.attractions.map((a) => a.xid),
      ['N2'],
    );
    assert.match(first.body.systemInstruction.parts[0].text, /Destination: Gdansk, Poland/);
    assert.match(first.body.systemInstruction.parts[0].text, /Nothing is in the trip yet\./);
  });

  it('getRatings answers Wandr averages for looked-up and saved places only', async () => {
    const { owner, tripId } = await freeAiTrip();
    await Trip.updateOne(
      { _id: tripId },
      {
        $set: {
          savedAttractions: [
            { xid: 'SAVED1', name: 'Saved place', latitude: 54.3, longitude: 18.6 },
          ],
        },
      },
    );
    const raters = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
    await Rating.create([
      { user: raters[0], xid: 'N1', rating: 5 },
      { user: raters[1], xid: 'N1', rating: 4 },
      { user: raters[0], xid: 'SAVED1', rating: 3 },
      { user: raters[0], xid: 'ELSEWHERE', rating: 5 },
    ]);
    const sent = stubAi({
      replies: [
        reply.call('searchAttractions'),
        reply.call('getRatings', { xids: ['N1', 'N2', 'SAVED1', 'ELSEWHERE'] }),
        reply.text('**Old Town** is the best rated.'),
      ],
    });

    const res = await send(owner, tripId, { text: 'Show the best-rated places' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const toolTurn = sent.gemini[2].body.contents.at(-1);
    assert.equal(toolTurn.parts[0].functionResponse.name, 'getRatings');
    const { ratings } = toolTurn.parts[0].functionResponse.response;
    assert.deepEqual(
      [...ratings].sort((a, b) => a.xid.localeCompare(b.xid)),
      [
        { xid: 'N1', average: 4.5, count: 2 },
        { xid: 'SAVED1', average: 3, count: 1 },
      ],
    );
    assert.match(sent.gemini[0].body.systemInstruction.parts[0].text, /never invent a rating/);
  });

  it('text together with a proposal ends the message without another request', async () => {
    const { owner, tripId } = await freeAiTrip();
    const sent = stubAi({
      replies: [
        reply.call('searchAttractions'),
        reply.call('proposeAttractions', { xids: ['N3'] }, { text: 'Try the park.' }),
      ],
    });
    const res = await send(owner, tripId);
    assert.equal(res.status, 201);
    assert.equal(sent.gemini.length, 2);
    assert.deepEqual(
      res.body.messages[1].suggestions.map((s) => s.xid),
      ['N3'],
    );
  });

  it(`after ${LIMITS.aiToolRoundsMax} tool rounds the last request has tools off`, async () => {
    const { owner, tripId } = await freeAiTrip();
    const sent = stubAi({
      replies: [
        reply.call('searchAttractions'),
        reply.call('searchAttractions'),
        reply.call('searchAttractions'),
        reply.text('Done.'),
      ],
    });
    const res = await send(owner, tripId);
    assert.equal(res.status, 201);
    assert.equal(sent.gemini.length, LIMITS.aiToolRoundsMax + 1);
    assert.equal(sent.gemini.at(-1).body.toolConfig.functionCallingConfig.mode, 'NONE');
  });

  it('lookup unavailable: the answer is stored without cards and still counts', async () => {
    // Another place, so the cache from earlier tests can't answer.
    const owner = await newUser();
    const created = await owner.post(
      '/api/trips',
      tripBody({
        origin: 'ai',
        destination: { name: 'Krakow', latitude: 50.06, longitude: 19.94 },
      }),
    );
    const tripId = created.body.trip._id;
    quiet();
    const sent = stubAi({
      otmStatus: 500,
      otm: { error: 'down' },
      replies: [reply.call('searchAttractions'), reply.text("I can't look up places right now.")],
    });
    const res = await send(owner, tripId);
    assert.equal(res.status, 201);
    assert.deepEqual(res.body.messages[1].suggestions, []);
    assert.deepEqual(sent.gemini[1].body.contents.at(-1).parts[0].functionResponse.response, {
      unavailable: true,
    });
    assert.equal(await used(owner), 1);
  });

  it('the same clientId twice: one answer, one allowance, one Gemini request', async () => {
    const { owner, tripId } = await freeAiTrip();
    const sent = stubAi({ replies: [reply.text('Hello!')] });
    const body = { text: 'Hi', clientId: crypto.randomUUID(), forecast: null };
    const first = await owner.post(`/api/trips/${tripId}/ai/messages`, body);
    const again = await owner.post(`/api/trips/${tripId}/ai/messages`, body);
    assert.equal(first.status, 201);
    assert.equal(again.status, 200);
    assert.deepEqual(
      again.body.messages.map((m) => m._id),
      first.body.messages.map((m) => m._id),
    );
    assert.equal(sent.gemini.length, 1);
    assert.equal(await used(owner), 1);
  });

  it('sends the last messages as history, oldest first', async () => {
    const { owner, tripId } = await freeAiTrip();
    stubAi({ replies: [reply.text('First answer')] });
    await send(owner, tripId, { text: 'First question' });
    mock.restoreAll();
    const sent = stubAi({ replies: [reply.text('Second answer')] });
    await send(owner, tripId, { text: 'Second question' });
    const texts = sent.gemini[0].body.contents.map((c) => [c.role, c.parts[0].text]);
    assert.deepEqual(texts, [
      ['user', 'First question'],
      ['model', 'First answer'],
      ['user', 'Second question'],
    ]);
  });
});

describe('who can send (can(sendAI))', () => {
  it('Free owner, trip made by hand → AI_FREE_SCOPE; nothing sent to Gemini', async () => {
    const owner = await newUser();
    const trip = await dbTrip(owner);
    const sent = stubAi();
    const res = await send(owner, trip._id);
    assert.equal(res.status, 403);
    assert.equal(codeOf(res), 'AI_FREE_SCOPE');
    assert.equal(sent.gemini.length, 0);
  });

  it('shared Plus trip: owner sends; Free editor and viewer → AI_EDITORS_WITH_PLUS_ONLY', async () => {
    const { owner, editor, viewer, tripId } = await sharedAiTrip();
    stubAi({ replies: [reply.text('Sure.')] });
    assert.equal((await send(owner, tripId)).status, 201);
    for (const user of [editor, viewer]) {
      const res = await send(user, tripId);
      assert.equal(res.status, 403);
      assert.equal(codeOf(res), 'AI_EDITORS_WITH_PLUS_ONLY');
    }
  });

  it('a Plus editor sends; the message counts against the editor, not the owner', async () => {
    const owner = await plusUser();
    const editor = await plusUser();
    const trip = await asAiTrip(await dbTrip(owner, [[editor, 'editor']]));
    stubAi({ replies: [reply.text('Sure.')] });
    assert.equal((await send(editor, trip._id)).status, 201);
    assert.equal(await used(editor), 1);
    assert.equal(await used(owner), 0);
  });

  it('a non-member gets 404 on reading and sending', async () => {
    const { tripId } = await freeAiTrip();
    const stranger = await newUser();
    assert.equal((await stranger.get(`/api/trips/${tripId}/ai/messages`)).status, 404);
    assert.equal((await send(stranger, tripId)).status, 404);
  });
});

describe('limits and failures', () => {
  it(`Free: the ${PLANS.free.aiMessagesPerDay}th message works, the next → AI_DAILY_LIMIT`, async () => {
    const { owner, tripId } = await freeAiTrip();
    await setUsage(`ai:${owner.id}:${dayKey(WARSAW)}`, PLANS.free.aiMessagesPerDay - 1);
    stubAi({ replies: [reply.text('Last one.')] });
    const last = await send(owner, tripId);
    assert.equal(last.status, 201);
    assert.equal(last.body.state.canSend, false);
    assert.equal(last.body.state.deniedCode, 'AI_DAILY_LIMIT');

    const over = await send(owner, tripId);
    assert.equal(over.status, 429);
    assert.equal(codeOf(over), 'AI_DAILY_LIMIT');
    assert.equal(over.body.error.details.plan, 'free');
  });

  for (const [name, script] of [
    ['a 500', reply.status(500)],
    ["Google's own 429", reply.status(429)],
    ['a blocked prompt', reply.blocked()],
    ['a safety stop', reply.finish('SAFETY')],
    ['a network error', reply.network()],
  ]) {
    it(`Gemini ${name} → AI_UNAVAILABLE, nothing stored, allowance refunded`, async () => {
      const { owner, tripId } = await freeAiTrip();
      const warn = quiet();
      stubAi({ replies: [script] });
      const res = await send(owner, tripId, { text: 'secret question text' });
      assert.equal(res.status, 503);
      assert.equal(codeOf(res), 'AI_UNAVAILABLE');
      assert.equal(await AiMessage.countDocuments({ trip: tripId }), 0);
      assert.equal(await used(owner), 0);
      const logged = warn.mock.calls.map((c) => c.arguments.join(' ')).join('\n');
      assert.ok(!logged.includes('secret question text'));
      assert.ok(!logged.includes(TEST_GEMINI.key));
    });
  }

  it("Wandr's Gemini budget used up → AI_BUDGET_EXHAUSTED with resetsAt; shown on opening too", async () => {
    const { owner, tripId } = await freeAiTrip();
    await setUsage(`budget:gemini:${dayKey(PACIFIC)}`, 400);
    quiet();
    const sent = stubAi();
    const res = await send(owner, tripId);
    assert.equal(res.status, 503);
    assert.equal(codeOf(res), 'AI_BUDGET_EXHAUSTED');
    assert.ok(res.body.error.details.resetsAt);
    assert.equal(sent.gemini.length, 0);
    assert.equal(await used(owner), 0);

    const panel = await owner.get(`/api/trips/${tripId}/ai/messages`);
    assert.equal(panel.body.state.canSend, false);
    assert.equal(panel.body.state.deniedCode, 'AI_BUDGET_EXHAUSTED');
    assert.equal(panel.body.state.budgetAvailable, false);
    await setUsage(`budget:gemini:${dayKey(PACIFIC)}`, 0);
  });

  it('the budget running out mid-message refunds the allowance', async () => {
    const { owner, tripId } = await freeAiTrip();
    await setUsage(`budget:gemini:${dayKey(PACIFIC)}`, 399);
    quiet();
    stubAi({ replies: [reply.call('searchAttractions')] });
    const res = await send(owner, tripId);
    assert.equal(codeOf(res), 'AI_BUDGET_EXHAUSTED');
    assert.equal(await used(owner), 0);
    assert.equal(await AiMessage.countDocuments({ trip: tripId }), 0);
    await setUsage(`budget:gemini:${dayKey(PACIFIC)}`, 0);
  });

  it(`burst: the ${BURST.ai.limit + 1}th request in 5 minutes → AI_RATE_LIMITED`, async () => {
    const { owner, tripId } = await freeAiTrip();
    for (let i = 0; i < BURST.ai.limit; i++) {
      assert.equal((await send(owner, tripId, { text: ' ' })).status, 400);
    }
    const res = await send(owner, tripId);
    assert.equal(res.status, 429);
    assert.equal(codeOf(res), 'AI_RATE_LIMITED');
  });

  it('validation: 2,000 characters pass, 2,001 and bad fields are refused', async () => {
    const { owner, tripId } = await freeAiTrip();
    stubAi({ replies: [reply.text('ok')] });
    const max = 'a'.repeat(LIMITS.aiMessageMaxChars);
    assert.equal((await send(owner, tripId, { text: max })).status, 201);
    const day = (date, extra = {}) => ({
      date,
      tempMax: 5,
      tempMin: 1,
      weatherCode: 61,
      precipitationProb: 80,
      windMax: 20,
      ...extra,
    });
    for (const extra of [
      { text: `${max}a` },
      { clientId: 'not-a-uuid' },
      { forecast: { timezone: 'Nowhere/City', daily: [] } },
      { forecast: { timezone: 'Europe/Warsaw', daily: [day(isoDay(1), { weatherCode: 7 })] } },
      { forecast: { timezone: 'Europe/Warsaw', daily: [day(isoDay(30))] } },
      { forecast: { timezone: 'Europe/Warsaw', daily: [day(isoDay(2)), day(isoDay(1))] } },
      { forecast: { timezone: 'Europe/Warsaw', daily: [day(isoDay(1), { tempMax: 1.5 })] } },
    ]) {
      const res = await send(owner, tripId, extra);
      assert.equal(res.status, 400, JSON.stringify(extra).slice(0, 80));
    }
  });

  it("a forecast for another time zone than the trip's is refused", async () => {
    const owner = await newUser();
    const res = await owner.post(
      '/api/trips',
      tripBody({
        origin: 'ai',
        destination: {
          name: 'Gdansk',
          latitude: 54.35,
          longitude: 18.65,
          timezone: 'Europe/Warsaw',
        },
      }),
    );
    const sent = stubAi();
    const bad = await send(owner, res.body.trip._id, {
      forecast: { timezone: 'Asia/Tokyo', daily: [] },
    });
    assert.equal(bad.status, 400);
    assert.equal(sent.gemini.length, 0);
  });
});

describe('forecast in the prompt', () => {
  it('forecast days inside the trip become weather lines; the rest is dropped', async () => {
    const owner = await newUser();
    const res = await owner.post('/api/trips', tripBody({ origin: 'ai' }));
    const sent = stubAi({ replies: [reply.text('Take an umbrella.')] });
    const daily = [0, 3, 4].map((offset) => ({
      date: isoDay(offset),
      tempMax: 4,
      tempMin: -1,
      weatherCode: offset === 3 ? 61 : 0,
      precipitationProb: 70,
      windMax: 15,
    }));
    await send(owner, res.body.trip._id, { forecast: { timezone: 'Europe/Warsaw', daily } });
    const prompt = sent.gemini[0].body.systemInstruction.parts[0].text;
    assert.match(prompt, new RegExp(`${isoDay(3)}: Slight rain, 4°C / -1°C, rain chance 70%`));
    assert.ok(!prompt.includes(isoDay(0)), 'a day before the trip is dropped');
  });

  it('a trip more than 7 days ahead: "not available yet"', async () => {
    const owner = await newUser();
    const res = await owner.post(
      '/api/trips',
      tripBody({ origin: 'ai', startDate: isoDay(20), endDate: isoDay(22) }),
    );
    const sent = stubAi({ replies: [reply.text('No forecast yet.')] });
    await send(owner, res.body.trip._id);
    assert.match(sent.gemini[0].body.systemInstruction.parts[0].text, /not available yet/);
  });
});

describe('reading and live updates', () => {
  it('every member reads the conversation with labels; the panel state is per user', async () => {
    const { owner, viewer, tripId } = await sharedAiTrip();
    stubAi({ replies: [reply.text('Hi all.')] });
    await send(owner, tripId);

    const res = await viewer.get(`/api/trips/${tripId}/ai/messages`);
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.messages.map((m) => m.role),
      ['user', 'assistant'],
    );
    assert.deepEqual(res.body.messages[0].author, {
      id: owner.id,
      name: owner.name,
      status: 'member',
    });
    assert.equal(res.body.hasMore, false);
    assert.equal(res.body.state.canSend, false);
    assert.equal(res.body.state.deniedCode, 'AI_EDITORS_WITH_PLUS_ONLY');

    const bad = await viewer.get(
      `/api/trips/${tripId}/ai/messages?before=${res.body.messages[0]._id}&after=${res.body.messages[0]._id}`,
    );
    assert.equal(bad.status, 400);
  });

  it('GET /trips/:id says whether the tab can show', async () => {
    const owner = await newUser();
    const manual = await dbTrip(owner);
    const summary = (await owner.get(`/api/trips/${manual._id}`)).body.ai;
    assert.deepEqual(summary, {
      canSend: false,
      deniedCode: 'AI_FREE_SCOPE',
      hasConversation: false,
      canTurnOn: true,
    });

    const { owner: aiOwner, tripId } = await freeAiTrip();
    assert.equal((await aiOwner.get(`/api/trips/${tripId}`)).body.ai.canSend, true);
    stubAi({ replies: [reply.text('Hi.')] });
    await send(aiOwner, tripId);
    assert.equal((await aiOwner.get(`/api/trips/${tripId}`)).body.ai.hasConversation, true);
  });

  it('an answer reaches every member with the trip open (ai:message)', async () => {
    const { owner, viewer, tripId } = await sharedAiTrip();
    const socket = await joined(viewer, tripId);
    const event = nextEvent(socket, 'ai:message');
    stubAi({ replies: [reply.text('Live!')] });
    await send(owner, tripId);
    const { tripId: eventTrip, messages } = await event;
    assert.equal(eventTrip, tripId);
    assert.deepEqual(
      messages.map((m) => m.text),
      ['Plan 2 days here', 'Live!'],
    );
  });

  it('pages: newest first page, then older with before, newer with after', async () => {
    const { owner, tripId } = await freeAiTrip();
    const docs = Array.from({ length: LIMITS.aiPageSize + 5 }, (_, i) => ({
      trip: tripId,
      author: null,
      role: 'assistant',
      text: `m${i + 1}`,
    }));
    await AiMessage.insertMany(docs);
    const first = (await owner.get(`/api/trips/${tripId}/ai/messages`)).body;
    assert.equal(first.messages.length, LIMITS.aiPageSize);
    assert.equal(first.messages.at(-1).text, `m${LIMITS.aiPageSize + 5}`);
    assert.equal(first.hasMore, true);
    const older = (
      await owner.get(`/api/trips/${tripId}/ai/messages?before=${first.messages[0]._id}`)
    ).body;
    assert.deepEqual(
      older.messages.map((m) => m.text),
      ['m1', 'm2', 'm3', 'm4', 'm5'],
    );
    const newer = (
      await owner.get(`/api/trips/${tripId}/ai/messages?after=${older.messages[4]._id}`)
    ).body;
    assert.equal(newer.messages[0].text, 'm6');
  });
});

describe('turning a regular trip into an AI trip', () => {
  const turnOn = (user, tripId) => user.post(`/api/trips/${tripId}/ai`);
  const counts = async (user) => (await User.findById(user.id).lean()).ownedTrips;

  it('Plus owner: no assistant in a regular trip until it is turned on', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);
    const before = (await owner.get(`/api/trips/${trip._id}`)).body.ai;
    assert.deepEqual(before, {
      canSend: false,
      deniedCode: 'AI_TRIP_REQUIRED',
      hasConversation: false,
      canTurnOn: true,
    });
    const sent = stubAi({ replies: [reply.text('Hello.')] });
    const refused = await send(owner, trip._id);
    assert.equal(codeOf(refused), 'AI_TRIP_REQUIRED');
    assert.equal(sent.gemini.length, 0);

    const res = await turnOn(owner, trip._id);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.trip.version, trip.version + 1);
    assert.equal((await Trip.findById(trip._id).lean()).origin, 'ai');
    assert.deepEqual(await counts(owner), { manual: 0, ai: 1 });
    assert.equal((await owner.get(`/api/trips/${trip._id}`)).body.ai.canTurnOn, false);
    assert.equal((await send(owner, trip._id)).status, 201);
  });

  it('a Plus editor gets the assistant only once the owner turns the trip on', async () => {
    const owner = await plusUser();
    const editor = await plusUser();
    const trip = await dbTrip(owner, [[editor, 'editor']]);
    stubAi({ replies: [reply.text('Hi.')] });
    assert.equal(codeOf(await send(editor, trip._id)), 'AI_TRIP_REQUIRED');
    assert.equal(codeOf(await turnOn(editor, trip._id)), 'NOT_TRIP_OWNER');
    assert.equal((await editor.get(`/api/trips/${trip._id}`)).body.ai.canTurnOn, false);
    assert.equal((await turnOn(owner, trip._id)).status, 200);
    assert.equal((await send(editor, trip._id)).status, 201);
  });

  it('Free owner: one regular trip can take the free AI slot; a second one gets M6', async () => {
    const owner = await newUser();
    const first = await dbTrip(owner);
    const second = await dbTrip(owner);
    assert.equal((await owner.get(`/api/trips/${first._id}`)).body.ai.canTurnOn, true);
    assert.equal((await turnOn(owner, first._id)).status, 200);
    assert.deepEqual(await counts(owner), { manual: 1, ai: 1 });
    assert.equal((await owner.get(`/api/trips/${second._id}`)).body.ai.canTurnOn, false);
    const taken = await turnOn(owner, second._id);
    assert.equal(taken.status, 403);
    assert.equal(codeOf(taken), 'TRIP_LIMIT_AI');
    assert.equal((await Trip.findById(second._id).lean()).origin, 'manual');
    assert.deepEqual(await counts(owner), { manual: 1, ai: 1 });
  });

  it('refused: already AI, viewers, non-members', async () => {
    const { owner, viewer, trip, tripId } = await sharedAiTrip();
    assert.equal(codeOf(await turnOn(owner, tripId)), 'ALREADY_AI_TRIP');
    assert.equal(codeOf(await turnOn(viewer, tripId)), 'NOT_TRIP_OWNER');
    const stranger = await newUser();
    assert.equal((await turnOn(stranger, tripId)).status, 404);
    assert.equal((await Trip.findById(trip._id).lean()).version, trip.version);
  });

  it('other members with the trip open are told to reload (trip:updated)', async () => {
    const owner = await plusUser();
    const viewer = await newUser();
    const trip = await dbTrip(owner, [[viewer, 'viewer']]);
    const socket = await joined(viewer, String(trip._id));
    const event = nextEvent(socket, 'trip:updated');
    await turnOn(owner, trip._id);
    assert.equal((await event).version, trip.version + 1);
  });
});

describe('deleting', () => {
  it('deleting a trip deletes its conversation', async () => {
    const { owner, tripId } = await freeAiTrip();
    stubAi({ replies: [reply.text('Hi.')] });
    await send(owner, tripId);
    assert.equal((await owner.delete(`/api/trips/${tripId}`)).status, 204);
    assert.equal(await AiMessage.countDocuments({ trip: tripId }), 0);
  });

  it('a deleted account\'s questions stay in others\' trips as "Deleted user"', async () => {
    const owner = await plusUser();
    const editor = await plusUser();
    const trip = await asAiTrip(await dbTrip(owner, [[editor, 'editor']]));
    stubAi({ replies: [reply.text('Hi.')] });
    await send(editor, trip._id);
    mock.restoreAll();
    const res = await editor.delete('/api/account', { password: PASSWORD });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const read = (await owner.get(`/api/trips/${trip._id}/ai/messages`)).body;
    assert.deepEqual(read.messages[0].author, { id: null, name: null, status: 'deleted' });
    assert.equal(read.messages[1].author, null);
  });
});
