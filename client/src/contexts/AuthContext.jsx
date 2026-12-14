import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '@/api/axios';
import { TOKEN_KEY } from '@/lib/constants';
import { clearDraft } from '@/lib/tripDraft';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  // Whether registration's verification email went out; this session only, for the banner.
  const [emailDelivery, setEmailDelivery] = useState(null);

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
        if (!cancelled) setUser(r.data.user);
      })
      .catch((err) => {
        // Only a 401 means the token is bad. Timeouts, network errors and 5xx
        // (e.g. a cold start) keep it, so the user stays logged in after a reload.
        if (err.response?.status === 401) localStorage.removeItem(TOKEN_KEY);
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for 401s fired by the axios interceptor
  useEffect(() => {
    const onExpired = () => {
      localStorage.removeItem(TOKEN_KEY);
      setUser(null);
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  // Errors are left to the axios interceptor (a 401 logs out); otherwise the old user stays.
  const refreshUser = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
    } catch {
      // keep the current user
    }
  }, []);

  // A confirmation on another device shows up when the tab or the window gets focus again.
  const unverified = Boolean(user && !user.emailVerified);
  useEffect(() => {
    if (!unverified) return;
    // Switching back can fire both events at once: one /me is enough.
    let checking = false;
    const check = async () => {
      if (checking || document.visibilityState !== 'visible') return;
      checking = true;
      await refreshUser();
      checking = false;
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [unverified, refreshUser]);

  const login = useCallback(async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem(TOKEN_KEY, data.token);
    setEmailDelivery(null);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (email, password, displayName) => {
    const { data } = await api.post('/auth/register', {
      email,
      password,
      displayName,
      termsAccepted: true,
    });
    localStorage.setItem(TOKEN_KEY, data.token);
    setEmailDelivery({ sent: data.emailSent, error: data.emailError });
    setUser(data.user);
    return data.user;
  }, []);

  const updateUser = useCallback((next) => setUser(next), []);

  // A password change returns a new token; other tabs here share it through localStorage.
  const setToken = useCallback((token) => localStorage.setItem(TOKEN_KEY, token), []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Even if the server call fails (token expired etc.), we still log out locally
    }
    localStorage.removeItem(TOKEN_KEY);
    clearDraft();
    setEmailDelivery(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        emailDelivery,
        login,
        register,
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
