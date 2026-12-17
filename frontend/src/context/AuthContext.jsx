/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import api, { setUnauthorizedHandler, tokenStorage } from '../api';

const AuthContext = createContext(null);

// Checks the stored token with the API and describes the resulting session.
const resolveSession = async () => {
  try {
    const { data } = await api.get('/auth/me');
    return { user: data.user, status: 'ready' };
  } catch (error) {
    if (error.response?.status === 401) {
      tokenStorage.clear();
      return { user: null, status: 'ready' };
    }
    // Server unreachable: keep the token and let the user retry instead of logging them out.
    return { user: null, status: 'error' };
  }
};

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  // 'checking' while a stored token is verified, 'error' if the server can't be reached.
  const [status, setStatus] = useState(() => (tokenStorage.get() ? 'checking' : 'ready'));

  const logout = useCallback(() => {
    tokenStorage.clear();
    setUser(null);
    setStatus('ready');
    queryClient.clear();
  }, [queryClient]);

  const login = useCallback(({ token, user: nextUser }) => {
    tokenStorage.set(token);
    setUser(nextUser);
    setStatus('ready');
  }, []);

  const applySession = useCallback(({ user: nextUser, status: nextStatus }) => {
    setUser(nextUser);
    setStatus(nextStatus);
  }, []);

  const retry = useCallback(() => {
    setStatus('checking');
    resolveSession().then(applySession);
  }, [applySession]);

  // Verify a stored token once on startup.
  useEffect(() => {
    if (!tokenStorage.get()) return undefined;

    let active = true;
    resolveSession().then((session) => {
      if (active) applySession(session);
    });
    return () => {
      active = false;
    };
  }, [applySession]);

  // Any request that comes back 401 (expired token) signs the user out.
  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const value = useMemo(
    () => ({ user, status, isAuthenticated: Boolean(user), login, logout, retry }),
    [user, status, login, logout, retry]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
