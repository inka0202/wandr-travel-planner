import { ApiError } from '../utils/ApiError.js';
import { fetchWithTimeout } from '../utils/fetchWithTimeout.js';
import { env } from '../config/env.js';
import { LIMITS } from '../config/plans.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// An answer we can use; anything else (a block, a safety stop, a malformed call) is a refusal.
const USABLE = new Set(['STOP', 'MAX_TOKENS', undefined]);

const unavailable = () => new ApiError(503, 'AI provider did not answer', 'AI_UNAVAILABLE');

// `content` must go back unchanged: Gemini 3 needs its thought signatures.
export const generate = async ({ systemInstruction, contents, tools, toolMode, timeoutMs }) => {
  if (!env.GEMINI_API_KEY || !env.GEMINI_MODEL) throw unavailable();

  let res;
  try {
    res = await fetchWithTimeout(`${BASE}/${env.GEMINI_MODEL}:generateContent`, timeoutMs, {
      service: 'gemini',
      method: 'POST',
      headers: { 'x-goog-api-key': env.GEMINI_API_KEY },
      redact: [env.GEMINI_API_KEY],
      body: {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        tools: [{ functionDeclarations: tools }],
        toolConfig: { functionCallingConfig: { mode: toolMode } },
        generationConfig: { maxOutputTokens: LIMITS.aiMaxOutputTokens },
      },
    });
  } catch {
    throw unavailable();
  }
  if (!res.ok || !res.data) throw unavailable();

  const blocked = res.data.promptFeedback?.blockReason;
  const candidate = res.data.candidates?.[0];
  if (blocked || !candidate?.content || !USABLE.has(candidate.finishReason)) {
    console.warn(`[ai] refused reason=${blocked ?? candidate?.finishReason ?? 'NO_CANDIDATE'}`);
    throw unavailable();
  }

  const parts = candidate.content.parts ?? [];
  const text = parts
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('')
    .trim();
  const functionCalls = parts.filter((p) => p.functionCall).map((p) => p.functionCall);
  if (!text && !functionCalls.length) throw unavailable();
  return { content: candidate.content, text, functionCalls };
};
