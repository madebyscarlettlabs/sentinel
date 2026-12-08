import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setAccessToken, setSessionLostHandler } from './api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // If a refresh ever fails mid-session, drop back to the login screen.
  useEffect(() => {
    setSessionLostHandler(() => { setAccessToken(null); setUser(null); });
  }, []);

  // On page load, try to restore the session from the refresh cookie.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await api.refresh();
        const me = await api.me();
        if (!cancelled) setUser(me.user);
      } catch {
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api.login({ email, password });
    setAccessToken(data.accessToken);
    const me = await api.me();
    setUser(me.user);
  }, []);

  const logout = useCallback(async () => {
    try { await api.logout(); } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
