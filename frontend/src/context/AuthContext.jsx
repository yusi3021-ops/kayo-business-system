import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [business, setBusiness] = useState(null);
  const [loading, setLoading] = useState(true);
  const [googleConfigured, setGoogleConfigured] = useState(false);

  const loadSession = useCallback(async () => {
    const token = localStorage.getItem('kayo_access_token');
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setBusiness(data.business);
      setGoogleConfigured(Boolean(data.googleConfigured));
    } catch {
      localStorage.removeItem('kayo_access_token');
      localStorage.removeItem('kayo_refresh_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const setSession = ({ accessToken, refreshToken, user: u, business: b }) => {
    if (accessToken) localStorage.setItem('kayo_access_token', accessToken);
    if (refreshToken) localStorage.setItem('kayo_refresh_token', refreshToken);
    if (u) setUser(u);
    if (b) setBusiness(b);
  };

  const logout = async () => {
    try {
      const refreshToken = localStorage.getItem('kayo_refresh_token');
      await api.post('/auth/logout', { refreshToken });
    } catch {
      // ignore network error on logout
    }
    localStorage.removeItem('kayo_access_token');
    localStorage.removeItem('kayo_refresh_token');
    setUser(null);
  };

  const hasPermission = useCallback(
    (key) => {
      if (!user) return false;
      if (user.role === 'ADMIN') return true;
      return (user.permissions || []).includes(key) || (user.permissions || []).includes('admin.all');
    },
    [user]
  );

  const refreshBusiness = (nextBiz) => {
    if (nextBiz) setBusiness(nextBiz);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        business,
        loading,
        googleConfigured,
        setSession,
        setUser,
        refreshBusiness,
        reloadSession: loadSession,
        logout,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
