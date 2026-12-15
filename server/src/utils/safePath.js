// Keep pure: the client's safeNext is a copy, checked by safeRedirect.parity.test.js.

// Browsers strip tabs and newlines, so '/\t/evil.com' would become '//evil.com'.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

/**
 * @param {unknown} raw
 * @param {string}  origin  the client's origin
 * @param {string}  fallback
 * @returns {string} a same-origin path, else `fallback`
 */
export const safePath = (raw, origin, fallback = '/trips') => {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return fallback;
  if (raw.startsWith('//') || raw.includes('\\') || CONTROL_CHARS.test(raw)) return fallback;

  try {
    const url = new URL(raw, origin);
    if (url.origin !== new URL(origin).origin) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
};
