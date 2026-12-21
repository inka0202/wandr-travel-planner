// No query string (searches, coordinates, next paths) and no public link tokens in the logs.
export const logPath = (url = '') =>
  url.split('?')[0].replace(/^(\/api\/public\/trips\/)[^/]+/, '$1:token');
