import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '@/api/axios';
import { TOKEN_KEY } from '@/lib/constants';
import { clearDraft } from '@/lib/tripDraft';
import { closeSocket } from '@/lib/socket';
import { clearDevice } from '@/lib/deviceCleanup';
import { deviceStore } from '@/lib/offlineDb';
import { SESSION_KEY, sessionFor, sessionFromMe } from '@/lib/offlineStore';

// Another account's copies go before this one's session is kept.
const keepSession = async (data) => {
  const stored = await deviceStore.get(SESSION_KEY);
  if (stored && stored.userId !== data.user._id) await clearDevice();
  await deviceStore.put(SESSION_KEY, sessionFromMe(data));
};

const AuthContext = createContext(null);
const FOCUS_GAP_MS = 30_000;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  // Whether registration's verification email went out; this session only, for the banner.
  const [emailDelivery, setEmailDelivery] = useState(null);
  // From /me only: login and register don't send the plan or today's usage.
  const [account, setAccount] = useState(null);
  const fromMe = useCallback((data) => {
    setUser(data.user);
    setAccount({ plan: data.plan, usage: data.usage, billing: data.billing, trips: data.trips });
    keepSession(data);
  }, []);

  // On mount: only call /auth/me if a token is actually present
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    api
      .get('/auth/me', {
        timeout: 60_000, // 60s — tolerates Render cold start (~30–60s)
      })
      .then((r) => {
        if (!cancelled) fromMe(r.data);
      })
      .catch(async (err) => {
        // Only a 401 means the token is bad. Timeouts, network errors and 5xx
        // (e.g. a cold start) keep it, so the user stays logged in after a reload.
        if (err.response?.status === 401) localStorage.removeItem(TOKEN_KEY);
        // Offline: the account kept on this device, if it matches the token.
        const session = err.response ? null : sessionFor(await deviceStore.get(SESSION_KEY), token);
        if (cancelled) return;
        setUser(session?.user ?? null);
        if (session) setAccount({ plan: session.plan, usage: null, billing: null, trips: null });
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fromMe]);

  // Listen for 401s fired by the axios interceptor
  useEffect(() => {
    const onExpired = () => {
      localStorage.removeItem(TOKEN_KEY);
      clearDevice();
      closeSocket();
      setUser(null);
      setAccount(null);
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  // Errors are left to the axios interceptor (a 401 logs out); otherwise the old user stays.
  const refreshUser = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/me');
      fromMe(data);
    } catch {
      // keep the current user
    }
  }, [fromMe]);

  // A confirmation or plan change elsewhere shows up on focus or after a plan-related 403.
  const loggedIn = Boolean(user);
  const unverified = Boolean(user && !user.emailVerified);

  // Back online: the full account replaces the one kept on the device.
  useEffect(() => {
    if (!loggedIn) return undefined;
    window.addEventListener('online', refreshUser);
    return () => window.removeEventListener('online', refreshUser);
  }, [loggedIn, refreshUser]);
  useEffect(() => {
    if (!loggedIn) return;
    // Switching back can fire both events at once: one /me is enough.
    let checking = false;
    let lastAt = 0;
    const check = async ({ type }) => {
      if (checking || document.visibilityState !== 'visible') return;
      // Verified users: at most one /me per FOCUS_GAP_MS on focus.
      if (type !== 'plan:changed' && !unverified && Date.now() - lastAt < FOCUS_GAP_MS) return;
      checking = true;
      lastAt = Date.now();
      await refreshUser();
      checking = false;
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('plan:changed', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('plan:changed', check);
    };
  }, [loggedIn, unverified, refreshUser]);

  const login = useCallback(
    async (email, password) => {
      const { data } = await api.post('/auth/login', { email, password });
      localStorage.setItem(TOKEN_KEY, data.token);
      setEmailDelivery(null);
      setUser(data.user);
      refreshUser();
      return data.user;
    },
    [refreshUser],
  );

  const signUp = useCallback(
    async (path, fields) => {
      const { data } = await api.post(path, { ...fields, termsAccepted: true });
      localStorage.setItem(TOKEN_KEY, data.token);
      setEmailDelivery({ sent: data.emailSent, error: data.emailError });
      setUser(data.user);
      refreshUser();
      return data.user;
    },
    [refreshUser],
  );

  const register = useCallback(
    (email, password, displayName) => signUp('/auth/register', { email, password, displayName }),
    [signUp],
  );

  const registerPartner = useCallback(
    (email, password, organisationName) =>
      signUp('/auth/register-partner', { email, password, organisationName }),
    [signUp],
  );

  const updateUser = useCallback((next) => setUser(next), []);

  // A search answers with the new count, so the hint stays right without another /me.
  const setSearchesToday = useCallback(
    (searchesToday) =>
      setAccount((current) =>
        current ? { ...current, usage: { ...current.usage, searchesToday } } : current,
      ),
    [],
  );

  const setAiMessagesToday = useCallback(
    (aiMessagesToday) =>
      setAccount((current) =>
        current ? { ...current, usage: { ...current.usage, aiMessagesToday } } : current,
      ),
    [],
  );

  // A password change returns a new token; other tabs here share it through localStorage.
  const setToken = useCallback((token) => localStorage.setItem(TOKEN_KEY, token), []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Even if the server call fails (token expired etc.), we still log out locally
    }
    // Before the token goes, so the server can forget this device's push subscription.
    await clearDevice({ tellServer: navigator.onLine });
    localStorage.removeItem(TOKEN_KEY);
    clearDraft();
    closeSocket();
    setEmailDelivery(null);
    setUser(null);
    setAccount(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        emailDelivery,
        plan: account?.plan ?? null,
        usage: account?.usage ?? null,
        billing: account?.billing ?? null,
        trips: account?.trips ?? null,
        setSearchesToday,
        setAiMessagesToday,
        login,
        register,
        registerPartner,
        logout,
        refreshUser,
        updateUser,
        setToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
};
