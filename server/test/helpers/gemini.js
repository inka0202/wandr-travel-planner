import { mock } from 'node:test';

// OpenTripMap's list format, as getAttractionsNearby reads it.
export const OTM_PLACES = [
  {
    xid: 'N1',
    name: 'Old Town',
    kinds: 'historic,interesting_places',
    point: { lat: 54.35, lon: 18.65 },
    dist: 120,
  },
  {
    xid: 'N2',
    name: 'Maritime Museum',
    kinds: 'museums,interesting_places',
    point: { lat: 54.351, lon: 18.66 },
    dist: 800,
  },
  {
    xid: 'N3',
    name: 'Oliwa Park',
    kinds: 'gardens_and_parks',
    point: { lat: 54.41, lon: 18.56 },
    dist: 9000,
  },
];

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const candidate = (parts, finishReason = 'STOP') => ({
  candidates: [{ content: { role: 'model', parts }, finishReason }],
});

export const reply = {
  text: (text) => candidate([{ text }]),
  call: (name, args = {}, { text, signature = 'sig-1' } = {}) =>
    candidate([
      ...(text ? [{ text }] : []),
      { functionCall: { name, args }, thoughtSignature: signature },
    ]),
  finish: (finishReason, text = 'partial') => candidate([{ text }], finishReason),
  blocked: () => ({ promptFeedback: { blockReason: 'SAFETY' } }),
  status: (status) => ({ __status: status, body: { error: { message: 'quota' } } }),
  network: () => ({ __network: true }),
};

// One scripted Gemini reply per request, in order.
export const stubAi = ({ replies = [], otm = OTM_PLACES, otmStatus = 200 } = {}) => {
  const sent = { gemini: [], otm: 0, unexpected: [] };
  const queue = [...replies];
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const target = String(url);
    if (target.startsWith('https://generativelanguage.googleapis.com/')) {
      sent.gemini.push({ url: target, headers: init.headers, body: JSON.parse(init.body) });
      const next = queue.shift();
      if (!next) {
        sent.unexpected.push('gemini: no scripted reply');
        return json(500, {});
      }
      if (next.__network) throw new TypeError('fetch failed');
      if (next.__status) return json(next.__status, next.body);
      return json(200, next);
    }
    if (target.startsWith('https://api.opentripmap.com/')) {
      sent.otm += 1;
      return json(otmStatus, otm);
    }
    sent.unexpected.push(target);
    throw new TypeError('unexpected fetch');
  });
  return sent;
};
