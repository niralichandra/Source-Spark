/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import api, { setUnauthorizedHandler } from '../api';

const AuthContext = createContext(null);

// Asks the API who is signed in (the session is an httpOnly cookie the page can't read itself).
const resolveSession = async () => {
  try {
    const { data } = await api.get('/auth/me');
    return { user: data.user, status: 'ready' };
  } catch (error) {
    if (error.response?.status === 401) return { user: null, status: 'ready' };
    // Server unreachable: let the user retry instead of treating them as signed out.
    return { user: null, status: 'error' };
  }
};

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  // 'checking' until the API has answered, 'error' if it can't be reached.
  const [status, setStatus] = useState('checking');

  const clearSession = useCallback(() => {
    setUser(null);
    setStatus('ready');
    queryClient.clear();
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      clearSession();
    }
  }, [clearSession]);

  // Called with the API response of login/register (or a profile update).
  const login = useCallback(({ user: nextUser }) => {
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

  // Check the session once on startup (also completes "Sign in with GitHub", which returns here).
  useEffect(() => {
    let active = true;
    resolveSession().then((session) => {
      if (active) applySession(session);
    });
    return () => {
      active = false;
    };
  }, [applySession]);

  // Any request that comes back 401 (expired session) signs the user out.
  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  const value = useMemo(
    () => ({ user, status, isAuthenticated: Boolean(user), login, logout, retry, setUser }),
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
