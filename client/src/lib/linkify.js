const URL_LIKE = /https?:\/\/[^\s<>"]+/gi;
// Punctuation that ends a sentence rather than the address.
const TRAILING = /[.,!?;:'")\]]+$/;

const safeHref = (candidate) => {
  try {
    const url = new URL(candidate);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

// Text and http(s) link parts, in order; anything else stays text.
export const splitLinks = (text) => {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(URL_LIKE)) {
    const raw = match[0].replace(TRAILING, '');
    const href = safeHref(raw);
    if (!href) continue;
    if (match.index > last) parts.push({ type: 'text', value: text.slice(last, match.index) });
    parts.push({ type: 'link', value: raw, href });
    last = match.index + raw.length;
  }
  if (last < text.length) parts.push({ type: 'text', value: text.slice(last) });
  return parts;
};
