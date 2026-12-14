import { useEffect, useState } from 'react';

const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get('token') || null;

/**
 * The `#token=…` of an email link, read once. The hash is then removed from the address bar,
 * so the token isn't left in the history or a screenshot. Nothing is sent anywhere.
 * @returns {string | null}
 */
export function useLinkToken() {
  const [token] = useState(readToken);

  useEffect(() => {
    if (!window.location.hash) return;
    const { pathname, search } = window.location;
    // Keeps the router's own history state.
    window.history.replaceState(window.history.state, '', pathname + search);
  }, []);

  return token;
}
