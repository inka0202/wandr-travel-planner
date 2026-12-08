// Only these keys reach the client; values must never come from user input.
export const DETAIL_KEYS = ['resetsAt', 'plan', 'aiSlotFree', 'nextFreeAt'];

const isPlainValue = (v) =>
  ['string', 'number', 'boolean'].includes(typeof v) || (v instanceof Date && !isNaN(v));

export const publicDetails = (details) => {
  if (!details || typeof details !== 'object') return undefined;
  const out = {};
  for (const key of DETAIL_KEYS) {
    if (Object.hasOwn(details, key) && isPlainValue(details[key])) out[key] = details[key];
  }
  return Object.keys(out).length ? out : undefined;
};

export class ApiError extends Error {
  constructor(statusCode, message, code, details) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    if (details !== undefined) this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}
